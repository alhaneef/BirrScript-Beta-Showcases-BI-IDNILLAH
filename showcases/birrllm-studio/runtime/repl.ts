/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript REPL — accumulates lines until blocks balance, then evaluates.
 */
import * as nodeReadline from "node:readline";
import { Interpreter } from "./interpreter.js";
import { BirrError } from "./errors.js";
import { tokenize } from "./lexer.js";
import { Parser } from "./parser.js";
import { toDisplayString } from "./values.js";
import type { BirrV } from "./values.js";

function blockBalance(source: string): number {
  // counts openers vs closers to know when a block is complete
  const openers = ["if", "while", "for", "repeat", "loop", "match", "try", "use",
    "function", "class", "interface", "enum", "object", "extension", "async", "start"];
  const lines = source.split("\n");
  let depth = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    for (const kw of openers) {
      if (new RegExp(`^${kw}\\b`).test(trimmed)) depth++;
    }
    if (/^\s*end\b/.test(trimmed)) depth--;
    if (/^in parallel\b/.test(trimmed)) depth++;
    if (/^else if\b/.test(trimmed)) depth++;
    if (/^elif\b|^else\b|^catch\b|^finally\b|^when\b/.test(trimmed) && depth > 0 && /^\s*(when|elif)\b/.test(trimmed)) {
      // when arms belong to match (already counted); no adjustment
    }
  }
  return depth;
}

export async function startRepl(): Promise<void> {
  const interp = new Interpreter({
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
    input: async () => "",
  });
  process.stdout.write("BirrScript 0.1.0-beta REPL — BismiLLAH. Type :quit to exit.\n");

  const rl = nodeReadline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "birr> ",
  });
  let pending = "";

  rl.prompt();
  rl.on("line", (line) => {
    const candidate = pending ? pending + "\n" + line : line;
    if (line.trim() === ":quit" || line.trim() === ":q") {
      rl.close();
      return;
    }
    if (candidate.trim() === "") {
      pending = "";
      rl.prompt();
      return;
    }
    if (blockBalance(candidate) > 0) {
      pending = candidate;
      rl.setPrompt("  ... ");
      rl.prompt();
      return;
    }
    pending = "";
    rl.setPrompt("birr> ");
    void (async () => {
      try {
        const tokens = tokenize(candidate);
        const ast = new Parser(tokens).parseProgram();
        let last: BirrV = null;
        for (const stmt of ast) {
          last = (await interp.evalStmt(stmt, interp.globals)) ?? last;
        }
        if (last !== null) process.stdout.write(toDisplayString(last) + "\n");
      } catch (e) {
        if (e instanceof BirrError) {
          process.stderr.write(e.describe() + "\n");
        } else {
          process.stderr.write(`error: ${(e as Error).message}\n`);
        }
      }
      rl.prompt();
    })();
  });
  rl.on("close", () => {
    process.stdout.write("\nAstaghfirullaaha wa atoobu ilayh.\n");
    process.exit(0);
  });
}

// Astaghfirullaaha wa atoobu ilayh.
