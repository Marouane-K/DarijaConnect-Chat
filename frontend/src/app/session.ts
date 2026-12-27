import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { I18n, type ServerLang, recall } from './i18n';

export interface User {
  email: string;
  admin: boolean;
  owner?: boolean; // seul à pouvoir nommer des administrateurs
  newsletter?: boolean;
  lang?: ServerLang; // langue des emails
  hasPassword?: boolean;
}

// Le jeton de session est dans un cookie que JavaScript ne peut pas lire.
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18n);

  readonly user = signal<User | null>(null);
  readonly googleClientId = signal<string | null>(null);
  ready = this.refresh();

  async refresh(): Promise<User | null> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ user: User | null; googleClientId: string | null }>('/api/auth/me'),
      );
      // Nouvel appareil : l'interface prend la langue du compte.
      if (res.user?.lang && !recall('langue')) this.i18n.use(res.user.lang);
      this.user.set(res.user);
      this.googleClientId.set(res.googleClientId);
    } catch {
      this.user.set(null);
    }
    return this.user();
  }

  requestCode(email: string, purpose: 'signup' | 'reset', lang: ServerLang, password?: string) {
    return firstValueFrom(this.http.post('/api/auth/code', { email, purpose, lang, password }));
  }

  login(email: string, password: string) {
    return this.enter('login', { email, password });
  }

  setPassword(body: { email: string; code: string; password: string; lang: ServerLang; name?: string; newsletter?: boolean }) {
    return this.enter('password', body);
  }

  google(credential: string, nonce: string, lang: ServerLang) {
    return this.enter('google', { credential, nonce, lang });
  }

  private async enter(path: string, body: object): Promise<{ created: boolean }> {
    const result = await firstValueFrom(this.http.post<{ created: boolean }>(`/api/auth/${path}`, body));
    await (this.ready = this.refresh());
    return result;
  }

  async changePassword(current: string, password: string) {
    await firstValueFrom(this.http.put('/api/auth/password', { current, password }));
  }

  async changeLang(lang: ServerLang) {
    await firstValueFrom(this.http.put('/api/auth/lang', { lang }));
    return (this.ready = this.refresh());
  }

  async logout() {
    await firstValueFrom(this.http.post('/api/auth/logout', {}));
    return (this.ready = this.refresh());
  }

  async logoutEverywhere() {
    await firstValueFrom(this.http.post('/api/auth/logout-all', {}));
    return (this.ready = this.refresh());
  }

  async subscribe(subscribed: boolean) {
    await firstValueFrom(this.http.put('/api/newsletter', { subscribed }));
    return (this.ready = this.refresh());
  }

  requestNewEmail(email: string) {
    return firstValueFrom(this.http.post('/api/auth/email', { email }));
  }

  async confirmNewEmail(email: string, code: string) {
    await firstValueFrom(this.http.post('/api/auth/email/verify', { email, code }));
    return (this.ready = this.refresh());
  }

  async deleteAccount() {
    await firstValueFrom(this.http.delete('/api/auth/account'));
    return (this.ready = this.refresh());
  }
}
