import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn } from 'class-validator';
import { Limit } from '../limit.js';
import { AuthService, isOwner, normalizeEmail, type User } from '../auth/auth.service.js';
import { MAIL_LANGS, type MailLang } from '../auth/mail-texts.js';
import { MailService } from '../auth/mail.service.js';
import { readProfile } from '../auth/profile.controller.js';
import { AdminGuard, OwnerGuard } from '../auth/session.js';
import { Database } from '../rag/database.js';
import { MemberDto, TeamController } from './team.controller.js';

class BlockDto {
  @IsBoolean()
  blocked!: boolean;
}

class InviteDto extends MemberDto {
  @IsBoolean()
  admin!: boolean;

  @IsIn(MAIL_LANGS)
  lang: MailLang = 'fr';
}

interface Row {
  id: string;
  email: string;
  profile: string | null;
  created: string;
  seen: string | null;
  online: boolean;
  admin: boolean;
  blocked: boolean;
}

// Tous les administrateurs voient la liste ; seul le propriétaire agit sur les comptes.
// Le téléphone, l'adresse et les discussions ne sortent jamais d'ici.
@Controller('admin/users')
export class UsersController {
  constructor(
    private readonly db: Database,
    private readonly auth: AuthService,
    private readonly mail: MailService,
    private readonly team: TeamController,
  ) {}

  @Get()
  @UseGuards(AdminGuard)
  async list() {
    const rows = await this.db.query<Row>(
      `SELECT u.id, u.email, u.profile, u.blocked, u.created_at AS created, u.last_seen AS seen,
              coalesce(u.last_seen > now() - interval '5 minutes', false)
                AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.expires_at > now()) AS online,
              EXISTS (SELECT 1 FROM admins a WHERE a.email = u.email) AS admin
         FROM users u ORDER BY u.last_seen DESC NULLS LAST, u.created_at DESC LIMIT 500`,
    );
    const [{ total }] = await this.db.query<{ total: number }>('SELECT count(*)::int AS total FROM users');
    // Administrateurs nommés qui ne se sont pas encore connectés.
    const pending = await this.db.query<{ email: string }>(
      'SELECT email FROM admins a WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.email = a.email) ORDER BY added_at',
    );
    return {
      total,
      pending: pending.map((p) => p.email),
      users: rows.map(({ profile, admin, ...user }) => ({
        ...user,
        name: readProfile(profile, user.id).name,
        role: isOwner(user.email) ? 'owner' : admin ? 'admin' : 'user',
      })),
    };
  }

  @Post('invite')
  @HttpCode(204)
  @UseGuards(OwnerGuard)
  @Limit(5)
  async invite(@Body() body: InviteDto) {
    const email = normalizeEmail(body.email);
    if (!this.mail.configured) throw new BadRequestException('L’envoi d’emails n’est pas configuré (SMTP_USER et SMTP_PASS).');
    if (body.admin) await this.team.add({ email });
    await this.mail.sendInvitation(email, body.admin, body.lang);
  }

  @Put(':id/blocked')
  @HttpCode(204)
  @UseGuards(OwnerGuard)
  async block(@Param('id', ParseUUIDPipe) id: string, @Body() { blocked }: BlockDto) {
    await this.target(id);
    await this.db.query('UPDATE users SET blocked = $2 WHERE id = $1', [id, blocked]);
    if (blocked) await this.db.query('DELETE FROM sessions WHERE user_id = $1', [id]);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(OwnerGuard)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.auth.deleteAccount(await this.target(id), 'removed');
  }

  private async target(id: string): Promise<Pick<User, 'id' | 'email' | 'lang'>> {
    const [user] = await this.db.query<Pick<User, 'id' | 'email' | 'lang'>>('SELECT id, email, lang FROM users WHERE id = $1', [id]);
    if (!user) throw new NotFoundException('Compte introuvable.');
    if (isOwner(user.email)) throw new BadRequestException('Le compte du propriétaire ne peut pas être modifié ici.');
    return user;
  }
}
