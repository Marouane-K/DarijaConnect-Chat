import { Component, type OnDestroy, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Conversation, type Saved } from './conversation';
import { Guide } from './guide';
import { I18n } from './i18n';
import { Session } from './session';
import { TalkBar } from './talk-bar';
import { type Model, Models, Thread } from './thread';
import { Brand, drawing, Icon, Prefs } from './ui';
import { type Script, VoiceService } from './voice.service';

const LEVELS = [
  { id: 'faible', label: 'useLow' },
  { id: 'moyen', label: 'useMedium' },
  { id: 'eleve', label: 'useHigh' },
] as const satisfies { id: Model['level']; label: string }[];

@Component({
  selector: 'app-chat',
  imports: [Brand, Icon, Prefs, RouterLink, TalkBar, Thread],
  templateUrl: './chat.html',
})
export class Chat implements OnDestroy {
  protected readonly models = inject(Models);
  protected readonly session = inject(Session);
  protected readonly voice = inject(VoiceService);
  protected readonly guide = inject(Guide);
  protected readonly conversation = inject(Conversation);
  protected readonly t = inject(I18n).t;
  protected readonly examples = [
    { image: drawing('cin'), text: 'شنو خاصني باش نصاوب البطاقة الوطنية أول مرة؟' },
    { image: drawing('transport'), text: 'chhal taman dyal carte navette casablanca rabat ?' },
    { image: drawing('permis_vehicule'), text: 'Comment renouveler mon permis de conduire ?' },
  ];
  protected readonly menu = signal(false);
  protected readonly tuning = signal(false); // réglages repliés sur téléphone
  protected readonly script = signal<Script>(inject(I18n).pick<Script>('arabic', 'arabic', 'english'));
  protected readonly groups = computed(() =>
    LEVELS.map((l) => ({ ...l, models: this.models.list().filter((m) => m.level === l.id) })).filter((g) => g.models.length),
  );

  constructor() {
    this.guide.open.set(false);
    const question = history.state?.question;
    if (typeof question === 'string' && question) {
      // Effacée tout de suite : recharger la page ne doit pas la renvoyer.
      history.replaceState({ ...history.state, question: undefined }, '');
      void this.send(question);
    }
  }

  ngOnDestroy(): void {
    this.guide.endTalk();
    this.voice.stop();
    this.voice.silence();
  }

  async send(input: HTMLTextAreaElement | string): Promise<void> {
    const field = typeof input === 'string' ? undefined : input;
    const text = typeof input === 'string' ? input : input.value;
    if (!text.trim() || this.conversation.loading()) return;
    this.voice.stop();
    // Le champ se vide dès l'envoi ; le texte revient si la requête échoue.
    if (field) field.value = '';
    const answer = await this.conversation.send(text);
    if (!answer && this.conversation.error() && field && !field.value) field.value = text;
  }

  // Le texte dicté s'écrit en direct dans le champ, après ce qui y était déjà.
  record(input: HTMLTextAreaElement): void {
    this.conversation.error.set('');
    const before = input.value.trim();
    this.voice.toggle(this.script(), {
      text: (text) => {
        input.value = [before, text].filter(Boolean).join(' ').slice(0, 1000);
        input.scrollTop = input.scrollHeight;
      },
      fail: (message) => this.conversation.error.set(message),
    });
  }

  open(conversation: Saved): void {
    this.menu.set(false);
    this.conversation.open(conversation);
  }

  newChat(): void {
    this.menu.set(false);
    this.guide.endTalk();
    this.conversation.start();
  }

  onEnter(event: Event, input: HTMLTextAreaElement): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    void this.send(input);
  }
}
