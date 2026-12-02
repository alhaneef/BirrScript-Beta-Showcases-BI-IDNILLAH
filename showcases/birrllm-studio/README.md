# BirrLLM Alpha1 Studio

BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

A rich **Studio GUI** to fine-tune and improve BirrLLM Alpha1 - and to **build new knowledge-grounded LLMs from scratch**. Fully offline. Independent app (its own vendored engine under `engine/`).

## Capabilities

1. **Overview** - live corpus dashboard: 2,900+ passages, 32 packs, built profiles.
2. **Packs** - browse every pack; add / edit / delete knowledge entries with full validation
   (id format, topic counts, text length, duplicate detection) and atomic file writes; export
   any pack; import new packs (each import rebuilds the live engine instantly).
3. **Fine-tune** - per-domain **pack weights** (0 = silence, 1 = neutral, 10 = strongly favored)
   with sliders; weights multiply retrieval scores, apply instantly and persist in `data/weights.json`.
4. **Test bench** - ask anything and see the retrieval truth: top passages with scores, matched
   terms, intent, latency, the composed answer and its citations.
5. **Build LLM** - name a new LLM, give it a persona, choose its knowledge packs, and build a
   profile. Export a self-contained `birrllm-llm-profile-v1` bundle (packs + weights + persona)
   that any BirrLLM Alpha1 runtime loads as its own knowledge.
6. **Sandbox chat** - preview the freshly built LLM in an isolated engine instance built only
   from the selected packs, with its own weights - before you export it.

## Run

```bash
bun install && npm start     # serves on $PORT (default 3020)
```

## Test

```bash
npm run test        # 10 conformance tests: CRUD, weights, profiles, sandbox, bench
npm run typecheck
```

## Engine delta (documented, per isolation law)

This app's vendored engine extends the canonical engine with two production capabilities:
`packs` injection (constructor option for sandbox previews) and pack-weight fine-tuning
(`setPackWeights`). Both are additive and gated (0-10 range).

## Deploy (Render)

- Build: `npm install && npm run typecheck`
- Start: `npm start` (PORT provided by the platform)
- `data/` persists weights and built LLM profiles.

// Astaghfirullaaha wa atoobu ilayh.
