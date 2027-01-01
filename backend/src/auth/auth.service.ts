import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { randomBytes, randomInt } from 'node:crypto';
import { Database } from '../rag/database.js';
import { background } from '../platform.js';
import { encrypt, fingerprint } from './crypto.js';
import { codeRules, takeQuota } from './mail-quota.js';
import { MailService } from './mail.service.js';
import type { MailLang } from './mail-texts.js';
import { checkPassword, hashPassword, isWeak } from './password.js';

export interface User {
  id: string;
  email: string;
  admin: boolean;
  // Propriétaire (ADMIN_EMAILS) : seul à pouvoir nommer ou retirer des administrateurs.
  owner: boolean;
  newsletter: boolean;
  // Langue des emails.
  lang: MailLang;
  hasPassword: boolean;
}

export interface Login {
  token: string;
  // Marque ce navigateur comme connu de ce compte.
  device: string;
  // Vrai à la première connexion.
  created: boolean;
}

export interface Signup {
  email: string;
  code: string;
  password: string;
  lang: MailLang;
  name?: string;
  newsletter?: boolean;
}

export const SESSION_DAYS = 30;
const MAX_ATTEMPTS = 5;
// Mots de passe essayés par adresse et par quart d'heure.
const MAX_PASSWORDS = 10;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function isOwner(email: string): boolean {
  return (process.env.ADMIN_EMAILS ?? '').split(',').map(normalizeEmail).filter(Boolean).includes(normalizeEmail(email));
}

@Injectable()
export class AuthService {
  private readonly google = new OAuth2Client();

  constructor(
    private readonly db: Database,
    private readonly mail: MailService,
  ) {}

  // Le code prouve que l'adresse appartient à la personne : à l'inscription, pour un mot de passe
  // oublié et pour un changement d'adresse. Il ne sert plus à chaque connexion.
  async requestCode(address: string, purpose: 'signup' | 'reset' | 'change', lang: MailLang, visitor: string): Promise<void> {
    const email = normalizeEmail(address);
    const tooSoon = () => new HttpException('Un code vient d’être envoyé. Attendez une minute.', 429);
    // Vérifié avant les compteurs : cliquer deux fois n'use pas le nombre de codes permis.
    const recent = await this.db.query("SELECT 1 FROM login_codes WHERE email = $1 AND sent_at >= now() - interval '60 seconds'", [email]);
    if (recent.length) throw tooSoon();
    if (!(await takeQuota(this.db, codeRules(email, visitor)))) {
      throw new HttpException('Trop de codes demandés. Réessayez plus tard.', 429);
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const saved = await this.db.query(
      `INSERT INTO login_codes (email, code_hash, expires_at, sent_at, attempts)
       VALUES ($1, $2, now() + interval '10 minutes', now(), 0)
       ON CONFLICT (email) DO UPDATE
         SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, sent_at = now(), attempts = 0
         WHERE login_codes.sent_at < now() - interval '60 seconds'
       RETURNING email`,
      [email, fingerprint(`${email}:${code}`)],
    );
    if (!saved.length) throw tooSoon();

    const forget = () => this.db.query('DELETE FROM login_codes WHERE email = $1', [email]);
    try {
      const [known] = await this.db.query<{ lang: MailLang }>('SELECT lang FROM users WHERE email = $1', [email]);
      const send = () => this.mail.sendCode(email, code, purpose === 'change' ? 'change' : known ? 'reset' : 'activate', known?.lang ?? lang);
      if (purpose !== 'reset') return await send();
      // La réponse est la même, et aussi rapide, que l'adresse ait un compte ou non.
      if (known) background(send().catch(() => forget().catch(() => undefined)));
    } catch (error) {
      await forget();
      throw error;
    }
  }

  // Fin de l'inscription, ou nouveau mot de passe d'un compte existant : le code prouve la même chose.
  // Rien n'est créé avant le code, donc personne ne peut réserver l'adresse d'un autre.
  async setPassword({ email: address, code, password, lang, name, newsletter }: Signup, device?: string): Promise<Login> {
    const email = normalizeEmail(address);
    this.refuseWeak(password, email);
    await this.consumeCode(email, code);
    const hash = await hashPassword(password);
    const login = await this.openSession(email, lang, device, { name, newsletter, hash });
    await this.db.query('DELETE FROM login_attempts WHERE email_hash = $1', [fingerprint(`essais:${email}`)]);
    return login;
  }

  async loginWithPassword(address: string, password: string, device?: string): Promise<Login> {
    const email = normalizeEmail(address);
    await this.tryPassword(email, password);
    return this.openSession(email, 'fr', device);
  }

  async changePassword(user: User, current: string, password: string, token: string | undefined): Promise<void> {
    if (!user.hasPassword) throw new BadRequestException('Ce compte n’a pas encore de mot de passe.');
    this.refuseWeak(password, user.email);
    await this.tryPassword(user.email, current);
    await this.db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, await hashPassword(password)]);
    await this.db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [user.id, fingerprint(token ?? '')]);
    void this.mail.notify(user.email, 'password', user.lang);
  }

  async changeLang(user: User, lang: MailLang): Promise<void> {
    await this.db.query('UPDATE users SET lang = $2 WHERE id = $1', [user.id, lang]);
  }

  refuseWeak(password: string, email: string): void {
    if (isWeak(password, normalizeEmail(email))) throw new BadRequestException('Ce mot de passe est trop facile à deviner.');
  }

  // L'essai est compté avant la vérification, même pour une adresse sans compte.
  private async tryPassword(email: string, password: string): Promise<void> {
    const key = fingerprint(`essais:${email}`);
    const [{ attempts }] = await this.db.query<{ attempts: number }>(
      `INSERT INTO login_attempts AS a (email_hash, attempts, since) VALUES ($1, 1, now())
       ON CONFLICT (email_hash) DO UPDATE
         SET attempts = CASE WHEN a.since < now() - interval '15 minutes' THEN 1 ELSE a.attempts + 1 END,
             since = CASE WHEN a.since < now() - interval '15 minutes' THEN now() ELSE a.since END
       RETURNING attempts`,
      [key],
    );
    if (attempts > MAX_PASSWORDS) {
      throw new HttpException('Trop d’essais pour cette adresse. Attendez 15 minutes, ou choisissez « Mot de passe oublié ».', 429);
    }
    const [user] = await this.db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE email = $1', [email]);
    if (!(await checkPassword(password, user?.password_hash))) {
      throw new UnauthorizedException('Email ou mot de passe incorrect.');
    }
    await this.db.query("DELETE FROM login_attempts WHERE email_hash = $1 OR since < now() - interval '1 day'", [key]);
  }

  // Changement d'adresse : le code reçu à la nouvelle adresse prouve qu'elle appartient à la personne.
  async changeEmail(user: User, address: string, code: string): Promise<void> {
    const email = normalizeEmail(address);
    if (user.owner) throw new BadRequestException('L’adresse du propriétaire se change dans ADMIN_EMAILS, sur le serveur.');
    await this.consumeCode(email, code);
    if ((await this.db.query('SELECT 1 FROM users WHERE email = $1', [email])).length) {
      throw new ConflictException('Cette adresse a déjà un compte.');
    }
    await this.db.query('UPDATE users SET email = $2 WHERE id = $1', [user.id, email]);
    await this.db.query('UPDATE admins SET email = $2 WHERE email = $1', [user.email, email]);
    void this.mail.notify(user.email, 'moved', user.lang);
  }

  private async consumeCode(email: string, code: string): Promise<void> {
    // L'essai est compté avant la comparaison, en une seule requête : pas d'essais simultanés gratuits.
    const [row] = await this.db.query<{ code_hash: string }>(
      `UPDATE login_codes SET attempts = attempts + 1
        WHERE email = $1 AND expires_at > now() AND attempts < $2 RETURNING code_hash`,
      [email, MAX_ATTEMPTS],
    );
    if (!row || row.code_hash !== fingerprint(`${email}:${code}`)) {
      throw new UnauthorizedException('Code incorrect ou expiré.');
    }
    const used = await this.db.query('DELETE FROM login_codes WHERE email = $1 AND code_hash = $2 RETURNING email', [
      email,
      row.code_hash,
    ]);
    if (!used.length) throw new UnauthorizedException('Code déjà utilisé.');
  }

  async loginWithGoogle(credential: string, nonce: string, lang: MailLang, device?: string): Promise<Login> {
    const audience = process.env.GOOGLE_CLIENT_ID;
    if (!audience) throw new BadRequestException('La connexion Google n’est pas configurée.');
    const payload = await this.google
      .verifyIdToken({ idToken: credential, audience })
      .then((ticket) => ticket.getPayload())
      .catch(() => undefined);
    if (!payload?.email || !payload.email_verified || payload.nonce !== nonce) throw new UnauthorizedException('Connexion Google refusée.');
    // Seul l'email est gardé : ni nom, ni photo.
    return this.openSession(normalizeEmail(payload.email), lang, device);
  }

  // `lang` et `signup` : pour un compte qui vient d'être créé. `signup.hash` : nouveau mot de passe.
  private async openSession(email: string, lang: MailLang, knownDevice?: string, signup: { name?: string; newsletter?: boolean; hash?: string } = {}): Promise<Login> {
    const [user] = await this.db.query<{ id: string; created: boolean; blocked?: boolean; lang: MailLang }>(
      // xmax = 0 : la ligne vient d'être créée.
      `INSERT INTO users (email, lang) VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id, blocked, lang, xmax = 0 AS created`,
      [email, lang],
    );
    if (user.blocked) throw new ForbiddenException('Ce compte est bloqué. Écrivez-nous depuis la page de contact.');
    const name = signup.name?.trim() ?? '';
    if (signup.hash) {
      await this.db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, signup.hash]);
      // Mot de passe remplacé : les sessions ouvertes avant ne valent plus rien.
      await this.db.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
    }
    if (user.created && (name || signup.newsletter)) {
      await this.db.query('UPDATE users SET newsletter = $2, profile = $3 WHERE id = $1', [
        user.id,
        !!signup.newsletter,
        name ? encrypt(JSON.stringify({ name }), `profil:${user.id}`) : null,
      ]);
    }
    const token = randomBytes(32).toString('base64url');
    await this.db.query('DELETE FROM sessions WHERE expires_at < now()');
    await this.db.query(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))',
      [fingerprint(token), user.id, SESSION_DAYS],
    );
    const device = fingerprint(`appareil:${user.id}`);
    // La bienvenue est attendue : en ligne, le serveur peut s'arrêter juste après la réponse.
    if (user.created) await this.mail.notify(email, 'welcome', user.lang, name);
    else if (signup.hash) void this.mail.notify(email, 'password', user.lang);
    else if (knownDevice !== device) void this.mail.notify(email, 'security', user.lang);
    return { token, device, created: user.created };
  }

  async userFor(token: string | undefined): Promise<User | undefined> {
    if (!token) return undefined;
    const [user] = await this.db.query<Omit<User, 'admin' | 'owner'> & { invited: boolean; stale?: boolean }>(
      `SELECT u.id, u.email, u.newsletter, u.lang, u.password_hash IS NOT NULL AS "hasPassword",
              EXISTS (SELECT 1 FROM admins a WHERE a.email = u.email) AS invited,
              coalesce(u.last_seen < now() - interval '2 minutes', true) AS stale
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now() AND NOT u.blocked`,
      [fingerprint(token)],
    );
    if (!user) return undefined;
    // Le droit est relu à chaque requête : un administrateur retiré perd l'accès tout de suite.
    const { invited, stale, ...rest } = user;
    if (stale) await this.db.query('UPDATE users SET last_seen = now() WHERE id = $1', [user.id]);
    const owner = isOwner(user.email);
    return { ...rest, owner, admin: owner || invited };
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.db.query('DELETE FROM sessions WHERE token_hash = $1', [fingerprint(token)]);
  }

  async logoutEverywhere(user: User): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
  }

  // Sessions et conversations sont supprimées avec le compte (ON DELETE CASCADE).
  async deleteAccount(user: Pick<User, 'id' | 'email' | 'lang'>, notice: 'deleted' | 'removed' = 'deleted'): Promise<void> {
    await this.db.query('DELETE FROM login_codes WHERE email = $1', [user.email]);
    await this.db.query('DELETE FROM admins WHERE email = $1', [user.email]);
    await this.db.query('DELETE FROM users WHERE id = $1', [user.id]);
    void this.mail.notify(user.email, notice, user.lang);
  }
}
