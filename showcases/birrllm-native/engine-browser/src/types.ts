/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLMAlpha1 shared types.
 */

export interface KnowledgeEntry {
  id: string;
  topics: string[];
  text: string;
  source: string;
  arabic?: string;
  pack?: string;
}

export interface CorpusPack {
  pack: string;
  description?: string;
  entries: KnowledgeEntry[];
}

export interface RetrievedEntry {
  entry: KnowledgeEntry;
  score: number;
  /** query terms that actually matched this entry (honesty gate for citations) */
  matchedTerms?: string[];
}

export interface ToolResult {
  tool: string;
  input: string;
  output: string;
  ok: boolean;
}

export interface Citation {
  id: string;
  source: string;
  score: number;
}

export interface BirrLLMAlpha1Response {
  text: string;
  citations: Citation[];
  toolsUsed: ToolResult[];
  retrieved: RetrievedEntry[];
  intent: string;
}

export interface BirrLLMAlpha1Options {
  /** knowledge packs directory (defaults to the bundled ./corpus next to the module) */
  corpusDir?: string;
  /** knowledge packs injected directly (used by compiled native apps to embed the corpus) */
  packs?: CorpusPack[];
  /** persist conversation memory to this file (defaults to in-memory only) */
  memoryFile?: string;
  /** persona name shown in greetings */
  persona?: string;
  /** maximum retrieved entries woven into an answer */
  maxRetrieved?: number;
  /** max answer length target (soft) */
  maxAnswerChars?: number;
}

// Astaghfirullaaha wa atoobu ilayh.
