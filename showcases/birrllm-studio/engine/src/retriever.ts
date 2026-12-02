/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLMAlpha1 retriever: BM25 over an inverted index plus topic matching.
 * Memory footprint stays tiny: one Map per term -> entry ids, term frequencies in Uint8-free arrays.
 * Fully offline; deterministic; sub-millisecond queries for corpora of tens of thousands of entries.
 */
import type { CorpusPack, KnowledgeEntry, RetrievedEntry } from "./types.js";

const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being", "of", "in", "on", "at", "to",
  "for", "with", "and", "or", "but", "if", "then", "so", "as", "it", "its", "this", "that", "these",
  "those", "i", "you", "he", "she", "we", "they", "me", "him", "her", "us", "them", "my", "your",
  "our", "their", "do", "does", "did", "can", "could", "will", "would", "should", "shall", "may",
  "what", "which", "who", "whom", "how", "when", "where", "why", "about", "please", "tell", "say",
  "give", "want", "need", "know", "get", "has", "have", "had", "not", "no", "yes", "am", "im", "ur",
]);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "") // strip Arabic diacritics for matching
    .replace(/[^a-z0-9\u0600-\u06FF\s']/g, " ")
    .replace(/'/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  const norm = normalize(text);
  if (norm.length === 0) return [];
  const words = norm.split(" ");
  const out: string[] = [];
  for (const w of words) {
    if (w.length === 0 || STOPWORDS.has(w)) continue;
    if (w.length > 5 && w.endsWith("ing")) out.push(w.slice(0, -3));
    else if (w.length > 4 && w.endsWith("ed")) out.push(w.slice(0, -2));
    else if (w.length > 4 && w.endsWith("es")) out.push(w.slice(0, -2));
    else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) out.push(w.slice(0, -1));
    else out.push(w);
  }
  return out;
}

export { tokenize, normalize };

export class Retriever {
  private entries: KnowledgeEntry[] = [];
  private docTerms: Map<string, Map<string, number>> = new Map(); // entryId -> term -> tf
  private inverted: Map<string, Set<string>> = new Map(); // term -> entryIds
  private docLengths: Map<string, number> = new Map();
  private avgDocLength = 1;
  private topicIndex: Map<string, Set<string>> = new Map();
  private packWeights: Map<string, number> = new Map();

  constructor(packs: CorpusPack[]) {
    for (const pack of packs) {
      for (const entry of pack.entries) {
        this.add(entry, pack.pack);
      }
    }
    this.computeStats();
  }

  add(entry: KnowledgeEntry, pack: string): void {
    if (this.docTerms.has(entry.id)) return;
    entry.pack = pack;
    this.entries.push(entry);
    const terms = tokenize(`${entry.topics.join(" ")} ${entry.topics.join(" ")} ${entry.text} ${entry.id}`);
    const tf = new Map<string, number>();
    for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
    this.docTerms.set(entry.id, tf);
    this.docLengths.set(entry.id, terms.length);
    for (const t of tf.keys()) {
      let set = this.inverted.get(t);
      if (!set) { set = new Set(); this.inverted.set(t, set); }
      set.add(entry.id);
    }
    for (const topic of entry.topics) {
      const key = normalize(topic);
      let set = this.topicIndex.get(key);
      if (!set) { set = new Set(); this.topicIndex.set(key, set); }
      set.add(entry.id);
    }
  }

  private computeStats(): void {
    let total = 0;
    for (const len of this.docLengths.values()) total += len;
    this.avgDocLength = this.entries.length > 0 ? total / this.entries.length : 1;
  }

  get size(): number {
    return this.entries.length;
  }

  get packs(): string[] {
    const s = new Set<string>();
    for (const e of this.entries) if (e.pack) s.add(e.pack);
    return [...s];
  }

  /** BM25 scoring (k1=1.2, b=0.75) with topic-boost. */
  search(query: string, limit = 5): RetrievedEntry[] {
    const qTerms = tokenize(query);
    if (qTerms.length === 0) return [];
    const k1 = 1.2;
    const b = 0.75;
    const N = this.entries.length;
    const scores = new Map<string, number>();
    const matched = new Map<string, Set<string>>();

    const credit = (id: string, t: string, score: number): void => {
      scores.set(id, (scores.get(id) ?? 0) + score);
      let set = matched.get(id);
      if (!set) { set = new Set(); matched.set(id, set); }
      set.add(t);
    };

    for (const t of qTerms) {
      const posting = this.inverted.get(t);
      if (!posting) continue;
      const idf = Math.log(1 + (N - posting.size + 0.5) / (posting.size + 0.5));
      for (const id of posting) {
        const tf = this.docTerms.get(id)?.get(t) ?? 0;
        const dl = this.docLengths.get(id) ?? 1;
        const score = idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / this.avgDocLength))));
        credit(id, t, score);
      }
    }

    // topic exact-match boost
    for (const t of qTerms) {
      const topicHit = this.topicIndex.get(t);
      if (topicHit) {
        for (const id of topicHit) credit(id, t, 2.5);
      }
    }

    // pack-weight fine-tuning (Studio): multiplies each entry's score by its pack weight
    const weighted = [...scores.entries()].map(([id, score]) => {
      const entry = this.byId(id)!;
      const weight = entry?.pack ? (this.packWeights.get(entry.pack) ?? 1) : 1;
      return { entry, score: score * weight, matchedTerms: [...(matched.get(id) ?? [])] };
    });
    const ranked = weighted
      .filter((r) => r.entry !== undefined)
      .sort((a, b2) => b2.score - a.score)
      .slice(0, limit);
    return ranked;
  }

  /** Studio fine-tuning: set per-pack score multipliers (default 1). */
  setPackWeights(weights: Record<string, number>): void {
    this.packWeights.clear();
    for (const [pack, weight] of Object.entries(weights)) {
      if (typeof weight === "number" && Number.isFinite(weight) && weight >= 0 && weight <= 10) {
        this.packWeights.set(pack, weight);
      }
    }
  }

  getPackWeights(): Record<string, number> {
    return Object.fromEntries(this.packWeights);
  }

  /** Document frequency: how many entries contain this token (used for honesty gating). */
  docFreq(term: string): number {
    return this.inverted.get(term)?.size ?? 0;
  }

  byId(id: string): KnowledgeEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  byTopic(topic: string, limit = 5): KnowledgeEntry[] {
    const key = normalize(topic);
    const hit = this.topicIndex.get(key);
    if (!hit) return [];
    return [...hit].slice(0, limit).map((id) => this.byId(id)!).filter(Boolean);
  }

  /** Deterministic suggestion: top topic for a fragment (used by Studio). */
  topicsFor(prefix: string, limit = 10): string[] {
    const norm = normalize(prefix);
    const out: string[] = [];
    for (const key of this.topicIndex.keys()) {
      if (key.startsWith(norm)) out.push(key);
      if (out.length >= limit) break;
    }
    return out;
  }
}

// Astaghfirullaaha wa atoobu ilayh.
