import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { type Draft, type Lang, LANGS, type Letter, LETTERS } from './letters';

interface Status {
  subscribers: { email: string; lang: Lang }[];
  max: number;
  maxGuests: number;
  configured: boolean;
  online: boolean;
}

const blank = (): Draft => ({ subject: '', text: '', buttonLabel: '', image: '' });
const started = (d: Draft) => !!(d.subject.trim() || d.text.trim() || d.image || d.buttonLabel.trim());
const ready = (d: Draft) => d.subject.trim().length >= 3 && d.text.trim().length >= 10;

@Component({
  selector: 'app-admin-news',
  template: `
    <h2>Écrire aux abonnés</h2>
    @if (status(); as s) {
      <p>{{ s.subscribers.length }} abonné(s), {{ s.max }} au maximum par envoi. Chaque abonné reçoit le message dans la langue de son compte. Vous pouvez aussi écrire à des personnes sans compte, pour les inviter.</p>
      @if (!s.configured) {
        <p class="alert">L’envoi d’emails n’est pas configuré : renseignez SMTP_USER et SMTP_PASS sur le serveur.</p>
      }
      @if (!s.online) {
        <p class="alert">Le site n’est pas encore en ligne : les emails partent sans le bouton vers le chat, car un lien « localhost » ne marche pas chez les autres et les envoie en spam.</p>
      }
    }
    <h3>1. Partez d’un modèle, ou écrivez le vôtre</h3>
    <div class="letters">
      @for (letter of letters; track letter.id) {
        <button type="button" [attr.aria-pressed]="chosen() === letter.id" [disabled]="busy()" (click)="use(letter)">
          <img [src]="'/modeles/' + letter.id + '-' + lang() + '.jpg'" alt="" width="1120" height="440" />
          {{ letter.name }}
        </button>
      }
    </div>
    <div class="cards">
      <form #form (submit)="$event.preventDefault(); preview(form)">
        <h3>2. Relisez les trois langues</h3>
        <div class="tabs" role="group" aria-label="Langue du message">
          @for (l of langs; track l.id) {
            <button type="button" [attr.aria-pressed]="lang() === l.id" (click)="show(l.id)">{{ l.label }} <small>{{ note(l.id) }}</small></button>
          }
        </div>
        <label>Titre, qui est aussi l’objet de l’email
          <input name="subject" required minlength="3" maxlength="120" dir="auto" [value]="draft().subject" (input)="set('subject', $event)" />
        </label>
        <label>Message (une ligne vide sépare les paragraphes)
          <textarea name="text" rows="9" dir="auto" required minlength="10" maxlength="5000" [value]="draft().text" (input)="set('text', $event)"></textarea>
        </label>
        <label>Image de cette langue, PNG ou JPEG (facultatif)
          <input name="image" type="file" accept="image/png,image/jpeg" (change)="pick($event)" />
        </label>
        @if (draft().image) {
          <div class="picked">
            <img [src]="'data:image/jpeg;base64,' + draft().image" alt="Image choisie" />
            <button type="button" class="link" (click)="sameImage()">Mettre la même image dans les trois langues</button>
            <button type="button" class="link" (click)="change({ image: '' })">Retirer l’image</button>
          </div>
        }
        <label>Texte du bouton (facultatif)
          <input name="buttonLabel" minlength="2" maxlength="40" dir="auto" placeholder="Ouvrir DarijaConnect" [value]="draft().buttonLabel" (input)="set('buttonLabel', $event)" />
        </label>
        <label>Lien du bouton, pour les trois langues (facultatif : le chat par défaut)
          <input name="buttonUrl" type="url" pattern="https://.*" maxlength="500" placeholder="https://…" />
        </label>
        <div class="links">
          <button type="submit" class="btn ghost" [disabled]="busy()">Voir l’aperçu</button>
          <button type="button" class="btn ghost" [disabled]="busy() || !status()?.configured" (click)="send(form, 'me')">M’envoyer un test</button>
        </div>
        <h3>3. Envoyez</h3>
        <label>Destinataire
          <select name="to" (change)="choose($event)">
            <option value="all">Tous les abonnés ({{ status()?.subscribers?.length ?? 0 }})</option>
            <option value="guests">Personnes sans compte (adresses à écrire)</option>
            @for (person of status()?.subscribers; track person.email) {
              <option [value]="person.email">{{ person.email }} ({{ label(person.lang) }})</option>
            }
          </select>
        </label>
        @if (to() === 'guests') {
          <label>Adresses email, {{ status()?.maxGuests }} au maximum (séparées par une virgule ou une ligne)
            <textarea name="emails" rows="3" dir="ltr" placeholder="ami@exemple.com, cousine@exemple.com"></textarea>
          </label>
          <p>Le message part en <b>{{ label(lang()) }}</b>, la langue ouverte à l’étape 2, avec un lien pour créer un compte et un lien pour refuser. Écrivez seulement à des personnes que vous connaissez : trop de messages non demandés envoient tous nos emails en spam.</p>
        }
        <button type="button" class="btn" [disabled]="busy() || !status()?.configured || (to() !== 'guests' && !status()?.subscribers?.length)" (click)="send(form, to())">Envoyer</button>
        @if (message()) {
          <p class="alert" [class.ok]="!failed()" role="status">{{ message() }}</p>
        }
      </form>
      @if (html(); as page) {
        <iframe title="Aperçu de l’email" sandbox="" [srcdoc]="page"></iframe>
      } @else {
        <p class="placeholder">L’aperçu de l’email s’affiche ici.</p>
      }
    </div>
  `,
})
export class AdminNews {
  private readonly http = inject(HttpClient);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly letters = LETTERS;
  protected readonly langs = LANGS;
  protected readonly status = signal<Status | null>(null);
  protected readonly drafts = signal<Record<Lang, Draft>>({ fr: blank(), ar: blank(), en: blank() });
  protected readonly lang = signal<Lang>('fr');
  protected readonly draft = computed(() => this.drafts()[this.lang()]);
  protected readonly chosen = signal('');
  protected readonly to = signal('all');
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly failed = signal(false);
  protected readonly html = signal<SafeHtml | null>(null);
  private edited = false;

  constructor() {
    this.http.get<Status>('/api/admin/newsletter').subscribe({
      next: (s) => this.status.set(s),
      error: () => this.say('Les abonnés n’ont pas pu être lus.', true),
    });
  }

  protected label(lang: Lang): string {
    return LANGS.find((l) => l.id === lang)!.label;
  }

  protected note(lang: Lang): string {
    const draft = this.drafts()[lang];
    return ready(draft) ? '✓' : started(draft) ? 'à finir' : 'vide';
  }

  protected show(lang: Lang): void {
    this.lang.set(lang);
    this.html.set(null);
  }

  protected choose(event: Event): void {
    this.to.set((event.target as HTMLSelectElement).value);
    this.html.set(null);
  }

  protected set(field: 'subject' | 'text' | 'buttonLabel', event: Event): void {
    this.change({ [field]: (event.target as HTMLInputElement).value });
  }

  protected change(part: Partial<Draft>): void {
    this.edited = true;
    this.drafts.update((all) => ({ ...all, [this.lang()]: { ...all[this.lang()], ...part } }));
  }

  protected sameImage(): void {
    const { image } = this.draft();
    this.edited = true;
    this.drafts.update(({ fr, ar, en }) => ({ fr: { ...fr, image }, ar: { ...ar, image }, en: { ...en, image } }));
  }

  async use(letter: Letter): Promise<void> {
    if (this.edited && !confirm('Remplacer votre texte par ce modèle ?')) return;
    this.busy.set(true);
    try {
      const load = async (lang: Lang): Promise<Draft> => {
        const response = await fetch(`/modeles/${letter.id}-${lang}.jpg`);
        if (!response.ok) throw new Error();
        return { ...letter.versions[lang], image: await shrink(await response.blob()) };
      };
      const [fr, ar, en] = await Promise.all([load('fr'), load('ar'), load('en')]);
      this.drafts.set({ fr, ar, en });
      this.chosen.set(letter.id);
      this.edited = false;
      this.html.set(null);
      this.message.set('');
    } catch {
      this.say('L’image du modèle n’a pas pu être lue. Réessayez.', true);
    } finally {
      this.busy.set(false);
    }
  }

  protected async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      this.change({ image: await shrink(file) });
      this.message.set('');
    } catch {
      this.say('Cette image ne se lit pas. Choisissez un fichier PNG ou JPEG.', true);
    }
    input.value = '';
  }

  preview(form: HTMLFormElement): void {
    if (!form.reportValidity()) return;
    this.busy.set(true);
    this.http.post<{ html: string }>('/api/admin/newsletter/preview', this.body(form)).subscribe({
      next: ({ html }) => {
        this.busy.set(false);
        this.message.set('');
        // Le texte est échappé par le serveur, et le cadre « sandbox » interdit tout script.
        this.html.set(this.sanitizer.bypassSecurityTrustHtml(html));
      },
      error: (e: HttpErrorResponse) => this.fail(e),
    });
  }

  send(form: HTMLFormElement, to: string): void {
    if (!form.reportValidity()) return;
    let emails: string[] | undefined;
    if (to === 'guests') {
      const max = this.status()!.maxGuests;
      emails = [...new Set(String(new FormData(form).get('emails')).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
      const wrong = emails.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
      if (!emails.length) return this.say('Écrivez au moins une adresse.', true);
      if (wrong.length) return this.say(`Adresse à corriger : ${wrong.join(', ')}.`, true);
      if (emails.length > max) return this.say(`${max} adresses au maximum par envoi : il y en a ${emails.length}.`, true);
      if (!confirm(`Envoyer ce message à ${emails.length} personne(s) ? Un email envoyé ne peut pas être repris.`)) return;
    } else if (to !== 'me') {
      const people = this.status()!.subscribers.filter((p) => to === 'all' || p.email === to);
      const missing = LANGS.filter((l) => people.some((p) => p.lang === l.id) && !ready(this.drafts()[l.id]));
      if (missing.length) {
        this.show(missing[0].id);
        this.say(`Terminez d’abord cette version : ${missing.map((l) => l.label).join(', ')}.`, true);
        return;
      }
      const who = to === 'all' ? `à ${people.length} abonné(s)` : `à ${to}`;
      if (!confirm(`Envoyer ce message ${who} ? Un email envoyé ne peut pas être repris.`)) return;
    }
    this.busy.set(true);
    this.say('Envoi en cours…');
    this.http.post<{ sent: number; failed: number; skipped: string[] }>('/api/admin/newsletter', { ...this.body(form), to, emails }).subscribe({
      next: ({ sent, failed, skipped }) => {
        this.busy.set(false);
        this.say(`${sent} message(s) envoyé(s)${failed ? `, ${failed} échec(s)` : ''}.${skipped.length ? ` Non envoyé à ${skipped.join(', ')} : ces personnes ont refusé nos messages, ou ont un compte sans avoir demandé les nouvelles.` : ''}`, !sent);
      },
      error: (e: HttpErrorResponse) => this.fail(e),
    });
  }

  // Les versions vides ou inachevées ne partent pas.
  private body(form: HTMLFormElement) {
    const versions: Partial<Record<Lang, object>> = {};
    for (const { id } of LANGS) {
      const { subject, text, image, buttonLabel } = this.drafts()[id];
      if (!ready(this.drafts()[id])) continue;
      versions[id] = { subject: subject.trim(), text: text.trim(), image: image || undefined, buttonLabel: buttonLabel.trim() || undefined };
    }
    return { versions, lang: this.lang(), guest: this.to() === 'guests' || undefined, buttonUrl: String(new FormData(form).get('buttonUrl') ?? '').trim() || undefined };
  }

  private say(text: string, failed = false): void {
    this.message.set(text);
    this.failed.set(failed);
  }

  private fail(e: HttpErrorResponse): void {
    this.busy.set(false);
    const detail = e.error?.message;
    this.say(Array.isArray(detail) ? detail.join(' · ') : (detail ?? 'Le serveur ne répond pas.'), true);
  }
}

// Réduit l'image à la largeur utile d'un email : le message reste léger.
async function shrink(file: Blob): Promise<string> {
  const image = await createImageBitmap(file);
  const width = Math.min(1120, image.width);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((image.height * width) / image.width);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}
