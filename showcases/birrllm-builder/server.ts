/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-builder server: prompt -> plan -> generate -> validate -> preview/download.
 * Built apps live in built-apps/ and are served for live preview.
 */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { BirrLLMAlpha1 } from "./engine/src/index.js";
import { buildApp, type BuildResult } from "./src/build.js";

const appDir = path.dirname(fileURLToPath(import.meta.url));
const builtDir = path.join(appDir, "built-apps");
fs.mkdirSync(builtDir, { recursive: true });

const engine = new BirrLLMAlpha1({
  corpusDir: path.join(appDir, "engine", "corpus"),
  maxAnswerChars: 1400,
});

const MAX_PROMPT = 800;
const JOB_LIMIT = 50;

interface Job {
  id: string;
  prompt: string;
  language: string;
  appName: string;
  ok: boolean;
  problems: string[];
  files: BuildResult["files"];
  at: number;
}
const jobs = new Map<string, Job>();
let jobSeq = 0;

const app = new Hono();

app.get("/api/health", (c) =>
  c.json({ ok: true, service: "birrllm-builder", engine: "BirrLLM Alpha1", built: engine.stats().corpusEntries }),
);

app.post("/api/build", async (c) => {
  let body: { prompt?: unknown; language?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (prompt.length < 8) return c.json({ error: "Describe the app in at least 8 characters." }, 400);
  if (prompt.length > MAX_PROMPT) return c.json({ error: `Prompt too long (max ${MAX_PROMPT} chars).` }, 413);
  const language = typeof body.language === "string" ? body.language : undefined;

  try {
    const result = await buildApp(engine, prompt, builtDir, language);
    const id = `job-${++jobSeq}`;
    const job: Job = {
      id,
      prompt,
      language: result.plan.language,
      appName: result.appName,
      ok: result.ok,
      problems: result.problems,
      files: result.files,
      at: Date.now(),
    };
    jobs.set(id, job);
    if (jobs.size > JOB_LIMIT) {
      const first = jobs.keys().next().value;
      if (first) jobs.delete(first);
    }
    return c.json({
      id,
      appName: result.appName,
      language: result.plan.language,
      features: result.plan.features,
      tagline: result.plan.tagline,
      rationale: result.plan.rationale,
      grounding: result.grounding,
      files: result.files,
      ok: result.ok,
      problems: result.problems,
      outDir: path.relative(appDir, result.outDir),
      previewUrl: `/preview/${result.appName.replace(/[^a-z0-9-]/g, "")}/index.html`,
    });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Build failed." }, 500);
  }
});

app.get("/api/jobs", (c) => {
  return c.json({
    jobs: [...jobs.values()].sort((a, b) => b.at - a.at).map((j) => ({
      id: j.id, appName: j.appName, ok: j.ok, at: j.at, files: j.files.map((f) => f.name),
    })),
  });
});

app.get("/api/jobs/:id/files/:name", (c) => {
  const job = jobs.get(c.req.param("id"));
  if (!job) return c.json({ error: "Unknown job." }, 404);
  const name = c.req.param("name");
  const file = job.files.find((f) => f.name === name);
  if (!file) return c.json({ error: "File not found in this job." }, 404);
  // read the actual generated file from built-apps
  const dir = path.join(builtDir, job.appName);
  const full = path.join(dir, path.basename(name));
  if (!fs.existsSync(full)) return c.json({ error: "Generated file missing on disk." }, 404);
  return c.json({ name, content: fs.readFileSync(full, "utf8") });
});

// Live preview of generated apps (path-safe: only one path segment under built-apps)
app.use("/preview/*", serveStatic({ root: appDir, rewriteRequestPath: (p) => p.replace(/^\/preview/, "/built-apps") }));

app.use("/*", serveStatic({ root: path.join(appDir, "public") }));
app.get("/", (c) => c.redirect("/index.html"));

const port = Number(process.env.PORT ?? 3040);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `BismiLLAH. birrllm-builder on port ${info.port}: prompt-to-app generation with live preview. Engine: ${engine.stats().corpusEntries} grounded passages.`,
  );
});

export default app;

// Astaghfirullaaha wa atoobu ilayh.
