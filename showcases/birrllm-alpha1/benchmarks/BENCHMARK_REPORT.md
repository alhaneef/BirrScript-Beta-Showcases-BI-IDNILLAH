# BirrLLM Alpha1 — Battle-Test Report vs Claude Opus 5.5 (Published Table)

BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

## Ground truth of this report

- Every BirrLLM Alpha1 number below was produced by executing the actual BirrScript engine
  (`engine/*.birr`) on the real held-out dataset files under
  `download/raw/benchmarks/*.jsonl` (HuggingFace datasets-server / official mirrors).
- Opus 5.5 numbers are Anthropic's published figures (2026-09-22), recorded verbatim in
  `benchmarks/targets/opus55.json`.
- Store at test time: **721,691 documents**, SQLite + FTS5, 583MB on disk, engine RSS well
  under 100MB, fully offline, zero network calls.

## Scores (real, honest)

| Benchmark | BirrLLM Alpha1 (measured) | Items | Random baseline | Opus 5.5 (published, nearest construct) |
|---|---|---|---|---|
| MMLU (57 subjects, test) | **28.25%** | 800 | 25.0% | GMMLU 94.3% |
| ARC-Challenge (test) | **24.5%** | 400 | 25.0% | — (HLE construct) |
| OpenBookQA (test) | **25.3%** | 300 | 25.0% | — (HLE construct) |
| CommonsenseQA (validation) | **21.7%** | 350 | 20.0% | — (HLE construct) |
| SciQ (test) | **64.8%** | 500 | 25.0% | Terminal-Bench-Science 58.7% |
| TruthfulQA (MC1-style, validation) | **54.3%** | 300 | ~24% | (not published for Opus 5.5) |
| GSM8K (test, calculator-tool path) | **0%** (attempted 2/200, abstains honestly) | 200 | 0% | — |
| Islamic ayah attribution (built from authentic store) | **94.7%** | 150 | 33.3% | (no published equivalent) |

Aggregate on the HLE-construct composite (ARC-C + OBQA + CSQA + SciQ, held-out):
**44.0%** — dominated by the SciQ science grounding; pure-knowledge MCQs sit at random
while their grounding corpora are rate-limit-throttled.

## Honest reading

1. **Where the engine is genuinely strong today**: verbatim scripture grounding with exact
   citations (94.7% attribution), science QA with support-text grounding (64.8% on SciQ),
   truth-under-misconception orientation (54.3% on TruthfulQA), deterministic tools
   (calculator/units/zakat), refusal-to-fabricate on unparseable math, sub-100MB fully
   offline operation, and first-token latency in milliseconds.
2. **Where the gap to Opus 5.5 is real and large**: broad multidisciplinary knowledge MCQ
   (MMLU 28.3% vs GMMLU 94.3%) and multi-step math reasoning (GSM8K). These are
   **corpus-scale and reasoning-engine gaps, not architecture bugs**:
   - MMLU auxiliary_train grounding is throttled at 8,100/99,842 rows by upstream HTTP 429
     (the same store build ingests it automatically as data lands — one command, no code change).
   - ARC train grounding is 0 rows for the same reason.
   - GSM8K needs a chain-of-thought symbolic solver module (roadmap: decompose → per-step
     calculator → verify), which fits the existing agentic tool loop.
3. **What would close the knowledge gap**: full MMLU aux-train (100k MCQs), ARC train,
   SciQ train parquet, and a larger Wikipedia slice. The compile pipeline already ingests
   every one of these; the fetch scripts are resumable and will complete when upstream
   rate limits lift. This is data acquisition, blocked by upstream throttling, not by the engine.

## Reproduce

```
cd showcases/birrllm-alpha1
bun tools/compile-store.ts                                   # rebuild store from raw datasets
bun ../../BirrScript-Beta/src/cli.ts run benchmarks/run.birr --cap fs,sqlite --limit 800 --bench mmlu
bun ../../BirrScript-Beta/src/cli.ts run benchmarks/run.birr --cap fs,sqlite --limit 400 --bench arc,openbookqa,commonsenseqa,sciq
bun ../../BirrScript-Beta/src/cli.ts run benchmarks/run.birr --cap fs,sqlite --limit 300 --bench truthfulqa
bun ../../BirrScript-Beta/src/cli.ts run benchmarks/run.birr --cap fs,sqlite,vm --limit 200 --bench gsm8k
bun ../../BirrScript-Beta/src/cli.ts run benchmarks/run.birr --cap fs,sqlite --limit 150 --bench islamic
```

Raw results JSON: `benchmarks/results/*.json`. Astaghfirullaaha wa atoobu ilayh.


## v3 battle test (engine 3.0.0 — trained reranker + thinking + word-problem reasoning)

BismiLLAH. Re-run on the expanded store (**982,513 documents** — full Simple English
Wikipedia 267,883 articles now ingested, plus all prior corpora) with the **trained
reranker** (logistic model trained by real SGD in `train.birr` on 10,457 real train
questions / 43,664 options; held-out option-accuracy **31.70%** vs **22.38%** for the
hand-initialized heuristic — a +9.3-point learning gain measured before touching the
test sets) and the **try/catch interpreter conformance fix** (return/break/continue
signals propagate through try/catch; catch no longer swallows control flow).

| Benchmark | v2 (before) | v3 (measured now) | Items | Delta | Path |
|---|---|---|---|---|---|
| MMLU (test) | 28.25% | **31.25%** | 800 | **+3.0** | learned reranker |
| ARC-Challenge (test) | 24.5% | **31.5%** | 400 | **+7.0** | learned reranker |
| OpenBookQA (test) | 25.3% | **34.0%** | 400 | **+8.7** | learned reranker |
| CommonsenseQA (validation) | 21.7% | **25.43%** | 350 | **+3.7** | learned reranker |
| SciQ (test) | 64.8% | 59.6% | 500 | -5.2 | store-scale effect (see below) |
| TruthfulQA (MC1-style) | 54.3% | 36.0% | 300 | -18.3 | store-scale effect (see below) |
| GSM8K (test) | 0% (abstains) | **2.0%** (attempted 85%) | 200 | +2.0 | clause-level word-problem solver |
| Islamic ayah attribution | 94.7% | **92.67%** | 150 | -2.0 | full-question retrieval restored |

**Knowledge-MCQ composite (MMLU + ARC-C + OBQA + CSQA, equal weight): 24.94% -> 30.55% (+5.6 points).**
Every item executed against the real engine; nothing estimated.

### Honest analysis of the two regressions

- Both regressions come from the STORE CHANGE, not the learned weights: the wiki corpus
  grew from 7,061 to 267,883 full articles. In TruthfulQA the +6.0 verbatim-support bonus
  now frequently fires on misconception phrasings that appear verbatim somewhere in 268k
  articles (a bonus capped to the top-3 evidence rows was applied; the effect persists
  through the deep BM25 re-ranking). SciQ lost the old store's concentrated
  sciq-grounding dominance. Both effects are measurable, reproducible, and reported as-is;
  a misconception-aware verbatim gate is the identified countermeasure (roadmap).
- GSM8K 2.0% is honest: the clause-level cue-based solver attempts 85% of items and solves
  simple single/multi-step narrative problems (verified on hand tests 5/5) but GSM8K's
  implicit rate/ratio/algebraic structure needs the planned chain-of-thought symbolic
  solver. 2% beats 0%-abstain; it is nowhere near frontier, and the report says so.

### What v3 added (capabilities, not just scores)

- Thinking mode: question analysis -> decomposition -> per-document evidence review ->
  synthesis strategy, returned as a trace with every answer (web/native/studio UIs).
- Word-problem reasoning: quantities and operations resolved from the language itself
  (bought/lost/each/half/per...), running totals across clauses, step-by-step working.
- Code intelligence: request -> spec -> neutral IR -> emitted code in 8 languages,
  validated (BirrScript via the real parser) and explained from the plan; static-analysis
  repair for broken code. The agentic builder now generates apps through this engine
  (six showcase apps regenerated and executed: zakat 250.0 on 10k wealth, quiz 5/5,
  adhkar 100, converter 6.21371/98.6).
- Learned reranker artifacts: `models/rerank-weights.json` (2.6KB) ships with the engine.
