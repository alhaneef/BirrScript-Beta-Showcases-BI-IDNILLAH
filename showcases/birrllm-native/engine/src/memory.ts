/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLMAlpha1 memory: short-term conversation window + long-term facts with entity recall.
 * Long-term memory persists as JSON (tiny on-disk footprint, optional).
 */
import * as fs from "node:fs";
import type { Citation } from "./types.js";

export interface MemoryTurn {
  role: "user" | "birrllm-alpha1";
  text: string;
  citations?: Citation[];
  at: number;
}

export interface MemoryFact {
  key: string;
  value: string;
  learnedAt: number;
}

interface PersistedState {
  facts: MemoryFact[];
  recent: MemoryTurn[];
}

const MAX_RECENT_TURNS = 12;
const MAX_FACTS = 500;

export class Memory {
  private facts = new Map<string, MemoryFact>();
  private recent: MemoryTurn[] = [];
  private file: string | null;

  constructor(file: string | null = null) {
    this.file = file;
    if (file && fs.existsSync(file)) {
      try {
        const state = JSON.parse(fs.readFileSync(file, "utf8")) as PersistedState;
        for (const f of state.facts ?? []) this.facts.set(f.key, f);
        this.recent = (state.recent ?? []).slice(-MAX_RECENT_TURNS);
      } catch {
        // corrupt memory file: start fresh (never crash on bad state)
      }
    }
  }

  addTurn(role: "user" | "birrllm-alpha1", text: string, citations?: Citation[]): void {
    this.recent.push({ role, text, citations, at: Date.now() });
    if (this.recent.length > MAX_RECENT_TURNS) this.recent.shift();
    this.persist();
  }

  /** Learn facts from user statements like "my name is Ali" / "remember that I live in Kano". */
  learnFrom(text: string): string[] {
    const learned: string[] = [];
    const name = text.match(/\bmy name(?:'s| is)\s+([A-Za-z][a-zA-Z]+(?:\s[A-Za-z][a-zA-Z]+)?)/i);
    if (name) { this.learn("user-name", name[1]); learned.push(`user-name: ${name[1]}`); }
    const remember = text.match(/\b(?:remember|note)\s+that\s+(.{5,200})$/i);
    if (remember) {
      const fact = remember[1].trim().replace(/[.?!]+$/, "");
      const key = this.factKey(fact);
      this.learn(key, fact);
      learned.push(`${key}: ${fact}`);
    }
    const lives = text.match(/\b(?:i live in|i am from|we live in)\s+([A-Za-z][\w\s]{2,40})/);
    if (lives) { this.learn("user-location", lives[1].trim()); learned.push(`user-location: ${lives[1].trim()}`); }
    return learned;
  }

  private factKey(fact: string): string {
    const words = fact.toLowerCase().split(/\s+/).filter((w) => w.length > 2).slice(0, 2);
    return `fact-${words.join("-")}`;
  }

  learn(key: string, value: string): void {
    this.facts.set(key, { key, value, learnedAt: Date.now() });
    if (this.facts.size > MAX_FACTS) {
      // evict oldest (Map preserves insertion order)
      const first = this.facts.keys().next().value;
      if (first !== undefined) this.facts.delete(first);
    }
    this.persist();
  }

  recall(key: string): MemoryFact | undefined {
    return this.facts.get(key);
  }

  searchFacts(query: string, limit = 3): MemoryFact[] {
    const q = query.toLowerCase();
    const out: MemoryFact[] = [];
    for (const f of this.facts.values()) {
      if (q.includes(f.value.toLowerCase().slice(0, 12)) || f.value.toLowerCase().includes(q.slice(0, 16))) {
        out.push(f);
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  /** Most recently learned facts, newest first (used by the memory intent). */
  allFacts(limit = 10): MemoryFact[] {
    return [...this.facts.values()].slice(-limit).reverse();
  }

  /** Compact context for the composer: last turns + relevant facts. */
  contextWindow(): MemoryTurn[] {
    return this.recent.slice(-6);
  }

  userName(): string | null {
    return this.facts.get("user-name")?.value ?? null;
  }

  persist(): void {
    if (!this.file) return;
    try {
      const state: PersistedState = {
        facts: [...this.facts.values()].slice(-MAX_FACTS),
        recent: this.recent.slice(-MAX_RECENT_TURNS),
      };
      fs.writeFileSync(this.file, JSON.stringify(state), "utf8");
    } catch {
      // persistence is best-effort; never crash the engine on IO errors
    }
  }

  reset(): void {
    this.facts.clear();
    this.recent = [];
    this.persist();
  }

  stats(): { facts: number; turns: number } {
    return { facts: this.facts.size, turns: this.recent.length };
  }
}

// Astaghfirullaaha wa atoobu ilayh.
