// Récupération du texte (page, page en JavaScript, PDF) et enregistrement dans le corpus.
// Utilisé par la collecte en ligne de commande (ingest) et par la page d'administration.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type pg from 'pg';
import { extractText, getDocumentProxy } from 'unpdf';
import { callGemini } from '../chat/providers.js';
import { embed } from './embeddings.js';
import { canCollect, USER_AGENT } from './robots.js';
import { chunk, extractHtml } from './text.js';

export type Method = 'auto' | 'document';

export interface Doc {
  url: string;
  title: string;
  organism: string;
  topic: string;
  method: Method;
  date: string;
  text: string;
}

export class CollectError extends Error {}

const run = promisify(execFile);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MIN_TEXT = 600;
const MAX_CHUNKS = 200;

export const today = () => new Date().toISOString().slice(0, 10);

// curl vérifie les certificats avec le magasin du système, qui complète les chaînes
// incomplètes de certains sites (oncf.ma) sans désactiver la vérification.
async function download(url: string): Promise<Buffer> {
  const { stdout } = await run(
    'curl',
    ['-sSL', '--fail', '-m', '40', '--proto', '=http,https', '--max-filesize', '20000000', '-A', USER_AGENT, url],
    { encoding: 'buffer', maxBuffer: 25 * 1024 * 1024 },
  );
  return stdout;
}

const BROWSERS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
];

// Pages construites par JavaScript : un navigateur sans fenêtre les affiche, puis on lit le résultat.
async function render(url: string): Promise<string> {
  const browser = process.env.BROWSER_PATH ?? BROWSERS.find((path) => existsSync(path));
  if (!browser) throw new CollectError('page en JavaScript, à collecter depuis un PC avec Edge ou Chrome (BROWSER_PATH), ou à résumer dans une fiche');
  const { stdout } = await run(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      `--user-data-dir=${join(process.cwd(), '.browser-profile')}`,
      '--virtual-time-budget=15000',
      '--dump-dom',
      url,
    ],
    { maxBuffer: 25 * 1024 * 1024, timeout: 90_000 },
  );
  return stdout;
}

export async function readPdf(data: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(pdf, { mergePages: true });
  if (text.trim().length >= 200) return text;
  // PDF scanné (images) : le modèle lit le texte.
  return callGemini(
    process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite',
    {
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Recopie fidèlement tout le texte de ce document, sans résumer ni commenter.' },
            { inlineData: { mimeType: 'application/pdf', data: data.toString('base64') } },
          ],
        },
      ],
    },
    60_000,
  );
}

const robotsCache = new Map<string, { at: number; text: string }>();
async function robotsFor(url: URL): Promise<string> {
  const cached = robotsCache.get(url.origin);
  if (cached && Date.now() - cached.at < 3_600_000) return cached.text;
  const text = await download(`${url.origin}/robots.txt`)
    .then((b) => b.toString('utf8'))
    .catch((e: Error) => {
      if (/error: 404/i.test(e.message)) return '';
      throw new CollectError('robots.txt illisible : on ne collecte pas');
    });
  robotsCache.set(url.origin, { at: Date.now(), text });
  return text;
}

// Seules des adresses publiques nommées : jamais la machine locale ni une adresse IP.
export function assertPublicUrl(address: string): URL {
  const url = new URL(address);
  const name = url.hostname;
  if (!/^https?:$/.test(url.protocol) || !/\.(ma|com|org|net)$/i.test(name) || url.username) {
    throw new CollectError('adresse non acceptée : un site public en .ma, .com, .org ou .net');
  }
  return url;
}

// Sites qui refusaient les robots lors de l'audit (data/sources-audit.json). La liste reste valable
// même si leur robots.txt disparaît un moment (maintenance, page d'erreur).
const REFUSING = [
  'idarati.ma', 'habous.gov.ma', 'tram-way.ma', 'cnss.ma', 'cnops.org.ma', 'service-public.ma', 'passeport.ma',
  'consulat.ma', 'diplomatie.ma', 'marocainsdumonde.gov.ma', 'social.gov.ma', 'tax.gov.ma', 'tgr.gov.ma',
  'onda.ma', 'rsu.ma',
];

export function isRefusing(host: string): boolean {
  return REFUSING.some((site) => host === site || host.endsWith(`.${site}`));
}

export async function collectPage(address: string): Promise<{ title: string; text: string }> {
  const url = assertPublicUrl(address);
  if (isRefusing(url.hostname.toLowerCase())) {
    throw new CollectError('ce site refuse la collecte automatique : saisissez une fiche à la main');
  }
  if (!canCollect(await robotsFor(url), url.pathname + url.search)) {
    throw new CollectError('ce site interdit la collecte (robots.txt) : saisissez une fiche à la main');
  }
  const data = await download(url.href).catch(() => {
    throw new CollectError('page inaccessible (le site refuse ou ne répond pas)');
  });
  if (data.subarray(0, 5).toString() === '%PDF-') return { title: '', text: await readPdf(data) };

  const page = extractHtml(data.toString('utf8'));
  if (page.text.length >= MIN_TEXT) return page;
  const rendered = extractHtml(await render(url.href));
  return rendered.text.length > page.text.length ? rendered : page;
}

async function embedWithRetry(texts: string[]): Promise<number[][]> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await embed(texts, 'RETRIEVAL_DOCUMENT');
    } catch (error) {
      if (attempt === 5) throw error;
      await sleep(30_000); // quota gratuit : on attend
    }
  }
}

// Une adresse = un document : l'enregistrer de nouveau remplace l'ancien.
export async function saveDocument(pool: pg.Pool, doc: Doc): Promise<number | 'unchanged'> {
  const text = doc.text.trim();
  if (text.length < 100) throw new CollectError('texte trop court (moins de 100 caractères)');
  const parts = chunk(text);
  if (parts.length > MAX_CHUNKS) throw new CollectError('document trop long : découpez-le');

  const hash = createHash('sha256').update(`${doc.title}\n${doc.topic}\n${text}`).digest('hex');
  const known = await pool.query('SELECT hash FROM documents WHERE url = $1', [doc.url]);
  if (known.rows[0]?.hash === hash) return 'unchanged';

  const vectors: number[][] = [];
  for (let i = 0; i < parts.length; i += 20) {
    // Le titre accompagne chaque passage : il porte souvent le sujet de la page.
    vectors.push(...(await embedWithRetry(parts.slice(i, i + 20).map((p) => `${doc.title}\n${p}`))));
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM documents WHERE url = $1', [doc.url]);
    const { rows } = await client.query(
      `INSERT INTO documents (url, title, organism, topic, method, collected_at, hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [doc.url, doc.title, doc.organism, doc.topic, doc.method, doc.date, hash],
    );
    for (const [position, content] of parts.entries()) {
      await client.query('INSERT INTO chunks (document_id, position, content, embedding) VALUES ($1, $2, $3, $4)', [
        rows[0].id,
        position,
        content,
        JSON.stringify(vectors[position]),
      ]);
    }
    await client.query('COMMIT');
    return parts.length;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
