import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Conversation } from './conversation';
import { I18n, LOCALES, type ServerLang } from './i18n';
import { PasswordField } from './password';
import { Session } from './session';
import { Sign, type SignMode } from './sign';
import { Task } from './task';
import { Footer, Icon, Topbar } from './ui';

interface Profile {
  name: string;
  phone: string;
  address: string;
  city: string;
}

@Component({
  selector: 'app-account',
  imports: [Footer, Icon, PasswordField, RouterLink, Sign, Topbar],
  template: `
    <app-topbar />
    <main class="page" [class.sign-page]="!session.user()">
      @if (session.user(); as user) {
        <header class="me">
          <span class="medal" aria-hidden="true">{{ (profile()?.name || user.email).charAt(0).toUpperCase() }}</span>
          <div>
            <h1>{{ profile()?.name || t('myAccount') }}</h1>
            <p>{{ user.email }}</p>
          </div>
          <div class="links">
            <a routerLink="/chat" class="btn">{{ t('openChat') }}</a>
            @if (user.admin) {
              <a routerLink="/admin" class="btn ghost">{{ t('administration') }}</a>
            }
            <button type="button" class="btn ghost" (click)="run(logout)">{{ t('logout') }}</button>
          </div>
        </header>

        @if (message()) {
          <p class="alert" [class.ok]="done()" role="status">{{ message() }}</p>
        }

        <div class="cards">
          <section class="card">
            <h2><app-icon name="user" /> {{ t('myInfo') }}</h2>
            @if (profile(); as p) {
              <form #form (submit)="$event.preventDefault(); saveProfile(form)">
                <label>{{ t('name') }} <input name="name" maxlength="80" autocomplete="name" dir="auto" [value]="p.name" /></label>
                <label>{{ t('phone') }} <input name="phone" type="tel" maxlength="20" autocomplete="tel" dir="ltr" placeholder="+212 6…" [value]="p.phone" /></label>
                <label>{{ t('address') }} <input name="address" maxlength="200" autocomplete="street-address" dir="auto" [value]="p.address" /></label>
                <label>{{ t('city') }} <input name="city" maxlength="80" autocomplete="address-level2" dir="auto" [value]="p.city" /></label>
                <p class="hint"><app-icon name="lock" /> {{ t('infoHint') }}</p>
                <button type="submit" class="btn" [disabled]="busy()">{{ t('save') }}</button>
              </form>
            } @else {
              <p>{{ t('infoMissing') }}</p>
            }
          </section>

          <div class="stack">
            <section class="card">
              <h2><app-icon name="mail" /> {{ t('emailAddress') }}</h2>
              @if (user.owner) {
                <p class="hint">{{ t('ownerEmail') }}</p>
              } @else if (!newEmail()) {
                <form (submit)="$event.preventDefault(); askNewEmail(next.value)">
                  <label>{{ t('newEmail') }} <input #next type="email" required maxlength="254" autocomplete="email" /></label>
                  <button type="submit" class="btn ghost" [disabled]="busy()">{{ t('getCode') }}</button>
                </form>
              } @else {
                <form (submit)="$event.preventDefault(); confirmEmail(confirmation.value)">
                  <label>{{ t('codeSent', newEmail()) }}
                    <input #confirmation class="code" dir="ltr" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" />
                  </label>
                  <button type="submit" class="btn" [disabled]="busy()">{{ t('changeEmail') }}</button>
                  <button type="button" class="btn ghost" (click)="newEmail.set('')">{{ t('cancel') }}</button>
                </form>
              }
              <label>{{ t('emailLang') }}
                <select [disabled]="busy()" (change)="changeLang($any($event.target).value)">
                  @for (l of locales; track l.id) { <option [value]="l.id" [selected]="l.id === user.lang">{{ l.label }}</option> }
                </select>
              </label>
              <label class="check">
                <input #news type="checkbox" [checked]="user.newsletter" [disabled]="busy()" (change)="subscribe(news)" />
                {{ t('wantNews') }}
              </label>
            </section>

            <section class="card">
              <h2><app-icon name="key" /> {{ t('password') }}</h2>
              @if (user.hasPassword) {
                <form #change (submit)="$event.preventDefault(); changePassword(change)">
                  <input type="hidden" autocomplete="username" [value]="user.email" />
                  <app-password name="current" [label]="t('currentPassword')" />
                  <app-password [label]="t('newPassword')" [fresh]="true" />
                  <button type="submit" class="btn" [disabled]="busy()">{{ t('changePassword') }}</button>
                </form>
              } @else if (!codeSent()) {
                <p>{{ t('googleOnly') }}</p>
                <button type="button" class="btn ghost" [disabled]="busy()" (click)="askPassword(user.email)">{{ t('createPassword') }}</button>
              } @else {
                <form #create (submit)="$event.preventDefault(); createPassword(user.email, create)">
                  <label>{{ t('codeSent', user.email) }}
                    <input name="code" class="code" dir="ltr" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" />
                  </label>
                  <app-password [label]="t('newPassword')" [fresh]="true" />
                  <button type="submit" class="btn" [disabled]="busy()">{{ t('savePassword') }}</button>
                </form>
              }
            </section>

            <section class="card">
              <h2><app-icon name="lock" /> {{ t('security') }}</h2>
              <button type="button" class="btn ghost" (click)="run(logoutEverywhere)">{{ t('logoutAll') }}</button>
              <button type="button" class="btn danger" (click)="run(clearHistory)">{{ t('clearHistory') }}</button>
              <button type="button" class="btn danger" (click)="run(deleteAccount)">{{ t('deleteAccount') }}</button>
            </section>
          </div>
        </div>
      } @else {
        <app-sign [start]="start" />
      }
    </main>
    <app-footer />
  `,
})
export class Account {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18n);
  private readonly conversation = inject(Conversation);
  protected readonly t = this.i18n.t;
  protected readonly session = inject(Session);
  protected readonly locales = LOCALES.filter((l) => l.id !== 'msa'); // langues des emails
  protected readonly start: SignMode = inject(ActivatedRoute, { optional: true })?.snapshot?.data['sign'] ?? 'signin';
  private readonly task = new Task(this.i18n);
  protected readonly busy = this.task.busy;
  protected readonly message = this.task.message;
  protected readonly done = this.task.done;
  protected readonly run = (action: () => Promise<unknown>) => this.task.run(action);
  protected readonly codeSent = signal(false);
  protected readonly profile = signal<Profile | null>(null);
  protected readonly newEmail = signal('');

  constructor() {
    const connected = computed(() => !!this.session.user());
    effect(() => {
      if (!connected()) return this.profile.set(null);
      this.http.get<Profile>('/api/profile').subscribe({ next: (p) => this.profile.set(p), error: () => undefined });
    });
  }

  askPassword = (email: string) =>
    this.run(async () => {
      await this.session.requestCode(email, 'reset', this.i18n.serverLang());
      this.codeSent.set(true);
    });

  createPassword = (email: string, form: HTMLFormElement) =>
    this.run(async () => {
      const data = new FormData(form);
      await this.session.setPassword({ email, code: String(data.get('code')).trim(), password: String(data.get('password')), lang: this.i18n.serverLang() });
      this.codeSent.set(false);
      this.task.say(this.t('passwordSaved'));
    });

  changePassword = (form: HTMLFormElement) =>
    this.run(async () => {
      const data = new FormData(form);
      await this.session.changePassword(String(data.get('current')), String(data.get('password')));
      form.reset();
      this.task.say(this.t('passwordSaved'));
    });

  changeLang = (lang: ServerLang) =>
    this.run(async () => {
      await this.session.changeLang(lang);
      this.task.say(this.t('saved'));
    });

  saveProfile = (form: HTMLFormElement) =>
    this.run(async () => {
      const profile = Object.fromEntries(new FormData(form)) as unknown as Profile;
      await firstValueFrom(this.http.put('/api/profile', profile));
      this.profile.set(profile);
      this.task.say(this.t('saved'));
    });

  askNewEmail = (email: string) =>
    this.run(async () => {
      await this.session.requestNewEmail(email.trim());
      this.newEmail.set(email.trim());
    });

  confirmEmail = (code: string) =>
    this.run(async () => {
      await this.session.confirmNewEmail(this.newEmail(), code.trim());
      this.newEmail.set('');
      this.task.say(this.t('emailChanged'));
    });

  logout = async () => void (await this.session.logout());

  logoutEverywhere = async () => {
    await this.session.logoutEverywhere();
    this.task.say(this.t('allOut'));
  };

  async subscribe(box: HTMLInputElement): Promise<void> {
    await this.run(async () => void (await this.session.subscribe(box.checked)));
    box.checked = !!this.session.user()?.newsletter;
  }

  clearHistory = async () => {
    if (!confirm(this.t('confirmClear'))) return;
    await firstValueFrom(this.http.delete('/api/conversations'));
    this.conversation.start();
    this.conversation.refresh();
    this.task.say(this.t('cleared'));
  };

  deleteAccount = async () => {
    if (confirm(this.t('confirmDelete'))) await this.session.deleteAccount();
  };
}
