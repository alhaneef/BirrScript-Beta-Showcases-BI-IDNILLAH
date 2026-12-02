# birrllm-web

BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

**The LLM fullstack web app — written ENTIRELY in BirrScript.**

The whole application logic lives in `app/server.birr` (routing, JSON API, session rate
limiting, security headers, engine wiring) and the BirrLLM Alpha1 engine itself
(`engine/*.birr`). The only non-BirrScript file is `bootstrap.ts` — a ~30-line
infrastructure loader (the "JVM") that vendors the BirrScript runtime from
`runtime/` and executes the BirrScript program.

## Architecture (self-contained showcase)

- `runtime/` — vendored BirrScript language runtime (interpreter, stdlib incl. `std/sqlite`, `std/vm`, `std/webserver`)
- `engine/` — vendored BirrLLM Alpha1 engine, 8 BirrScript modules
- `app/server.birr` — the entire web application in BirrScript
- `app/static/` — UI assets (content, served by the BirrScript app)
- `store/` — compact knowledge store (built by `tools/build-store.sh` from jsDelivr-hosted authentic sources; no HuggingFace dependency)
- `bootstrap.ts` — infrastructure loader only

## Run

```
bun bootstrap.ts            # serves on PORT (default 3000)
```

## Endpoints

- `GET /` — chat UI (emerald/gold, Arabic-friendly, responsive, sticky footer)
- `POST /api/chat` — `{message, session}` → grounded answer + citations + intent + confidence + latency
- `GET /api/stats` — engine + memory stats
- `GET /health`

## Security guardrails

Input sanitization + length caps (engine), per-session rolling rate limit, path-traversal-proof
static serving, strict security headers + CSP, JSON body validation, capability-scoped runtime.

Astaghfirullaaha wa atoobu ilayh.
