import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Chat } from './chat';
import { ARABE } from './arabe';
import { Conversation } from './conversation';
import { FirstVisit } from './first-visit';
import { Guide } from './guide';
import { Home } from './home';
import { I18n } from './i18n';
import { Session } from './session';
import { TEXTS } from './texts';
import { Theme } from './theme';

const answer = { answer: 'Réponse', question: 'Question', masked: false, kind: 'sourced', topic: 'passeport', sources: [] };

async function setup(user: object | null = null) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  const conversation = TestBed.inject(Conversation);
  const http = TestBed.inject(HttpTestingController);
  http.expectOne('/api/auth/me').flush({ user, googleClientId: null });
  await TestBed.inject(Session).ready;
  TestBed.tick();
  return { conversation, http, guide: TestBed.inject(Guide) };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('dc_langue', 'fr');
});

describe('Bellarj', () => {
  it('partage sa discussion avec la page de chat et la garde dans l’historique du compte', async () => {
    const { conversation, http } = await setup({ email: 'a@b.ma', admin: false });
    http.expectOne('/api/conversations').flush([]);

    const sent = conversation.send('Question');
    http.expectOne('/api/chat').flush({ ...answer, conversationId: 'c1' });
    await sent;
    http.expectOne('/api/conversations').flush([{ id: 'c1', title: 'Question', updated: '2026-12-26' }]);

    const page = TestBed.createComponent(Chat);
    http.match('/api/models').forEach((r) => r.flush([]));
    await page.whenStable();
    const el = page.nativeElement as HTMLElement;
    expect(el.querySelector('main')!.textContent).toContain('Réponse');
    expect(el.querySelector('.conversation')!.textContent).toContain('Question');

    void conversation.send('Suite');
    expect(http.expectOne('/api/chat').request.body.conversationId).toBe('c1');
  });

  it('réfléchit pendant la recherche, puis montre le document du service', async () => {
    const { conversation, http, guide } = await setup();
    expect(guide.pose()).toBe('idle');

    const sent = conversation.send('Question');
    expect(guide.pose()).toBe('think');
    http.expectOne('/api/chat').flush(answer);
    await sent;

    expect(guide.paper()).toBe('passeport');
    expect(guide.pose()).toBe('show');
  });

  it('ne garde pas la discussion à l’écran après la déconnexion', async () => {
    const { conversation, http } = await setup({ email: 'a@b.ma', admin: false });
    const sent = conversation.send('Question');
    http.expectOne('/api/chat').flush(answer);
    await sent;

    TestBed.inject(Session).user.set(null);
    TestBed.tick();
    expect(conversation.messages()).toEqual([]);
  });

  it('lit la réponse une seule fois quand le son est activé', async () => {
    localStorage.setItem('dc_son', 'oui');
    const { conversation, http, guide } = await setup();
    const text = 'شنو خاصك باش تجدد الباسبور';
    const sent = conversation.send('Question');
    http.expectOne('/api/chat').flush({ ...answer, answer: text });
    await sent;
    TestBed.tick();
    TestBed.tick();
    http.expectOne('/api/speech/text');
    expect(guide.voice.speaking()).toBe(text);
  });

  it('se présente à voix haute au premier clic, une fois par visite, dès que la langue est choisie', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const { guide } = await setup();
    const play = vi.spyOn(guide.voice, 'play').mockResolvedValue(true);
    vi.useFakeTimers();
    try {
      document.body.click();
      await vi.advanceTimersByTimeAsync(400);
      expect([guide.sound(), guide.awake(), play.mock.calls.length]).toEqual([true, false, 0]);
      TestBed.inject(I18n).use('fr');
      document.body.click();
      document.body.click();
      await vi.advanceTimersByTimeAsync(400);
      expect(play).toHaveBeenCalledExactlyOnceWith('/voix/fr-sayHello.mp3');
      expect(guide.line()).toBe('sayHello');
      await vi.advanceTimersByTimeAsync(3_000);
      expect(guide.line()).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('se tait quand on coupe le son, et le retient', async () => {
    const { guide } = await setup();
    const play = vi.spyOn(guide.voice, 'play').mockResolvedValue(true);
    guide.toggleSound();
    expect([guide.sound(), localStorage.getItem('dc_son')]).toEqual([false, 'non']);
    document.body.click();
    guide.tip('sayServices');
    expect(guide.line()).toBe('sayServices');
    expect(play).not.toHaveBeenCalled();
  });

  it('ne lit pas les réponses de la page de chat sans qu’on le demande', async () => {
    const { conversation, http, guide } = await setup();
    const read = vi.spyOn(guide.voice, 'read').mockResolvedValue();
    const url = vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/chat');
    const ask = async () => {
      const sent = conversation.send('Question');
      http.expectOne('/api/chat').flush(answer);
      await sent;
      TestBed.tick();
    };
    await ask();
    expect(read).not.toHaveBeenCalled();
    url.mockReturnValue('/');
    await ask();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('reste caché si on le demande', async () => {
    const { guide } = await setup();
    guide.hide(true);
    guide.tip('sayServices');
    expect(guide.line()).toBe('');
    expect(localStorage.getItem('dc_guide')).toBe('cache');
  });
});

describe('Accueil', () => {
  it('réessaie tant que le serveur ne répond pas, puis affiche les services', async () => {
    vi.useFakeTimers();
    try {
      const { http } = await setup();
      const page = TestBed.createComponent(Home);
      http.expectOne('/api/services').flush('', { status: 502, statusText: 'Bad Gateway' });
      vi.advanceTimersByTime(3_000);
      const cin = { id: 'cin', nameFr: 'Carte nationale', nameAr: 'البطاقة', nameEn: 'ID card' };
      http.expectOne('/api/services').flush({ covered: [cin], orientation: [] });
      page.detectChanges();
      expect((page.nativeElement as HTMLElement).querySelector('.doors')!.textContent).toContain('Carte nationale');
      page.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Langue et thème', () => {
  it('traduit chaque texte dans les quatre langues', () => {
    for (const [key, texts] of Object.entries(TEXTS)) {
      expect(texts.length, key).toBe(3);
      expect(texts.every((text) => text.trim()), key).toBe(true);
      const standard = ARABE[key as keyof typeof TEXTS];
      expect(standard.trim(), key).toBeTruthy();
      expect(standard.includes('{}'), key).toBe(texts[0].includes('{}'));
    }
  });

  it('passe en darija de droite à gauche et retient le choix', () => {
    const i18n = TestBed.inject(I18n);
    i18n.use('ar');
    TestBed.tick();
    expect(document.documentElement.dir).toBe('rtl');
    expect(localStorage.getItem('dc_langue')).toBe('ar');
    i18n.use('fr');
    TestBed.tick();
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('ouvre en darija à la première visite et demande la langue une seule fois', async () => {
    localStorage.clear();
    const i18n = TestBed.inject(I18n);
    expect([i18n.locale(), i18n.undecided()]).toEqual(['ar', true]);

    const box = TestBed.createComponent(FirstVisit);
    await box.whenStable();
    const buttons = [...(box.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(buttons.map((b) => b.querySelector('strong')!.textContent)).toEqual(['الدارجة', 'العربية', 'Français', 'English']);
    buttons[1].click();
    TestBed.tick();
    expect([i18n.locale(), i18n.undecided(), localStorage.getItem('dc_langue')]).toEqual(['msa', false, 'msa']);
    expect([document.documentElement.lang, document.documentElement.dir]).toEqual(['ar', 'rtl']);
    // Le serveur et les emails n'ont qu'une langue arabe.
    expect(i18n.serverLang()).toBe('ar');
  });

  it('garde la darija si on ferme la fenêtre sans choisir', () => {
    localStorage.clear();
    const i18n = TestBed.inject(I18n);
    i18n.settle();
    expect([i18n.undecided(), localStorage.getItem('dc_langue')]).toEqual([false, 'ar']);
  });

  it('retient le mode sombre', () => {
    const theme = TestBed.inject(Theme);
    const before = theme.dark();
    theme.toggle();
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBe(before ? 'light' : 'dark');
    expect(localStorage.getItem('dc_theme')).toBe(before ? 'light' : 'dark');
  });
});
