import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Account } from './account';
import { Chat } from './chat';
import { Developers } from './developers';
import { I18n } from './i18n';

async function setup<T>(component: new () => T, user: object | null = null) {
  await TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  }).compileComponents();
  const fixture = TestBed.createComponent(component);
  const http = TestBed.inject(HttpTestingController);
  http.expectOne('/api/auth/me').flush({ user, googleClientId: null });
  http.match('/api/models').forEach((r) =>
    r.flush([
      { id: 'gemini:a', label: 'Modèle A', level: 'faible', recommended: true },
      { id: 'gemini:b', label: 'Modèle B', level: 'eleve' },
    ]),
  );
  await fixture.whenStable();
  return { fixture, http, el: fixture.nativeElement as HTMLElement };
}

// Le navigateur de test est en anglais : on fixe la langue de l'interface.
beforeEach(() => localStorage.setItem('dc_langue', 'fr'));

describe('Chat', () => {
  it('range les modèles par consommation, sous le champ de texte', async () => {
    const { el } = await setup(Chat);

    expect([...el.querySelectorAll('.composer optgroup')].map((g) => g.getAttribute('label'))).toEqual([
      'Consommation faible (rapide)',
      'Consommation élevée (lent)',
    ]);
  });

  it('affiche la question masquée, la réponse et ses liens officiels', async () => {
    const { fixture, http, el } = await setup(Chat);

    fixture.componentInstance.send('AB123456');
    http.expectOne('/api/chat').flush({
      answer: 'Réponse',
      question: '[CIN masquée]',
      masked: true,
      kind: 'sourced',
      sources: [{ title: 'CNIE', url: 'https://www.cnie.ma' }],
    });
    await fixture.whenStable();

    const text = el.querySelector('main')!.textContent;
    expect(text).toContain('[CIN masquée]');
    expect(text).toContain('Réponse');
    expect(text).not.toContain('AB123456');
    expect(el.querySelector<HTMLAnchorElement>('.sources a')!.href).toBe('https://www.cnie.ma/');
    // Sans compte, aucune demande d'historique.
    http.expectNone('/api/conversations');
  });

  it('affiche une réponse en darija en lettres latines à la demande', async () => {
    const { fixture, http, el } = await setup(Chat);

    fixture.componentInstance.send('wach');
    http.expectOne('/api/chat').flush({ answer: 'واش', question: 'wach', masked: false, kind: 'answer', sources: [] });
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('.actions button')!.click();
    await fixture.whenStable();

    expect(el.querySelector('article p')!.textContent).toBe('wach');
  });

  it('liste les discussions d’un compte et poursuit la bonne', async () => {
    const { fixture, http, el } = await setup(Chat, { email: 'a@b.ma', admin: false });
    http.expectOne('/api/conversations').flush([{ id: 'c1', title: 'Permis', updated: '2026-12-26' }]);
    await fixture.whenStable();

    el.querySelector<HTMLButtonElement>('.conversation button')!.click();
    http.expectOne('/api/conversations/c1').flush([{ role: 'user', text: 'Avant' }]);
    fixture.componentInstance.send('Suite');

    expect(http.expectOne('/api/chat').request.body.conversationId).toBe('c1');
  });
});

describe('Compte', () => {
  const fill = (el: HTMLElement, values: Record<string, string>) => {
    for (const [name, value] of Object.entries(values)) el.querySelector<HTMLInputElement>(`input[name=${name}]:not([type=radio])`)!.value = value;
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
  };
  const press = async (fixture: { whenStable(): Promise<unknown> }, el: HTMLElement, text: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!.click();
    await fixture.whenStable();
  };

  it('inscrit avec un mot de passe, puis vérifie l’adresse par un code', async () => {
    const { fixture, http, el } = await setup(Account);
    await press(fixture, el, 'Créer un compte');
    expect(el.querySelectorAll('.choice input')).toHaveLength(4);

    fill(el, { name: 'Sara', email: 'a@b.ma', password: 'cigogne-verte' });
    const ask = http.expectOne('/api/auth/code');
    expect(ask.request.body).toEqual({ email: 'a@b.ma', purpose: 'signup', lang: 'fr', password: 'cigogne-verte' });
    ask.flush(null);
    await fixture.whenStable();
    expect(el.textContent).toContain('a@b.ma');

    fill(el, { code: '123456' });
    expect(http.expectOne('/api/auth/password').request.body).toEqual({ email: 'a@b.ma', code: '123456', password: 'cigogne-verte', lang: 'fr', name: 'Sara' });
    expect(JSON.stringify(localStorage)).not.toContain('cigogne');
  });

  it('se connecte sans code, et traduit l’erreur', async () => {
    const { fixture, http, el } = await setup(Account);
    fill(el, { email: 'a@b.ma', password: 'faux' });
    http.expectNone('/api/auth/code');
    http.expectOne('/api/auth/login').flush({ message: 'Email ou mot de passe incorrect.' }, { status: 401, statusText: 'Unauthorized' });
    await fixture.whenStable();
    expect(el.querySelector('.alert')!.textContent).toContain('incorrect');
    TestBed.inject(I18n).use('en');
    fill(el, { email: 'a@b.ma', password: 'faux' });
    http.expectOne('/api/auth/login').flush({ message: 'Email ou mot de passe incorrect.' }, { status: 401, statusText: 'Unauthorized' });
    await fixture.whenStable();
    expect(el.querySelector('.alert')!.textContent).toContain('Wrong email or password');
  });

  it('change le mot de passe d’un compte qui en a un, et en propose un aux autres', async () => {
    const { http, el } = await setup(Account, { email: 'a@b.ma', admin: true, owner: true, hasPassword: true, lang: 'fr' });
    http.match('/api/profile');
    const form = el.querySelector<HTMLInputElement>('input[name=current]')!.form!;
    form.querySelector<HTMLInputElement>('input[name=current]')!.value = 'cigogne-verte';
    form.querySelector<HTMLInputElement>('input[name=password]')!.value = 'cigogne-bleue';
    form.dispatchEvent(new Event('submit'));
    expect(http.expectOne('/api/auth/password').request.body).toEqual({ current: 'cigogne-verte', password: 'cigogne-bleue' });

    TestBed.resetTestingModule();
    const google = await setup(Account, { email: 'g@b.ma', admin: false, hasPassword: false, lang: 'fr' });
    expect(google.el.querySelector('input[name=current]')).toBeNull();
    expect(google.el.textContent).toContain('Créer un mot de passe');
  });
});

describe('Équipe', () => {
  it('cite les deux développeurs et l’encadrante, sur la page et dans le pied de page', async () => {
    const { el } = await setup(Developers);

    for (const place of ['.people', '.devs']) {
      const text = el.querySelector(place)?.textContent;
      for (const name of ['Marouane Krir', 'Hamza El Bahjaoui', 'Ghizlane Bourahouat, PhD', 'Encadrante']) expect(text).toContain(name);
      expect(el.querySelector(`${place} a[href="https://www.linkedin.com/in/bourahouat-ghizlane/"]`)).not.toBeNull();
    }
  });
});
