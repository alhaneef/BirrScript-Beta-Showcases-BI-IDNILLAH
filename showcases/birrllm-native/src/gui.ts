/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLM Alpha1 native GUI mode: a fully offline local web interface bound to 127.0.0.1
 * ONLY - it never listens on the network, never calls out, and never needs the internet.
 */
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { fileURLToPath } from "node:url";
import { BirrLLMAlpha1 } from "../engine/src/index.js";
import { CORPUS_PACKS, CORPUS_STATS } from "./corpus-bundle.js";

const appDir = path.dirname(fileURLToPath(import.meta.url));

const engine = new BirrLLMAlpha1({
  packs: CORPUS_PACKS,
  memoryFile: path.join(os.homedir(), ".birrllm-alpha1-memory.json"),
  maxAnswerChars: 2200,
});

const app = new Hono();

app.get("/api/health", (c) => c.json({ ok: true, mode: "native-gui", offline: true, corpus: CORPUS_STATS }));

app.get("/api/stats", (c) => {
  const s = engine.stats();
  return c.json({ corpusEntries: s.corpusEntries, packs: s.packs.length, memory: s.memory });
});

app.post("/api/chat", async (c) => {
  let body: { message?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length === 0 || message.length > 2000) {
    return c.json({ error: "Message must be 1-2000 characters." }, 400);
  }
  const response = await engine.ask(message);
  return c.json({
    text: response.text,
    citations: response.citations,
    toolsUsed: response.toolsUsed.map((t) => ({ tool: t.tool, output: t.output, ok: t.ok })),
    intent: response.intent,
  });
});

app.get("/api/reset", (c) => {
  engine.resetMemory();
  return c.json({ ok: true });
});

// The GUI ships as a single embedded HTML page (no external assets needed offline).
const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BirrLLM Alpha1 - Offline</title>
<style>
:root{--bg:#fafaf9;--panel:#fff;--ink:#1c1917;--muted:#57534e;--line:#e7e5e4;--brand:#0f766e;--soft:#ccfbf1;--ok:#15803d}
@media(prefers-color-scheme:dark){:root{--bg:#1c1917;--panel:#292524;--ink:#fafaf9;--muted:#d6d3d1;--line:#44403c;--brand:#14b8a6;--soft:#134e4a;--ok:#4ade80}}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:var(--bg);color:var(--ink);min-height:100vh;display:flex;flex-direction:column}
header{padding:14px 18px;background:var(--panel);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center}
h1{margin:0;font-size:1.1rem}h1 span{color:var(--brand)}
#badge{font-size:.72rem;color:var(--ok);font-weight:600}
main{flex:1;max-width:860px;width:100%;margin:0 auto;padding:16px;display:flex;flex-direction:column;gap:12px}
#chat{flex:1;overflow-y:auto;min-height:50vh;max-height:62vh;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px}
.msg{margin-bottom:12px}.u{display:flex;justify-content:flex-end}.bubble{max-width:90%;padding:10px 14px;border-radius:14px;font-size:.94rem;line-height:1.55;white-space:pre-wrap}
.u .bubble{background:var(--brand);color:#fff}.a .bubble{background:var(--soft);border:1px solid var(--line)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.chip{font-size:.68rem;padding:4px 9px;border-radius:999px;border:1px solid var(--line);color:var(--ok);font-weight:600}
.arabic{direction:rtl;font-size:1.25rem;line-height:2;margin-top:8px;padding:8px 12px;border-inline-start:3px solid var(--brand);border-radius:8px}
form{display:flex;gap:8px}textarea{flex:1;border:1px solid var(--line);border-radius:12px;padding:12px;font:inherit;resize:none;background:var(--panel);color:var(--ink);min-height:48px}
button{border:none;border-radius:12px;padding:12px 20px;font-weight:600;background:var(--brand);color:#fff;cursor:pointer;min-height:48px}
footer{padding:12px;text-align:center;font-size:.72rem;color:var(--muted);border-top:1px solid var(--line)}
</style></head>
<body>
<header><h1>BirrLLM <span>Alpha1</span> - fully offline</h1><div id="badge">loading...</div></header>
<main><div id="chat" role="log" aria-live="polite"></div>
<form id="f"><textarea id="t" placeholder="Ask anything, Bi'idniLLAH..." maxlength="2000"></textarea><button type="submit">Send</button></form></main>
<footer>SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem - no internet, no tracking, no data leaves this device.</footer>
<script>
const chat=document.getElementById('chat'),t=document.getElementById('t'),f=document.getElementById('f');
function add(role,text){const w=document.createElement('div');w.className='msg '+role;const b=document.createElement('div');b.className='bubble';b.textContent=text;w.appendChild(b);chat.appendChild(w);chat.scrollTop=chat.scrollHeight;return b;}
function chips(b,cites,tools){const c=document.createElement('div');c.className='chips';for(const x of cites||[]){const s=document.createElement('span');s.className='chip';s.textContent=x.id+' - '+x.source;c.appendChild(s);}for(const x of tools||[]){const s=document.createElement('span');s.className='chip';s.textContent=x.tool+': '+x.output;c.appendChild(s);}if(c.childElementCount)b.appendChild(c);}
function render(b,d){b.textContent='';for(const p of (d.text||'').split(/\\n\\n+/)){const el=document.createElement('div');if(p.startsWith('> ')){el.className='arabic';el.textContent=p.slice(2);}else{el.textContent=p;}b.appendChild(el);}chips(b,d.citations,d.toolsUsed);chat.scrollTop=chat.scrollHeight;}
f.addEventListener('submit',async e=>{e.preventDefault();const m=t.value.trim();if(!m)return;t.value='';add('u',m);const b=add('a','...');try{const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:m})});const d=await r.json();render(b,d);}catch{b.textContent='Engine unreachable.';}});
fetch('/api/stats').then(r=>r.json()).then(d=>{document.getElementById('badge').textContent=d.corpusEntries+' passages - '+d.packs+' packs - offline';});
</script></body></html>`;

app.get("/", (c) => c.html(page));

export function startGui(port = 3170): ReturnType<typeof serve> {
  const server = serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, (info) => {
    console.log(
      `BismiLLAH. BirrLLM Alpha1 native GUI: http://127.0.0.1:${info.port} (localhost only - fully offline). Corpus: ${CORPUS_STATS.entries} entries.`,
    );
  });
  return server;
}

export default app;

// Startup is owned by src/main.ts: pass --gui to launch the localhost interface.
// (Module-level auto-start is deliberately avoided so compiled binaries never
//  touch the filesystem path introspection at import time.)


// Astaghfirullaaha wa atoobu ilayh.
