// Envoie le jeu de questions à plusieurs modèles Gemini et écrit un rapport à relire.
// Usage : node scripts/compare-models.mjs modele1,modele2 sortie.md   (après `npm run build`)
import { readFileSync, writeFileSync } from 'node:fs';
import { GeminiService } from '../dist/chat/gemini.service.js';
import { maskSensitive } from '../dist/chat/mask.js';

process.loadEnvFile('.env');
const models = (process.argv[2] ?? 'gemini-3.5-flash-lite,gemini-3.5-flash').split(',');
const out = process.argv[3] ?? '../docs/comparaison-modeles.md';

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (const c of text.replace(/^\uFEFF/, '')) {
    if (quoted) { if (c === '"') quoted = false; else field += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...data] = rows;
  return data.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

// Les 18 premières seulement : la comparaison reste identique à celle de docs/, et le quota gratuit suffit.
const questions = parseCsv(readFileSync('../data/test-questions.csv', 'utf8')).slice(0, 18);
const gemini = new GeminiService();
const results = {};

for (const model of models) {
  process.env.GEMINI_MODEL = model;
  results[model] = [];
  for (const q of questions) {
    const start = Date.now();
    let answer;
    for (let attempt = 0; attempt < 2 && answer === undefined; attempt++) {
      try { answer = await gemini.generate([], maskSensitive(q.question).text); }
      catch { await new Promise((r) => setTimeout(r, 15_000)); }
    }
    results[model].push({ ms: Date.now() - start, answer: answer ?? '(ÉCHEC)' });
    console.log(`${model} ${q.id} ${Date.now() - start} ms${answer === undefined ? ' ÉCHEC' : ''}`);
    await new Promise((r) => setTimeout(r, 2_000));
  }
}

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const p95 = (a) => [...a].sort((x, y) => x - y)[Math.ceil(a.length * 0.95) - 1];
let md = '# Comparaison de modèles (sans sources : on juge la langue et la prudence)\n\n';
md += '| Modèle | Médiane (ms) | p95 (ms) | Échecs |\n|---|---|---|---|\n';
for (const m of models) {
  const t = results[m].map((r) => r.ms);
  md += `| ${m} | ${median(t)} | ${p95(t)} | ${results[m].filter((r) => r.answer === '(ÉCHEC)').length} |\n`;
}
md += '\nÀ noter pour chaque réponse : langue correcte (O/N), vraie darija (O/N), prudence (rien d’inventé, O/N), issue attendue respectée (O/N).\n';
questions.forEach((q, i) => {
  md += `\n## ${q.id} · ${q.scenario} · ${q.langue}\n**Question :** ${q.question}\n\n**Issue attendue :** ${q.issue_attendue}${q.remarque ? ` (${q.remarque})` : ''}\n`;
  for (const m of models) md += `\n**${m}** (${results[m][i].ms} ms)\n\n> ${results[m][i].answer.replace(/\n+/g, '\n> ')}\n`;
});
writeFileSync(out, md, 'utf8');
console.log(`Écrit : ${out}`);
