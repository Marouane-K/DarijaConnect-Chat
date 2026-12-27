import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Admin } from './admin';
import { AdminNews } from './admin-news';
import { AdminUsers } from './admin-users';
import { LANGS, LETTERS } from './letters';
import { Session } from './session';

describe('Admin', () => {
  it('montre d’abord les thèmes sans source', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const page = TestBed.createComponent(Admin);
    const link = (refuses: boolean) => [{ title: 'Site', url: 'https://exemple.ma', refuses }];
    TestBed.inject(HttpTestingController)
      .expectOne('/api/admin/documents')
      .flush({
        documents: [{ id: 1, topic: 'cin', url: 'https://exemple.ma', title: 'CNIE', organism: 'DGSN', method: 'auto', date: '', passages: 1 }],
        topics: [
          { id: 'cin', nameFr: 'Carte nationale', links: link(false) },
          { id: 'cnss', nameFr: 'CNSS', links: link(true) },
        ],
      });
    page.detectChanges();
    const element = page.nativeElement as HTMLElement;
    const rows = [...element.querySelector('table')!.querySelectorAll('tbody tr')].map((r) => r.textContent);
    expect(element.textContent).toContain('Thèmes avec sources : 1 sur 2');
    expect(rows[0]).toContain('CNSS');
    expect(rows[0]).toContain('Aucune');
    expect(rows[0]).toContain('refuse la collecte');
    expect(rows[1]).toContain('1 document(s)');
  });

  it.each([true, false])('réserve la gestion des comptes au propriétaire (%s)', (owner) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Session).user.set({ email: 'chef@b.ma', admin: true, owner });
    const page = TestBed.createComponent(AdminUsers);
    const person = { created: '2026-12-20', seen: null, online: false, blocked: false, name: '' };
    TestBed.inject(HttpTestingController)
      .expectOne('/api/admin/users')
      .flush({
        total: 2,
        pending: ['binome@b.ma'],
        users: [
          { ...person, id: '1', email: 'chef@b.ma', role: 'owner' },
          { ...person, id: '2', email: 'sara@b.ma', role: 'user', online: true },
        ],
      });
    page.detectChanges();
    const element = page.nativeElement as HTMLElement;
    expect(element.textContent).toContain('2 inscrit(s), 1 en ligne');
    expect(element.textContent).toContain('binome@b.ma');
    const buttons = [...element.querySelectorAll('table button')].map((b) => b.textContent!.trim());
    expect(buttons).toEqual(owner ? ['Nommer admin', 'Bloquer', 'Supprimer', 'Retirer admin'] : []);
    expect(!!element.querySelector('form')).toBe(owner);
  });
});

describe('AdminNews', () => {
  it('demande la version qui manque avant d’envoyer à tous', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const page = TestBed.createComponent(AdminNews);
    const http = TestBed.inject(HttpTestingController);
    const subscribers = [{ email: 'a@b.ma', lang: 'fr' }, { email: 'c@d.ma', lang: 'ar' }];
    http.expectOne('/api/admin/newsletter').flush({ subscribers, max: 80, configured: true, online: false });
    page.detectChanges();
    const element = page.nativeElement as HTMLElement;
    const type = (selector: string, value: string) => {
      const field = element.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
    };
    type('[name=subject]', 'Du nouveau');
    type('[name=text]', 'Bonjour à toutes et à tous.');
    page.detectChanges();
    const form = element.querySelector('form')!;
    page.componentInstance.send(form, 'all');
    http.expectNone('/api/admin/newsletter');
    page.detectChanges();
    expect(element.querySelector('[role=status]')?.textContent).toContain('الدارجة');

    // Une seule personne, en français : la version française suffit.
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
    page.componentInstance['show']('fr');
    page.detectChanges();
    page.componentInstance.send(form, 'a@b.ma');
    const sent = http.expectOne('/api/admin/newsletter').request.body;
    expect(sent).toMatchObject({ to: 'a@b.ma', versions: { fr: { subject: 'Du nouveau' } } });
    expect(sent.versions.ar).toBeUndefined();
    ask.mockRestore();
  });

  it('écrit à des personnes sans compte, après vérification des adresses', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const page = TestBed.createComponent(AdminNews);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/admin/newsletter').flush({ subscribers: [], max: 80, maxGuests: 2, configured: true, online: true });
    page.detectChanges();
    const element = page.nativeElement as HTMLElement;
    const fill = (selector: string, value: string, event: string) => {
      const field = element.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event(event));
      page.detectChanges();
    };
    fill('[name=subject]', 'Rejoignez-nous', 'input');
    fill('[name=text]', 'Venez essayer le chat.', 'input');
    fill('[name=to]', 'guests', 'change');
    const form = element.querySelector('form')!;
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const attempt = (emails: string) => {
      fill('[name=emails]', emails, 'input');
      page.componentInstance.send(form, 'guests');
      page.detectChanges();
      return element.querySelector('[role=status]')?.textContent;
    };
    expect(attempt('')).toContain('au moins une');
    expect(attempt('ami@b.ma, cousine')).toContain('cousine');
    expect(attempt('a@b.ma b@b.ma c@b.ma')).toContain('2 adresses');
    http.expectNone('/api/admin/newsletter');
    attempt('Ami@b.ma,\nami@b.ma; soeur@b.ma');
    const request = http.expectOne('/api/admin/newsletter');
    expect(request.request.body).toMatchObject({ to: 'guests', guest: true, lang: 'fr', emails: ['ami@b.ma', 'soeur@b.ma'] });
    request.flush({ sent: 1, failed: 0, skipped: ['soeur@b.ma'] });
    page.detectChanges();
    expect(element.querySelector('[role=status]')?.textContent).toContain('Non envoyé à soeur@b.ma');
    ask.mockRestore();
  });

  it('a des modèles complets dans les trois langues', () => {
    for (const letter of LETTERS)
      for (const { id } of LANGS) {
        const v = letter.versions[id];
        expect(v.subject.length, letter.id + id).toBeLessThanOrEqual(120);
        expect(v.text.length > 50 && v.buttonLabel.length <= 40, letter.id + id).toBe(true);
      }
  });
});
