import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, effect, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { I18n } from './i18n';
import { Session } from './session';
import { VoiceService } from './voice.service';

export type Kind = 'sourced' | 'answer' | 'orientation';

export interface Message {
  role: 'user' | 'assistant';
  text: string;
  kind?: Kind;
  sources?: { title: string; url: string; date?: string }[];
  model?: string;
  latin?: boolean;
}

export interface Answer {
  text: string;
  spoken: string;
}

interface ChatResponse {
  answer: string;
  spoken?: string;
  question: string;
  masked: boolean;
  kind: Kind;
  topic?: string;
  sources: Message['sources'];
  model?: string;
  conversationId?: string;
}

export interface Saved {
  id: string;
  title: string;
  updated: string;
}

// La discussion en cours. La mascotte et la page de chat partagent la même : on commence avec
// Bellarj sur l'accueil et on continue dans le chat, et l'historique du compte la garde.
@Injectable({ providedIn: 'root' })
export class Conversation {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly voice = inject(VoiceService);
  private request?: Subscription;
  private owner?: string;

  readonly messages = signal<Message[]>([]);
  readonly saved = signal<Saved[]>([]);
  readonly id = signal<string | undefined>(undefined);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly model = signal('');
  // Service dont parle la dernière réponse : Bellarj montre le document qui va avec.
  readonly topic = signal('');
  // Dernière réponse reçue ; `aloud` : elle est déjà lue par la conversation vocale.
  readonly latest = signal<{ text: string; aloud: boolean } | undefined>(undefined);

  constructor() {
    effect(() => {
      const email = this.session.user()?.email;
      if (email === this.owner) return;
      // Déconnexion ou changement de compte : la discussion ne reste pas à l'écran.
      if (this.owner) this.start();
      this.owner = email;
      this.refresh();
    });
  }

  send(message: string, aloud = false): Promise<Answer | undefined> {
    const text = message.trim().slice(0, 1000);
    if (!text || this.loading()) return Promise.resolve(undefined);
    const history = this.messages()
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 4000) }));
    this.messages.update((list) => [...list, { role: 'user', text }]);
    this.loading.set(true);
    this.error.set('');
    this.notice.set('');

    return new Promise((resolve) => {
      this.request = this.http
        .post<ChatResponse>('/api/chat', {
          message: text,
          history,
          lang: this.i18n.serverLang(),
          model: this.model() || undefined,
          voice: aloud || undefined,
          conversationId: this.id(),
        })
        .subscribe({
          next: (res) => {
            // La version masquée remplace le texte saisi, à l'écran comme dans l'historique.
            this.messages.update((list) => [
              ...list.slice(0, -1),
              { role: 'user', text: res.question },
              { role: 'assistant', text: res.answer, kind: res.kind, sources: res.sources, model: res.model },
            ]);
            if (res.masked) this.notice.set(this.i18n.t('masked'));
            this.loading.set(false);
            this.topic.set(res.topic ?? '');
            this.latest.set({ text: res.answer, aloud });
            if (res.conversationId) {
              this.id.set(res.conversationId);
              this.refresh();
            }
            resolve({ text: res.answer, spoken: res.spoken ?? res.answer });
          },
          error: (err: HttpErrorResponse) => {
            this.messages.update((list) => list.slice(0, -1));
            this.error.set(this.i18n.t(err.status === 429 ? 'tooMany' : 'noAnswer'));
            this.loading.set(false);
            resolve(undefined);
          },
        });
      // Question abandonnée (nouvelle discussion) : on libère celui qui attend.
      this.request.add(() => resolve(undefined));
    });
  }

  refresh(): void {
    if (!this.session.user()) return this.saved.set([]);
    this.http.get<Saved[]>('/api/conversations').subscribe({
      next: (list) => this.saved.set(list),
      error: () => this.saved.set([]),
    });
  }

  open(conversation: Saved): void {
    this.start();
    this.request = this.http.get<Message[]>(`/api/conversations/${conversation.id}`).subscribe({
      next: (messages) => {
        this.messages.set(messages);
        this.id.set(conversation.id);
      },
      error: () => this.error.set(this.i18n.t('cantOpen')),
    });
  }

  remove(conversation: Saved): void {
    if (!confirm(this.i18n.t('deleteChat', conversation.title))) return;
    this.http.delete(`/api/conversations/${conversation.id}`).subscribe({
      next: () => {
        if (this.id() === conversation.id) this.start();
        this.refresh();
      },
      error: () => this.error.set(this.i18n.t('cantDelete')),
    });
  }

  // Discussion vide.
  start(): void {
    this.request?.unsubscribe();
    this.voice.silence();
    this.messages.set([]);
    this.id.set(undefined);
    this.loading.set(false);
    this.error.set('');
    this.notice.set('');
    this.topic.set('');
    this.latest.set(undefined);
  }
}
