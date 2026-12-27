import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { setTimeout } from 'node:timers/promises';
import nodemailer, { type Transporter } from 'nodemailer';
import { HEADER, INVITATION, SMALL, TEAM, WELCOME } from './mail-images.js';
import { background, siteUrl } from '../platform.js';
import { type CodeKind, codeText, INVITATIONS, LAYOUT, type MailLang, type Notice, noticeText } from './mail-texts.js';

export interface Mail {
  subject: string;
  // Un paragraphe par élément, en texte brut.
  lines: string[];
  // Liste à puces, puis paragraphes qui la suivent.
  list?: string[];
  // Étapes numérotées.
  steps?: string[];
  after?: string[];
  // Langue du pied de page ; le français par défaut.
  lang?: MailLang;
  title?: string;
  code?: string;
  // Illustration de Bellarj ; `picture` la remplace par une image choisie (newsletter).
  scene?: keyof typeof SCENES;
  picture?: { data: Buffer; type: string };
  // `url` : page externe ; sinon `path` sur notre site.
  button?: { label: string; path: string; url?: string };
  replyTo?: string;
  unsubscribePath?: string;
  // Personne sans compte : on lui propose d'en créer un et on dit pourquoi elle reçoit ce message.
  guest?: boolean;
}

// Tant que le site n'est pas en ligne, un lien « localhost » ne marche que sur ce PC et envoie le message en spam.
export const isOnline = () => siteUrl().startsWith('https://');
const sender = () => process.env.SMTP_FROM ?? process.env.SMTP_USER ?? '';
const shownButton = (mail: Mail) => (mail.button && (mail.button.url || isOnline()) ? mail.button : undefined);
const byMail = () => `mailto:${sender()}?subject=Desabonnement`;
const unsubscribeLink = (mail: Mail) => mail.unsubscribePath && (isOnline() ? siteUrl() + mail.unsubscribePath : byMail());

// L'espace avant « : ! ? ; » devient insécable, pour que le signe ne passe pas seul à la ligne.
const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/ (?=[:!?;»])/g, '&nbsp;');

const target = (button: NonNullable<Mail['button']>) => button.url || siteUrl() + button.path;

export function renderText(mail: Mail): string {
  const layout = LAYOUT[mail.lang ?? 'fr'];
  const button = shownButton(mail);
  return [
    ...(mail.code ? [mail.code] : []),
    ...mail.lines,
    ...(mail.list ? [mail.list.map((item) => `- ${item}`).join('\n')] : []),
    ...(mail.steps ? [mail.steps.map((step, i) => `${i + 1}. ${step}`).join('\n')] : []),
    ...(mail.after ?? []),
    ...(button ? [`${button.label} : ${target(button)}`] : []),
    ...(mail.guest && isOnline() ? [`${layout.join} : ${siteUrl()}/inscription`] : []),
    `--\n${layout.place}\n${layout.legal}`,
    ...(mail.guest ? [layout.guest] : []),
    ...(mail.unsubscribePath ? [`${mail.guest ? layout.refuse : layout.unsubscribe} : ${unsubscribeLink(mail)}`] : []),
  ].join('\n\n');
}

// L'illustration de chaque email. Sans précision, le petit portrait de Bellarj.
const SCENES = { welcome: WELCOME, invitation: INVITATION, team: TEAM, small: SMALL };

// Images jointes au message (« cid: ») : elles s'affichent sans être chargées depuis un site.
// Deux au plus, l'en-tête avec le logo et l'illustration : trop d'images pour peu de texte ressemble à du spam.
function pictures(mail: Mail) {
  const jpeg = (data: string) => ({ type: 'image/jpeg', data: Buffer.from(data, 'base64') });
  return [
    { cid: 'logo', filename: 'darijaconnect.jpg', ...jpeg(HEADER) },
    { cid: 'photo', filename: mail.picture?.type === 'image/png' ? 'photo.png' : 'photo.jpg', ...(mail.picture ?? jpeg(SCENES[mail.scene ?? 'small'])) },
  ];
}

// `preview` : images intégrées, pour l'aperçu dans la page d'administration.
export function renderHtml(mail: Mail, preview = false): string {
  const lang = mail.lang ?? 'fr';
  const layout = LAYOUT[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const p = (text: string) =>
    `<p dir="auto" style="margin:0 0 16px;line-height:1.7">${escape(text).replace(/\n/g, '<br>')}</p>`;
  const image = (cid: string, alt: string) =>
    `<img src="cid:${cid}" alt="${alt}" width="560" style="display:block;width:100%;height:auto;border:0;color:#ffffff;font-size:24px;font-weight:bold;text-align:center">`;
  // Un carreau numéroté par étape.
  const step = (text: string, i: number) =>
    `<tr><td width="38" valign="top" style="padding:0 0 12px"><div style="width:34px;height:34px;line-height:34px;text-align:center;background:${['#0d5c46', '#2a3eb1', '#a63d26'][i % 3]};color:#ffffff;font-weight:bold">${i + 1}</div></td><td valign="top" style="padding:4px 12px 12px;line-height:1.6">${escape(text)}</td></tr>`;
  const button = shownButton(mail);
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(mail.subject)}</title></head>
<body style="margin:0;background:#c3dbe5;font-family:Tahoma,Verdana,Arial,sans-serif;color:#18302a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#c3dbe5"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:566px;background:#ffffff;border:3px double #0d5c46">
<tr><td style="background:#0a3d30;font-size:0;line-height:0">${image('logo', 'DarijaConnect')}</td></tr>
<tr><td style="background:#0a3d30;font-size:0;line-height:0">${image('photo', '')}</td></tr>
<tr><td style="padding:28px 26px 22px;font-size:16px">
${mail.title ? `<h1 dir="auto" style="margin:0 0 16px;font-size:25px;line-height:1.35;color:#0d5c46">${escape(mail.title)}</h1>` : ''}
${mail.code ? `<p style="margin:0 0 20px;padding:18px 8px;text-align:center;background:#fbf3e2;border:4px double #c98a1b;font-size:32px;font-weight:bold;letter-spacing:8px;color:#0d5c46" dir="ltr">${escape(mail.code)}</p>` : ''}
${mail.lines.map(p).join('\n')}
${(mail.list ?? []).map((item) => `<p dir="auto" style="margin:0 0 8px;padding:11px 14px;background:#e8f1ed;border:1px solid #a9b8b1;line-height:1.6">${escape(item)}</p>`).join('\n')}
${mail.steps?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="margin:4px 0 4px;font-size:16px">${mail.steps.map(step).join('')}</table>` : ''}
${mail.after?.length ? `<div style="height:12px"></div>${mail.after.map(p).join('\n')}` : ''}
${button ? `<p style="margin:22px 0 10px;text-align:center"><a href="${escape(target(button))}" style="background:#0d5c46;color:#ffffff;padding:15px 30px;text-decoration:none;border:4px double #f2c46d;display:inline-block;font-weight:bold">${escape(button.label)}</a></p>` : ''}
${mail.guest && isOnline() ? `<p dir="${dir}" style="margin:0 0 6px;text-align:center"><a href="${siteUrl()}/inscription" style="color:#0d5c46;font-weight:bold">${escape(layout.join)}</a></p>` : ''}
${mail.scene ? `<p dir="${dir}" style="margin:22px 0 0;line-height:1.6;color:#4d5f58">${layout.sign}</p>` : ''}
</td></tr>
<tr><td align="center" style="padding:18px 24px;font-size:12px;line-height:1.7;color:#3f5049;background:#fbf3e2;border-top:3px double #c98a1b" dir="${dir}">${layout.place}<br>${layout.legal}${mail.guest ? `<br>${layout.guest}` : ''}
${mail.unsubscribePath ? `<br><a href="${escape(unsubscribeLink(mail)!)}" style="color:#3f5049">${mail.guest ? layout.refuse : layout.unsubscribe}</a>` : ''}</td></tr>
</table></td></tr></table></body></html>`;
  if (!preview) return html;
  return pictures(mail).reduce((all, { cid, type, data }) => all.replaceAll(`cid:${cid}`, `data:${type};base64,${data.toString('base64')}`), html);
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: Transporter;

  get configured(): boolean {
    return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
  }

  async send(to: string, mail: Mail): Promise<void> {
    const port = Number(process.env.SMTP_PORT ?? 465);
    this.transporter ??= nodemailer.createTransport({
      host: process.env.SMTP_HOST ?? 'smtp.gmail.com',
      port,
      secure: port === 465,
      // Google affiche le mot de passe d'application avec des espaces.
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS?.replace(/\s/g, '') },
      connectionTimeout: 10_000,
    });
    await this.transporter.sendMail({
      from: `DarijaConnect <${sender()}>`,
      to,
      replyTo: mail.replyTo,
      // Les messageries affichent leur propre bouton « Se désabonner ».
      ...(mail.unsubscribePath && {
        headers: isOnline()
          ? {
              'List-Unsubscribe': `<${siteUrl()}${mail.unsubscribePath.replace('/desabonnement', '/api/newsletter/unsubscribe')}>, <${byMail()}>`,
              'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            }
          : { 'List-Unsubscribe': `<${byMail()}>` },
      }),
      attachments: pictures(mail).map(({ cid, filename, type, data }) => ({
        cid,
        filename,
        contentType: type,
        content: data,
        contentDisposition: 'inline' as const,
      })),
      subject: mail.subject,
      text: renderText(mail),
      html: renderHtml(mail),
    });
  }

  async sendCode(email: string, code: string, kind: CodeKind, lang: MailLang): Promise<void> {
    if (!this.configured) {
      // En développement seulement : le code s'affiche dans le terminal du serveur.
      if (process.env.NODE_ENV === 'production') {
        throw new ServiceUnavailableException('L’envoi d’emails n’est pas encore configuré.');
      }
      this.logger.warn(`SMTP non configuré. Code (développement) : ${code}`);
      return;
    }
    try {
      await this.send(email, { ...codeText(kind, lang, code), code, lang });
    } catch (error) {
      this.logger.warn(`Envoi du code impossible : ${(error as Error).message}`);
      throw new ServiceUnavailableException('L’email n’a pas pu être envoyé. Réessayez plus tard.');
    }
  }

  async sendInvitation(email: string, admin: boolean, lang: MailLang): Promise<void> {
    try {
      await this.send(email, { ...INVITATIONS[admin ? 'team' : 'invitation'][lang], lang, scene: admin ? 'team' : 'invitation' });
    } catch (error) {
      this.logger.warn(`Invitation non envoyée : ${(error as Error).message}`);
      throw new ServiceUnavailableException('L’invitation n’est pas partie. Vérifiez l’adresse et réessayez.');
    }
  }

  // Emails d'information : un échec ne doit jamais bloquer la connexion. Deux essais, puis on renonce.
  // Attendre la promesse garantit l'envoi avant la fin de la requête, sans la retenir plus de 8 secondes.
  async notify(email: string, kind: Notice, lang: MailLang, name?: string): Promise<void> {
    if (!this.configured) return;
    const mail: Mail = { ...noticeText(kind, lang, name), lang, ...(kind === 'welcome' && { scene: 'welcome' }) };
    const work = this.send(email, mail)
      .catch(() => setTimeout(1_000).then(() => this.send(email, mail)))
      .catch((error: Error) => this.logger.warn(`Email ${kind} non envoyé : ${error.message}`));
    background(work);
    await Promise.race([work, setTimeout(8_000, undefined, { ref: false })]);
  }
}
