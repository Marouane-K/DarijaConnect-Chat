import { Component, type OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Conversation } from './conversation';
import { googleAnswer, googleUrl } from './google';
import { I18n, LOCALES } from './i18n';
import { PasswordField } from './password';
import { Session } from './session';
import { Task } from './task';
import { Icon } from './ui';

export type SignMode = 'signin' | 'signup' | 'forgot';

const values = (form: HTMLFormElement) => Object.fromEntries(new FormData(form)) as Record<string, string>;

// Connexion, inscription et mot de passe oublié. Le code par email sert une seule fois,
// pour vérifier l'adresse ou remplacer un mot de passe oublié.
@Component({
  selector: 'app-sign',
  imports: [Icon, PasswordField, RouterLink],
  template: `
    <div class="sign-art" aria-hidden="true"><div class="door"><div class="door-inside"></div></div><div class="sign-perch" data-perch="page"></div></div>
    <section class="card sign-card">
      @if (sentTo()) {
        <h1>{{ t(mode() === 'signup' ? 'checkMailbox' : 'newPassword') }}</h1>
        <form #codeForm (submit)="$event.preventDefault(); confirm(codeForm)">
          <label>
            <span>{{ t(mode() === 'signup' ? 'code6' : 'codeIfAccount', sentTo()) }}</span>
            <input name="code" class="code" dir="ltr" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" />
          </label>
          @if (mode() === 'forgot') { <app-password [label]="t('newPassword')" [fresh]="true" /> }
          <button type="submit" class="btn" [disabled]="task.busy()">{{ t(mode() === 'signup' ? 'activate' : 'savePassword') }}</button>
        </form>
        <p class="tip"><app-icon name="mail" /> <span><strong>{{ t('spamTitle') }}</strong> {{ t('checkSpam') }}</span></p>
        <div class="links small">
          <button type="button" class="link" [disabled]="task.busy()" (click)="resend()">{{ t('resend') }}</button>
          <button type="button" class="link" (click)="sentTo.set('')">{{ t('otherEmail') }}</button>
        </div>
      } @else {
        @if (mode() === 'forgot') {
          <h1>{{ t('forgot') }}</h1>
          <p>{{ t('forgotText') }}</p>
        } @else {
          <div class="switch" role="group" [attr.aria-label]="t('myAccount')">
            <button type="button" [attr.aria-pressed]="mode() === 'signin'" (click)="go('signin')">{{ t('signIn') }}</button>
            <button type="button" [attr.aria-pressed]="mode() === 'signup'" (click)="go('signup')">{{ t('signUp') }}</button>
          </div>
          <h1>{{ t(mode() === 'signup' ? 'signUpTitle' : 'signInTitle') }}</h1>
          @if (mode() === 'signup') {
            <p>{{ t('signUpText') }}</p>
            <fieldset class="choice">
              <legend>{{ t('chooseLang') }}</legend>
              @for (l of locales; track l.id) {
                <label><input type="radio" name="lang" [value]="l.id" [checked]="l.id === i18n.locale()" (change)="i18n.use(l.id)" /> <span>{{ l.label }}</span></label>
              }
            </fieldset>
          }
          @if (session.googleClientId(); as clientId) {
            <button type="button" class="google" [disabled]="task.busy()" (click)="toGoogle(clientId)">
              <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              {{ t('withGoogle') }}
            </button>
            <p class="or"><span>{{ t('orEmail') }}</span></p>
          }
        }
        <form #form (submit)="$event.preventDefault(); submit(form)">
          @if (mode() === 'signup') {
            <label>{{ t('nameOptional') }} <input name="name" maxlength="80" autocomplete="name" dir="auto" /></label>
          }
          <label>{{ t('emailAddress') }} <input name="email" type="email" required maxlength="254" autocomplete="username" dir="ltr" /></label>
          @if (mode() !== 'forgot') { <app-password [label]="t('password')" [fresh]="mode() === 'signup'" /> }
          @if (mode() === 'signup') {
            <label class="check"><input name="newsletter" type="checkbox" /> <span>{{ t('alsoNews') }}</span></label>
          }
          <button type="submit" class="btn" [disabled]="task.busy()">{{ t(mode() === 'signin' ? 'signIn' : mode() === 'signup' ? 'signUp' : 'getCode') }}</button>
        </form>
        @if (mode() === 'signin') {
          <button type="button" class="link" (click)="go('forgot')">{{ t('forgotLink') }}</button>
          <p class="hint">{{ t('noPasswordYet') }}</p>
        }
        @if (mode() === 'forgot') {
          <button type="button" class="link" (click)="go('signin')">{{ t('backToSignIn') }}</button>
        }
      }
      @if (task.message()) {
        <p class="alert" [class.ok]="task.done()" role="alert">{{ task.message() }}</p>
      }
      <p class="hint"><app-icon name="lock" /> <a routerLink="/confidentialite">{{ t('whatWeKeep') }}</a></p>
    </section>
  `,
})
export class Sign implements OnInit {
  private readonly router = inject(Router);
  private readonly conversation = inject(Conversation);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly session = inject(Session);
  protected readonly locales = LOCALES;
  protected readonly task = new Task(this.i18n);
  readonly start = input<SignMode>('signin');
  protected readonly mode = signal<SignMode>('signin');
  protected readonly sentTo = signal('');
  // Gardé en mémoire le temps de recevoir le code, jamais dans le navigateur.
  private pending: Record<string, string> = {};

  ngOnInit(): void {
    this.mode.set(this.start());
    void this.fromGoogle();
  }

  protected go(mode: SignMode): void {
    this.mode.set(mode);
    this.task.message.set('');
  }

  submit = (form: HTMLFormElement) =>
    this.task.run(async () => {
      const fields = values(form);
      fields['email'] = fields['email'].trim();
      if (this.mode() === 'signin') return this.enter(await this.session.login(fields['email'], fields['password']));
      this.pending = fields;
      await this.ask();
      this.sentTo.set(fields['email']);
    });

  protected resend = () =>
    this.task.run(async () => {
      await this.ask();
      this.task.say(this.t('resent'));
    });

  private ask() {
    const signup = this.mode() === 'signup';
    return this.session.requestCode(this.pending['email'], signup ? 'signup' : 'reset', this.i18n.serverLang(), signup ? this.pending['password'] : undefined);
  }

  confirm = (form: HTMLFormElement) =>
    this.task.run(async () => {
      const { email, name, newsletter, password } = { ...this.pending, ...values(form) } as Record<string, string>;
      const result = await this.session.setPassword({
        email,
        password,
        code: values(form)['code'].trim(),
        lang: this.i18n.serverLang(),
        ...(name?.trim() && { name: name.trim() }),
        ...(newsletter && { newsletter: true }),
      });
      this.pending = {};
      return this.enter(result);
    });

  private async enter({ created }: { created: boolean }): Promise<void> {
    await this.router.navigateByUrl('/chat');
    if (created) this.conversation.notice.set(this.t('welcomeNotice'));
  }

  protected toGoogle(clientId: string): void {
    location.assign(googleUrl(clientId, this.i18n.serverLang()));
  }

  // Retour de la page de Google.
  private async fromGoogle(): Promise<void> {
    const answer = googleAnswer();
    if (answer) await this.task.run(async () => this.enter(await this.session.google(answer.credential, answer.nonce, this.i18n.serverLang())));
    else if (answer === null) this.task.message.set(this.t('googleFailed'));
  }
}
