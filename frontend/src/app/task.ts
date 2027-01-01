import type { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import type { I18n } from './i18n';

// Une action lancée par un formulaire : bouton en attente, puis message de réussite ou d'erreur traduit.
export class Task {
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly message = signal('');

  constructor(private readonly i18n: I18n) {}

  say(text: string): void {
    this.done.set(true);
    this.message.set(text);
  }

  async run(action: () => Promise<unknown>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.done.set(false);
    this.message.set('');
    try {
      await action();
    } catch (error) {
      const { status, error: body } = error as HttpErrorResponse;
      // Un texte seul vient de nos règles ; une liste vient du contrôle des champs.
      const fallback = status === 429 ? 'tooManyTries' : status === 400 ? 'checkInfo' : 'serverDown';
      this.message.set(this.i18n.fromServer(body?.message === 'Trop de demandes.' ? undefined : body?.message, fallback));
    } finally {
      this.busy.set(false);
    }
  }
}
