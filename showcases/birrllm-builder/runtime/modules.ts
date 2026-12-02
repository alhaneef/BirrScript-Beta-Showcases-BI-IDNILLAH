/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * Module resolution — std/* modules and user .birr modules (spec section 9).
 */
import * as path from "node:path";
import * as fs from "node:fs";
import type { Interpreter } from "./interpreter.js";
import type { BirrModule } from "./values.js";
import { BirrModule as BirrModuleClass } from "./values.js";
import { ImportError } from "./errors.js";
import { tokenize } from "./lexer.js";
import { Parser } from "./parser.js";
import type { Environment } from "./environment.js";
import { buildStdlibModule } from "./stdlib.js";

export interface ModuleResolver {
  resolve(specifier: string, env: Environment, interp: Interpreter): Promise<BirrModule>;
}

export function resolveModule(interp: Interpreter): ModuleResolver {
  const cache = interp.moduleEnvCache;
  return {
    async resolve(specifier: string, env: Environment, i: Interpreter): Promise<BirrModule> {
      if (specifier.startsWith("std/")) {
        const name = specifier.slice(4);
        const cached = cache.get(specifier);
        if (cached) return cached;
        const mod = buildStdlibModule(name, i);
        if (!mod) {
          throw new ImportError(`unknown stdlib module '${specifier}'`);
        }
        cache.set(specifier, mod);
        return mod;
      }
      // user module: relative path resolution from current file
      const baseDir = i.filePath ? path.dirname(i.filePath) : process.cwd();
      const absPath = path.resolve(baseDir, specifier);
      const cached = cache.get(absPath);
      if (cached) return cached;
      if (!fs.existsSync(absPath)) {
        throw new ImportError(`module file not found: '${specifier}' (resolved ${absPath})`);
      }
      // reserve slot before execution to break circular imports
      const mod = new BirrModuleClass(absPath, new Map());
      cache.set(absPath, mod);
      const src = fs.readFileSync(absPath, "utf8");
      const prevPath = i.filePath;
      const prevModule = i.currentModulePublic;
      i.filePath = absPath;
      i.currentModulePublic = absPath;
      try {
        const tokens = tokenize(src);
        const ast = new Parser(tokens).parseProgram();
        const moduleEnv = new (env.constructor as new (parent: Environment) => Environment)(i.globals);
        for (const stmt of ast) {
          await i.evalStmt(stmt, moduleEnv);
        }
        // exports: everything declared at module top level (underscore-prefixed stays private)
        for (const [name, value] of moduleEnv.ownEntries()) {
          if (!name.startsWith("_") && name !== "this") mod.exports.set(name, value);
        }
      } finally {
        i.filePath = prevPath;
        i.currentModulePublic = prevModule;
      }
      return mod;
    },
  };
}

// Astaghfirullaaha wa atoobu ilayh.
