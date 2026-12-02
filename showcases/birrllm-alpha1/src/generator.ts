/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLMAlpha1 composer: turns retrieved knowledge + tool results + memory into natural answers.
 * Design: deterministic weighted sentence composition over retrieved passages (extractive +
 * connective generation). This is the resource-light core that keeps BirrLLMAlpha1 under 100MB RAM
 * and millisecond-fast: no giant model, just disciplined composition grounded in sources.
 */
import type { Citation, RetrievedEntry, ToolResult } from "./types.js";
import type { Memory, MemoryTurn } from "./memory.js";
import { tokenize } from "./retriever.js";

export interface ComposeInput {
  message: string;
  intent: string;
  retrieved: RetrievedEntry[];
  tools: ToolResult[];
  memory: Memory;
  history: MemoryTurn[];
  persona: string;
  maxChars: number;
  /** document frequency lookup from the retriever (honesty gating) */
  docFreq: (term: string) => number;
}

/** Verses that carry Arabic render text first, then the Arabic above a rule quote. */
function withArabic(entry: RetrievedEntry["entry"]): string {
  return entry.arabic ? `${entry.text}\n\n> ${entry.arabic}` : entry.text;
}

/**
 * Honesty gate for citations: the rarest (most distinctive) query term must actually
 * appear among the terms that matched the entry. Prevents confident-looking citations
 * built only on generic overlapping words when the subject of the question is absent.
 */
function rarestTermCovered(
  message: string,
  best: RetrievedEntry | undefined,
  docFreq: (term: string) => number,
): boolean {
  if (!best) return false;
  const terms = [...new Set(tokenize(message))];
  if (terms.length === 0) return true;
  const rarest = [...terms].sort((a, b) => docFreq(a) - docFreq(b))[0];
  return (best.matchedTerms ?? []).includes(rarest);
}

/** When the cited passage is a verse without Arabic, weave in the best Arabic-carrying passage. */
function appendArabicFromRetrieved(
  retrieved: RetrievedEntry[],
  citedId: string,
  parts: string[],
  citations: Citation[],
): void {
  const carrier = retrieved.find((r) => r.entry.arabic && r.entry.id !== citedId);
  if (carrier && carrier.entry.arabic) {
    parts.push(`> ${carrier.entry.arabic}`);
    citations.push({ id: carrier.entry.id, source: carrier.entry.source, score: carrier.score });
  }
}

function trimToSentences(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const lastDot = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"));
  if (lastDot > maxChars * 0.5) return cut.slice(0, lastDot + 1);
  return cut + "…";
}

function openingLine(intent: string, userName: string | null): string | null {
  if (intent === "greeting") {
    return userName
      ? `Wa alaykum as-salaam wa rahmatullah, ${userName}! How can I help you today?`
      : "Wa alaykum as-salaam wa rahmatullah! How can I help you today?";
  }
  return null;
}

function nameTheQuestion(message: string): string {
  const cleaned = message.replace(/[?!.]+$/, "").trim();
  if (cleaned.length === 0) return "your question";
  if (cleaned.length > 80) return cleaned.slice(0, 77) + "…";
  return cleaned.charAt(0).toLowerCase() + cleaned.slice(1);
}

/**
 * Compose the final answer. Strategy by intent:
 * - greeting/thanks: warm short reply
 * - knowledge/fiqh: lead with the best passage, weave 2-3 more, always cite
 * - tool results present: answer with the computed result, then optional knowledge
 * - support: empathetic lead + Qur'anic grounding from retrieval
 * - general: best-effort from retrieval + honest fallback
 */
export function compose(input: ComposeInput): { text: string; citations: Citation[] } {
  const { intent, retrieved, tools, memory, history, persona, message, maxChars, docFreq } = input;
  const userName = memory.userName();
  const parts: string[] = [];
  const citations: Citation[] = [];

  const open = openingLine(intent, userName);
  if (open) {
    parts.push(open);
    return { text: parts.join(" "), citations };
  }

  if (intent === "thanks") {
    parts.push(
      userName
        ? `Wa iyyakum, ${userName}! May Allah put barakah in your day.`
        : "Wa iyyakum! May Allah put barakah in your day.",
    );
    return { text: parts.join(" "), citations };
  }

  // identity: answer from the self-knowledge entry (deterministic, always cited)
  if (intent === "identity") {
    const self = retrieved.find((r) => (r.entry.topics ?? []).some((t) => t.includes("who are you") || t.includes("birrllm")))
      ?? retrieved[0];
    if (self) {
      parts.push(withArabic(self.entry));
      citations.push({ id: self.entry.id, source: self.entry.source, score: self.score });
    } else {
      parts.push(
        `I am ${persona}, a tiny fully offline knowledge-grounded engine: Qur'an, authentic Hadith, fiqh essentials, seerah, scholars, duas, Islamic history, comprehensive world knowledge, agentic tools and memory - always citing my sources, Bi'idniLLAH.`,
      );
    }
    const text = trimToSentences(parts.join("\n\n"), maxChars);
    return { text, citations };
  }

  // memory: surface what the engine remembers about the user, honestly
  if (intent === "memory") {
    const facts = memory.allFacts(6);
    const knownName = memory.userName();
    const bits: string[] = [];
    if (knownName) bits.push(`your name is ${knownName}`);
    for (const f of facts) {
      if (f.key === "user-name") continue;
      bits.push(f.value);
    }
    if (bits.length === 0) {
      parts.push(
        "I remember our conversation in this session and the facts you told me to remember. So far I have no facts stored about you - tell me things like 'remember that I wake up for Fajr at 5' and I will keep them, Bi'idniLLAH.",
      );
    } else {
      parts.push(`Here is what I remember about you, Bi'idniLLAH: ${bits.join("; ")}.`);
    }
    const text = trimToSentences(parts.join("\n\n"), maxChars);
    return { text, citations };
  }

  // follow-up handling: short message referring to prior topic
  const followUp = /^(yes|no|ok|okay|continue|go on|more|tell me more|why|and then|so)\b/i.test(message.trim())
    && history.length > 0;
  const priorTopic = followUp
    ? [...history].reverse().find((t) => t.role === "user")?.text ?? ""
    : "";
  const effectiveMessage = followUp
    ? `${priorTopic} ${message}`.trim()
    : message;

  // tool-first answers: the computed fact is the lead
  for (const tool of tools) {
    if (tool.tool === "calculator") parts.push(`The result is **${tool.output}**.`);
    else if (tool.tool === "unit-converter") parts.push(tool.output);
    else if (tool.tool === "date-time") parts.push(tool.output);
    else if (tool.tool === "text-analyzer") parts.push(`That is ${tool.output}.`);
    else if (tool.tool === "zakah-calculator") parts.push(`**${tool.output}**`);
  }

  const hasToolAnswer = tools.length > 0;

  if (intent === "knowledge" || intent === "fiqh-question") {
    if (retrieved.length > 0) {
      const best = retrieved[0];
      parts.push(withArabic(best.entry));
      citations.push({ id: best.entry.id, source: best.entry.source, score: best.score });
      if (!best.entry.arabic) appendArabicFromRetrieved(retrieved, best.entry.id, parts, citations);

      // weave a second, complementary passage when it adds real content
      if (retrieved.length > 1 && retrieved[1].score > best.score * 0.45) {
        const second = retrieved[1].entry;
        if (second.id !== best.entry.id) {
          parts.push(second.text);
          citations.push({ id: second.id, source: second.source, score: retrieved[1].score });
        }
      }
      if (intent === "fiqh-question") {
        parts.push(
          "Allah says: ask the people of knowledge if you do not know (Qur'an 16:43) - for a detailed ruling, please confirm with a trustworthy scholar.",
        );
      }
    } else {
      parts.push(
        `I searched my knowledge packs for "${nameTheQuestion(effectiveMessage)}" and did not find a passage with enough confidence to quote.`,
      );
      parts.push(
        "I never invent Qur'an or Hadith. Please check the sources directly, and if you would like, rephrase the question so I can search again, Bi'idniLLAH.",
      );
    }
  } else if (intent === "support") {
    const comfort = retrieved.find((r) => r.entry.pack === "quran-core") ?? retrieved[0];
    parts.push(
      `May Allah ease your heart${userName ? `, ${userName}` : ""}. What you feel is real, and Allah's help is near.`,
    );
    if (comfort) {
      parts.push(comfort.entry.text);
      citations.push({ id: comfort.entry.id, source: comfort.entry.source, score: comfort.score });
    }
    parts.push(
      "Practical steps: make wudu, pray two rak'ah and speak to Allah in your own words in sujud, breathe slowly, sleep early, and talk to someone you trust. If the weight is heavy, seeking help is wisdom, not weakness.",
    );
  } else if (intent === "coding") {
    const coding = retrieved.find((r) => r.entry.pack === "general-core");
    parts.push(
      `About "${nameTheQuestion(effectiveMessage)}": I keep coding guidance in my general pack and can help with concepts, algorithms, and BirrScript examples.`,
    );
    if (coding) {
      parts.push(coding.entry.text);
      citations.push({ id: coding.entry.id, source: coding.entry.source, score: coding.score });
    }
    parts.push("Ask me for a concrete example and I will produce one, Bi'idniLLAH.");
  } else {
    // general intent - citations pass the honesty gate (rarest query term must be present)
    const honest = rarestTermCovered(effectiveMessage, retrieved[0], docFreq);
    if (retrieved.length > 0 && retrieved[0].score > 1.2 && honest) {
      parts.push(withArabic(retrieved[0].entry));
      citations.push({ id: retrieved[0].entry.id, source: retrieved[0].entry.source, score: retrieved[0].score });
      if (!retrieved[0].entry.arabic) appendArabicFromRetrieved(retrieved, retrieved[0].entry.id, parts, citations);
    } else if (retrieved.length > 0 && honest) {
      parts.push(withArabic(retrieved[0].entry));
      citations.push({ id: retrieved[0].entry.id, source: retrieved[0].entry.source, score: retrieved[0].score });
      if (!retrieved[0].entry.arabic) appendArabicFromRetrieved(retrieved, retrieved[0].entry.id, parts, citations);
    } else if (!hasToolAnswer) {
      parts.push(
        `I do not have a grounded answer for "${nameTheQuestion(effectiveMessage)}" in my current knowledge packs, and I never invent one.`,
      );
      parts.push(
        "I can help with Qur'an and Sunnah topics, authentic hadith, aqeedah, daily Islamic practice, coding concepts, calculations, unit conversion, dates, and zakah estimates. Ask me one of those, Bi'idniLLAH.",
      );
    }
  }

  const text = trimToSentences(parts.join("\n\n"), maxChars);
  return { text, citations };
}

// Astaghfirullaaha wa atoobu ilayh.
