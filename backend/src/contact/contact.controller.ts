import { Body, Controller, HttpCode, Logger, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { Limit } from '../limit.js';
import { clientAddress } from '../platform.js';
import { contactRules, takeQuota } from '../auth/mail-quota.js';
import { MailService } from '../auth/mail.service.js';
import { Database } from '../rag/database.js';

export class ContactDto {
  @IsString()
  @Length(2, 80)
  @Matches(/^[^\r\n]+$/)
  name!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(10, 3000)
  message!: string;

  // Champ invisible : seul un robot le remplit.
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}

// Le message part par email au propriétaire ; il n'est pas gardé dans la base.
@Controller('contact')
export class ContactController {
  private readonly logger = new Logger(ContactController.name);

  constructor(
    private readonly mail: MailService,
    private readonly db: Database,
  ) {}

  @Post()
  @HttpCode(204)
  @Limit(3)
  async send(@Body() body: ContactDto, @Req() request: Request) {
    if (body.website) return;
    const to = process.env.CONTACT_EMAIL || process.env.ADMIN_EMAILS?.split(',')[0].trim();
    if (!to || !this.mail.configured) throw new ServiceUnavailableException('Le formulaire n’est pas encore disponible. Écrivez-nous par email.');
    if (!(await takeQuota(this.db, contactRules(clientAddress(request))))) {
      throw new ServiceUnavailableException('Le message n’est pas parti. Réessayez plus tard.');
    }
    try {
      await this.mail.send(to, {
        subject: `Contact : ${body.name}`,
        replyTo: body.email,
        lines: [`Message de ${body.name} (${body.email}) :`, ...body.message.trim().split(/\n{2,}/), 'Répondez à cet email pour lui écrire.'],
      });
    } catch (error) {
      this.logger.warn(`Message de contact non envoyé : ${(error as Error).message}`);
      throw new ServiceUnavailableException('Le message n’est pas parti. Réessayez plus tard.');
    }
  }
}
