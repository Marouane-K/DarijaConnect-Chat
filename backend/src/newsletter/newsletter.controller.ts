import { BadRequestException, Body, Controller, Get, HttpCode, Logger, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBase64, IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUrl, IsUUID, Length, Matches, MaxLength, ValidateNested } from 'class-validator';
import { timingSafeEqual } from 'node:crypto';
import { Limit } from '../limit.js';
import { fingerprint } from '../auth/crypto.js';
import { isOnline, type Mail, MailService, renderHtml } from '../auth/mail.service.js';
import { MAIL_LANGS, type MailLang } from '../auth/mail-texts.js';
import { AdminGuard, UserGuard, type UserRequest } from '../auth/session.js';
import { Database } from '../rag/database.js';

// Gmail limite les envois par jour : on garde de la place pour les codes de connexion.
export const MAX_RECIPIENTS = 80;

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
}

class SendDto extends NewsletterDto {
  // « me » : test pour l'administrateur ; « all » : tous les abonnés ; sinon l'adresse d'un abonné.
  @Matches(/^(me|all|[^\s@]+@[^\s@]+)$/)
  @MaxLength(254)
  to!: string;
}

interface Reader {
  id: string;
  email: string;
  lang: MailLang;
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
    await this.db.query('UPDATE users SET newsletter = false WHERE id = $1', [u]);
  }

  @Get('admin/newsletter')
  @UseGuards(AdminGuard)
  async status() {
    const subscribers = await this.db.query('SELECT email, lang FROM users WHERE newsletter ORDER BY email');
    return { subscribers, max: MAX_RECIPIENTS, configured: this.mail.configured, online: isOnline() };
  }

  // Aperçu fidèle : le même HTML que l'email, avec les images intégrées.
  @Post('admin/newsletter/preview')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  preview(@Body() body: NewsletterDto) {
    return { html: renderHtml({ ...compose(body, body.lang), unsubscribePath: '/desabonnement' }, true) };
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
      const readers = await this.readers(body, request);
      // Toutes les versions utiles sont préparées avant le premier envoi : on n'écrit pas à la moitié des abonnés.
      const mails = new Map([...new Set(readers.map((r) => r.lang))].map((lang) => [lang, compose(body, lang)]));
      let sent = 0;
      // Un message par personne : aucune adresse n'est visible par les autres.
      for (const { id, email, lang } of readers) {
        const mail = mails.get(lang)!;
        try {
          await this.mail.send(email, {
            ...mail,
            subject: body.to === 'me' ? `[Test] ${mail.subject}` : mail.subject,
            unsubscribePath: unsubscribePath(id),
          });
          sent++;
        } catch (error) {
          this.logger.warn(`Nouvelle non envoyée : ${(error as Error).message}`);
        }
      }
      return { sent, failed: readers.length - sent };
    } finally {
      this.sending = false;
    }
  }

  private async readers(body: SendDto, { user }: UserRequest): Promise<Reader[]> {
    if (body.to === 'me') return [{ id: user.id, email: user.email, lang: body.lang }];
    if (body.to === 'all') {
      const all = await this.db.query<Reader>('SELECT id, email, lang FROM users WHERE newsletter ORDER BY created_at');
      if (all.length > MAX_RECIPIENTS) {
        throw new BadRequestException(`Plus de ${MAX_RECIPIENTS} abonnés : il faut un service d’envoi dédié.`);
      }
      return all;
    }
    // Même pour une seule personne, il faut son accord.
    const one = await this.db.query<Reader>('SELECT id, email, lang FROM users WHERE newsletter AND email = $1', [body.to.toLowerCase()]);
    if (!one.length) throw new BadRequestException('Cette personne n’est pas abonnée aux nouvelles.');
    return one;
  }
}
