# BirrLLM Alpha1 - Web Showcase

BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

A rich yet lightweight **fullstack LLM web app** powered by **BirrLLM Alpha1** - a tiny, fully
offline, knowledge-grounded agentic engine. This app is fully independent (it vendors its own
copy of the engine under `engine/`) and can be moved to its own repository as-is.

## What it does

- **Streaming grounded chat**: answers stream in real time over SSE, composed from a
  comprehensive knowledge corpus (32 packs, 2900+ entries): the Glorious Qur'an (themes of major
  surahs, famous verses with Arabic), authentic Hadith, fiqh essentials, seerah, companions and
  Ahlu Sunnah scholars, duas and adhkar, Islamic history - plus comprehensive world knowledge:
  physics, chemistry, biology, astronomy, earth science, medicine, computing, programming
  languages, web development, databases, networking and security, AI, mathematics, world history,
  geography, cultures, literature, economics and practical life.
- **Honest citations**: every grounded answer carries source chips; the engine never invents
  Qur'an or Hadith, and refuses to fabricate when knowledge is missing.
- **Agentic tools**: calculator, unit conversion, date + Hijri approximation, text analysis and
  zakah estimation run real computations inline.
- **Memory**: remembers your name and facts you tell it ("remember that ..."), fully offline.
- **Safety**: fatwa-free by design (points to the people of knowledge), profanity filter,
  request size caps and per-IP rate limiting.

## Run

```bash
bun install        # or: npm install
npm start          # tsx server.ts, serves on $PORT (default 3000)
```

Health: `GET /api/health` - Stats: `GET /api/stats` - Reset memory: `GET /api/reset`

## Test

```bash
npm run test        # bun test ./tests/web.test.ts
npm run typecheck   # tsc --noEmit
```

## Deploy (Render)

- **Build command**: `npm install && npm run typecheck`
- **Start command**: `npm start`
- Set `PORT` from the environment (Render provides it automatically).
- No external services, no secrets, no databases: fully self-contained.

## Architecture

```
server.ts           Hono API: /api/chat, /api/chat/stream (SSE), /api/stats, /api/health
public/             Vanilla JS/HTML/CSS chat UI (responsive, dark mode, Arabic typography)
engine/src          Vendored BirrLLM Alpha1 engine (retriever, composer, memory, tools, safety)
engine/corpus       32 knowledge packs (JSON), loaded into an in-memory BM25 index
tests/web.test.ts   Endpoint conformance tests
```

Resource discipline: engine index build ~160ms for 2900 entries; per-answer composition is
sub-millisecond; total memory well under 100MB. No network calls at runtime.

// Astaghfirullaaha wa atoobu ilayh.
