/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLMAlpha1 engine: the full pipeline.
 * perceive (safety + memory + intent) -> retrieve (BM25) -> act (agentic tools)
 * -> compose (grounded generation) -> respond (with citations).
 * Fully offline. Sub-100MB RAM. Deterministic. Source-cited.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import type { BirrLLMAlpha1Options, BirrLLMAlpha1Response, Citation, CorpusPack, RetrievedEntry, ToolResult } from "./types.js";
import { Retriever } from "./retriever.js";
import { createTools, type BirrTool } from "./tools.js";
import { Memory } from "./memory.js";
import { compose } from "./generator.js";
import { classifyIntent, sanitizeOutput, isReligiousQuery } from "./safety.js";

const DEFAULT_PERSONA = "BirrLLM Alpha1";
const SELF_ENTRY_ID = "general:about-birrllm-alpha1";
const DEFAULT_MAX_RETRIEVED = 3;
const DEFAULT_MAX_CHARS = 1800;

export class BirrLLMAlpha1 {
  retriever: Retriever;
  private tools: BirrTool[];
  memory: Memory;
  private persona: string;
  private maxRetrieved: number;
  private maxChars: number;

  constructor(options: BirrLLMAlpha1Options = {}) {
    const packs = options.packs && options.packs.length > 0 ? options.packs : this.loadPacks(options.corpusDir ?? path.join(this.moduleDir(), "corpus"));
    this.retriever = new Retriever(packs);
    this.tools = createTools();
    this.memory = new Memory(options.memoryFile ?? null);
    this.persona = options.persona ?? DEFAULT_PERSONA;
    this.maxRetrieved = options.maxRetrieved ?? DEFAULT_MAX_RETRIEVED;
    this.maxChars = options.maxAnswerChars ?? DEFAULT_MAX_CHARS;
  }

  private moduleDir(): string {
    try {
      return path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
    } catch {
      return process.cwd();
    }
  }

  private loadPacks(dir: string): CorpusPack[] {
    const packs: CorpusPack[] = [];
    let files: string[] = [];
    try {
      files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
    } catch {
      return packs;
    }
    for (const file of files) {
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as CorpusPack;
        if (parsed && Array.isArray(parsed.entries)) packs.push(parsed);
      } catch {
        // skip malformed pack files; the engine never crashes on bad data
      }
    }
    return packs;
  }

  /** Studio fine-tuning: set per-pack score multipliers. */
  setPackWeights(weights: Record<string, number>): void {
    this.retriever.setPackWeights(weights);
  }

  getPackWeights(): Record<string, number> {
    return this.retriever.getPackWeights();
  }

  /** Add a knowledge pack at runtime (Studio/corpus packs). */
  learnPack(pack: CorpusPack): number {
    let added = 0;
    for (const entry of pack.entries) {
      const before = this.retriever.size;
      this.retriever.add(entry, pack.pack);
      if (this.retriever.size > before) added++;
    }
    return added;
  }

  async ask(message: string): Promise<BirrLLMAlpha1Response> {
    const started = Date.now();
    void started; // profiling hook point

    // 1) perceive
    const learned = this.memory.learnFrom(message);
    void learned; // facts stored; surfaced through recall
    const intent = classifyIntent(message);

    // 2) retrieve
    let retrieved: RetrievedEntry[] = this.retriever.search(message, this.maxRetrieved);
    // identity questions always surface the self-knowledge entry first
    if (intent === "identity") {
      const self = this.retriever.byId(SELF_ENTRY_ID);
      if (self && !retrieved.some((r) => r.entry.id === SELF_ENTRY_ID)) {
        retrieved = [{ entry: self, score: 999, matchedTerms: [] }, ...retrieved];
      }
    }
    // follow-up: augment with previous user topic for better retrieval
    const history = this.memory.contextWindow();

    // 3) act (agentic tool calling)
    const toolsUsed: ToolResult[] = [];
    for (const tool of this.tools) {
      const input = tool.match(message);
      if (input !== null) {
        let output = "error";
        let ok = true;
        try {
          output = tool.run(input);
        } catch {
          ok = false;
        }
        toolsUsed.push({ tool: tool.name, input, output, ok });
      }
    }

    // 4) compose (grounded generation)
    const composed = compose({
      message,
      intent,
      retrieved,
      tools: toolsUsed.filter((t) => t.ok),
      memory: this.memory,
      history,
      persona: this.persona,
      maxChars: this.maxChars,
      docFreq: (term: string) => this.retriever.docFreq(term),
    });

    // 5) safety + record
    const religious = isReligiousQuery(intent, retrieved[0]?.score ?? 0);
    let text = sanitizeOutput(composed.text);
    if (religious && composed.citations.length === 0 && intent !== "greeting") {
      text += "";
    }

    this.memory.addTurn("user", message);
    this.memory.addTurn("birrllm-alpha1", text, composed.citations);

    return {
      text,
      citations: composed.citations,
      toolsUsed,
      retrieved,
      intent,
    };
  }

  /** Streaming variant: yields the answer in chunks as they are composed. */
  async *askStream(message: string): AsyncGenerator<string, BirrLLMAlpha1Response, void> {
    const response = await this.ask(message);
    const chunks = response.text.match(/.{1,120}(\s|$)|\s+/g) ?? [response.text];
    for (const chunk of chunks) {
      if (chunk.length > 0) yield chunk;
    }
    return response;
  }

  stats(): { corpusEntries: number; packs: string[]; memory: { facts: number; turns: number } } {
    return {
      corpusEntries: this.retriever.size,
      packs: this.retriever.packs,
      memory: this.memory.stats(),
    };
  }

  resetMemory(): void {
    this.memory.reset();
  }
}

// Astaghfirullaaha wa atoobu ilayh.
