import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { vi } from 'vitest';
import type { Database } from '../rag/database.js';
import { AuthService, isOwner, type User } from './auth.service.js';
import { decrypt, encrypt, fingerprint } from './crypto.js';
import { MailService, renderHtml, renderText } from './mail.service.js';
import { codeText, MAIL_LANGS, noticeText } from './mail-texts.js';
import { checkPassword, hashPassword, isWeak } from './password.js';
import { AdminGuard, OwnerGuard, sessionToken } from './session.js';

beforeEach(() => {
  process.env.APP_SECRET = 'secret-de-test-assez-long-pour-les-cles';
  process.env.ADMIN_EMAILS = 'Chef@exemple.ma, autre@exemple.ma';
});

describe('chiffrement de l’historique', () => {
  it('se relit seulement avec le même propriétaire', () => {
    const sealed = encrypt('بغيت نجدد البطاقة', 'u1');
    expect(sealed).not.toContain('بغيت');
    expect(decrypt(sealed, 'u1')).toBe('بغيت نجدد البطاقة');
    expect(() => decrypt(sealed, 'u2')).toThrow();
  });
});

describe('administration', () => {
  const request = { headers: { cookie: 'dc_session=x' } };
  const context = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
  const guard = (user?: object) => new AdminGuard({ userFor: async () => user } as unknown as AuthService);

  it('reconnaît les adresses autorisées sans tenir compte de la casse', () => {
    expect(isOwner('chef@EXEMPLE.ma')).toBe(true);
    expect(isOwner('intrus@exemple.ma')).toBe(false);
    process.env.ADMIN_EMAILS = '';
    expect(isOwner('')).toBe(false);
  });

  it('refuse un visiteur et un compte ordinaire', async () => {
    await expect(guard().canActivate(context)).rejects.toThrow(UnauthorizedException);
    await expect(guard({ admin: false }).canActivate(context)).rejects.toThrow(ForbiddenException);
    await expect(guard({ admin: true }).canActivate(context)).resolves.toBe(true);
  });
});

describe('administrateurs ajoutés', () => {
  const userFor = (email: string, invited: boolean) =>
    new AuthService({ query: async () => [{ id: 'u', email, newsletter: false, invited }] } as unknown as Database, {} as MailService).userFor('x');

  it('distingue le propriétaire, la personne ajoutée et un compte ordinaire', async () => {
    await expect(userFor('chef@exemple.ma', false)).resolves.toMatchObject({ admin: true, owner: true });
    await expect(userFor('binome@exemple.ma', true)).resolves.toMatchObject({ admin: true, owner: false });
    await expect(userFor('intrus@exemple.ma', false)).resolves.toMatchObject({ admin: false, owner: false });
  });

  it('réserve la gestion des administrateurs au propriétaire', async () => {
    const context = { switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }) } as unknown as ExecutionContext;
    const allowed = (user: object) => {
      const request = { headers: {}, user };
      return new OwnerGuard({ userFor: async () => user } as unknown as AuthService).canActivate({
        ...context,
        switchToHttp: () => ({ getRequest: () => request }),
      } as unknown as ExecutionContext);
    };
    await expect(allowed({ admin: true, owner: false })).rejects.toThrow(ForbiddenException);
    await expect(allowed({ admin: true, owner: true })).resolves.toBe(true);
  });
});

describe('connexion Google', () => {
  it('refuse un jeton obtenu pour une autre demande', async () => {
    process.env.GOOGLE_CLIENT_ID = 'client-1';
    const payload = { email: 'sara@exemple.ma', email_verified: true, nonce: 'demande-de-cet-onglet' };
    const verify = vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockImplementation(async () => ({ getPayload: () => payload }) as never);
    const query = vi.fn(async () => [{ id: 'u', created: false, lang: 'fr' }]);
    const service = new AuthService({ query } as unknown as Database, { notify: vi.fn() } as unknown as MailService);
    await expect(service.loginWithGoogle('jeton', 'une-autre-demande', 'fr')).rejects.toThrow(UnauthorizedException);
    expect(query).not.toHaveBeenCalled();
    await expect(service.loginWithGoogle('jeton', 'demande-de-cet-onglet', 'fr')).resolves.toMatchObject({ created: false });
    verify.mockRestore();
    delete process.env.GOOGLE_CLIENT_ID;
  });
});

describe('mot de passe', () => {
  it('n’est gardé que sous forme d’empreinte, différente à chaque fois', async () => {
    const [a, b] = await Promise.all([hashPassword('cigogne-verte'), hashPassword('cigogne-verte')]);
    expect(a).not.toBe(b);
    expect(a).not.toContain('cigogne');
    await expect(checkPassword('cigogne-verte', a)).resolves.toBe(true);
    await expect(checkPassword('cigogne-rouge', a)).resolves.toBe(false);
    await expect(checkPassword('', null)).resolves.toBe(false);
  });

  it('refuse ce qui se devine en un essai', () => {
    for (const weak of ['password1', 'Azerty123', '12345678', 'aaaaaaaa', 'DarijaConnect', 'sara.alami']) expect(isWeak(weak, 'sara.alami@b.ma'), weak).toBe(true);
    expect(isWeak('cigogne-verte', 'sara.alami@b.ma')).toBe(false);
  });
});

describe('inscription et connexion', () => {
  const make = async ({ password, created = false, attempts = 1, known = true, recent = false, allowed = Infinity }: { password?: string; created?: boolean; attempts?: number; known?: boolean; recent?: boolean; allowed?: number }) => {
    let quotas = 0;
    const password_hash = password ? await hashPassword(password) : null;
    const query = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.startsWith('UPDATE login_codes')) return [{ code_hash: fingerprint('a@b.ma:123456') }];
      if (sql.startsWith('INSERT INTO login_attempts')) return [{ attempts }];
      if (sql.startsWith('SELECT password_hash')) return password_hash ? [{ password_hash }] : [];
      if (sql.startsWith('SELECT 1 FROM login_codes')) return recent ? [{}] : [];
      if (sql.startsWith('INSERT INTO mail_quotas')) return ++quotas > allowed ? [] : [{ count: 1 }];
      if (sql.startsWith('SELECT lang')) return known ? [{ lang: 'en' }] : [];
      if (sql.startsWith('INSERT INTO users')) return [{ id: 'u1', created, lang: 'ar' }];
      return [{}];
    });
    const notify = vi.fn();
    const sendCode = vi.fn().mockResolvedValue(undefined);
    return { query, notify, sendCode, auth: new AuthService({ query } as unknown as Database, { notify, sendCode } as unknown as MailService) };
  };
  const ran = (query: { mock: { calls: unknown[][] } }, start: string) => query.mock.calls.filter(([sql]) => (sql as string).startsWith(start));
  const signup = { email: 'A@b.ma', code: '123456', password: 'cigogne-verte', lang: 'ar' as const, name: 'Sara', newsletter: true };

  it('crée le compte avec le bon code, et souhaite la bienvenue dans la langue choisie', async () => {
    const { auth, query, notify } = await make({ created: true });
    await expect(auth.setPassword(signup)).resolves.toMatchObject({ created: true });
    expect(ran(query, 'INSERT INTO users')[0][1]).toEqual(['a@b.ma', 'ar']);
    expect(JSON.stringify(query.mock.calls)).not.toContain('cigogne-verte');
    expect(notify).toHaveBeenCalledExactlyOnceWith('a@b.ma', 'welcome', 'ar', 'Sara');
  });

  it('ne crée rien avec un code faux ou un mot de passe faible', async () => {
    for (const wrong of [{ code: '000000' }, { password: 'password1' }]) {
      const { auth, query } = await make({ created: true });
      await expect(auth.setPassword({ ...signup, ...wrong })).rejects.toThrow();
      expect(ran(query, 'INSERT INTO users')).toEqual([]);
    }
  });

  it('remplace un mot de passe oublié et ferme les anciennes sessions', async () => {
    const { auth, query, notify } = await make({ created: false });
    await auth.setPassword(signup);
    expect(ran(query, 'DELETE FROM sessions WHERE user_id')).toHaveLength(1);
    expect(notify).toHaveBeenCalledExactlyOnceWith('a@b.ma', 'password', 'ar');
  });

  it('connecte avec le bon mot de passe, et donne la même erreur pour un compte absent', async () => {
    await expect((await make({ password: 'cigogne-verte' })).auth.loginWithPassword('a@b.ma', 'cigogne-verte')).resolves.toMatchObject({ created: false });
    const refused = 'Email ou mot de passe incorrect.';
    await expect((await make({ password: 'cigogne-verte' })).auth.loginWithPassword('a@b.ma', 'autre-chose')).rejects.toThrow(refused);
    await expect((await make({})).auth.loginWithPassword('a@b.ma', 'autre-chose')).rejects.toThrow(refused);
  });

  it('bloque les essais répétés, même avec le bon mot de passe', async () => {
    const { auth, query } = await make({ password: 'cigogne-verte', attempts: 11 });
    await expect(auth.loginWithPassword('a@b.ma', 'cigogne-verte')).rejects.toThrow('15 minutes');
    expect(ran(query, 'INSERT INTO sessions')).toEqual([]);
  });

  it('demande l’ancien mot de passe pour en changer, et garde cet appareil connecté', async () => {
    const user = { id: 'u1', email: 'a@b.ma', admin: true, owner: true, newsletter: false, lang: 'fr', hasPassword: true } satisfies User;
    const { auth, query, notify } = await make({ password: 'cigogne-verte' });
    await expect(auth.changePassword(user, 'faux-mot', 'cigogne-bleue', 'jeton')).rejects.toThrow('incorrect');
    expect(ran(query, 'UPDATE users')).toEqual([]);
    await auth.changePassword(user, 'cigogne-verte', 'cigogne-bleue', 'jeton');
    expect(ran(query, 'DELETE FROM sessions')[0][1]).toEqual(['u1', fingerprint('jeton')]);
    expect(notify).toHaveBeenCalledWith('a@b.ma', 'password', 'fr');
  });

  it('ne révèle pas si une adresse a un compte', async () => {
    const absent = await make({ known: false });
    await expect(absent.auth.requestCode('a@b.ma', 'reset', 'fr', '203.0.113.7')).resolves.toBeUndefined();
    expect(absent.sendCode).not.toHaveBeenCalled();
    const known = await make({ known: true });
    await expect(known.auth.requestCode('a@b.ma', 'reset', 'fr', '203.0.113.7')).resolves.toBeUndefined();
    expect(known.sendCode).toHaveBeenCalledWith('a@b.ma', expect.any(String), 'reset', 'en');
    // S'inscrire deux fois : l'email l'explique, la page ne dit rien.
    await known.auth.requestCode('a@b.ma', 'signup', 'fr', '203.0.113.7');
    expect(known.sendCode).toHaveBeenLastCalledWith('a@b.ma', expect.any(String), 'reset', 'en');
    await absent.auth.requestCode('a@b.ma', 'signup', 'ar', '203.0.113.7');
    expect(absent.sendCode).toHaveBeenLastCalledWith('a@b.ma', expect.any(String), 'activate', 'ar');
  });

  it('limite les codes par visiteur, par adresse et pour tout le site', async () => {
    const fine = await make({});
    await fine.auth.requestCode('a@b.ma', 'signup', 'fr', '203.0.113.7');
    expect(ran(fine.query, 'INSERT INTO mail_quotas').map(([, params]) => (params as unknown[]).slice(1))).toEqual([[30, 1], [5, 1], [10, 24], [250, 24]]);
    // Ni l'adresse email, ni l'adresse réseau ne sont gardées en clair dans les compteurs.
    expect(JSON.stringify(ran(fine.query, 'INSERT INTO mail_quotas'))).not.toMatch(/a@b\.ma|203\.0/);
    // Refusé par n'importe quel compteur : aucun email, et le code déjà reçu reste valable.
    for (const allowed of [0, 1, 2, 3]) {
      const { auth, query, sendCode } = await make({ allowed });
      await expect(auth.requestCode('a@b.ma', 'signup', 'fr', '203.0.113.7')).rejects.toThrow('Trop de codes demandés');
      expect(ran(query, 'INSERT INTO mail_quotas')).toHaveLength(allowed + 1);
      expect(ran(query, 'INSERT INTO login_codes')).toEqual([]);
      expect(sendCode).not.toHaveBeenCalled();
    }
  });

  it('ne compte pas un deuxième clic dans la même minute', async () => {
    const { auth, query, sendCode } = await make({ recent: true });
    await expect(auth.requestCode('a@b.ma', 'signup', 'fr', '203.0.113.7')).rejects.toThrow('Attendez une minute');
    expect(ran(query, 'INSERT INTO mail_quotas')).toEqual([]);
    expect(sendCode).not.toHaveBeenCalled();
  });
});

describe('changement d’adresse et blocage', () => {
  const make = (taken: boolean, blocked = false) => {
    const query = vi.fn(async (sql: string) => {
      if (sql.startsWith('UPDATE login_codes')) return [{ code_hash: fingerprint('neuf@b.ma:123456') }];
      if (sql.startsWith('SELECT 1 FROM users')) return taken ? [{}] : [];
      if (sql.startsWith('INSERT INTO users')) return [{ id: 'u1', created: false, blocked }];
      return [{}];
    });
    const notify = vi.fn();
    return { query, notify, auth: new AuthService({ query } as unknown as Database, { notify } as unknown as MailService) };
  };
  const user = { id: 'u1', email: 'vieux@b.ma', admin: false, owner: false, newsletter: false, lang: 'fr' as const, hasPassword: true };

  it('change l’adresse et prévient l’ancienne', async () => {
    const { auth, query, notify } = make(false);
    await auth.changeEmail(user, 'Neuf@b.ma', '123456');
    expect(query).toHaveBeenCalledWith('UPDATE users SET email = $2 WHERE id = $1', ['u1', 'neuf@b.ma']);
    expect(notify).toHaveBeenCalledWith('vieux@b.ma', 'moved', 'fr');
  });

  it('refuse un mauvais code, une adresse prise et le propriétaire', async () => {
    await expect(make(false).auth.changeEmail(user, 'neuf@b.ma', '000000')).rejects.toThrow('incorrect');
    await expect(make(true).auth.changeEmail(user, 'neuf@b.ma', '123456')).rejects.toThrow('déjà un compte');
    await expect(make(false).auth.changeEmail({ ...user, owner: true }, 'neuf@b.ma', '123456')).rejects.toThrow('propriétaire');
  });

  it('n’ouvre pas de session pour un compte bloqué', async () => {
    const { auth, query } = make(false, true);
    await expect(auth.setPassword({ email: 'neuf@b.ma', code: '123456', password: 'cigogne-verte', lang: 'fr' })).rejects.toThrow('bloqué');
    expect(query.mock.calls.some(([sql]) => sql.startsWith('INSERT INTO sessions'))).toBe(false);
  });
});

describe('emails', () => {
  it('alerte seulement pour un navigateur inconnu', async () => {
    const password_hash = await hashPassword('cigogne-verte');
    const login = async (device?: string) => {
      const query = vi.fn(async (sql: string) => {
        if (sql.startsWith('INSERT INTO login_attempts')) return [{ attempts: 1 }];
        if (sql.startsWith('SELECT password_hash')) return [{ password_hash }];
        if (sql.startsWith('INSERT INTO users')) return [{ id: 'u1', created: false, lang: 'en' }];
        return [{}];
      });
      const notify = vi.fn();
      const auth = new AuthService({ query } as unknown as Database, { notify } as unknown as MailService);
      return { result: await auth.loginWithPassword('a@b.ma', 'cigogne-verte', device), notify };
    };
    const first = await login();
    expect(first.notify).toHaveBeenCalledExactlyOnceWith('a@b.ma', 'security', 'en');
    expect((await login(first.result.device)).notify).not.toHaveBeenCalled();
  });

  it('sont complets dans les trois langues', () => {
    for (const lang of MAIL_LANGS) {
      for (const kind of ['welcome', 'security', 'password', 'moved', 'deleted', 'removed'] as const) {
        const text = noticeText(kind, lang, 'Sara');
        expect(JSON.stringify(text), `${kind} ${lang}`).not.toContain('{}');
        expect(text.subject && text.title && text.lines.length, `${kind} ${lang}`).toBeTruthy();
      }
      expect(noticeText('welcome', lang, 'Sara').title).toContain('Sara');
      for (const kind of ['activate', 'reset', 'change'] as const) expect(codeText(kind, lang, '123456').subject).toContain('123456');
    }
    const html = renderHtml({ ...noticeText('welcome', 'ar'), lang: 'ar' });
    expect(html).toContain('lang="ar"');
    expect(html).toContain('بلارج');
    expect(html).toContain('cid:logo');
  });

  it('invite dans la langue choisie, avec les étapes pour un administrateur', async () => {
    const service = new MailService();
    const send = vi.spyOn(service, 'send').mockResolvedValue();
    for (const lang of ['fr', 'ar', 'en'] as const) {
      await service.sendInvitation('a@b.ma', true, lang);
      const team = send.mock.lastCall![1];
      expect(team).toMatchObject({ lang, scene: 'team', button: { path: '/inscription' } });
      expect(team.steps).toHaveLength(3);
      expect(renderHtml(team)).toContain(`lang="${lang}"`);
      expect(renderText(team)).toContain(`3. ${team.steps![2]}`);
      await service.sendInvitation('a@b.ma', false, lang);
      expect(send.mock.lastCall![1]).toMatchObject({ lang, scene: 'invitation' });
      expect(send.mock.lastCall![1].steps).toBeUndefined();
    }
  });

  it('souhaite la bienvenue avant de répondre, avec un deuxième essai, sans jamais bloquer l’inscription', async () => {
    vi.stubEnv('SMTP_USER', 'nous@exemple.ma');
    vi.stubEnv('SMTP_PASS', 'x');
    const service = new MailService();
    let arrived = false;
    const send = vi.spyOn(service, 'send').mockRejectedValueOnce(new Error('coupure')).mockImplementationOnce(async () => void (arrived = true));
    await service.notify('a@b.ma', 'welcome', 'ar', 'Sara');
    expect(arrived).toBe(true);
    expect(send).toHaveBeenLastCalledWith('a@b.ma', expect.objectContaining({ lang: 'ar', scene: 'welcome', title: expect.stringContaining('Sara') }));
    send.mockRejectedValue(new Error('panne'));
    await expect(service.notify('a@b.ma', 'welcome', 'fr')).resolves.toBeUndefined();
    vi.unstubAllEnvs();
  });

  it('échappe le HTML et garde le lien de désabonnement', () => {
    const mail = { subject: 's', lines: ['<script>x</script>'], unsubscribePath: '/desabonnement?u=1&t=2' };
    vi.stubEnv('FRONTEND_URL', 'https://exemple.ma');
    expect(renderHtml(mail)).not.toContain('<script>');
    expect(renderHtml(mail)).toContain('/desabonnement?u=1&amp;t=2');
    expect(renderText(mail)).toContain('/desabonnement?u=1&t=2');
    vi.unstubAllEnvs();
  });

  it('n’écrit jamais de lien localhost', () => {
    vi.stubEnv('FRONTEND_URL', 'http://localhost:4200');
    vi.stubEnv('SMTP_FROM', 'nous@exemple.ma');
    const mail = { ...noticeText('welcome', 'fr'), unsubscribePath: '/desabonnement?u=1&t=2' };
    for (const text of [renderHtml(mail), renderText(mail)]) {
      expect(text).not.toContain('localhost');
      expect(text).toContain('mailto:nous@exemple.ma');
    }
    vi.unstubAllEnvs();
  });
});

describe('sessionToken', () => {
  it('trouve le cookie parmi d’autres', () => {
    expect(sessionToken({ headers: { cookie: 'a=1; dc_session=jeton; b=2' } })).toBe('jeton');
    expect(sessionToken({ headers: {} })).toBeUndefined();
  });
});
