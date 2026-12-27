import { BadRequestException, Body, Controller, Get, HttpCode, Logger, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBase64, IsBoolean, IsEmail, IsIn, IsObject, IsOptional, IsString, IsUrl, IsUUID, Length, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { timingSafeEqual } from 'node:crypto';
import { Limit } from '../limit.js';
import { normalizeEmail } from '../auth/auth.service.js';
import { fingerprint } from '../auth/crypto.js';
import { isOnline, type Mail, MailService, renderHtml } from '../auth/mail.service.js';
import { MAIL_LANGS, type MailLang } from '../auth/mail-texts.js';
import { AdminGuard, UserGuard, type UserRequest } from '../auth/session.js';
import { Database } from '../rag/database.js';

// Gmail limite les envois par jour : on garde de la place pour les codes de connexion.
export const MAX_RECIPIENTS = 80;
// Des inconnus signalent plus vite un message comme spam : peu d'adresses à la fois.
export const MAX_GUESTS = 20;

class SubscriptionDto {
  @IsBoolean()
  subscribed!: boolean;
}

class UnsubscribeDto {
  @IsUUID()
  u!: string;

  @Matches(/^[0-9a-f]{64}$/)
  t!: string;
}

class VersionDto {
  @IsString()
  @Length(3, 120)
  @Matches(/^[^\r\n]+$/)
  subject!: string;

  @IsString()
  @Length(10, 5000)
  text!: string;

  // Image d'illustration (PNG ou JPEG), jointe au message : elle s'affiche sans site d'images externe.
  @IsOptional()
  @IsBase64()
  @MaxLength(2_800_000)
  image?: string;

  @IsOptional()
  @IsString()
  @Length(2, 40)
  buttonLabel?: string;
}

class VersionsDto implements Partial<Record<MailLang, VersionDto>> {
  @IsOptional()
  @ValidateNested()
  @Type(() => VersionDto)
  fr?: VersionDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => VersionDto)
  ar?: VersionDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => VersionDto)
  en?: VersionDto;
}

class NewsletterDto {
  @IsObject()
  @ValidateNested()
  @Type(() => VersionsDto)
  versions!: VersionsDto;

  // Langue de l'aperçu et du test ; sinon, chacun reçoit la version de son compte.
  @IsIn(MAIL_LANGS)
  lang!: MailLang;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  buttonUrl?: string;

  // Aperçu et test du message tel que le reçoit une personne sans compte.
  @IsOptional()
  @IsBoolean()
  guest?: boolean;
}

class SendDto extends NewsletterDto {
  // « me » : test pour l'administrateur ; « all » : tous les abonnés ; « guests » : les adresses de `emails` ; sinon l'adresse d'un abonné.
  @Matches(/^(me|all|guests|[^\s@]+@[^\s@]+)$/)
  @MaxLength(254)
  to!: string;

  @ValidateIf((body: SendDto) => body.to === 'guests')
  @IsArray()
  @ArrayNotEmpty({ message: 'Entrez au moins une adresse.' })
  @ArrayMaxSize(MAX_GUESTS, { message: `${MAX_GUESTS} adresses au maximum par envoi.` })
  @IsEmail({}, { each: true, message: 'Une adresse email n’est pas valide.' })
  emails?: string[];
}

interface Reader {
  id: string;
  email: string;
  lang: MailLang;
  guest?: boolean;
}

const LANG_NAMES: Record<MailLang, string> = { fr: 'français', ar: 'darija', en: 'anglais' };
const OPEN: Record<MailLang, string> = { fr: 'Ouvrir DarijaConnect', ar: 'حل DarijaConnect', en: 'Open DarijaConnect' };

export function compose(body: Pick<NewsletterDto, 'versions' | 'buttonUrl'>, lang: MailLang): Mail {
  const version = body.versions[lang];
  if (!version) throw new BadRequestException(`Il manque la version en ${LANG_NAMES[lang]}.`);
  const data = version.image ? Buffer.from(version.image, 'base64') : undefined;
  const type = data && (data.readUInt32BE(0) === 0x89504e47 ? 'image/png' : data.readUInt16BE(0) === 0xffd8 ? 'image/jpeg' : undefined);
  if (data && !type) throw new BadRequestException('Image non reconnue : choisissez un fichier PNG ou JPEG.');
  return {
    lang,
    subject: version.subject,
    title: version.subject,
    lines: version.text.trim().split(/\n{2,}/),
    picture: data && { data, type: type! },
    button: { label: version.buttonLabel || OPEN[lang], path: '/chat', url: body.buttonUrl },
  };
}

// Lien de désabonnement signé : il marche sans connexion et ne sert qu'à cela.
export const unsubscribeToken = (userId: string) => fingerprint(`desabonnement:${userId}`);
const unsubscribePath = (userId: string) => `/desabonnement?u=${userId}&t=${unsubscribeToken(userId)}`;

// Identifiant d'une personne sans compte, tiré de son adresse : on peut retenir son refus sans garder l'adresse.
export function guestId(email: string): string {
  const h = fingerprint(`invite:${normalizeEmail(email)}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

@Controller()
export class NewsletterController {
  private readonly logger = new Logger(NewsletterController.name);
  private sending = false;

  constructor(
    private readonly db: Database,
    private readonly mail: MailService,
  ) {}

  @Put('newsletter')
  @HttpCode(204)
  @UseGuards(UserGuard)
  async subscribe(@Body() body: SubscriptionDto, @Req() request: UserRequest) {
    await this.db.query('UPDATE users SET newsletter = $2 WHERE id = $1', [request.user.id, body.subscribed]);
  }

  @Post('newsletter/unsubscribe')
  @HttpCode(204)
  async unsubscribe(@Query() { u, t }: UnsubscribeDto) {
    if (!timingSafeEqual(Buffer.from(t), Buffer.from(unsubscribeToken(u)))) throw new BadRequestException('Lien invalide.');
    const [user] = await this.db.query<{ email: string }>('UPDATE users SET newsletter = false WHERE id = $1 RETURNING email', [u]);
    // Le refus reste valable pour cette adresse, même si le compte est supprimé ensuite.
    await this.db.query('INSERT INTO mail_refusals (id) VALUES ($1) ON CONFLICT DO NOTHING', [user ? guestId(user.email) : u]);
  }

  @Get('admin/newsletter')
  @UseGuards(AdminGuard)
  async status() {
    const subscribers = await this.db.query('SELECT email, lang FROM users WHERE newsletter ORDER BY email');
    return { subscribers, max: MAX_RECIPIENTS, maxGuests: MAX_GUESTS, configured: this.mail.configured, online: isOnline() };
  }

  // Aperçu fidèle : le même HTML que l'email, avec les images intégrées.
  @Post('admin/newsletter/preview')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  preview(@Body() body: NewsletterDto) {
    return { html: renderHtml({ ...compose(body, body.lang), guest: body.guest, unsubscribePath: '/desabonnement' }, true) };
  }

  @Post('admin/newsletter')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  @Limit(3)
  async send(@Body() body: SendDto, @Req() request: UserRequest) {
    if (!this.mail.configured) throw new BadRequestException('L’envoi d’emails n’est pas configuré (SMTP_USER et SMTP_PASS).');
    if (this.sending) throw new BadRequestException('Un envoi est déjà en cours.');
    this.sending = true;
    try {
      const { readers, skipped } = await this.readers(body, request);
      // Toutes les versions utiles sont préparées avant le premier envoi : on n'écrit pas à la moitié des abonnés.
      const mails = new Map([...new Set(readers.map((r) => r.lang))].map((lang) => [lang, compose(body, lang)]));
      let sent = 0;
      // Un message par personne : aucune adresse n'est visible par les autres.
      for (const { id, email, lang, guest } of readers) {
        const mail = mails.get(lang)!;
        try {
          await this.mail.send(email, {
            ...mail,
            subject: body.to === 'me' ? `[Test] ${mail.subject}` : mail.subject,
            unsubscribePath: unsubscribePath(id),
            guest,
          });
          sent++;
        } catch (error) {
          this.logger.warn(`Nouvelle non envoyée : ${(error as Error).message}`);
        }
      }
      return { sent, failed: readers.length - sent, skipped };
    } finally {
      this.sending = false;
    }
  }

  private async readers(body: SendDto, { user }: UserRequest): Promise<{ readers: Reader[]; skipped: string[] }> {
    if (body.to === 'me') return { readers: [{ id: user.id, email: user.email, lang: body.lang, guest: body.guest }], skipped: [] };
    if (body.to === 'guests') return this.guests(body);
    if (body.to === 'all') {
      const all = await this.db.query<Reader>('SELECT id, email, lang FROM users WHERE newsletter ORDER BY created_at');
      if (all.length > MAX_RECIPIENTS) {
        throw new BadRequestException(`Plus de ${MAX_RECIPIENTS} abonnés : il faut un service d’envoi dédié.`);
      }
      return { readers: all, skipped: [] };
    }
    const one = await this.db.query<Reader>('SELECT id, email, lang FROM users WHERE newsletter AND email = $1', [body.to.toLowerCase()]);
    if (!one.length) throw new BadRequestException('Cette personne n’est pas abonnée aux nouvelles.');
    return { readers: one, skipped: [] };
  }

  // Adresses saisies à la main. Un compte garde son propre choix, et un refus passé est respecté.
  private async guests({ emails = [], lang }: SendDto): Promise<{ readers: Reader[]; skipped: string[] }> {
    const wanted = [...new Set(emails.map(normalizeEmail))];
    const users = await this.db.query<Reader & { newsletter: boolean }>('SELECT id, email, lang, newsletter FROM users WHERE email = ANY($1)', [wanted]);
    const refusals = await this.db.query<{ id: string }>('SELECT id FROM mail_refusals WHERE id = ANY($1::uuid[])', [wanted.map(guestId)]);
    const accounts = new Map(users.map((u) => [u.email, u]));
    const refused = new Set(refusals.map((r) => r.id));
    const readers: Reader[] = [];
    const skipped: string[] = [];
    for (const email of wanted) {
      const account = accounts.get(email);
      const id = guestId(email);
      if (account?.newsletter) readers.push({ id: account.id, email, lang: account.lang });
      else if (account || refused.has(id)) skipped.push(email);
      else readers.push({ id, email, lang, guest: true });
    }
    return { readers, skipped };
  }
}
