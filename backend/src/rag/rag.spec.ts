import { vi } from 'vitest';
import type { Database } from './database.js';
import { RagService } from './rag.service.js';
import { canCollect } from './robots.js';
import { chunk, extractHtml } from './text.js';

describe('RagService', () => {
  const passages = [{ content: '75 DH' }];
  const answer = () => new Response(JSON.stringify({ embeddings: [{ values: [1] }] }));

  function setup() {
    vi.stubEnv('DATABASE_URL', 'postgres://test');
    const fetch = vi.fn(async () => answer());
    vi.stubGlobal('fetch', fetch);
    return { fetch, rag: new RagService({ query: vi.fn().mockResolvedValue(passages) } as unknown as Database) };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('refait la recherche une fois après une panne passagère', async () => {
    const { fetch, rag } = setup();
    fetch.mockRejectedValueOnce(new Error('délai dépassé'));
    await expect(rag.search('timbre CNIE')).resolves.toEqual(passages);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('continue sans source si la panne dure', async () => {
    const { fetch, rag } = setup();
    fetch.mockRejectedValue(new Error('délai dépassé'));
    await expect(rag.search('timbre CNIE')).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('canCollect', () => {
  it('autorise sans règle, y compris quand le site renvoie une page HTML', () => {
    expect(canCollect('', '/page')).toBe(true);
    expect(canCollect('<!doctype html><p>Accueil</p>', '/page')).toBe(true);
  });

  it('respecte Disallow pour tous et pour les robots d’IA', () => {
    expect(canCollect('User-agent: *\nDisallow: /api/', '/api/x')).toBe(false);
    expect(canCollect('User-agent: ClaudeBot\nDisallow: /', '/page')).toBe(false);
    expect(canCollect('User-agent: *\nDisallow: /', '/page')).toBe(false);
  });

  it('donne la priorité à la règle la plus longue', () => {
    expect(canCollect('User-agent: *\nDisallow: /\nAllow: /fr/', '/fr/page')).toBe(true);
  });
});

describe('extractHtml et chunk', () => {
  it('garde le contenu et retire la navigation', () => {
    const { title, text } = extractHtml('<nav>Menu</nav><h1>Titre</h1><p>Contenu <strong>utile</strong></p>');
    expect(title).toBe('Titre');
    expect(text).toContain('Contenu utile');
    expect(text).not.toContain('Menu');
  });

  it('découpe un long texte en passages', () => {
    const parts = chunk(Array.from({ length: 50 }, (_, i) => `ligne ${i} ${'x'.repeat(100)}`).join('\n'));
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => p.length <= 1400)).toBe(true);
  });
});
