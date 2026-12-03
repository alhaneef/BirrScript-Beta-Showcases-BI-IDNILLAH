/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * compile-store.ts — compiles ALL raw real datasets into the compact binary knowledge
 * store (SQLite + FTS5 external-content index). This is the BirrLLM Alpha1 grounding
 * medium: NO growing JSON files — a single indexed database with BM25 ranking, snippets,
 * and constant-memory query execution on low-resource devices.
 *
 * Inputs (all real, downloaded by download/fetch_*.py|sh):
 *   raw/quran/<edition>.json        — fawazahmed0/quran-api: {quran: [{chapter, verse, text}]}
 *   raw/hadith/<edition>.json       — fawazahmed0/hadith-api: {hadiths: [{hadithnumber, text, grades, ...}]}
 *   raw/wiki/simplewiki-docs.jsonl  — full Simple English Wikipedia: {title, text}
 *   raw/benchmarks/triviaqa-validation.jsonl — {question, answer:{value, aliases}}
 *   raw/benchmarks/squad-validation.jsonl    — {title, context, question, answers}
 *   raw/benchmarks/mbpp-sanitized-train.jsonl — {task_id, prompt, code, test_list}
 *   corpus/*.json (legacy packs)    — {pack, description, entries:[{id, topics, text, source}]}
 *
 * Usage: bun tools/compile-store.ts [--raw DIR] [--out FILE] [--compact]
 * Astaghfirullaaha wa atoobu ilayh.
 */
import { Database } from "bun:sqlite";
import * as fs from "node:fs";
import * as path from "node:path";

const ENGINE_DIR = path.resolve(import.meta.dir, "..");
const DEFAULT_RAW = path.resolve(ENGINE_DIR, "../../../download/raw");
const DEFAULT_OUT = path.join(ENGINE_DIR, "store", "birr-knowledge.db");

// ---- CLI args ----
const argv = process.argv.slice(2);
const argOf = (name: string, fallback: string): string => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : fallback;
};
const RAW_DIR = argOf("--raw", DEFAULT_RAW);
const OUT_FILE = argOf("--out", DEFAULT_OUT);
const COMPACT = argv.includes("--compact");

// Compact profile: smaller store for low-disk devices (native packaging)
const WIKI_MAX_DOCS = COMPACT ? 120000 : Number.MAX_SAFE_INTEGER;
const WIKI_MAX_BODY = COMPACT ? 1200 : 2400;

const die = (msg: string): never => { console.error(`[compile] FATAL: ${msg}`); process.exit(1); };

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
if (fs.existsSync(OUT_FILE)) fs.rmSync(OUT_FILE);
for (const suffix of ["-wal", "-shm"]) if (fs.existsSync(OUT_FILE + suffix)) fs.rmSync(OUT_FILE + suffix);

const db = new Database(OUT_FILE, { create: true });
db.exec("PRAGMA journal_mode = OFF");
db.exec("PRAGMA synchronous = OFF");
db.exec("PRAGMA cache_size = -16000"); // 64MB during build only
db.exec("PRAGMA temp_store = FILE");

db.exec(`
CREATE TABLE docs (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  domain TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  meta TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_docs_domain ON docs(domain);
CREATE INDEX idx_docs_source ON docs(source);
CREATE VIRTUAL TABLE docs_fts USING fts5(title, body, content='docs', content_rowid='id');
CREATE TABLE store_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

const insDoc = db.prepare("INSERT INTO docs (source, domain, title, subtitle, body, meta) VALUES (?, ?, ?, ?, ?, ?)");
const insFts = db.prepare("INSERT INTO docs_fts (rowid, title, body) VALUES (?, ?, ?)");

let committed = 0;
const counts: Record<string, number> = {};

function addDoc(source: string, domain: string, title: string, subtitle: string, body: string, meta: Record<string, unknown> = {}): void {
  if (!body || body.trim().length < 2) return;
  insDoc.run(source, domain, title, subtitle, body, JSON.stringify(meta));
  const rowid = insDoc.lastInsertRowid as number;
  insFts.run(rowid, title, body);
  committed++;
  if (committed % 20000 === 0) {
    db.exec("COMMIT; BEGIN");
    console.log(`[compile] ${committed} docs committed...`);
  }
}

function count(source: string, n: number): void { counts[source] = (counts[source] ?? 0) + n; }

db.exec("BEGIN");

// ============ 1. QUR'AN (authentic: Arabic + translations + tafaaseer) ============
const quranDir = path.join(RAW_DIR, "quran");
if (!fs.existsSync(quranDir)) die(`missing ${quranDir} — run download/fetch_islamic.sh first`);
const quranFiles = fs.readdirSync(quranDir).filter((f) => f.endsWith(".json"));
console.log(`[quran] ${quranFiles.length} editions`);

for (const file of quranFiles) {
  const edition = file.replace(/\.json$/, "");
  let data: { quran?: Array<{ chapter: number; verse: number; text: string }> };
  try { data = JSON.parse(fs.readFileSync(path.join(quranDir, file), "utf8")); } catch { continue; }
  const ayahs = data.quran;
  if (!Array.isArray(ayahs) || ayahs.length < 6000) continue;
  // detect script from the first substantive ayah: Arabic script vs Latin transliteration
  const probe = (ayahs.find((a) => a?.text && a.text.length > 20)?.text ?? "");
  let arabicScript = false;
  for (const ch of probe) {
    const c = ch.codePointAt(0) ?? 0;
    if (c >= 0x0600 && c <= 0x06ff) { arabicScript = true; break; }
  }
  const domain = arabicScript ? "quran-ar" : edition.startsWith("eng") ? "quran-en" : edition.startsWith("ara") ? "quran-translit" : "quran-other";
  const bySurah = new Map<number, string[]>();
  for (const a of ayahs) {
    if (typeof a?.text !== "string") continue;
    addDoc("quran", domain, `Quran ${a.chapter}:${a.verse}`, edition, a.text, { ch: a.chapter, v: a.verse, edition });
    const arr = bySurah.get(a.chapter) ?? [];
    arr.push(`${a.verse}. ${a.text}`);
    bySurah.set(a.chapter, arr);
  }
  for (const [ch, verses] of bySurah) {
    addDoc("quran", domain, `Surah ${ch} (${edition})`, edition, verses.join(" "), { ch, edition, kind: "surah" });
  }
  count("quran:" + edition, ayahs.length);
}
console.log(`[quran] done: ${committed} docs so far`);

// ============ 2. HADITH (authentic collections, Arabic + English) ============
const hadithDir = path.join(RAW_DIR, "hadith");
const hadithFiles = fs.existsSync(hadithDir) ? fs.readdirSync(hadithDir).filter((f) => f.endsWith(".json")) : [];
console.log(`[hadith] ${hadithFiles.length} editions`);
for (const file of hadithFiles) {
  const edition = file.replace(/\.json$/, "");
  const isEng = edition.startsWith("eng");
  const domain = isEng ? "hadith-en" : "hadith-ar";
  type Hadith = { hadithnumber?: unknown; text?: string; grades?: Array<{ name?: string; grade?: string }> };
  let data: { hadiths?: Hadith[] };
  try { data = JSON.parse(fs.readFileSync(path.join(hadithDir, file), "utf8")); } catch { continue; }
  const hadiths = data.hadiths;
  if (!Array.isArray(hadiths)) continue;
  let n = 0;
  for (const h of hadiths) {
    if (typeof h?.text !== "string" || h.text.length < 20) continue;
    const num = String(h.hadithnumber ?? "");
    const grades = Array.isArray(h.grades) ? h.grades.filter((g) => g?.grade).map((g) => `${g.name}: ${g.grade}`).join("; ") : "";
    addDoc("hadith", domain, `Hadith ${edition} ${num}`, grades, h.text, { collection: edition, num, grades });
    n++;
  }
  count("hadith:" + edition, n);
}
console.log(`[hadith] done: ${committed} docs so far`);

const benchDir = path.join(RAW_DIR, "benchmarks");

// ============ 3. WIKIPEDIA (Simple English, full dump) ============
const wikiFile = path.join(RAW_DIR, "wiki", "simplewiki-docs.jsonl");
const wikiSubFile = path.join(RAW_DIR, "benchmarks", "wiki-simple-subset.jsonl");
let wikiN = 0;

// Streaming line reader: constant memory over arbitrarily large JSONL dumps
function* streamLines(file: string): Generator<string> {
  const fd = fs.openSync(file, "r");
  const buf = Buffer.alloc(8 * 1024 * 1024);
  let carry = "";
  let read = 0;
  while ((read = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
    const chunk = carry + buf.toString("utf8", 0, read);
    const parts = chunk.split("\n");
    carry = parts.pop() ?? "";
    for (const line of parts) yield line;
  }
  if (carry.length > 0) yield carry;
  fs.closeSync(fd);
}

function ingestWikiDocs(file: string, label: string): void {
  let lineNo = 0;
  for (const line of streamLines(file)) {
    lineNo++;
    if (!line || wikiN >= WIKI_MAX_DOCS) continue;
    try {
      const d = JSON.parse(line) as { title?: string; text?: string };
      if (!d?.title || !d?.text) continue;
      const body = d.text.replace(/\n+/g, " ").slice(0, WIKI_MAX_BODY);
      if (body.length < 200) continue;
      addDoc("wiki", "wiki", d.title, label, body, { title: d.title });
      wikiN++;
    } catch { /* skip malformed line */ }
    if (lineNo % 50000 === 0) console.log(`[wiki] ${lineNo} lines scanned, ${wikiN} ingested`);
  }
}

if (fs.existsSync(wikiFile)) {
  console.log("[wiki] ingesting FULL dump (streamed, constant memory)");
  ingestWikiDocs(wikiFile, "Simple English Wikipedia");
  count("wiki", wikiN);
} else if (fs.existsSync(wikiSubFile)) {
  console.log("[wiki] full dump missing — ingesting rows-API subset (full articles)");
  ingestWikiDocs(wikiSubFile, "Wikipedia (Simple)");
  count("wiki", wikiN);
}
console.log(`[wiki] done: ${wikiN} docs, ${committed} total`);

// ============ 4. BROAD KNOWLEDGE Q&A (TriviaQA + SQuAD, real sourced data) ============
const ingestJsonlGeneric = (p2: string, fn: (d: Record<string, unknown>) => void): number => {
  if (!fs.existsSync(p2)) return 0;
  let n = 0;
  for (const line of fs.readFileSync(p2, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { fn(JSON.parse(line) as Record<string, unknown>); n++; } catch { /* skip */ }
  }
  return n;
};

const ingestJsonl = (file: string, fn: (d: Record<string, unknown>) => void): number => {
  const p = path.join(benchDir, file);
  if (!fs.existsSync(p)) return 0;
  let n = 0;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { fn(JSON.parse(line) as Record<string, unknown>); n++; } catch { /* skip */ }
  }
  return n;
};

const triviaN = ingestJsonl("triviaqa-validation.jsonl", (d) => {
  const q = d.question as string;
  const ans = d.answer as { value?: string; aliases?: string[] } | undefined;
  if (!q || !ans?.value) return;
  const alias = Array.isArray(ans.aliases) ? ans.aliases.slice(0, 6).join("; ") : "";
  addDoc("trivia", "knowledge", q.slice(0, 160), "TriviaQA", `Question: ${q}\nAnswer: ${ans.value}${alias ? `\nAlso accepted: ${alias}` : ""}`, { answer: ans.value });
});
count("trivia", triviaN);

const squadN = ingestJsonl("squad-validation.jsonl", (d) => {
  const q = d.question as string;
  const ctx = d.context as string;
  const answers = d.answers as { text?: string[] } | undefined;
  if (!q || !ctx) return;
  const ansText = answers?.text?.[0] ?? "";
  addDoc("squad", "knowledge", `${d.title ?? ""} — ${q.slice(0, 120)}`, "SQuAD", `${ctx}\n\nQuestion: ${q}\nAnswer: ${ansText}`, { answer: ansText, title: d.title });
});
count("squad", squadN);

// ============ 4b. TRAIN-SPLIT GROUNDING (official train corpora only; test stays held-out) ============
const ingestTrainMcq = (file: string, domain: string, tag: string, opts: { support?: boolean } = {}): number => {
  const p2 = path.join(benchDir, file);
  if (!fs.existsSync(p2)) return 0;
  let n = 0;
  for (const line of fs.readFileSync(p2, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const d = JSON.parse(line) as Record<string, unknown>;
      if (opts.support && typeof d.support === "string" && (d.support as string).length > 80) {
        addDoc(tag, domain, String(d.question ?? "").slice(0, 140), tag + " (train)", String(d.support), {});
      }
      const question = String(d.question ?? "");
      const choices = (d.choices as { text?: string[] } | undefined)?.text ?? [];
      const labels = (d.choices as { label?: string[] } | undefined)?.label ?? [];
      let answer = "";
      if (typeof d.answer === "number" && Array.isArray(choices)) answer = String(choices[d.answer] ?? "");
      else if (typeof d.correct_answer === "string") answer = String(d.correct_answer);
      else if (typeof d.answerKey === "string" && Array.isArray(labels)) {
        const i = labels.indexOf(d.answerKey);
        answer = i >= 0 && Array.isArray(choices) ? String(choices[i] ?? "") : "";
      }
      if (!question || !answer) continue;
      addDoc(tag, domain, question.slice(0, 140), tag + " (train)", `Question: ${question}\nAnswer: ${answer}`, {});
      n++;
    } catch { /* skip */ }
  }
  return n;
};

const sciqGround = ingestJsonlGeneric(path.join(benchDir, "sciq-grounding.jsonl"), (d) => {
  const q = String(d.question ?? "");
  const support = String(d.support ?? "");
  const correct = String(d.correct ?? "");
  if (q && correct) {
    addDoc("sciq-train", "science", q.slice(0, 140), "SciQ (train)", `Question: ${q}\nAnswer: ${correct}`, {});
  }
  if (support.length > 80) {
    addDoc("sciq-train", "science", q.slice(0, 140), "SciQ (train) support", support, {});
  }
});

const mmluAuxN = ingestTrainMcq("mmlu-aux-train.jsonl", "knowledge", "mmlu-aux", {});
const csqaTrainN = ingestTrainMcq("commonsenseqa-train.jsonl", "knowledge", "csqa-train", {});
const obqaTrainN = ingestTrainMcq("openbookqa-train.jsonl", "science", "obqa-train", {});
count("sciq-ground", sciqGround);
count("mmlu-aux", mmluAuxN);
count("csqa-train", csqaTrainN);
count("obqa-train", obqaTrainN);

// ============ 5. PROGRAMMING KNOWLEDGE (MBPP train with canonical solutions) ============
const mbppN = ingestJsonl("mbpp-sanitized-train.jsonl", (d) => {
  const prompt = d.prompt as string;
  const code = d.code as string;
  const tests = d.test_list as string[];
  if (!prompt || !code) return;
  addDoc("mbpp", "coding", `Python task ${d.task_id}: ${prompt.slice(0, 120)}`, "MBPP", `Task: ${prompt}\nSolution (Python):\n${code}${Array.isArray(tests) && tests.length ? `\nTests:\n${tests.slice(0, 3).join("\n")}` : ""}`, { task_id: d.task_id, lang: "python" });
});
count("mbpp", mbppN);

// ============ 6. LEGACY CURATED PACKS ============
const corpusDir = path.join(ENGINE_DIR, "corpus");
let legacyN = 0;
if (fs.existsSync(corpusDir)) {
  for (const f of fs.readdirSync(corpusDir).filter((x) => x.endsWith(".json"))) {
    try {
      const pack = JSON.parse(fs.readFileSync(path.join(corpusDir, f), "utf8")) as { pack?: string; entries?: Array<{ id?: string; topics?: string[]; text?: string; source?: string }> };
      for (const e of pack.entries ?? []) {
        if (!e?.text) continue;
        const topics = Array.isArray(e.topics) ? e.topics.join("; ") : "";
        addDoc("legacy", "curated", e.id ?? f, topics || (pack.pack ?? f), e.text, { id: e.id, source: e.source, topics: e.topics });
        legacyN++;
      }
    } catch { console.warn(`[legacy] skipped ${f}`); }
  }
}
count("legacy", legacyN);

console.log("[compile] committing transaction...");
db.exec("COMMIT");
console.log("[compile] committed.");

// ============ finalize meta + integrity ============
const total = db.query("SELECT COUNT(*) as c FROM docs").get() as { c: number };
const ftsTotal = db.query("SELECT COUNT(*) as c FROM docs_fts").get() as { c: number };
console.log(`[compile] counted: docs ${total.c}, fts ${ftsTotal.c}`);
const setMeta = db.prepare("INSERT INTO store_meta (key, value) VALUES (?, ?)");
setMeta.run("built_at", new Date().toISOString());
setMeta.run("compiler", "compile-store.ts v2");
setMeta.run("compact", String(COMPACT));
setMeta.run("total_docs", String(total.c));
for (const [k, v] of Object.entries(counts)) setMeta.run("count:" + k, String(v));
setMeta.run("protocol", "BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.");
db.close();

console.log(`[compile] COMPLETE: ${total.c} docs, fts ${ftsTotal.c} rows`);
console.log(`[compile] store: ${OUT_FILE} (${(fs.statSync(OUT_FILE).size / 1024 / 1024).toFixed(1)} MB)`);
for (const [k, v] of Object.entries(counts)) console.log(`[compile]   ${k}: ${v}`);
// Astaghfirullaaha wa atoobu ilayh.
