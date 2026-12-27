import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { BAND, LOGO, WELCOME } from './mail-images.js';
import { background, siteUrl } from '../platform.js';
import { type CodeKind, codeText, LAYOUT, type MailLang, type Notice, noticeText } from './mail-texts.js';

export interface Mail {
  subject: string;
  // Un paragraphe par élément, en texte brut.
  lines: string[];
  // Liste à puces, puis paragraphes qui la suivent.
  list?: string[];
  after?: string[];
  // Langue du pied de page ; le français par défaut.
  lang?: MailLang;
  title?: string;
  code?: string;
  picture?: { data: Buffer; type: string };
  // `url` : page externe ; sinon `path` sur notre site.
  button?: { label: string; path: string; url?: string };
  replyTo?: string;
  unsubscribePath?: string;
}

// Tant que le site n'est pas en ligne, un lien « localhost » ne marche que sur ce PC et envoie le message en spam.
export const isOnline = () => siteUrl().startsWith('https://');
const sender = () => process.env.SMTP_FROM ?? process.env.SMTP_USER ?? '';
const shownButton = (mail: Mail) => (mail.button && (mail.button.url || isOnline()) ? mail.button : undefined);
const byMail = () => `mailto:${sender()}?subject=Desabonnement`;
const unsubscribeLink = (mail: Mail) => mail.unsubscribePath && (isOnline() ? siteUrl() + mail.unsubscribePath : byMail());

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const target = (button: NonNullable<Mail['button']>) => button.url || siteUrl() + button.path;

export function renderText(mail: Mail): string {
  const layout = LAYOUT[mail.lang ?? 'fr'];
  const button = shownButton(mail);
  return [
    ...(mail.code ? [mail.code] : []),
    ...mail.lines,
    ...(mail.list ? [mail.list.map((item) => `- ${item}`).join('\n')] : []),
    ...(mail.after ?? []),
    ...(button ? [`${button.label} : ${target(button)}`] : []),
    `--\n${layout.place}\n${layout.legal}`,
    ...(mail.unsubscribePath ? [`${layout.unsubscribe} : ${unsubscribeLink(mail)}`] : []),
  ].join('\n\n');
}

// Images jointes au message (« cid: ») : elles s'affichent sans être chargées depuis un site.
// Les messages courts (codes, alertes) n'ont que le logo : trop d'images pour peu de texte ressemble à du spam.
function pictures(mail: Mail) {
  return [
    { cid: 'logo', filename: 'logo.png', type: 'image/png', data: Buffer.from(LOGO, 'base64') },
    ...(mail.picture
      ? [
          { cid: 'zellige', filename: 'zellige.png', type: 'image/png', data: Buffer.from(BAND, 'base64') },
          { cid: 'photo', filename: mail.picture.type === 'image/png' ? 'photo.png' : 'photo.jpg', ...mail.picture },
        ]
      : []),
  ];
}

// `preview` : images intégrées, pour l'aperçu dans la page d'administration.
export function renderHtml(mail: Mail, preview = false): string {
  const lang = mail.lang ?? 'fr';
  const layout = LAYOUT[lang];
  const p = (text: string) =>
    `<p dir="auto" style="margin:0 0 16px;line-height:1.7">${escape(text).replace(/\n/g, '<br>')}</p>`;
  const button = shownButton(mail);
  const band = !mail.picture ? '<tr><td style="height:6px;background:#e0a030;font-size:0;line-height:0">&nbsp;</td></tr>' : '<tr><td style="font-size:0;line-height:0"><img src="cid:zellige" alt="" width="560" style="display:block;width:100%;height:auto;border:0"></td></tr>';
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(mail.subject)}</title></head>
<body style="margin:0;background:#e8f1ed;font-family:Tahoma,Arial,sans-serif;color:#18302a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8f1ed"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff">
${band}
<tr><td align="center" style="background:#0a3d30;padding:22px 24px 20px"><img src="cid:logo" alt="DarijaConnect" width="84" height="84" style="display:block;border:0;margin:0 auto 8px"><span style="color:#ffffff;font-family:Georgia,serif;font-size:22px;font-weight:bold">DarijaConnect</span></td></tr>
${mail.picture ? '<tr><td style="font-size:0;line-height:0"><img src="cid:photo" alt="" width="560" style="display:block;width:100%;height:auto;border:0"></td></tr>' : ''}
<tr><td style="padding:28px 28px 20px;font-size:16px">
${mail.title ? `<h1 dir="auto" style="margin:0 0 16px;font-family:Georgia,serif;font-size:26px;line-height:1.3;color:#0d5c46">${escape(mail.title)}</h1>` : ''}
${mail.code ? `<p style="margin:0 0 20px;padding:16px;text-align:center;background:#fbf3e2;border:2px solid #e0a030;font-size:32px;font-weight:bold;letter-spacing:8px;color:#0d5c46">${escape(mail.code)}</p>` : ''}
${mail.lines.map(p).join('\n')}
${(mail.list ?? []).map((item) => `<p dir="auto" style="margin:0 0 8px;padding:10px 14px;background:#e8f1ed;border-radius:10px;line-height:1.6">${escape(item)}</p>`).join('\n')}
${mail.after?.length ? `<div style="height:12px"></div>${mail.after.map(p).join('\n')}` : ''}
${button ? `<p style="margin:24px 0 8px;text-align:center"><a href="${escape(target(button))}" style="background:#0d5c46;color:#ffffff;padding:14px 26px;text-decoration:none;border-radius:6px;border-bottom:3px solid #e0a030;display:inline-block;font-weight:bold">${escape(button.label)}</a></p>` : ''}
</td></tr>
<tr><td align="center" style="padding:18px 24px;font-size:12px;line-height:1.6;color:#4d5f58;background:#fbfaf7" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">${layout.place}<br>${layout.legal}
${mail.unsubscribePath ? `<br><a href="${escape(unsubscribeLink(mail)!)}" style="color:#4d5f58">${layout.unsubscribe}</a>` : ''}</td></tr>
${band}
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

  async sendInvitation(email: string, admin: boolean): Promise<void> {
    try {
      await this.send(email, {
        subject: 'Vous êtes invité sur DarijaConnect',
        title: 'مرحبا بيك فDarijaConnect',
        lines: [
          'Vous recevez cette invitation de l’équipe DarijaConnect, l’assistant qui répond en darija, en arabe et en français sur les démarches publiques au Maroc.',
          admin
            ? 'Vous pouvez aussi nous aider à ajouter des sources officielles : votre adresse a l’accès à la page Administration.'
            : 'Créer un compte est facultatif : il sert à retrouver vos discussions.',
          'Inscrivez-vous avec cette adresse email, ou avec Google si c’est une adresse Google.',
          'Si vous n’êtes pas concerné, ignorez ce message : aucun compte n’a été créé.',
        ],
        button: { label: 'Créer mon compte', path: '/inscription' },
      });
    } catch (error) {
      this.logger.warn(`Invitation non envoyée : ${(error as Error).message}`);
      throw new ServiceUnavailableException('L’invitation n’est pas partie. Vérifiez l’adresse et réessayez.');
    }
  }

  // Emails d'information : un échec ne doit jamais bloquer la connexion.
  notify(email: string, kind: Notice, lang: MailLang, name?: string): void {
    if (!this.configured) return;
    const picture = kind === 'welcome' ? { data: Buffer.from(WELCOME, 'base64'), type: 'image/jpeg' } : undefined;
    background(
      this.send(email, { ...noticeText(kind, lang, name), lang, picture }).catch((error: Error) =>
        this.logger.warn(`Email ${kind} non envoyé : ${error.message}`),
      ),
    );
  }
}
