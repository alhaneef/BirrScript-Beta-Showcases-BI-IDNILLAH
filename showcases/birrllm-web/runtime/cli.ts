#!/usr/bin/env node
/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birr — the BirrScript CLI: birr run file.birr | birr repl
 */
import * as fs from "node:fs";
import { Interpreter } from "./interpreter.js";
import { BirrError } from "./errors.js";
import { tokenize } from "./lexer.js";
import { Parser } from "./parser.js";
import { startRepl } from "./repl.js";

const USAGE = `birr - the BirrScript interpreter

Usage:
  birr run <file.birr> [--cap cap1,cap2,...] [args...]   run a BirrScript program
                                                         (grants extra capabilities: sqlite, vm, ...)
  birr repl                        start the interactive REPL
  birr --version                   show version
  birr help                        show this help
`;

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const cmd = argv[0];

  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
    process.stdout.write(USAGE);
    return 0;
  }
  if (cmd === "--version" || cmd === "version") {
    process.stdout.write("BirrScript 0.1.0-beta.1\n");
    return 0;
  }

  if (cmd === "repl") {
    await startRepl();
    return 0;
  }

  if (cmd === "run") {
    const DEFAULT_CAPS = ["fs", "http", "env", "io"];
    const caps = new Set<string>(DEFAULT_CAPS);
    const rest: string[] = [];
    for (let i = 1; i < argv.length; i++) {
      const a = argv[i]!;
      if (a === "--cap" || a.startsWith("--cap=")) {
        const list = a.startsWith("--cap=") ? a.slice(6) : (argv[++i] ?? "");
        for (const c of list.split(",").map((x) => x.trim()).filter(Boolean)) caps.add(c);
        continue;
      }
      rest.push(a);
    }
    const file = rest[0];
    if (!file) {
      process.stderr.write("error: birr run expects a file path\n");
      return 2;
    }
    if (!fs.existsSync(file)) {
      process.stderr.write(`error: file not found: ${file}\n`);
      return 2;
    }
    const source = fs.readFileSync(file, "utf8");
    const interp = new Interpreter({ filePath: fs.realpathSync(file), capabilities: caps });
    try {
      const tokens = tokenize(source);
      const ast = new Parser(tokens).parseProgram();
      await interp.run(ast);
      return 0;
    } catch (e) {
      if (e instanceof BirrError) {
        interp.stderr(e.describe() + "\n");
        return 1;
      }
      interp.stderr(`internal error: ${(e as Error).message}\n`);
      return 1;
    }
  }

  process.stderr.write(`error: unknown command '${cmd}'\n\n${USAGE}`);
  return 2;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    process.stderr.write(`fatal: ${(e as Error).message}\n`);
    process.exit(1);
  },
);

// Astaghfirullaaha wa atoobu ilayh.
