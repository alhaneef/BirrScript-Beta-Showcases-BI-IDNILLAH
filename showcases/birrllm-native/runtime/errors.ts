/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript error model — spec section 11.
 * Every runtime error is a BirrError with message, type (class name), cause, and position.
 */
import type { Token } from "./token.js";

export class BirrError extends Error {
  override name = "BirrError";
  type = "BirrError";
  override cause: BirrError | null = null;
  line: number | null = null;
  column: number | null = null;
  filePath: string | null = null;
  /** Actionable suggestion shown under the message ("did you mean ...?"). */
  hint: string | null = null;

  constructor(message: string) {
    super(message);
  }

  /** Attach an actionable suggestion (spec §11: errors guide the programmer). */
  withHint(hint: string): this {
    this.hint = hint;
    return this;
  }

  withPosition(tok: Token | { line: number; column: number } | null, filePath?: string | null): this {
    if (tok) {
      this.line = tok.line;
      this.column = tok.column;
    }
    if (filePath !== undefined) this.filePath = filePath;
    return this;
  }

  /** Human-facing rendering used by error reports and the CLI. */
  describe(): string {
    const where =
      this.line !== null ? ` (at line ${this.line}${this.column !== null ? `, column ${this.column}` : ""}${this.filePath ? ` in ${this.filePath}` : ""})` : "";
    const hintLine = this.hint ? `\n  hint: ${this.hint}` : "";
    const causeChain = this.cause ? `\n  caused by: ${this.cause.describe()}` : "";
    return `${this.type}: ${this.message}${where}${hintLine}${causeChain}`;
  }
}

export type BirrErrorCtor = new (message: string) => BirrError;

function makeErrorClass(type: string, base: BirrErrorCtor = BirrError): BirrErrorCtor {
  return class extends base {
    override name = type;
    override type = type;
    constructor(message: string) {
      super(message);
    }
  } as BirrErrorCtor;
}

export const SyntaxError2 = makeErrorClass("SyntaxError");
export const TypeError2 = makeErrorClass("TypeError");
export const ValueError = makeErrorClass("ValueError");
export const NameError = makeErrorClass("NameError");
export const IndexError = makeErrorClass("IndexError");
export const KeyError = makeErrorClass("KeyError");
export const AttributeError = makeErrorClass("AttributeError");
export const ArithmeticError = makeErrorClass("ArithmeticError");
export const ZeroDivisionError = makeErrorClass("ZeroDivisionError", ArithmeticError);
export const NullError = makeErrorClass("NullError");
export const MatchError = makeErrorClass("MatchError");
export const ImportError = makeErrorClass("ImportError");
export const FileError = makeErrorClass("FileError");
export const FileNotFoundError = makeErrorClass("FileNotFoundError", FileError);
export const NetworkError = makeErrorClass("NetworkError");
export const TaskCancelledError = makeErrorClass("TaskCancelledError");
export const ChannelClosedError = makeErrorClass("ChannelClosedError");
export const PermissionError = makeErrorClass("PermissionError");
export const UserError = makeErrorClass("UserError");
export const RecursionError = makeErrorClass("RecursionError");

/**
 * Levenshtein-style nearest-word search used for "did you mean ...?" hints.
 * Returns the closest candidate within the given distance budget, or null.
 */
export function nearestWord(word: string, candidates: string[], maxDistance = 2): string | null {
  let best: string | null = null;
  let bestDistance = maxDistance + 1;
  const a = word.toLowerCase();
  for (const candidate of candidates) {
    const b = candidate.toLowerCase();
    if (a === b) return candidate;
    // cheap length pre-filter
    if (Math.abs(a.length - b.length) > maxDistance) continue;
    const dist = editDistance(a, b, bestDistance);
    if (dist < bestDistance) {
      bestDistance = dist;
      best = candidate;
    }
  }
  return bestDistance <= maxDistance ? best : null;
}

/** Bounded Levenshtein distance (early-exits once the budget is exceeded). */
function editDistance(a: string, b: string, budget: number): number {
  const m = a.length;
  const n = b.length;
  let prev: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (cur[j]! < rowMin) rowMin = cur[j]!;
    }
    if (rowMin > budget) return budget + 1;
    prev = cur;
  }
  return prev[n]!;
}

/** Wrap a native JS error into a BirrError preserving type fidelity where known. */
export function wrapNative(err: unknown): BirrError {
  if (err instanceof BirrError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  let out: BirrError;
  const code = (err as { code?: string } | null)?.code;
  if (code === "ENOENT") out = new FileNotFoundError(msg);
  else if (code === "EACCES" || code === "EPERM") out = new PermissionError(msg);
  else if (err instanceof RangeError) out = new IndexError(msg);
  else if (err instanceof TypeError) out = new TypeError2(msg);
  else out = new BirrError(msg);
  return out;
}

// Astaghfirullaaha wa atoobu ilayh.
