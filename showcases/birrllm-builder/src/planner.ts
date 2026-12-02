/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-builder planner: an agentic loop grounded in BirrLLM Alpha1.
 * The engine retrieves real domain knowledge (web-dev, computing, fiqh, practical-life...)
 * that feeds the plan's rationale; deterministic feature extraction turns the prompt into
 * a concrete, buildable plan. The agent then executes: files are generated and validated.
 */
import type { BirrLLMAlpha1 } from "../engine/src/index.js";
import type { BuildPlan } from "./templates.js";

export type Language = BuildPlan["language"];

export function detectLanguage(prompt: string): Language {
  const m = prompt.toLowerCase();
  if (/\bpython\b|\.py\b/.test(m)) return "python-cli";
  if (/\bbirrscript\b|\.birr\b/.test(m)) return "birrscript";
  if (/\bfullstack\b|\bfull-stack\b|\bserver\b|\bapi\b|\bbackend\b|\bnode\b/.test(m)) return "web-fullstack";
  return "web-static";
}

export function detectFeatures(prompt: string): string[] {
  const m = prompt.toLowerCase();
  const features: string[] = [];
  const has = (re: RegExp): boolean => re.test(m);
  if (has(/zakah|zakat|calculator|calculate|arithmetic|math|budget calc|tip/)) features.push("calculator");
  if (has(/expense|spending|tracker|track|habit|inventory|money|record|log\b|sadaqah log/)) features.push("tracker");
  if (has(/quiz|test me|questions|exam|flashcard|trivia/)) features.push("quiz");
  if (has(/note|diary|journal|memo|write down/)) features.push("notes");
  if (has(/todo|task|to-do|checklist|reminder list/)) features.push("todo");
  if (has(/convert|conversion|unit|km|mile|celsius|fahrenheit|kg|pound/)) features.push("converter");
  if (has(/dashboard|verse of the day|daily|overview|facts/)) features.push("dashboard");
  if (has(/prayer|salah|salat|times|fajr|isha|adhan/)) features.push("prayer-times");
  return [...new Set(features)];
}

export function deriveName(prompt: string, features: string[]): string {
  const m = prompt.toLowerCase();
  const named = m.match(/\b(?:called|named)\s+(.+?)(?=\s+(?:with|that|which|for|using|and|the|a|an)\b|$)/);
  if (named) {
    return named[1].trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);
  }
  if (features.includes("prayer-times")) return "prayer-times-companion";
  if (features.includes("tracker")) return "expense-tracker";
  if (features.includes("quiz")) return "knowledge-quiz";
  if (features.includes("notes")) return "notes-app";
  if (features.includes("todo")) return "task-list";
  if (features.includes("calculator")) return m.includes("zakah") || m.includes("zakat") ? "zakah-calculator" : "calculator-app";
  if (features.includes("dashboard")) return "daily-dashboard";
  if (features.includes("converter")) return "unit-converter";
  return "generated-app";
}

const FEATURE_TITLES: Record<string, string> = {
  calculator: "Calculator",
  tracker: "Tracker with local storage and totals",
  quiz: "Interactive quiz with scoring",
  notes: "Notes with search",
  todo: "Task list with completion tracking",
  converter: "Unit converter",
  dashboard: "Daily dashboard with verses and facts",
  "prayer-times": "Offline prayer times with per-city editing",
};

export async function planBuild(engine: BirrLLMAlpha1, prompt: string): Promise<{ plan: BuildPlan; grounding: { id: string; source: string }[] }> {
  const features = detectFeatures(prompt);
  const language = detectLanguage(prompt);
  const appName = deriveName(prompt, features);

  // Agentic grounding: ask the engine about the app's domain to cite real knowledge in the plan.
  const groundingQuery = features.length > 0
    ? `${prompt} ${features.join(" ")} app design best practices`
    : `${prompt} app design best practices`;
  const answer = await engine.ask(groundingQuery);
  const grounding: { id: string; source: string }[] = answer.citations.map((c: { id: string; source: string }) => ({ id: c.id, source: c.source }));

  const rationale: string[] = [
    `Language target: ${language} (detected from the prompt).`,
    features.length > 0
      ? `Features planned: ${features.join(", ")} - each is implemented as complete, runnable code.`
      : "No specific features recognized: a welcome screen ships so the app still runs.",
    grounding.length > 0
      ? `Design grounded in BirrLLM Alpha1 knowledge: ${grounding.slice(0, 2).map((g: { id: string; source: string }) => g.id).join(", ")}.`
      : "Design follows the builder's core knowledge of offline-first, privacy-respecting apps.",
    "Storage is local-only (localStorage / device files): nothing leaves the device, in line with amanah and privacy.",
  ];

  const tagline = features.length > 0
    ? features.map((f) => FEATURE_TITLES[f] ?? f).join(" + ") + " - offline and private."
    : "A generated app shell - fully offline.";

  return {
    plan: { appName, language, features, tagline, rationale, prompt },
    grounding,
  };
}

// Astaghfirullaaha wa atoobu ilayh.
