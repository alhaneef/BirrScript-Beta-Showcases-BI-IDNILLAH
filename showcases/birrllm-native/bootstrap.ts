/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * bootstrap.ts — thin infrastructure loader (the "JVM"): vendors the BirrScript runtime
 * and runs the entire application (app/server.birr) with production capabilities.
 * ALL application logic lives in BirrScript. Astaghfirullaaha wa atoobu ilayh.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { Interpreter } from "./runtime/interpreter.js";
import { tokenize } from "./runtime/lexer.js";
import { Parser } from "./runtime/parser.js";

// resolve the application directory: the executable's folder when compiled
// (Bun embeds files in a virtual /$bunfs/ root), otherwise this source's folder.
const APP_DIR = (() => {
  const self = new URL(import.meta.url).pathname;
  if (self.startsWith("/$bunfs/") || !fs.existsSync(path.dirname(self))) {
    return path.dirname(process.execPath);
  }
  return path.dirname(self);
})();
process.chdir(APP_DIR);
const APP_FILE = path.resolve(APP_DIR, "app/server.birr");
const source = fs.readFileSync(APP_FILE, "utf8");

const caps = new Set(["fs", "sqlite", "vm", "serve", "env", "io"]);
const interp = new Interpreter({
  filePath: APP_FILE,
  capabilities: caps,
  stdout: (s) => process.stdout.write(s),
  stderr: (s) => process.stderr.write(s),
  input: async () => "",
});

try {
  const tokens = tokenize(source);
  const ast = new Parser(tokens).parseProgram();
  await interp.run(ast);
} catch (e) {
  const msg = e instanceof Error ? e.message : String(e);
  process.stderr.write(`fatal: ${msg}\n`);
  process.exit(1);
}
