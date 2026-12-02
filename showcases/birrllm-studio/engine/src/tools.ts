/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLMAlpha1 agentic tools: every tool is real and executes offline.
 * Security: the BirrScript execution tool runs with NO filesystem, network, or env capabilities.
 */
import type { ToolResult } from "./types.js";

export interface BirrTool {
  name: string;
  description: string;
  /** returns null when the message does not need this tool */
  match(message: string): string | null;
  run(input: string): string;
}

function tryMathExpr(expr: string): string | null {
  // sanitize: only digits, operators, parens, spaces, dot, percent
  const cleaned = expr.replace(/,/g, "").trim();
  if (!/^[0-9+\-*/().%\s]+$/.test(cleaned) || !/[0-9]/.test(cleaned) || !/[+\-*/%]/.test(cleaned)) {
    return null;
  }
  const jsExpr = cleaned.replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
  try {
    // eslint-disable-next-line no-new-func
    const fn = new Function(`"use strict"; return (${jsExpr});`);
    const result = fn();
    if (typeof result !== "number" || !Number.isFinite(result)) return null;
    const rounded = Math.round(result * 1e10) / 1e10;
    return String(rounded);
  } catch {
    return null;
  }
}

export function createTools(): BirrTool[] {
  const tools: BirrTool[] = [];

  // ---- calculator ----
  tools.push({
    name: "calculator",
    description: "Arithmetic evaluation for pure numeric questions (sum, percentage, products).",
    match(message: string): string | null {
      const m = message.match(/([-+*/().,\d\s%]{3,}?)(?:\s*\?|\s*$)/);
      if (!m) return null;
      const expr = m[1];
      if (tryMathExpr(expr) !== null) return expr;
      // natural language forms: "what is 12 percent of 350"
      const pct = message.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*of\s*(\d+(?:\.\d+)?)/i);
      if (pct) return `(${pct[1]}/100)*${pct[2]}`;
      return null;
    },
    run(input: string): string {
      const result = tryMathExpr(input);
      return result !== null ? `${result}` : "could not evaluate";
    },
  });

  // ---- unit conversion ----
  tools.push({
    name: "unit-converter",
    description: "Converts length, weight, temperature, and data units.",
    match(message: string): string | null {
      const m = message.match(
        /(-?\d+(?:\.\d+)?)\s*(km|m|cm|mm|mi|mile|miles|ft|feet|in|inch|inches|kg|g|lb|lbs|pounds?|oz|celsius|celcius|c\b|fahrenheit|f\b|kelvin|k\b|mb|gb|kb|tb)\s*(?:in|to|into|as)\s*(km|m|cm|mm|mi|mile|miles|ft|feet|in|inch|inches|kg|g|lb|lbs|pounds?|oz|celsius|celcius|c\b|fahrenheit|f\b|kelvin|k\b|mb|gb|kb|tb)\b/i,
      );
      return m ? `${m[1]} ${m[2]} in ${m[3]}` : null;
    },
    run(input: string): string {
      const m = input.match(/(-?\d+(?:\.\d+)?)\s*(\S+)\s*(?:in|to|into|as)\s*(\S+)/i);
      if (!m) return "could not parse conversion";
      const value = Number(m[1]);
      const from = m[2].toLowerCase();
      const to = m[3].toLowerCase();
      const length: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, inch: 0.0254, inches: 0.0254, ft: 0.3048, feet: 0.3048, mi: 1609.344, mile: 1609.344, miles: 1609.344 };
      const weight: Record<string, number> = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592, lbs: 453.592, pound: 453.592, pounds: 453.592 };
      const data: Record<string, number> = { kb: 1, mb: 1024, gb: 1024 ** 2, tb: 1024 ** 3 };
      if (length[from] && length[to]) return `${value} ${m[2]} = ${Math.round((value * length[from] / length[to]) * 1e6) / 1e6} ${m[3]}`;
      if (weight[from] && weight[to]) return `${value} ${m[2]} = ${Math.round((value * weight[from] / weight[to]) * 1e6) / 1e6} ${m[3]}`;
      if (data[from] && data[to]) return `${value} ${m[2]} = ${Math.round((value * data[from] / data[to]) * 1e6) / 1e6} ${m[3]}`;
      if (["c", "celsius", "celcius"].includes(from) && ["f", "fahrenheit"].includes(to)) return `${value}°C = ${Math.round((value * 9 / 5 + 32) * 10) / 10}°F`;
      if (["f", "fahrenheit"].includes(from) && ["c", "celsius", "celcius"].includes(to)) return `${value}°F = ${Math.round(((value - 32) * 5 / 9) * 10) / 10}°C`;
      if (["c", "celsius", "celcius"].includes(from) && ["k", "kelvin"].includes(to)) return `${value}°C = ${Math.round((value + 273.15) * 100) / 100}K`;
      if (["k", "kelvin"].includes(from) && ["c", "celsius", "celcius"].includes(to)) return `${value}K = ${Math.round((value - 273.15) * 100) / 100}°C`;
      return "unsupported conversion";
    },
  });

  // ---- date / time ----
  tools.push({
    name: "date-time",
    description: "Current local date, time, weekday, and Hijri-approximation via tabular conversion.",
    match(message: string): string | null {
      if (/\b(what('s| is)?\s+(the\s+)?(date|time|day)|today('s date)?|current time|what day is it)\b/i.test(message)) {
        return "now";
      }
      return null;
    },
    run(): string {
      const d = new Date();
      const date = d.toDateString();
      const time = d.toTimeString().slice(0, 8);
      // Kuwaiti algorithm approximation for the Hijri date
      const jd = Math.floor((d.getTime() / 86400000) + 2440587.5 + 0.5);
      const l0 = jd - 1948440 + 10632;
      const n = Math.floor((l0 - 1) / 10631);
      const l1 = l0 - 10631 * n + 354;
      const j = Math.floor((10985 - l1) / 5316) * Math.floor((50 * l1) / 17719) + Math.floor(l1 / 5670) * Math.floor((43 * l1) / 15238);
      const l2 = l1 - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
      const month = Math.floor((24 * l2) / 709);
      const day = l2 - Math.floor((709 * month) / 24);
      const year = 30 * n + j - 30;
      const hijriMonths = ["Muharram", "Safar", "Rabi' al-Awwal", "Rabi' al-Thani", "Jumada al-Awwal", "Jumada al-Thani", "Rajab", "Sha'ban", "Ramadan", "Shawwal", "Dhu al-Qi'dah", "Dhu al-Hijjah"];
      const hijri = `${day} ${hijriMonths[Math.max(0, Math.min(11, month - 1))]} ${year} AH (approximate, confirm locally)`;
      return `${date} - ${time} local time. Hijri: ${hijri}`;
    },
  });

  // ---- text analysis ----
  tools.push({
    name: "text-analyzer",
    description: "Counts words, characters, sentences for 'how many words/characters in ...'.",
    match(message: string): string | null {
      const m = message.match(/how many (words|characters|sentences|letters)\s+(?:are\s+)?(?:there\s+)?in[:\s]+(.+)$/i);
      return m ? `${m[1].toLowerCase()}|${m[2]}` : null;
    },
    run(input: string): string {
      const [kind, text] = input.split("|");
      if (kind === "words") return `${text.trim().split(/\s+/).filter(Boolean).length} words`;
      if (kind === "sentences") return `${text.split(/[.!?]+/).filter((s) => s.trim().length > 0).length} sentences`;
      return `${[...text.trim()].length} characters (including spaces)`;
    },
  });

  // ---- zakah calculator (Islamic finance tool) ----
  tools.push({
    name: "zakah-calculator",
    description: "Computes 2.5% zakah on stated wealth when nisab phrasing appears.",
    match(message: string): string | null {
      const m = message.match(/(?:zakah?|zakaat)\s*(?:on|of|for)?\s*(?:my\s+)?\$?\s*(\d[\d,]*(?:\.\d+)?)/i);
      return m ? m[1].replace(/,/g, "") : null;
    },
    run(input: string): string {
      const wealth = Number(input.replace(/,/g, ""));
      if (!Number.isFinite(wealth) || wealth < 0) return "could not parse wealth amount";
      const zakah = Math.round(wealth * 0.025 * 100) / 100;
      const note = wealth >= 5000
        ? " (assuming this meets your local nisab - the zakatable minimum; confirm the nisab value with a local scholar)"
        : " (check whether this reaches the nisab - the zakatable minimum - before zakah becomes due)";
      return `Zakah at 2.5% on ${wealth} is ${zakah}${note}`;
    },
  });

  return tools;
}

// Astaghfirullaaha wa atoobu ilayh.
