/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript value model — spec section 3.
 * Int is arbitrary-precision (BigInt internally; spec allows promotion — superset-correct:
 * no overflow ever). Float is IEEE double. Decimal is exact base-10 (scaled BigInt).
 */
import { BirrError, TypeError2, ArithmeticError, ZeroDivisionError, ValueError, ChannelClosedError, FileNotFoundError, FileError } from "./errors.js";

export interface BirrValue {} // union below

/** Resource-safety cap shared by materializing operations (spec §14). */
export const MAX_MATERIALIZED = 10_000_000;

/** Containers currently being displayed/compared — cycle guards (spec §14). */
const displayInProgress = new WeakSet<object>();
const equalPairsInProgress = new WeakMap<object, Set<object>>();

export class BirrList {
  static typeName = "List";
  constructor(public items: BirrV[] = []) {}
}
export class BirrMap {
  static typeName = "Map";
  // insertion-ordered; keys normalized via mapKeyOf
  constructor(public entries: Map<string, { key: BirrV; value: BirrV }> = new Map()) {}
}
export class BirrSet {
  static typeName = "Set";
  constructor(public entries: Map<string, BirrV> = new Map()) {}
}
export class BirrTuple {
  static typeName = "Tuple";
  constructor(public items: BirrV[]) {}
}
export class BirrRange {
  static typeName = "Range";
  constructor(
    public from: bigint,
    public to: bigint | null, // null = open (1 to end)
    public inclusive: boolean,
    public step: bigint,
  ) {}
  /** Materialize lazily with a cap to protect memory (resource-safety law). */
  *iter(max: number = 10_000_000): Generator<bigint> {
    if (this.to === null) {
      throw new ValueError("open-ended range (1 to end) cannot be iterated directly");
    }
    let i = this.from;
    // natural-language auto-downward: `5 to 1` counts down when step is positive
    let step = this.step;
    if (step > 0n && this.to < this.from) step = -step;
    const dir = step > 0n ? 1n : -1n;
    let count = 0;
    if (this.inclusive) {
      while (dir > 0n ? i <= this.to : i >= this.to) {
        if (count++ >= max) throw new ValueError("range materialization exceeded safe cap");
        yield i;
        i += step;
      }
    } else {
      while (dir > 0n ? i < this.to : i > this.to) {
        if (count++ >= max) throw new ValueError("range materialization exceeded safe cap");
        yield i;
        i += step;
      }
    }
  }
  get length(): bigint {
    if (this.to === null) return 0n;
    // span is measured in the walking direction: `10 to 1` auto-downward has 10 items
    const dist = this.to > this.from ? this.to - this.from : this.from - this.to;
    const span = this.inclusive ? dist + 1n : dist;
    if (span <= 0n) return 0n;
    let step = this.step;
    if (step > 0n && this.to < this.from) step = -step;
    const absStep = step > 0n ? step : -step;
    return span < absStep ? 1n : (span + absStep - 1n) / absStep;
  }
}
export class BirrDecimal {
  static typeName = "Decimal";
  // value = unscaled BigInt; scale = decimal places (value * 10^-scale)
  constructor(public value: bigint, public scale: number) {}
  static parse(s: string): BirrDecimal {
    const cleaned = s.replace(/_/g, "");
    const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(cleaned);
    if (!m || (m[2] === "" && (m[3] === undefined || m[3] === ""))) {
      throw new ValueError(`invalid decimal literal '${s}'`);
    }
    const sign = m[1] === "-" ? -1n : 1n;
    const intPart = m[2] || "0";
    const fracPart = m[3] ?? "";
    return new BirrDecimal(sign * BigInt(intPart + (fracPart || "")), fracPart.length);
  }
  static fromBigInt(b: bigint): BirrDecimal {
    return new BirrDecimal(b, 0);
  }
  align(other: BirrDecimal): [bigint, bigint, number] {
    const scale = Math.max(this.scale, other.scale);
    return [this.value * 10n ** BigInt(scale - this.scale), other.value * 10n ** BigInt(scale - other.scale), scale];
  }
  add(o: BirrDecimal): BirrDecimal {
    const [a, b, s] = this.align(o);
    return new BirrDecimal(a + b, s);
  }
  sub(o: BirrDecimal): BirrDecimal {
    const [a, b, s] = this.align(o);
    return new BirrDecimal(a - b, s);
  }
  mul(o: BirrDecimal): BirrDecimal {
    return new BirrDecimal(this.value * o.value, this.scale + o.scale);
  }
  div(o: BirrDecimal, maxScale = 20): BirrDecimal {
    if (o.value === 0n) throw new ZeroDivisionError("decimal division by zero");
    // long division up to maxScale fractional digits
    let a = this.value * 10n ** BigInt(o.scale);
    const b = o.value;
    const neg = (a < 0n) !== (b < 0n);
    a = a < 0n ? -a : a;
    const bb = b < 0n ? -b : b;
    let intPart = a / bb;
    let rem = a % bb;
    let frac = "";
    while (rem !== 0n && frac.length < maxScale) {
      rem *= 10n;
      frac += (rem / bb).toString();
      rem = rem % bb;
    }
    const value = BigInt(intPart.toString() + (frac || ""));
    const scale = frac.length;
    return new BirrDecimal(neg ? -value : value, scale);
  }
  normalize(): BirrDecimal {
    let v = this.value;
    let s = this.scale;
    while (s > 0 && v % 10n === 0n) {
      v /= 10n;
      s--;
    }
    return new BirrDecimal(v, s);
  }
  toNumber(): number {
    return Number(this.value) / Number(10n ** BigInt(this.scale));
  }
  toString(): string {
    const v = this.value;
    const neg = v < 0n;
    const abs = neg ? -v : v;
    let s = abs.toString();
    if (this.scale === 0) return (neg ? "-" : "") + s;
    while (s.length <= this.scale) s = "0" + s;
    const intPart = s.slice(0, s.length - this.scale);
    const fracPart = s.slice(s.length - this.scale);
    return (neg ? "-" : "") + intPart + "." + fracPart;
  }
}

export interface BirrParam {
  name: string;
  typeAnn: unknown;
  def: unknown;
  rest: boolean;
}

/** Forward declaration of error values (defined in interpreter.ts). */
export interface BirrErrorValue2 {
  className: string;
  message: string;
  fields: Map<string, BirrV>;
  cause: BirrErrorValue2 | BirrError | null;
}

export class BirrFunctionValue {
  static typeName = "Function";
  constructor(
    public name: string | null,
    public params: BirrParam[],
    public body: unknown,
    public returningExpr: unknown,
    public closureEnv: unknown,
    public isAsync: boolean,
    public isGenerator: boolean,
    public native?: (args: BirrV[]) => BirrV | Promise<BirrV>,
    public thisBinding?: BirrObject | null,
  ) {}
}

export class BirrClass {
  static typeName = "Class";
  /** environment where the class was declared — constructors run in this scope (Java/Kotlin semantics) */
  defEnv: unknown = null;
  constructor(
    public name: string,
    public superClass: BirrClass | null,
    public properties: unknown[],
    public constructorFn: unknown,
    public methods: Map<string, BirrFunctionValue>,
    public isData: boolean,
    public isSealed: boolean,
    public dataParams: BirrParam[] | null,
    public moduleName: string | null,
  ) {}
}

export class BirrObject {
  static typeName = "Object";
  classRef: BirrClass | null = null;
  fields = new Map<string, BirrV>();
  lazyCache = new Map<string, BirrV>();
}

export class BirrEnumValue {
  static typeName = "Enum";
  constructor(public enumName: string, public memberName: string, public fields: Map<string, BirrV>) {}
}

export class BirrModule {
  static typeName = "Module";
  constructor(public name: string, public exports: Map<string, BirrV>) {}
}

export class TaskValue {
  static typeName = "Task";
  constructor(public promise: Promise<BirrV>, public cancelled: { v: boolean } = { v: false }) {}
}

export class ChannelValue {
  static typeName = "Channel";
  public closed = false;
  private queue: BirrV[] = [];
  private receivers: Array<(v: BirrV | ChannelClosedSentinel) => void> = [];
  private senders: Array<() => void> = [];
  constructor(public capacity: number = 0) {}
  get isClosed(): boolean {
    return this.closed;
  }
  /** Send; suspends while at capacity. Resolves when value accepted. */
  send(v: BirrV): Promise<void> {
    if (this.closed) return Promise.reject(newChannelClosed());
    if (this.receivers.length > 0) {
      const r = this.receivers.shift()!;
      r(v);
      return Promise.resolve();
    }
    if (this.queue.length < this.capacity || this.capacity === -1) {
      this.queue.push(v);
      const s = this.senders.shift();
      if (s) s();
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.senders.push(() => {
        // space should now exist because a receiver consumed
        this.queue.push(v);
        resolve();
      });
    });
  }
  /** Receive; suspends while empty. Rejects with ChannelClosedError when closed and drained. */
  receive(): Promise<BirrV> {
    if (this.queue.length > 0) {
      const v = this.queue.shift()!;
      const s = this.senders.shift();
      if (s) s();
      return Promise.resolve(v);
    }
    if (this.closed) return Promise.reject(newChannelClosed());
    return new Promise<BirrV>((resolve, reject) => {
      this.receivers.push((v) => {
        if (v instanceof ChannelClosedSentinel) reject(newChannelClosed());
        else resolve(v);
      });
    });
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    const waiting = this.receivers.splice(0);
    for (const r of waiting) r(new ChannelClosedSentinel());
  }
}
class ChannelClosedSentinel {
  private _ = "closed";
}
export function newChannelClosed(): Error {
  return new ChannelClosedError("receive from closed channel");
}

export class GeneratorValue {
  static typeName = "Generator";
  constructor(public gen: Generator<BirrV, BirrV, unknown> | AsyncGenerator<BirrV, BirrV, void>) {}
}

/** IO adapter injected by the host (Node fs / embedded sandbox) — keeps core dependency-free. */
export interface FileIO {
  openSync(path: string, mode: string): unknown;
  readAllSync(path: string): string;
  writeSync(fd: unknown, text: string): void;
  closeSync(fd: unknown): void;
}

export class BirrFile {
  static typeName = "File";
  private fd: unknown = null;
  private readBuffer = "";
  constructor(public filePath: string, public mode: string, private io: FileIO) {
    try {
      this.fd = io.openSync(filePath, mode);
      if (mode.startsWith("r")) {
        this.readBuffer = io.readAllSync(filePath);
      }
    } catch (e) {
      const err = e as { code?: string };
      if (err.code === "ENOENT") {
        throw new FileNotFoundError(`file not found: ${filePath}`);
      }
      throw new FileError(`cannot open ${filePath}: ${(e as Error).message}`);
    }
  }
  readAll(): string {
    if (this.mode.startsWith("r")) {
      this.readBuffer = this.io.readAllSync(this.filePath);
    }
    return this.readBuffer;
  }
  readLine(): string | null {
    if (this.readBuffer.length === 0) return null;
    const idx = this.readBuffer.indexOf("\n");
    if (idx === -1) {
      const line = this.readBuffer;
      this.readBuffer = "";
      return line;
    }
    const line = this.readBuffer.slice(0, idx);
    this.readBuffer = this.readBuffer.slice(idx + 1);
    return line;
  }
  write(text: string): void {
    if (this.fd === null) throw new FileError("file is closed");
    this.io.writeSync(this.fd, text);
  }
  writeln(text: string): void {
    this.write(text + "\n");
  }
  close(): void {
    if (this.fd !== null) {
      this.io.closeSync(this.fd);
      this.fd = null;
    }
  }
}

export type BirrV =
  | null
  | boolean
  | bigint
  | number
  | BirrDecimal
  | string
  | BirrList
  | BirrMap
  | BirrSet
  | BirrTuple
  | BirrRange
  | BirrFunctionValue
  | BirrClass
  | BirrObject
  | BirrEnumValue
  | BirrModule
  | TaskValue
  | ChannelValue
  | GeneratorValue
  | BirrFile
  | BirrErrorValue2;

// ---- typeof ----
export function typeofValue(v: BirrV): string {
  if (v === null) return "Nothing";
  if (typeof v === "boolean") return "Bool";
  if (typeof v === "bigint") return "Int";
  if (typeof v === "number") return "Float";
  if (v instanceof BirrDecimal) return "Decimal";
  if (typeof v === "string") return "String";
  if (v instanceof BirrList) return "List";
  if (v instanceof BirrMap) return "Map";
  if (v instanceof BirrSet) return "Set";
  if (v instanceof BirrTuple) return "Tuple";
  if (v instanceof BirrRange) return "Range";
  if (v instanceof BirrFunctionValue) return "Function";
  if (v instanceof BirrClass) return "Class";
  if (v instanceof BirrObject) return (v.classRef?.name ?? "Object");
  if (v instanceof BirrEnumValue) return v.enumName;
  if (v instanceof BirrModule) return "Module";
  if (v instanceof TaskValue) return "Task";
  if (v instanceof ChannelValue) return "Channel";
  if (v instanceof GeneratorValue) return "Generator";
  if (v instanceof BirrFile) return "File";
  return "Unknown";
}

// ---- truthiness (spec 3.2) ----
export function truthy(v: BirrV): boolean {
  if (v === null || v === false) return false;
  if (v === true) return true;
  if (typeof v === "bigint") return v !== 0n;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v.length > 0;
  if (v instanceof BirrDecimal) return v.value !== 0n;
  if (v instanceof BirrList) return v.items.length > 0;
  if (v instanceof BirrMap) return v.entries.size > 0;
  if (v instanceof BirrSet) return v.entries.size > 0;
  if (v instanceof BirrTuple) return v.items.length > 0;
  if (v instanceof BirrRange) return v.length > 0n;
  return true;
}

// ---- structural equality (spec 3.3) ----
export function equals(a: BirrV, b: BirrV): boolean {
  // cycle guard: while comparing container pair (a, b), a nested equals(a, b)
  // is treated as equal — the cycles correspond structurally
  if (a instanceof BirrList || a instanceof BirrMap || a instanceof BirrSet || a instanceof BirrTuple) {
    let seen = equalPairsInProgress.get(a);
    if (seen && seen.has(b as object)) return true;
    if (!seen) {
      seen = new Set();
      equalPairsInProgress.set(a, seen);
    }
    seen.add(b as object);
    try {
      return equalsInner(a, b);
    } finally {
      seen.delete(b as object);
    }
  }
  return equalsInner(a, b);
}

function equalsInner(a: BirrV, b: BirrV): boolean {
  if (a === null && b === null) return true;
  if (typeof a === "boolean" || typeof b === "boolean") {
    return a === b;
  }
  if (typeof a === "bigint" && typeof b === "bigint") return a === b;
  if (typeof a === "number" && typeof b === "number") {
    if (Number.isNaN(a) && Number.isNaN(b)) return false;
    return a === b;
  }
  if (typeof a === "bigint" && typeof b === "number") return Number(a) === b;
  if (typeof a === "number" && typeof b === "bigint") return a === Number(b);
  if (a instanceof BirrDecimal && b instanceof BirrDecimal) {
    const [x, y] = a.align(b);
    return x === y;
  }
  if (a instanceof BirrDecimal && typeof b === "bigint") return a.scale === 0 && a.value === b;
  if (b instanceof BirrDecimal && typeof a === "bigint") return b.scale === 0 && b.value === a;
  if (a instanceof BirrDecimal && typeof b === "number") return a.toNumber() === b;
  if (b instanceof BirrDecimal && typeof a === "number") return b.toNumber() === a;
  if (typeof a === "string" && typeof b === "string") return a === b;
  if (a instanceof BirrList && b instanceof BirrList) {
    if (a.items.length !== b.items.length) return false;
    return a.items.every((x, i) => equals(x, b.items[i]));
  }
  if (a instanceof BirrTuple && b instanceof BirrTuple) {
    if (a.items.length !== b.items.length) return false;
    return a.items.every((x, i) => equals(x, b.items[i]));
  }
  if (a instanceof BirrMap && b instanceof BirrMap) {
    if (a.entries.size !== b.entries.size) return false;
    for (const [k, { key, value }] of a.entries) {
      const other = b.entries.get(k);
      if (!other || !equals(key, other.key) || !equals(value, other.value)) return false;
    }
    return true;
  }
  if (a instanceof BirrSet && b instanceof BirrSet) {
    if (a.entries.size !== b.entries.size) return false;
    for (const [k, v] of a.entries) {
      if (!b.entries.has(k)) return false;
      void v;
    }
    return true;
  }
  if (a instanceof BirrRange && b instanceof BirrRange) {
    if (a.to === null || b.to === null) return a === b;
    if (a.step === 0n || b.step === 0n) return false;
    const aEmpty = a.length === 0n;
    const bEmpty = b.length === 0n;
    if (aEmpty || bEmpty) return aEmpty && bEmpty;
    return a.from === b.from && stepEnd(a) === stepEnd(b) && sameDirection(a, b);
  }
  if (a instanceof BirrObject && b instanceof BirrObject) {
    // data classes have structural (record-style) equality; other objects are reference-equal
    const aData = a.classRef && (a.classRef as unknown as { isData?: boolean }).isData;
    if (aData && b.classRef === a.classRef) {
      if (a.fields.size !== b.fields.size) return false;
      for (const [k, v] of a.fields) {
        if (!equals(v, b.fields.has(k) ? b.fields.get(k)! : null)) return false;
      }
      return true;
    }
    return a === b;
  }
  if (a instanceof BirrEnumValue && b instanceof BirrEnumValue) {
    return a.enumName === b.enumName && a.memberName === b.memberName;
  }
  return a === b;
}
function stepEnd(r: BirrRange): bigint {
  const len = r.length;
  return r.from + (len - 1n) * r.step;
}
function sameDirection(a: BirrRange, b: BirrRange): boolean {
  return (a.step > 0n) === (b.step > 0n);
}

// ---- ordering ----
export function compareValues(a: BirrV, b: BirrV): number {
  if (typeof a === "bigint" && typeof b === "bigint") return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === "bigint" && typeof b === "number") {
    const fa = Number(a);
    if (Number.isSafeInteger(fa)) return fa < b ? -1 : fa > b ? 1 : 0;
    return a > 0n ? 1 : -1;
  }
  if (typeof a === "number" && typeof b === "bigint") {
    const fb = Number(b);
    if (Number.isSafeInteger(fb)) return a < fb ? -1 : a > fb ? 1 : 0;
    return b > 0n ? -1 : 1;
  }
  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : a > b ? 1 : 0;
  if (a instanceof BirrDecimal && b instanceof BirrDecimal) {
    const [x, y] = a.align(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  if (a instanceof BirrDecimal && typeof b === "bigint") {
    const c = a.scale === 0 ? a.value : BirrDecimal.fromBigInt(b).align(a)[1];
    const av = a.scale === 0 ? a.value : a.value;
    void c;
    return cmpBigInt(a.scale === 0 ? a.value : BirrDecimal.parse(a.toString()).value, b);
  }
  if (b instanceof BirrDecimal && typeof a === "bigint") return -compareValues(b, a);
  if (a instanceof BirrDecimal && typeof b === "number") return compareValues(a.toNumber(), b);
  if (b instanceof BirrDecimal && typeof a === "number") return compareValues(a, b.toNumber());
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  if (a instanceof BirrList && b instanceof BirrList) {
    const n = Math.min(a.items.length, b.items.length);
    for (let i = 0; i < n; i++) {
      const c = compareValues(a.items[i], b.items[i]);
      if (c !== 0) return c;
    }
    return a.items.length - b.items.length;
  }
  if (a instanceof BirrTuple && b instanceof BirrTuple) {
    const n = Math.min(a.items.length, b.items.length);
    for (let i = 0; i < n; i++) {
      const c = compareValues(a.items[i], b.items[i]);
      if (c !== 0) return c;
    }
    return a.items.length - b.items.length;
  }
  if (a instanceof BirrEnumValue && b instanceof BirrEnumValue && a.enumName === b.enumName) {
    return 0; // declared order comparison handled by interpreter via enum registry
  }
  throw new TypeError2(`cannot compare ${typeofValue(a)} with ${typeofValue(b)}`);
}
function cmpBigInt(a: bigint, b: bigint): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ---- numeric operations (numeric tower, spec 3.3) ----
function asNumber(v: BirrV): number {
  if (typeof v === "number") return v;
  if (typeof v === "bigint") return Number(v);
  if (v instanceof BirrDecimal) return v.toNumber();
  throw new TypeError2(`cannot use ${typeofValue(v)} in arithmetic`);
}

export function numAdd(a: BirrV, b: BirrV): BirrV {
  if (a instanceof BirrDecimal || b instanceof BirrDecimal) {
    return decOf(a).add(decOf(b));
  }
  if (typeof a === "number" || typeof b === "number") return asNumber(a) + asNumber(b);
  if (typeof a === "bigint" && typeof b === "bigint") return a + b;
  throw new TypeError2(`cannot add ${typeofValue(a)} and ${typeofValue(b)}`);
}
export function numSub(a: BirrV, b: BirrV): BirrV {
  if (a instanceof BirrDecimal || b instanceof BirrDecimal) return decOf(a).sub(decOf(b));
  if (typeof a === "number" || typeof b === "number") return asNumber(a) - asNumber(b);
  if (typeof a === "bigint" && typeof b === "bigint") return a - b;
  throw new TypeError2(`cannot subtract ${typeofValue(b)} from ${typeofValue(a)}`);
}
export function numMul(a: BirrV, b: BirrV): BirrV {
  if (a instanceof BirrDecimal || b instanceof BirrDecimal) return decOf(a).mul(decOf(b));
  if (typeof a === "number" || typeof b === "number") return asNumber(a) * asNumber(b);
  if (typeof a === "bigint" && typeof b === "bigint") return a * b;
  throw new TypeError2(`cannot multiply ${typeofValue(a)} and ${typeofValue(b)}`);
}
export function numDiv(a: BirrV, b: BirrV): BirrV {
  if (a instanceof BirrDecimal || b instanceof BirrDecimal) return decOf(a).div(decOf(b));
  if (typeof a === "bigint" && typeof b === "bigint") {
    if (b === 0n) throw new ZeroDivisionError("division by zero");
    return Number(a) / Number(b);
  }
  if (typeof a === "number" || typeof b === "number") {
    const d = asNumber(b);
    return asNumber(a) / d;
  }
  throw new TypeError2(`cannot divide ${typeofValue(a)} by ${typeofValue(b)}`);
}
export function numFloorDiv(a: BirrV, b: BirrV): BirrV {
  if (typeof a === "bigint" && typeof b === "bigint") {
    if (b === 0n) throw new ZeroDivisionError("floor division by zero");
    const q = a / b;
    const r = a % b;
    if (r !== 0n && (r < 0n) !== (b < 0n)) return q - 1n;
    return q;
  }
  if (a instanceof BirrDecimal || b instanceof BirrDecimal) {
    const d = decOf(a).div(decOf(b));
    // floor
    let v = d.value;
    let floored = v / 10n ** BigInt(d.scale);
    if (d.value < 0n && v % 10n ** BigInt(d.scale) !== 0n) floored -= 1n;
    return BirrDecimal.fromBigInt(floored);
  }
  const x = asNumber(a);
  const y = asNumber(b);
  if (Number.isNaN(x) || Number.isNaN(y)) {
    throw new ValueError("floor division with NaN is undefined");
  }
  if (y === 0) throw new ZeroDivisionError("floor division by zero");
  const q = Math.floor(x / y);
  if (!Number.isFinite(q)) {
    throw new ValueError(`floor division result is not a finite integer (${x} // ${y})`);
  }
  return BigInt(q);
}
export function numMod(a: BirrV, b: BirrV): BirrV {
  if (typeof a === "bigint" && typeof b === "bigint") {
    if (b === 0n) throw new ZeroDivisionError("modulo by zero");
    // Python semantics: result has the sign of the divisor
    const r = a % b;
    if (r !== 0n && (r < 0n) !== (b < 0n)) return r + b;
    return r;
  }
  const x = asNumber(a);
  const y = asNumber(b);
  if (y === 0) throw new ZeroDivisionError("modulo by zero");
  return x - y * Math.floor(x / y);
}
export function numPow(a: BirrV, b: BirrV): BirrV {
  if (typeof a === "bigint" && typeof b === "bigint") {
    if (b < 0n) {
      if (a === 0n) throw new ZeroDivisionError("zero cannot be raised to a negative power");
      return Number(a) ** Number(b);
    }
    if (b > 1_000_000n) throw new ArithmeticError("exponent too large");
    // resource cap: refuse results beyond ~1M bits (≈300k decimal digits) — spec §14
    const absBase = a < 0n ? -a : a;
    const baseBits = absBase > 1n ? BigInt(absBase.toString(2).length) : 1n;
    if (b * baseBits > 1_000_000n) throw new ArithmeticError("exponent too large");
    try {
      let result = 1n;
      let base = a;
      let e = b;
      while (e > 0n) {
        if (e & 1n) result *= base;
        base *= base;
        e >>= 1n;
      }
      return result;
    } catch (e) {
      if (e instanceof BirrError) throw e;
      throw new ArithmeticError(`number too large to compute power (${(e as Error).message})`);
    }
  }
  if (typeof a === "number" || typeof b === "number") {
    const fa = asNumber(a);
    const fb = asNumber(b);
    if ((fa === 0 || fa === -0) && fb < 0) throw new ZeroDivisionError("zero cannot be raised to a negative power");
    return Math.pow(fa, fb);
  }
  return Math.pow(asNumber(a), asNumber(b));
}
function decOf(v: BirrV): BirrDecimal {
  if (v instanceof BirrDecimal) return v;
  if (typeof v === "bigint") return BirrDecimal.fromBigInt(v);
  if (typeof v === "number") return BirrDecimal.parse(String(v));
  throw new TypeError2(`cannot use ${typeofValue(v)} in decimal arithmetic`);
}

// ---- map/set key normalization ----
export function mapKeyOf(v: BirrV): string {
  if (typeof v === "string") return "s:" + v;
  if (typeof v === "bigint") return "i:" + v.toString();
  if (typeof v === "boolean") return "b:" + v;
  if (typeof v === "number") return "f:" + v;
  if (v instanceof BirrDecimal) return "d:" + v.toString();
  if (v instanceof BirrTuple) return "t:" + v.items.map(mapKeyOf).join("|");
  if (v === null) return "n:";
  throw new TypeError2(`unhashable key type ${typeofValue(v)}`);
}

// ---- display ----
export function toDisplayString(v: BirrV): string {
  if (v === null) return "nothing";
  if (v === true) return "true";
  if (v === false) return "false";
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "number") {
    if (Number.isNaN(v)) return "NaN";
    if (v === Infinity) return "Infinity";
    if (v === -Infinity) return "-Infinity";
    if (Number.isInteger(v)) return v.toFixed(1); // Float display keeps decimal point
    return String(v);
  }
  if (v instanceof BirrDecimal) return v.toString();
  if (typeof v === "string") return v;
  // cycle guard: a container holding itself displays as "..." instead of recursing forever
  if (v instanceof BirrList || v instanceof BirrTuple || v instanceof BirrMap || v instanceof BirrSet) {
    if (displayInProgress.has(v)) {
      return v instanceof BirrMap || v instanceof BirrSet ? "{...}" : "[...]";
    }
    displayInProgress.add(v);
    try {
      return displayContainer(v);
    } finally {
      displayInProgress.delete(v);
    }
  }
  if (v instanceof BirrRange) {
    const stepPart = v.step === 1n ? "" : ` step ${v.step}`;
    if (v.to === null) return `${v.from} to end${stepPart}`;
    return `${v.from} ${v.inclusive ? "to" : "until"} ${v.to}${stepPart}`;
  }
  if (v instanceof BirrFunctionValue) return `<function ${v.name ?? "anonymous"}>`;
  if (v instanceof BirrClass) return `<class ${v.name}>`;
  if (v instanceof BirrObject) {
    if (v.classRef && v.classRef.isData) {
      if (displayInProgress.has(v)) return `${v.classRef.name}(...)`;
      displayInProgress.add(v);
      try {
        const parts = [...v.fields.entries()].map(([k, val]) => `${k}=${toRepr(val)}`);
        return `${v.classRef.name}(${parts.join(", ")})`;
      } finally {
        displayInProgress.delete(v);
      }
    }
    return `<${v.classRef?.name ?? "Object"} object>`;
  }
  // BirrErrorValue (defined in interpreter.ts) — structural check avoids a runtime import cycle
  if (v !== null && typeof v === "object" && "className" in v && "message" in v && "fields" in v) {
    const ev = v as unknown as { className: string; message: string; fields: Map<string, BirrV> };
    if (displayInProgress.has(v as object)) return `${ev.className}(...)`;
    displayInProgress.add(v as object);
    try {
      const parts = [...ev.fields.entries()].map(([k, val]) => `${k}=${toRepr(val)}`);
      return `${ev.className}(${[`"${ev.message}"`, ...parts].join(", ")})`;
    } finally {
      displayInProgress.delete(v as object);
    }
  }
  if (v instanceof BirrEnumValue) return `${v.enumName}.${v.memberName}`;
  if (v instanceof BirrModule) return `<module ${v.name}>`;
  if (v instanceof TaskValue) return `<Task>`;
  if (v instanceof ChannelValue) return `<Channel capacity=${v.capacity}>`;
  if (v instanceof GeneratorValue) return `<Generator>`;
  return String(v);
}

/** Render the inside of a List/Tuple/Map/Set (caller holds the cycle guard). */
function displayContainer(v: BirrList | BirrTuple | BirrMap | BirrSet): string {
  if (v instanceof BirrList) return "[" + v.items.map(toRepr).join(", ") + "]";
  if (v instanceof BirrTuple) return "(" + v.items.map(toRepr).join(", ") + (v.items.length === 1 ? "," : "") + ")";
  if (v instanceof BirrMap) {
    return "{" + [...v.entries.values()].map(({ key, value }) => `${toRepr(key)}: ${toRepr(value)}`).join(", ") + "}";
  }
  return "#{" + [...v.entries.values()].map(toRepr).join(", ") + "}";
}

export function toRepr(v: BirrV): string {
  if (typeof v === "string") return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"';
  return toDisplayString(v);
}

// Astaghfirullaaha wa atoobu ilayh.
