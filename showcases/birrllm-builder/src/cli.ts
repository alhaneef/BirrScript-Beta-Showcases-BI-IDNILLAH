/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-builder CLI: build apps straight from the terminal.
 * Usage: bun run src/cli.ts "prompt" [--out dir] [--lang web-static|web-fullstack|python-cli|birrscript]
 */
import * as path from "node:path";
import { BirrLLMAlpha1 } from "../engine/src/index.js";
import { buildApp } from "./build.js";

const args = process.argv.slice(2);
const promptParts: string[] = [];
let out = path.join(process.cwd(), "built-apps");
let lang: string | undefined;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--out") out = args[++i] ?? out;
  else if (args[i] === "--lang") lang = args[++i];
  else promptParts.push(args[i] ?? "");
}
const prompt = promptParts.join(" ").trim();

if (prompt.length < 8) {
  console.log("BismiLLAH. Usage: bun run src/cli.ts \"<prompt>\" [--out dir] [--lang web-static|web-fullstack|python-cli|birrscript]");
  process.exit(1);
}

const corpusDir = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "engine", "corpus");
const engine = new BirrLLMAlpha1({ corpusDir, maxAnswerChars: 1200 });

const result = await buildApp(engine, prompt, out, lang);

console.log("");
console.log("BismiLLAH - build complete for: " + result.appName);
console.log("Language: " + result.plan.language + " | Features: " + (result.plan.features.join(", ") || "welcome shell"));
for (const f of result.files) {
  console.log(`  - ${f.name} (${f.bytes} bytes) checks: ${f.checks.join(", ") || "none"}`);
}
if (result.ok) console.log("Validation: all checks passed. App is in " + result.outDir);
else {
  console.log("Validation problems:");
  for (const p of result.problems) console.log("  ! " + p);
  process.exit(2);
}
console.log("AlhamduliLLAH.");

// Astaghfirullaaha wa atoobu ilayh.
