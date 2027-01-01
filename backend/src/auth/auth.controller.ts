import { Body, Controller, Delete, Get, HttpCode, Post, Put, Req, Res, UseGuards } from '@nestjs/common';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import type { CookieOptions, Request, Response } from 'express';
import { Limit } from '../limit.js';
import { clientAddress } from '../platform.js';
import { AuthService, type Login, SESSION_DAYS } from './auth.service.js';
import { MAIL_LANGS, type MailLang } from './mail-texts.js';
import { COOKIE, DEVICE_COOKIE, readCookie, sessionToken, UserGuard, type UserRequest } from './session.js';

class EmailDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

class CodeDto extends EmailDto {
  @Matches(/^\d{6}$/)
  code!: string;
}

class LangDto {
  @IsIn(MAIL_LANGS)
  lang!: MailLang;
}

class AskCodeDto extends EmailDto {
  @IsIn(['signup', 'reset'])
  purpose!: 'signup' | 'reset';

  // À l'inscription : vérifié tout de suite, jamais gardé avant le code.
  @IsOptional()
  @IsString()
  @Length(8, 128)
  password?: string;

  @IsIn(MAIL_LANGS)
  lang!: MailLang;
}

class LoginDto extends EmailDto {
  @IsString()
  @MaxLength(128)
  password!: string;
}

class SetPasswordDto extends CodeDto {
  @IsString()
  @Length(8, 128)
  password!: string;

  @IsIn(MAIL_LANGS)
  lang!: MailLang;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsBoolean()
  newsletter?: boolean;
}

class ChangePasswordDto {
  @IsString()
  @MaxLength(128)
  current!: string;

  @IsString()
  @Length(8, 128)
  password!: string;
}

class GoogleDto extends LangDto {
  @IsString()
  @MaxLength(4096)
  credential!: string;

  // Valeur que le navigateur avait donnée à Google pour cette demande.
  @IsString()
  @Length(16, 100)
  nonce!: string;
}

// Cookie illisible par JavaScript et non envoyé par les autres sites.
const cookie = (): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
});

const STRICT = 6;

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('me')
  async me(@Req() request: Request) {
    const user = await this.auth.userFor(sessionToken(request));
    return {
      user: user ? {
            email: user.email,
            admin: user.admin,
            owner: user.owner,
            newsletter: user.newsletter,
            lang: user.lang,
            hasPassword: user.hasPassword,
          } : null,
      googleClientId: process.env.GOOGLE_CLIENT_ID || null,
    };
  }

  @Post('code')
  @HttpCode(204)
  @Limit(STRICT)
  async code(@Body() body: AskCodeDto, @Req() request: Request) {
    if (body.password) this.auth.refuseWeak(body.password, body.email);
    await this.auth.requestCode(body.email, body.purpose, body.lang, clientAddress(request));
  }

  // Inscription terminée ou mot de passe remplacé, puis connexion.
  @Post('password')
  @HttpCode(200)
  @Limit(STRICT)
  async setPassword(@Body() body: SetPasswordDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.open(response, await this.auth.setPassword(body, readCookie(request, DEVICE_COOKIE)));
  }

  @Post('login')
  @HttpCode(200)
  @Limit(STRICT)
  async login(@Body() body: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.open(response, await this.auth.loginWithPassword(body.email, body.password, readCookie(request, DEVICE_COOKIE)));
  }

  @Post('google')
  @HttpCode(200)
  @Limit(STRICT)
  async google(@Body() body: GoogleDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.open(response, await this.auth.loginWithGoogle(body.credential, body.nonce, body.lang, readCookie(request, DEVICE_COOKIE)));
  }

  @Put('password')
  @HttpCode(204)
  @UseGuards(UserGuard)
  @Limit(STRICT)
  async changePassword(@Body() body: ChangePasswordDto, @Req() request: UserRequest) {
    await this.auth.changePassword(request.user, body.current, body.password, sessionToken(request));
  }

  @Put('lang')
  @HttpCode(204)
  @UseGuards(UserGuard)
  async lang(@Body() body: LangDto, @Req() request: UserRequest) {
    await this.auth.changeLang(request.user, body.lang);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(sessionToken(request));
    response.clearCookie(COOKIE, cookie());
  }

  @Post('logout-all')
  @HttpCode(204)
  @UseGuards(UserGuard)
  async logoutAll(@Req() request: UserRequest, @Res({ passthrough: true }) response: Response) {
    await this.auth.logoutEverywhere(request.user);
    response.clearCookie(COOKIE, cookie());
  }

  @Post('email')
  @HttpCode(204)
  @UseGuards(UserGuard)
  @Limit(STRICT)
  async newEmail(@Body() body: EmailDto, @Req() request: UserRequest) {
    await this.auth.requestCode(body.email, 'change', request.user.lang, clientAddress(request));
  }

  @Post('email/verify')
  @HttpCode(204)
  @UseGuards(UserGuard)
  @Limit(STRICT)
  async changeEmail(@Body() body: CodeDto, @Req() request: UserRequest) {
    await this.auth.changeEmail(request.user, body.email, body.code);
  }

  @Delete('account')
  @HttpCode(204)
  @UseGuards(UserGuard)
  async remove(@Req() request: UserRequest, @Res({ passthrough: true }) response: Response) {
    await this.auth.deleteAccount(request.user);
    response.clearCookie(DEVICE_COOKIE, cookie());
    response.clearCookie(COOKIE, cookie());
  }

  private open(response: Response, { token, device, created }: Login) {
    response.cookie(COOKIE, token, { ...cookie(), maxAge: SESSION_DAYS * 86_400_000 });
    response.cookie(DEVICE_COOKIE, device, { ...cookie(), maxAge: 365 * 86_400_000 });
    return { created };
  }
}
