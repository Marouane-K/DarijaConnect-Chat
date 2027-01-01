import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { vi } from 'vitest';
import type { AuthService } from '../auth/auth.service.js';
import { encrypt } from '../auth/crypto.js';
import { type Mail, type MailService, renderHtml } from '../auth/mail.service.js';
import { ProfileController, readProfile } from '../auth/profile.controller.js';
import type { UserRequest } from '../auth/session.js';
import { ContactController } from '../contact/contact.controller.js';
import type { Database } from '../rag/database.js';
import type { TeamController } from './team.controller.js';
import { UsersController } from './users.controller.js';

beforeEach(() => {
  process.env.APP_SECRET = 'secret-de-test-assez-long-pour-les-cles';
  process.env.ADMIN_EMAILS = 'chef@exemple.ma';
});

function setup(rows: object[] = []) {
  const query = vi.fn().mockResolvedValue(rows);
  const deleteAccount = vi.fn();
  const add = vi.fn();
  const sendInvitation = vi.fn();
  const controller = new UsersController(
    { query } as unknown as Database,
    { deleteAccount } as unknown as AuthService,
    { configured: true, sendInvitation } as unknown as MailService,
    { add } as unknown as TeamController,
  );
  return { controller, query, deleteAccount, add, sendInvitation };
}

describe('utilisateurs', () => {
  it('montre le nom et le rôle, jamais le téléphone ni l’adresse', async () => {
    const profile = encrypt(JSON.stringify({ name: 'Sara', phone: '0600000000', address: 'Rue 1', city: 'Fès' }), 'profil:u1');
    const { controller, query } = setup();
    query
      .mockResolvedValueOnce([{ id: 'u1', email: 'a@b.ma', profile, admin: true }, { id: 'u2', email: 'chef@exemple.ma', profile: null, admin: false }])
      .mockResolvedValueOnce([{ total: 2 }])
      .mockResolvedValueOnce([{ email: 'binome@b.ma' }]);
    const list = await controller.list();
    expect(list.users.map((u) => [u.name, u.role])).toEqual([['Sara', 'admin'], ['', 'owner']]);
    expect(list.pending).toEqual(['binome@b.ma']);
    expect(JSON.stringify(list)).not.toMatch(/0600000000|Rue 1|Fès/);
  });

  it('ferme les sessions d’un compte bloqué', async () => {
    const { controller, query } = setup([{ id: 'u1', email: 'a@b.ma' }]);
    await controller.block('u1', { blocked: true });
    expect(query.mock.calls.at(-1)![0]).toContain('DELETE FROM sessions');
  });

  it('protège le compte du propriétaire', async () => {
    const { controller, deleteAccount } = setup([{ id: 'u2', email: 'chef@exemple.ma' }]);
    await expect(controller.remove('u2')).rejects.toThrow(BadRequestException);
    await expect(controller.block('u2', { blocked: true })).rejects.toThrow(BadRequestException);
    expect(deleteAccount).not.toHaveBeenCalled();
    await expect(setup().controller.remove('absent')).rejects.toThrow(NotFoundException);
  });

  it('donne l’accès administrateur seulement si l’invitation le demande', async () => {
    const { controller, add, sendInvitation } = setup();
    await controller.invite({ email: 'A@b.ma', admin: false, lang: 'fr' });
    expect(add).not.toHaveBeenCalled();
    await controller.invite({ email: 'A@b.ma', admin: true, lang: 'ar' });
    expect(add).toHaveBeenCalledWith({ email: 'a@b.ma' });
    expect(sendInvitation).toHaveBeenLastCalledWith('a@b.ma', true, 'ar');
  });
});

describe('profil', () => {
  it('est chiffré et lisible seulement pour son compte', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const profile = { name: ' Sara ', phone: '+212 600000000', address: '', city: 'Rabat' };
    await new ProfileController({ query } as unknown as Database).write(profile, { user: { id: 'u1' } } as UserRequest);
    const sealed = query.mock.calls[0][1][1] as string;
    expect(sealed).not.toContain('Sara');
    expect(readProfile(sealed, 'u1')).toEqual({ ...profile, name: 'Sara' });
    expect(readProfile(sealed, 'u2').name).toBe('');
  });
});

describe('contact', () => {
  const message = { name: 'Sara', email: 'sara@exemple.ma', message: 'Bonjour, une question.' };

  it('écrit au propriétaire avec l’adresse de réponse, et ignore un robot', async () => {
    const send = vi.fn();
    let allowed = true;
    const db = { query: async () => (allowed ? [{}] : []) } as unknown as Database;
    const contact = new ContactController({ configured: true, send } as unknown as MailService, db);
    const request = { headers: {}, ip: '203.0.113.7' } as unknown as Request;
    await contact.send({ ...message, website: 'http://spam' }, request);
    expect(send).not.toHaveBeenCalled();
    await contact.send(message, request);
    expect(send).toHaveBeenCalledWith('chef@exemple.ma', expect.objectContaining({ replyTo: 'sara@exemple.ma' }));
    // Trop de messages depuis cette connexion : rien ne part.
    allowed = false;
    await expect(contact.send(message, request)).rejects.toThrow('Réessayez plus tard');
    expect(send).toHaveBeenCalledOnce();
  });
});

describe('email illustré', () => {
  const mail: Mail = { subject: 's', title: '<b>', lines: ['x'], picture: { data: Buffer.from([1, 2, 3]), type: 'image/png' } };

  it('joint les images au message et les intègre dans l’aperçu', () => {
    expect(renderHtml(mail)).toContain('cid:photo');
    expect(renderHtml(mail)).toContain('&lt;b&gt;');
    expect(renderHtml(mail, true)).not.toContain('cid:');
    expect(renderHtml(mail, true)).toContain('data:image/png;base64,AQID');
  });
});
