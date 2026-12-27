import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { Component, computed, inject, signal } from '@angular/core';
import { AdminNews } from './admin-news';
import { AdminUsers } from './admin-users';
import { Footer, Icon, Topbar } from './ui';

interface Document {
  id: number;
  url: string;
  title: string;
  organism: string;
  topic: string;
  method: 'auto' | 'document';
  date: string;
  passages: number;
}

interface Topic {
  id: string;
  nameFr: string;
  links: { title: string; url: string; refuses: boolean }[];
}

type Mode = 'page' | 'text' | 'pdf';

// Page /admin : alimenter le corpus sans toucher au code. Réservée aux comptes de ADMIN_EMAILS.
@Component({
  selector: 'app-admin',
  imports: [AdminNews, AdminUsers, Footer, Icon, RouterLink, Topbar],
  templateUrl: './admin.html',
})
export class Admin {
  private readonly http = inject(HttpClient);

  protected readonly tabs = [
    { id: 'sources', label: 'Sources' },
    { id: 'users', label: 'Utilisateurs' },
    { id: 'news', label: 'Nouveautés par email' },
  ] as const;
  protected readonly tab = signal<(typeof this.tabs)[number]['id']>('sources');
  protected readonly connected = signal(false);
  protected readonly documents = signal<Document[]>([]);
  protected readonly topics = signal<Topic[]>([]);
  // Thèmes sans source en premier : ce sont eux qu'il faut compléter.
  protected readonly coverage = computed(() =>
    this.topics()
      .map((topic) => ({ ...topic, count: this.documents().filter((d) => d.topic === topic.id).length }))
      .sort((a, b) => a.count - b.count),
  );
  protected readonly covered = computed(() => this.coverage().filter((t) => t.count).length);
  protected readonly mode = signal<Mode>('text');
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly failed = signal(false);
  protected readonly preview = signal('');

  constructor() {
    this.load();
  }

  load(): void {
    this.http
      .get<{ documents: Document[]; topics: Topic[] }>('/api/admin/documents')
      .subscribe({
        next: (res) => {
          this.connected.set(true);
          this.documents.set(res.documents);
          this.topics.set(res.topics);
        },
        error: (err: HttpErrorResponse) => this.report(err),
      });
  }

  async add(form: HTMLFormElement): Promise<void> {
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const file = data.get('pdf') as File | null;
    if (this.mode() === 'text' && !value('text')) return this.say('Saisissez le texte de la fiche.', true);
    if (this.mode() === 'pdf' && !file?.size) return this.say('Choisissez un fichier PDF.', true);
    if (file && file.size > 3_000_000) return this.say('PDF trop lourd (3 Mo au maximum) : résumez-le dans une fiche.', true);

    this.busy.set(true);
    this.say('Lecture et indexation en cours…');
    this.preview.set('');
    this.http
      .post<{ passages: number; unchanged: boolean; preview: string }>(
        '/api/admin/documents',
        {
          url: value('url'),
          topic: value('topic'),
          organism: value('organism'),
          title: value('title') || undefined,
          text: this.mode() === 'text' ? value('text') : undefined,
          pdf: this.mode() === 'pdf' ? await toBase64(file!) : undefined,
        },
      )
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          this.say(res.unchanged ? 'Ce contenu était déjà enregistré.' : `Ajouté : ${res.passages} passage(s).`);
          this.preview.set(res.preview);
          form.reset();
          this.load();
        },
        error: (err: HttpErrorResponse) => {
          this.busy.set(false);
          this.report(err);
        },
      });
  }

  remove(document: Document): void {
    if (!confirm(`Supprimer « ${document.title} » ?`)) return;
    this.http.delete(`/api/admin/documents/${document.id}`).subscribe({
      next: () => this.load(),
      error: (err: HttpErrorResponse) => this.report(err),
    });
  }

  private say(text: string, failed = false): void {
    this.message.set(text);
    this.failed.set(failed);
  }

  private report(err: HttpErrorResponse): void {
    const detail = err.error?.message;
    this.say(Array.isArray(detail) ? detail.join(' · ') : (detail ?? 'Le serveur ne répond pas.'), true);
  }
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
