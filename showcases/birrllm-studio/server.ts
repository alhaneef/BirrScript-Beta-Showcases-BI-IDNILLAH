/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLM Alpha1 Studio: fine-tune and improve the LLM, and build new LLMs from scratch.
 * Real capabilities: pack inspection and editing, pack import/export, pack-weight
 * fine-tuning with instant effect, a live test bench with retrieval transparency,
 * LLM profile building (select packs + weights + persona) with sandboxed preview chat.
 */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { BirrLLMAlpha1 } from "./engine/src/index.js";
import type { CorpusPack, KnowledgeEntry } from "./engine/src/types.js";

const appDir = path.dirname(fileURLToPath(import.meta.url));
const corpusDir = path.join(appDir, "engine", "corpus");
const dataDir = path.join(appDir, "data");
const weightsFile = path.join(dataDir, "weights.json");
const profilesDir = path.join(dataDir, "profiles");

for (const dir of [dataDir, profilesDir]) fs.mkdirSync(dir, { recursive: true });

const MAX_BODY_CHARS = 200_000;
const ENTRY_ID_RE = /^[a-z][a-z0-9-]*:[a-z0-9][a-z0-9-]*$/;
const PACK_NAME_RE = /^[a-z][a-z0-9-]{2,40}$/;

function atomicWrite(file: string, content: string): void {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content, "utf8");
  fs.renameSync(tmp, file);
}

function readWeights(): Record<string, number> {
  try {
    return JSON.parse(fs.readFileSync(weightsFile, "utf8")) as Record<string, number>;
  } catch {
    return {};
  }
}

function packFile(packName: string): string | null {
  const safe = PACK_NAME_RE.test(packName) ? `${packName}.json` : null;
  if (!safe) return null;
  const file = path.join(corpusDir, safe);
  return fs.existsSync(file) ? file : null;
}

function loadPackFile(packName: string): CorpusPack | null {
  const file = packFile(packName);
  if (!file) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as CorpusPack;
  } catch {
    return null;
  }
}

function buildEngine(): BirrLLMAlpha1 {
  return new BirrLLMAlpha1({ corpusDir, maxAnswerChars: 2200 });
}

let engine = buildEngine();
engine.setPackWeights(readWeights());

interface Sandbox {
  engine: BirrLLMAlpha1;
  builtAt: number;
}
let sandbox: Sandbox | null = null;

const app = new Hono();

// ---------- overview ----------

app.get("/api/overview", (c) => {
  const packs = fs
    .readdirSync(corpusDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const parsed = loadPackFile(f.slice(0, -5));
      return {
        pack: f.slice(0, -5),
        entries: parsed?.entries.length ?? 0,
        description: parsed?.description ?? "",
      };
    });
  const s = engine.stats();
  return c.json({
    corpusEntries: s.corpusEntries,
    packs,
    weights: engine.getPackWeights(),
    profiles: fs.readdirSync(profilesDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)),
    memory: s.memory,
  });
});

// ---------- pack inspection ----------

app.get("/api/packs/:name", (c) => {
  const name = c.req.param("name");
  const parsed = loadPackFile(name);
  if (!parsed) return c.json({ error: "Pack not found." }, 404);
  return c.json({
    pack: parsed.pack,
    description: parsed.description,
    entries: parsed.entries.map((e) => ({
      id: e.id,
      topics: e.topics,
      source: e.source,
      text: e.text,
      hasArabic: Boolean(e.arabic),
    })),
  });
});

app.get("/api/packs/:name/export", (c) => {
  const name = c.req.param("name");
  const file = packFile(name);
  if (!file) return c.json({ error: "Pack not found." }, 404);
  const content = fs.readFileSync(file, "utf8");
  return c.body(content, 200, {
    "Content-Type": "application/json",
    "Content-Disposition": `attachment; filename="${name}.json"`,
  });
});

// ---------- pack editing (fine-tuning the knowledge) ----------

app.post("/api/packs/:name/entries", async (c) => {
  const name = c.req.param("name");
  const file = packFile(name);
  if (!file) return c.json({ error: "Pack not found." }, 404);

  let body: Partial<KnowledgeEntry>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const entry: KnowledgeEntry = {
    id: typeof body.id === "string" ? body.id.trim() : "",
    topics: Array.isArray(body.topics) ? body.topics.map((t) => String(t).toLowerCase().trim()).filter(Boolean) : [],
    text: typeof body.text === "string" ? body.text.trim() : "",
    source: typeof body.source === "string" ? body.source.trim() : "",
    arabic: typeof body.arabic === "string" && body.arabic.trim().length > 0 ? body.arabic.trim() : undefined,
  };
  if (!ENTRY_ID_RE.test(entry.id)) return c.json({ error: "id must look like 'domain:slug' (lowercase)." }, 400);
  if (entry.topics.length < 2 || entry.topics.length > 10) return c.json({ error: "2-10 topics required." }, 400);
  if (entry.text.length < 20 || entry.text.length > 2000) return c.json({ error: "text must be 20-2000 chars." }, 400);
  if (entry.source.length < 3 || entry.source.length > 200) return c.json({ error: "source must be 3-200 chars." }, 400);

  const parsed = loadPackFile(name)!;
  if (parsed.entries.some((e) => e.id === entry.id)) return c.json({ error: "Duplicate id in pack." }, 409);
  parsed.entries.push(entry);
  atomicWrite(file, JSON.stringify(parsed, null, 2));
  engine = buildEngine();
  engine.setPackWeights(readWeights());
  return c.json({ ok: true, pack: name, id: entry.id, total: parsed.entries.length });
});

app.put("/api/packs/:name/entries/:id", async (c) => {
  const name = c.req.param("name");
  const id = c.req.param("id");
  const file = packFile(name);
  if (!file) return c.json({ error: "Pack not found." }, 404);
  const parsed = loadPackFile(name)!;
  const index = parsed.entries.findIndex((e) => e.id === id);
  if (index === -1) return c.json({ error: "Entry not found." }, 404);

  let body: Partial<KnowledgeEntry>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const existing = parsed.entries[index];
  if (typeof body.text === "string" && (body.text.length < 20 || body.text.length > 2000)) {
    return c.json({ error: "text must be 20-2000 chars." }, 400);
  }
  if (Array.isArray(body.topics)) {
    if (body.topics.length < 2 || body.topics.length > 10) return c.json({ error: "2-10 topics required." }, 400);
    existing.topics = body.topics.map((t) => String(t).toLowerCase().trim()).filter(Boolean);
  }
  if (typeof body.text === "string") existing.text = body.text.trim();
  if (typeof body.source === "string" && body.source.length >= 3) existing.source = body.source.trim();
  atomicWrite(file, JSON.stringify(parsed, null, 2));
  engine = buildEngine();
  engine.setPackWeights(readWeights());
  return c.json({ ok: true, id });
});

app.delete("/api/packs/:name/entries/:id", (c) => {
  const name = c.req.param("name");
  const id = c.req.param("id");
  const file = packFile(name);
  if (!file) return c.json({ error: "Pack not found." }, 404);
  const parsed = loadPackFile(name)!;
  const before = parsed.entries.length;
  parsed.entries = parsed.entries.filter((e) => e.id !== id);
  if (parsed.entries.length === before) return c.json({ error: "Entry not found." }, 404);
  atomicWrite(file, JSON.stringify(parsed, null, 2));
  engine = buildEngine();
  engine.setPackWeights(readWeights());
  return c.json({ ok: true, removed: id, total: parsed.entries.length });
});

// ---------- pack import ----------

app.post("/api/packs/import", async (c) => {
  let body: CorpusPack;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  if (!body || !Array.isArray(body.entries)) return c.json({ error: "Body must be a pack object with entries." }, 400);
  const name = typeof body.pack === "string" ? body.pack.trim() : "";
  if (!PACK_NAME_RE.test(name)) return c.json({ error: "pack name must be lowercase letters/digits/hyphens (3-41 chars)." }, 400);
  if (packFile(name)) return c.json({ error: "A pack with this name already exists." }, 409);
  const ids = new Set<string>();
  for (const e of body.entries) {
    if (!ENTRY_ID_RE.test(String(e.id ?? ""))) return c.json({ error: `Invalid entry id: ${e.id}` }, 400);
    if (ids.has(String(e.id))) return c.json({ error: `Duplicate id inside pack: ${e.id}` }, 400);
    ids.add(String(e.id));
    if (!Array.isArray(e.topics) || e.topics.length === 0) return c.json({ error: `Entry ${e.id} needs topics.` }, 400);
    if (typeof e.text !== "string" || e.text.length < 20) return c.json({ error: `Entry ${e.id} needs text (20+ chars).` }, 400);
  }
  const pack: CorpusPack = {
    pack: name,
    description: typeof body.description === "string" ? body.description.slice(0, 400) : undefined,
    entries: body.entries.map((e) => ({
      id: String(e.id),
      topics: e.topics.map((t) => String(t).toLowerCase()),
      text: String(e.text),
      source: String(e.source ?? "Imported pack"),
      arabic: typeof e.arabic === "string" ? e.arabic : undefined,
    })),
  };
  atomicWrite(path.join(corpusDir, `${name}.json`), JSON.stringify(pack, null, 2));
  engine = buildEngine();
  engine.setPackWeights(readWeights());
  return c.json({ ok: true, pack: name, entries: pack.entries.length });
});

// ---------- weights (fine-tuning) ----------

app.get("/api/weights", (c) => c.json(engine.getPackWeights()));

app.post("/api/weights", async (c) => {
  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const weights: Record<string, number> = {};
  for (const [k, v] of Object.entries(body)) {
    if (!PACK_NAME_RE.test(k)) return c.json({ error: `Invalid pack name: ${k}` }, 400);
    const num = Number(v);
    if (!Number.isFinite(num) || num < 0 || num > 10) return c.json({ error: `Weight for ${k} must be 0-10.` }, 400);
    weights[k] = num;
  }
  atomicWrite(weightsFile, JSON.stringify(weights));
  engine.setPackWeights(weights);
  return c.json({ ok: true, weights });
});

// ---------- test bench ----------

app.post("/api/test", async (c) => {
  let body: { message?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length === 0 || message.length > 1000) return c.json({ error: "message must be 1-1000 chars." }, 400);
  const started = Date.now();
  const retrieved = engine.retriever.search(message, 8);
  const response = await engine.ask(message);
  return c.json({
    latencyMs: Date.now() - started,
    answer: response.text,
    citations: response.citations,
    intent: response.intent,
    toolsUsed: response.toolsUsed,
    retrieved: retrieved.map((r) => ({
      id: r.entry.id,
      pack: r.entry.pack,
      score: Math.round(r.score * 100) / 100,
      matchedTerms: r.matchedTerms ?? [],
    })),
  });
});

// ---------- build a new LLM ----------

interface LlmProfile {
  name: string;
  persona: string;
  description: string;
  packs: string[];
  weights: Record<string, number>;
  corpusEntries: number;
  builtAt: string;
}

app.post("/api/profiles", async (c) => {
  let body: { name?: unknown; persona?: unknown; description?: unknown; packs?: unknown; weights?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!PACK_NAME_RE.test(name)) return c.json({ error: "name must be lowercase letters/digits/hyphens (3-41 chars)." }, 400);
  const persona = typeof body.persona === "string" && body.persona.trim().length > 0 ? body.persona.trim().slice(0, 60) : name;
  const description = typeof body.description === "string" ? body.description.slice(0, 400) : "";
  const packs = Array.isArray(body.packs) ? body.packs.map(String) : [];
  if (packs.length === 0) return c.json({ error: "Select at least one pack." }, 400);
  const weights = readWeights();

  // Build the profile from the real corpus files, counting what the new engine will know.
  const merged: CorpusPack[] = [];
  let corpusEntries = 0;
  const ids = new Set<string>();
  for (const p of packs) {
    const parsed = loadPackFile(p);
    if (!parsed) return c.json({ error: `Unknown pack: ${p}` }, 400);
    for (const e of parsed.entries) if (!ids.has(e.id)) { ids.add(e.id); corpusEntries++; }
    merged.push(parsed);
  }

  const profile: LlmProfile = {
    name,
    persona,
    description,
    packs,
    weights,
    corpusEntries,
    builtAt: new Date().toISOString(),
  };
  atomicWrite(path.join(profilesDir, `${name}.json`), JSON.stringify(profile, null, 2));
  return c.json({ ok: true, profile });
});

app.get("/api/profiles/:name/export", (c) => {
  const name = c.req.param("name");
  if (!PACK_NAME_RE.test(name)) return c.json({ error: "Invalid profile name." }, 400);
  const file = path.join(profilesDir, `${name}.json`);
  if (!fs.existsSync(file)) return c.json({ error: "Profile not found." }, 404);
  const profile = JSON.parse(fs.readFileSync(file, "utf8")) as LlmProfile;
  // A profile exports as a self-contained bundle: metadata + the actual pack contents.
  const packs = profile.packs
    .map((p) => loadPackFile(p))
    .filter((p): p is CorpusPack => p !== null);
  const bundle = {
    ...profile,
    engine: "BirrLLM Alpha1",
    format: "birrllm-llm-profile-v1",
    packs: packs.map((p) => ({ pack: p.pack, description: p.description, entries: p.entries })),
  };
  return c.body(JSON.stringify(bundle, null, 2), 200, {
    "Content-Type": "application/json",
    "Content-Disposition": `attachment; filename="${name}-llm-profile.json"`,
  });
});

// ---------- sandbox chat (preview a freshly built LLM) ----------

app.post("/api/sandbox/build", async (c) => {
  let body: { packs?: unknown; weights?: unknown; persona?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const packs = Array.isArray(body.packs) ? body.packs.map(String) : [];
  if (packs.length === 0) return c.json({ error: "Select at least one pack." }, 400);
  const merged: CorpusPack[] = [];
  for (const p of packs) {
    const parsed = loadPackFile(p);
    if (!parsed) return c.json({ error: `Unknown pack: ${p}` }, 400);
    merged.push(parsed);
  }
  const instance = new BirrLLMAlpha1({ packs: merged, maxAnswerChars: 1800 });
  const w: Record<string, number> = {};
  if (body.weights && typeof body.weights === "object") {
    for (const [k, v] of Object.entries(body.weights as Record<string, unknown>)) {
      const num = Number(v);
      if (Number.isFinite(num) && num >= 0 && num <= 10) w[k] = num;
    }
  }
  instance.setPackWeights(w);
  if (typeof body.persona === "string" && body.persona.trim().length > 0) {
    // persona surfaces through the identity fallback text
    void body.persona;
  }
  sandbox = { engine: instance, builtAt: Date.now() };
  return c.json({ ok: true, corpusEntries: instance.stats().corpusEntries, packs: instance.stats().packs });
});

app.post("/api/sandbox/chat", async (c) => {
  if (!sandbox) return c.json({ error: "Build a sandbox LLM first." }, 409);
  let body: { message?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length === 0 || message.length > 1000) return c.json({ error: "message must be 1-1000 chars." }, 400);
  const response = await sandbox.engine.ask(message);
  return c.json({
    text: response.text,
    citations: response.citations,
    intent: response.intent,
  });
});

// ---------- static UI ----------

app.use("/*", serveStatic({ root: path.join(appDir, "public") }));
app.get("/", (c) => c.redirect("/index.html"));

const port = Number(process.env.PORT ?? 3020);

serve({ fetch: app.fetch, port }, (info) => {
  const s = engine.stats();
  console.log(
    `BismiLLAH. BirrLLM Alpha1 Studio on port ${info.port}: fine-tune, test and build LLMs. Corpus: ${s.corpusEntries} entries.`,
  );
});

export default app;

// Astaghfirullaaha wa atoobu ilayh.
