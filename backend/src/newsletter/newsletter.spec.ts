import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { vi } from 'vitest';
import { type MailService, renderHtml, renderText } from '../auth/mail.service.js';
import type { UserRequest } from '../auth/session.js';
import type { Database } from '../rag/database.js';
import { compose, guestId, MAX_RECIPIENTS, NewsletterController, unsubscribeToken } from './newsletter.controller.js';

const admin = { user: { id: 'chef', email: 'chef@exemple.ma' } } as UserRequest;
const version = { subject: 'Nouveautés', text: 'Bonjour à tous.' };
const versions = { fr: version, ar: { ...version, subject: 'الجديد' } };
const body = { versions, lang: 'fr' as const, to: 'all' };

function setup(rows: object[] = []) {
  process.env.APP_SECRET = 'secret-de-test-assez-long-pour-les-cles';
  const query = vi.fn().mockResolvedValue(rows);
  const send = vi.fn().mockResolvedValue(undefined);
  const mail = { configured: true, send } as unknown as MailService;
  return { query, send, controller: new NewsletterController({ query } as unknown as Database, mail) };
}

describe('newsletter', () => {
  it('écrit à chaque abonné séparément et compte les échecs', async () => {
    const { controller, send } = setup([{ id: '1', email: 'a@b.ma', lang: 'fr' }, { id: '2', email: 'c@d.ma', lang: 'ar' }]);
    send.mockRejectedValueOnce(new Error('refusé'));
    await expect(controller.send(body, admin)).resolves.toEqual({ sent: 1, failed: 1, skipped: [] });
    expect(send.mock.calls.map(([to]) => to)).toEqual(['a@b.ma', 'c@d.ma']);
    expect(send.mock.calls.map(([, mail]) => mail.subject)).toEqual(['Nouveautés', 'الجديد']);
    expect(send.mock.calls[1][1].unsubscribePath).toContain(unsubscribeToken('2'));
  });

  it('envoie le test à l’administrateur seulement', async () => {
    const { controller, send, query } = setup();
    await controller.send({ ...body, to: 'me', lang: 'ar' }, admin);
    expect(send.mock.calls.map(([to]) => to)).toEqual(['chef@exemple.ma']);
    expect(send.mock.calls[0][1].subject).toBe('[Test] الجديد');
    expect(query).not.toHaveBeenCalled();
  });

  it('n’écrit à personne s’il manque une langue', async () => {
    const { controller, send } = setup([{ id: '1', email: 'a@b.ma', lang: 'fr' }, { id: '2', email: 'c@d.ma', lang: 'en' }]);
    await expect(controller.send(body, admin)).rejects.toThrow('anglais');
    expect(send).not.toHaveBeenCalled();
  });

  it('écrit à une seule personne, si elle est abonnée', async () => {
    const { controller, send, query } = setup([{ id: '2', email: 'c@d.ma', lang: 'ar' }]);
    await expect(controller.send({ ...body, to: 'C@d.ma' }, admin)).resolves.toEqual({ sent: 1, failed: 0, skipped: [] });
    expect(query.mock.calls[0][1]).toEqual(['c@d.ma']);
    query.mockResolvedValue([]);
    await expect(controller.send({ ...body, to: 'x@y.ma' }, admin)).rejects.toThrow('pas abonnée');
    expect(send).toHaveBeenCalledOnce();
  });

  it('refuse trop de destinataires', async () => {
    const { controller, send } = setup(Array.from({ length: MAX_RECIPIENTS + 1 }, (_, i) => ({ id: `${i}`, email: 'a@b.ma', lang: 'fr' })));
    await expect(controller.send(body, admin)).rejects.toThrow(BadRequestException);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuse un lien de désabonnement falsifié', async () => {
    const { controller, query } = setup();
    await expect(controller.unsubscribe({ u: '2', t: unsubscribeToken('1') })).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
    await controller.unsubscribe({ u: '1', t: unsubscribeToken('1') });
    expect(query.mock.calls.map(([, params]) => params)).toEqual([['1'], ['1']]);
  });

  it('invite des personnes sans compte, sauf celles qui ont refusé', async () => {
    const { controller, send, query } = setup();
    query.mockResolvedValueOnce([
      { id: '7', email: 'abonnee@b.ma', lang: 'ar', newsletter: true },
      { id: '8', email: 'compte@b.ma', lang: 'fr', newsletter: false },
    ]);
    query.mockResolvedValueOnce([{ id: guestId('refus@b.ma') }]);
    const emails = ['Ami@b.ma', 'ami@b.ma', 'abonnee@b.ma', 'compte@b.ma', 'refus@b.ma'];
    await expect(controller.send({ ...body, to: 'guests', emails }, admin)).resolves.toEqual({
      sent: 2,
      failed: 0,
      skipped: ['compte@b.ma', 'refus@b.ma'],
    });
    const [ami, abonnee] = send.mock.calls;
    expect([ami[0], ami[1].guest, ami[1].subject]).toEqual(['ami@b.ma', true, 'Nouveautés']);
    expect(ami[1].unsubscribePath).toContain(unsubscribeToken(guestId('ami@b.ma')));
    expect([abonnee[0], abonnee[1].guest, abonnee[1].subject]).toEqual(['abonnee@b.ma', undefined, 'الجديد']);
  });

  it('retient le refus d’une adresse sans la garder', async () => {
    const { controller, query } = setup();
    const id = guestId(' Ami@b.ma ');
    expect(isUUID(id)).toBe(true);
    expect(id).toBe(guestId('ami@b.ma'));
    await controller.unsubscribe({ u: id, t: unsubscribeToken(id) });
    expect(query.mock.calls[1]).toEqual([expect.stringContaining('mail_refusals'), [id]]);
    // Un abonné qui se désabonne : le refus suit son adresse, même sans compte.
    query.mockResolvedValueOnce([{ email: 'ami@b.ma' }]);
    await controller.unsubscribe({ u: '1', t: unsubscribeToken('1') });
    expect(query.mock.lastCall?.[1]).toEqual([id]);
  });

  it('dit à une personne sans compte pourquoi elle reçoit le message', () => {
    process.env.FRONTEND_URL = 'https://exemple.ma';
    const mail = { ...compose(body, 'fr'), guest: true, unsubscribePath: '/desabonnement?u=1' };
    for (const page of [renderHtml(mail), renderText(mail)]) {
      expect(page).toContain('https://exemple.ma/inscription');
      expect(page).toContain('n’est pas gardée');
      expect(page).toContain('Ne plus recevoir');
    }
    expect(renderHtml({ ...mail, guest: false })).not.toContain('/inscription');
    delete process.env.FRONTEND_URL;
  });

  it('accepte une image PNG ou JPEG seulement', () => {
    const withImage = (image: Buffer) => compose({ versions: { fr: { ...version, image: image.toString('base64') } } }, 'fr');
    expect(withImage(Buffer.from([0x89, 0x50, 0x4e, 0x47])).picture?.type).toBe('image/png');
    expect(() => withImage(Buffer.from('<svg/>'))).toThrow(BadRequestException);
  });
});
