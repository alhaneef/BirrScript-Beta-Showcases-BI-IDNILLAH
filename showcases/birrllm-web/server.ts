/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLM Alpha1 fullstack web showcase: streaming grounded chat over the vendored engine.
 * Production discipline: input size caps, per-IP rate limiting, no secrets, no external
 * network calls, honest citations, graceful degradation. Fully offline after boot.
 */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { BirrLLMAlpha1 } from "./engine/src/index.js";

const MAX_MESSAGE_CHARS = 2000;
const MAX_SESSION_EVENTS = 500;
const RATE_LIMIT_MAX = 30; // requests
const RATE_LIMIT_WINDOW_MS = 60_000; // per minute

const appDir = path.dirname(fileURLToPath(import.meta.url));
const engine = new BirrLLMAlpha1({
  corpusDir: path.join(appDir, "engine", "corpus"),
  maxAnswerChars: 2200,
});

interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

function rateLimit(ip: string): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    if (rateBuckets.size > 10_000) {
      // defensive: evict expired buckets so the map never grows unbounded
      for (const [k, b] of rateBuckets) if (b.resetAt < now) rateBuckets.delete(k);
    }
    return { ok: true, retryAfter: 0 };
  }
  if (bucket.count >= RATE_LIMIT_MAX) {
    return { ok: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count++;
  return { ok: true, retryAfter: 0 };
}

const app = new Hono();

// ---------- API ----------

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    service: "birrllm-web",
    engine: "BirrLLM Alpha1",
    uptimeMs: Math.round(process.uptime() * 1000),
  }),
);

app.get("/api/stats", (c) => {
  const s = engine.stats();
  return c.json({
    corpusEntries: s.corpusEntries,
    packs: s.packs.length,
    packNames: s.packs,
    memory: s.memory,
    persona: "BirrLLM Alpha1",
  });
});

app.post("/api/chat", async (c) => {
  const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const limit = rateLimit(ip);
  if (!limit.ok) {
    return c.json({ error: "Too many requests. Please wait a moment." }, 429, {
      "Retry-After": String(limit.retryAfter),
    });
  }

  let body: { message?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length === 0) return c.json({ error: "Message is empty." }, 400);
  if (message.length > MAX_MESSAGE_CHARS) {
    return c.json({ error: `Message too long (max ${MAX_MESSAGE_CHARS} characters).` }, 413);
  }

  const response = await engine.ask(message);
  return c.json({
    text: response.text,
    citations: response.citations,
    toolsUsed: response.toolsUsed.map((t) => ({ tool: t.tool, output: t.output, ok: t.ok })),
    intent: response.intent,
  });
});

app.post("/api/chat/stream", async (c) => {
  const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const limit = rateLimit(ip);
  if (!limit.ok) {
    return c.json({ error: "Too many requests. Please wait a moment." }, 429, {
      "Retry-After": String(limit.retryAfter),
    });
  }

  let body: { message?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length === 0) return c.json({ error: "Message is empty." }, 400);
  if (message.length > MAX_MESSAGE_CHARS) {
    return c.json({ error: `Message too long (max ${MAX_MESSAGE_CHARS} characters).` }, 413);
  }

  c.header("Content-Type", "text/event-stream");
  c.header("Cache-Control", "no-cache");
  c.header("Connection", "keep-alive");

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const send = (event: string, data: unknown): void => {
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      try {
        send("start", { persona: "BirrLLM Alpha1" });
        const streamer = engine.askStream(message);
        for (;;) {
          const next = await streamer.next();
          if (next.done) {
            const final = next.value;
            send("final", {
              text: final.text,
              citations: final.citations,
              toolsUsed: final.toolsUsed.map((t) => ({ tool: t.tool, output: t.output, ok: t.ok })),
              intent: final.intent,
            });
            break;
          }
          send("delta", { chunk: next.value });
        }
      } catch {
        send("final", {
          text: "Something went wrong composing the answer. Please try again, Bi'idniLLAH.",
          citations: [],
          toolsUsed: [],
          intent: "general",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
});

app.get("/api/reset", (c) => {
  engine.resetMemory();
  return c.json({ ok: true, message: "Conversation memory cleared." });
});

// ---------- Static UI ----------

app.use("/*", serveStatic({ root: path.join(appDir, "public") }));
app.get("/", (c) => c.redirect("/index.html"));

const port = Number(process.env.PORT ?? 3000);

serve({ fetch: app.fetch, port }, (info) => {
  const s = engine.stats();
  console.log(
    `BismiLLAH. BirrLLM Alpha1 web showcase serving on port ${info.port}. Corpus: ${s.corpusEntries} entries across ${s.packs.length} packs. Fully offline, AlhamduliLLAH.`,
  );
});

export default app;

// Astaghfirullaaha wa atoobu ilayh.
