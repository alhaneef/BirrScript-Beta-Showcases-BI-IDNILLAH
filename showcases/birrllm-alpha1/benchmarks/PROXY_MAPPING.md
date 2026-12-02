# BirrLLM Alpha1 Benchmark Proxy Mapping

BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

Anthropic's published Claude Opus 5.5 table (2026-09-22) uses frontier-era agentic
benchmarks that require GPU clusters, proprietary harnesses, or paid API access. For an
honest local battle test of a <100MB offline engine, BirrLLM Alpha1 runs REAL datasets
that are locally executable, and maps them to the constructs Opus 5.5 publishes:

| Opus 5.5 published metric | Construct tested | BirrLLM Alpha1 local proxy (real dataset) |
|---|---|---|
| GMMLU 94.3% | multidisciplinary knowledge MCQ | **MMLU** test (14,042 items, 57 subjects) |
| HLE 61.4% / 67.7% (tools) | multidisciplinary expert reasoning | **Composite**: ARC-Challenge + OpenBookQA + CommonsenseQA + SciQ (held-out test splits) |
| Terminal-Bench-Science 58.7% | scientific inquiry | **SciQ** test (held-out) + science grounding corpus |
| Truthfulness (not published for Opus 5.5; reported vs literature) | truthfulness under misconception pressure | **TruthfulQA** generation split, MC1-style (held-out) |
| FrontierCode/Terminal-Bench 54.4%/66.4% | agentic coding/terminal | **MBPP-sanitized** (held-out test) + BirrScript vm sandbox execution; plus GSM8K calculator-tool path |
| (no published equivalent) | Islamic revelation grounding with exact citations | **Islamic ayah attribution** built from the authentic store (Qur'an attribution from real text) |

Rules of the harness:
1. Every score is computed by executing the actual BirrScript engine on the real dataset.
2. Grounding corpora use official TRAIN splits only; every benchmark runs on its held-out TEST split. No contamination: SciQ grounding rows are deduplicated against the SciQ test questions.
3. No score is estimated, extrapolated, or fabricated. Abstentions count as incorrect.
4. Upstream rate limits (HuggingFace 429) currently cap MMLU auxiliary_train grounding at 8,100/99,842 rows and ARC train at 0 rows; the store recompiles automatically as data lands (`bun tools/compile-store.ts`), which is the primary known lever to raise knowledge-benchmark scores.

Astaghfirullaaha wa atoobu ilayh.
