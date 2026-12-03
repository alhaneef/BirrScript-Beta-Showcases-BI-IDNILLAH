/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * prep-training.ts — BirrLLM Alpha1 training-data preparation tool. Builds the unified
 * multiple-choice training file (data/train/mcq-train.jsonl) from the REAL downloaded
 * benchmark train splits: OpenBookQA, CommonsenseQA, MMLU-aux, and the SciQ mirror CSV.
 * Every example is real; caps keep training time bounded; deterministic subsampling.
 * Run: bun run tools/prep-training.ts [--bench-dir DIR] [--out DIR]
 * Astaghfirullaaha wa atoobu ilayh.
 */

import * as fs from "node:fs";
import * as path from "node:path";

interface McqExample {
  dataset: string;
  question: string;
  options: string[];
  answerIndex: number;
}

const CAPS: Record<string, number> = {
  obqa: 4957,
  csqa: 2000,
  mmlu: 2000,
  sciq: 1500,
};

function evenTake<T>(items: T[], cap: number): T[] {
  if (items.length <= cap) return items;
  const stride = items.length / cap;
  const out: T[] = [];
  for (let i = 0; i < cap; i++) {
    out.push(items[Math.floor(i * stride)]);
  }
  return out;
}

function parseArcLike(line: string, dataset: string): McqExample | null {
  const d = JSON.parse(line);
  if (!d.question_stem && !d.question) return null;
  if (!d.choices || !Array.isArray(d.choices.text)) return null;
  const options: string[] = d.choices.text.filter((t: unknown) => typeof t === "string" && t.length > 0);
  if (options.length < 2) return null;
  let answerIndex = -1;
  d.choices.label.forEach((label: string, i: number) => {
    if (label === d.answerKey) answerIndex = d.choices.text.indexOf(options[i]);
  });
  if (answerIndex < 0) return null;
  return { dataset, question: String(d.question_stem ?? d.question), options, answerIndex };
}

function parseMmlu(line: string): McqExample | null {
  const d = JSON.parse(line);
  if (!d.question || !Array.isArray(d.choices)) return null;
  const options: string[] = d.choices.filter((t: unknown) => typeof t === "string" && t.length > 0);
  if (options.length < 2) return null;
  if (d.answer === undefined || d.answer === null) return null;
  return { dataset: "mmlu", question: String(d.question), options, answerIndex: Number(d.answer) };
}

function parseSciqRow(row: string[]): McqExample | null {
  // csv columns: index,question,distractor3,distractor1,distractor2,correct_answer,support
  const question = row[1];
  const correct = row[5];
  if (!question || !correct) return null;
  const options = [correct];
  for (const idx of [3, 4, 2]) {
    if (row[idx] && row[idx].length > 0) options.push(row[idx]);
  }
  if (options.length < 2) return null;
  return { dataset: "sciq", question, options, answerIndex: 0 };
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(cur); cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

function readJsonl(file: string): string[] {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim().length > 0);
}

function main() {
  const args = process.argv.slice(2);
  const benchDir = args.includes("--bench-dir")
    ? args[args.indexOf("--bench-dir") + 1]
    : "/home/z/my-project/download/raw/benchmarks";
  const outDir = args.includes("--out")
    ? args[args.indexOf("--out") + 1]
    : path.join(__dirname, "..", "data", "train");
  fs.mkdirSync(outDir, { recursive: true });

  const byDataset: Record<string, McqExample[]> = { obqa: [], csqa: [], mmlu: [], sciq: [] };

  for (const line of readJsonl(path.join(benchDir, "openbookqa-train.jsonl"))) {
    try {
      const ex = parseArcLike(line, "obqa");
      if (ex) byDataset.obqa.push(ex);
    } catch { /* skip malformed */ }
  }
  for (const line of readJsonl(path.join(benchDir, "commonsenseqa-train.jsonl"))) {
    try {
      const ex = parseArcLike(line, "csqa");
      if (ex) byDataset.csqa.push(ex);
    } catch { /* skip malformed */ }
  }
  for (const line of readJsonl(path.join(benchDir, "mmlu-aux-train.jsonl"))) {
    try {
      const ex = parseMmlu(line);
      if (ex) byDataset.mmlu.push(ex);
    } catch { /* skip malformed */ }
  }
  const csv = fs.existsSync(path.join(benchDir, "sciq-full-mirror.csv"))
    ? fs.readFileSync(path.join(benchDir, "sciq-full-mirror.csv"), "utf8").split("\n")
    : [];
  for (let i = 1; i < csv.length; i++) {
    if (!csv[i].trim()) continue;
    try {
      const ex = parseSciqRow(parseCsvLine(csv[i]));
      if (ex) byDataset.sciq.push(ex);
    } catch { /* skip malformed */ }
  }

  const out: McqExample[] = [];
  const counts: Record<string, number> = {};
  for (const ds of Object.keys(CAPS)) {
    const taken = evenTake(byDataset[ds], CAPS[ds]);
    counts[ds] = taken.length;
    out.push(...taken);
  }

  const outPath = path.join(outDir, "mcq-train.jsonl");
  fs.writeFileSync(outPath, out.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");

  const totalOptions = out.reduce((a, e) => a + e.options.length, 0);
  console.log(`BismiLLAH — training data written: ${outPath}`);
  console.log(`examples: ${JSON.stringify(counts)} -> total questions ${out.length}, options ${totalOptions}`);
}

main();
