/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * Global builtin functions (spec section 12).
 */
import type { Interpreter } from "./interpreter.js";
import type { Environment } from "./environment.js";
import {
  BirrV, BirrList, BirrMap, BirrSet, BirrTuple, BirrRange, BirrDecimal,
  BirrFunctionValue, typeofValue, truthy, equals, compareValues, mapKeyOf,
  toDisplayString, toRepr, numAdd,
} from "./values.js";
import { TypeError2, ValueError, NullError } from "./errors.js";

type NativeImpl = (args: BirrV[]) => BirrV | Promise<BirrV>;

function builtin(name: string, impl: NativeImpl, params: Array<{ name: string; def?: BirrV; rest?: boolean }> = []): BirrFunctionValue {
  return new BirrFunctionValue(
    name,
    params.map(p => ({ name: p.name, typeAnn: null, def: null, rest: p.rest ?? false })),
    null, null, null, false, false, impl,
  );
}

function arg(args: BirrV[], i: number): BirrV {
  return i < args.length ? args[i] : null;
}

export function createGlobalBuiltins(interp: Interpreter, globals: Environment): void {
  const def = (name: string, impl: NativeImpl): void => {
    globals.declare(name, builtin(name, impl));
  };

  def("print", (args) => {
    interp.stdout(args.map(a => toDisplayString(a)).join(" ") + "\n");
    return null;
  });
  def("eprint", (args) => {
    interp.stderr(args.map(a => toDisplayString(a)).join(" ") + "\n");
    return null;
  });
  def("input", async () => await interp.inputFn());

  def("len", (args) => {
    const v = arg(args, 0);
    if (typeof v === "string") return BigInt([...v].length);
    if (v instanceof BirrList) return BigInt(v.items.length);
    if (v instanceof BirrMap) return BigInt(v.entries.size);
    if (v instanceof BirrSet) return BigInt(v.entries.size);
    if (v instanceof BirrTuple) return BigInt(v.items.length);
    if (v instanceof BirrRange) return v.length;
    throw new TypeError2(`len() not supported for ${typeofValue(v)}`);
  });
  def("typeof", (args) => typeofValue(arg(args, 0)));
  def("str", (args) => toDisplayString(arg(args, 0)));
  def("repr", (args) => toRepr(arg(args, 0)));
  def("bool", (args) => truthy(arg(args, 0)));
  def("int", (args) => {
    const v = arg(args, 0);
    if (typeof v === "bigint") return v;
    if (typeof v === "number") {
      if (Number.isNaN(v) || !Number.isFinite(v)) {
        throw new ValueError(`cannot convert ${Number.isNaN(v) ? "NaN" : String(v)} to Int (only finite numbers convert cleanly)`);
      }
      return BigInt(Math.trunc(v));
    }
    if (typeof v === "boolean") return v ? 1n : 0n;
    if (typeof v === "string") {
      const s = v.trim();
      if (!/^[+-]?\d+$/.test(s)) {
        const err = new ValueError(`cannot convert '${s}' to Int`);
        err.withHint("Int text accepts only base-10 digits, like '42' or '-7'");
        throw err;
      }
      return BigInt(s);
    }
    if (v instanceof BirrDecimal) {
      // exact truncation toward zero — no float roundtrip precision loss
      return v.value / 10n ** BigInt(v.scale);
    }
    throw new TypeError2(`cannot convert ${typeofValue(v)} to Int`);
  });
  def("float", (args) => {
    const v = arg(args, 0);
    if (typeof v === "number") return v;
    if (typeof v === "bigint") return Number(v);
    if (typeof v === "string") {
      const s = v.trim();
      if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s)) {
        const err = new ValueError(`cannot convert '${v}' to Float`);
        err.withHint("Float text accepts plain decimal numbers like '3.5', '-1', '2e10' or '.5'");
        throw err;
      }
      return Number(s);
    }
    if (v instanceof BirrDecimal) return v.toNumber();
    if (typeof v === "boolean") return v ? 1 : 0;
    throw new TypeError2(`cannot convert ${typeofValue(v)} to Float`);
  });
  def("decimal", (args) => {
    const v = arg(args, 0);
    if (v instanceof BirrDecimal) return v;
    if (typeof v === "bigint") return BirrDecimal.fromBigInt(v);
    if (typeof v === "number") return BirrDecimal.parse(String(v));
    if (typeof v === "string") return BirrDecimal.parse(v.trim());
    throw new TypeError2(`cannot convert ${typeofValue(v)} to Decimal`);
  });
  def("bigint", (args) => {
    const v = arg(args, 0);
    if (typeof v === "bigint") return v;
    if (typeof v === "number") return BigInt(Math.trunc(v));
    if (typeof v === "string") {
      const s = v.trim();
      if (!/^[+-]?\d+$/.test(s)) throw new ValueError(`cannot convert '${s}' to BigInt`);
      return BigInt(s);
    }
    throw new TypeError2(`cannot convert ${typeofValue(v)} to BigInt`);
  });

  def("list", (args) => {
    const v = arg(args, 0);
    if (v === null) return new BirrList([]);
    if (v instanceof BirrList) return new BirrList([...v.items]);
    if (v instanceof BirrTuple) return new BirrList([...v.items]);
    if (v instanceof BirrSet) return new BirrList([...v.entries.values()]);
    if (v instanceof BirrMap) return new BirrList([...v.entries.values()].map(e => new BirrTuple([e.key, e.value])));
    if (typeof v === "string") return new BirrList([...v]);
    throw new TypeError2(`cannot convert ${typeofValue(v)} to list`);
  });
  def("map", (args) => {
    const v = arg(args, 0);
    const m = new BirrMap();
    if (v instanceof BirrMap) {
      for (const [k, e] of v.entries) m.entries.set(k, e);
      return m;
    }
    return m;
  });
  def("set", (args) => {
    const v = arg(args, 0);
    const s = new BirrSet();
    if (v instanceof BirrSet) {
      for (const [k, x] of v.entries) s.entries.set(k, x);
      return s;
    }
    if (v instanceof BirrList) {
      for (const x of v.items) s.entries.set(mapKeyOf(x), x);
      return s;
    }
    if (v instanceof BirrTuple) {
      for (const x of v.items) s.entries.set(mapKeyOf(x), x);
      return s;
    }
    return s;
  });
  def("tuple", (args) => {
    const v = arg(args, 0);
    if (v instanceof BirrTuple) return v;
    if (v instanceof BirrList) return new BirrTuple([...v.items]);
    if (v instanceof BirrSet) return new BirrTuple([...v.entries.values()]);
    throw new TypeError2(`cannot convert ${typeofValue(v)} to tuple`);
  });
  def("range", (args) => {
    if (args.length === 1) {
      const n = arg(args, 0);
      if (typeof n !== "bigint") throw new TypeError2("range() expects Int arguments");
      return new BirrRange(0n, n, false, 1n);
    }
    const a = arg(args, 0);
    const b = arg(args, 1);
    const step = args.length > 2 ? arg(args, 2) : 1n;
    if (typeof a !== "bigint" || typeof b !== "bigint" || typeof step !== "bigint") {
      throw new TypeError2("range() expects Int arguments");
    }
    if (step === 0n) throw new ValueError("range step cannot be zero");
    return new BirrRange(a, b, false, step);
  });

  def("sorted", (args) => {
    const v = arg(args, 0);
    let items: BirrV[];
    if (v instanceof BirrList) items = [...v.items];
    else if (v instanceof BirrTuple) items = [...v.items];
    else if (v instanceof BirrSet) items = [...v.entries.values()];
    else if (typeof v === "string") items = [...v];
    else throw new TypeError2(`sorted() not supported for ${typeofValue(v)}`);
    items.sort((a, b) => compareValues(a, b));
    return new BirrList(items);
  });
  def("reversed", (args) => {
    const v = arg(args, 0);
    let items: BirrV[];
    if (v instanceof BirrList) items = [...v.items];
    else if (v instanceof BirrTuple) items = [...v.items];
    else if (v instanceof BirrSet) items = [...v.entries.values()];
    else if (typeof v === "string") items = [...v];
    else throw new TypeError2(`reversed() not supported for ${typeofValue(v)}`);
    items.reverse();
    return new BirrList(items);
  });
  def("sum", (args) => {
    const v = arg(args, 0);
    let items: BirrV[];
    if (v instanceof BirrList) items = v.items;
    else if (v instanceof BirrRange) {
      let acc: BirrV = BigInt(0);
      for (const x of v.iter()) acc = numAdd(acc, x);
      return acc;
    } else if (v instanceof BirrSet) items = [...v.entries.values()];
    else if (v instanceof BirrTuple) items = v.items;
    else throw new TypeError2(`sum() not supported for ${typeofValue(v)}`);
    let acc: BirrV = typeof items[0] === "string" ? "" : BigInt(0);
    for (const x of items) acc = numAdd(acc, x);
    return acc;
  });
  def("min", (args) => {
    if (args.length === 0) throw new ValueError("min() expects arguments");
    if (args.length === 1) {
      const v = args[0]!;
      const items = v instanceof BirrList ? v.items : v instanceof BirrTuple ? v.items : null;
      if (items) {
        if (items.length === 0) throw new ValueError("min() of empty sequence");
        let best: BirrV = items[0]!;
        for (const x of items) if (compareValues(x, best) < 0) best = x;
        return best;
      }
      return v;
    }
    let best: BirrV = args[0]!;
    for (const x of args.slice(1)) if (compareValues(x, best) < 0) best = x;
    return best;
  });
  def("max", (args) => {
    if (args.length === 0) throw new ValueError("max() expects arguments");
    if (args.length === 1) {
      const v = args[0]!;
      const items = v instanceof BirrList ? v.items : v instanceof BirrTuple ? v.items : null;
      if (items) {
        if (items.length === 0) throw new ValueError("max() of empty sequence");
        let best: BirrV = items[0]!;
        for (const x of items) if (compareValues(x, best) > 0) best = x;
        return best;
      }
      return v;
    }
    let best: BirrV = args[0]!;
    for (const x of args.slice(1)) if (compareValues(x, best) > 0) best = x;
    return best;
  });
  def("abs", (args) => {
    const v = arg(args, 0);
    if (typeof v === "bigint") return v < 0n ? -v : v;
    if (typeof v === "number") return Math.abs(v);
    if (v instanceof BirrDecimal) return v.value < 0n ? new BirrDecimal(-v.value, v.scale) : v;
    throw new TypeError2(`abs() not supported for ${typeofValue(v)}`);
  });
  def("round", (args) => {
    const v = arg(args, 0);
    const digits = args.length > 1 ? Number(arg(args, 1)) : 0;
    if (typeof v === "number") {
      const f = 10 ** digits;
      const r = Math.round(v * f) / f;
      return digits === 0 ? BigInt(Math.round(v)) : r;
    }
    if (typeof v === "bigint") return v;
    if (v instanceof BirrDecimal) {
      const f = 10n ** BigInt(Math.max(0, v.scale - digits));
      const scaled = (v.value + f / 2n) / f * f;
      return new BirrDecimal(scaled, v.scale);
    }
    throw new TypeError2(`round() not supported for ${typeofValue(v)}`);
  });
  def("floor", (args) => {
    const v = arg(args, 0);
    if (typeof v === "bigint") return v;
    if (typeof v === "number") return BigInt(Math.floor(v));
    throw new TypeError2(`floor() not supported for ${typeofValue(v)}`);
  });
  def("ceil", (args) => {
    const v = arg(args, 0);
    if (typeof v === "bigint") return v;
    if (typeof v === "number") return BigInt(Math.ceil(v));
    throw new TypeError2(`ceil() not supported for ${typeofValue(v)}`);
  });

  def("enumerate", (args) => {
    const v = arg(args, 0);
    const out: BirrV[] = [];
    const add = (items: BirrV[]): void => {
      for (let i = 0; i < items.length; i++) out.push(new BirrTuple([BigInt(i), items[i]!]));
    };
    if (v instanceof BirrList) add(v.items);
    else if (v instanceof BirrTuple) add(v.items);
    else if (v instanceof BirrSet) add([...v.entries.values()]);
    else if (v instanceof BirrMap) {
      let i = 0;
      for (const { key, value } of v.entries.values()) out.push(new BirrTuple([BigInt(i++), new BirrTuple([key, value])]));
    } else if (typeof v === "string") {
      const chars = [...v];
      add(chars);
    } else if (v instanceof BirrRange) {
      let i = 0;
      for (const x of v.iter()) out.push(new BirrTuple([BigInt(i++), x]));
    } else {
      throw new TypeError2(`enumerate() not supported for ${typeofValue(v)}`);
    }
    return new BirrList(out);
  });
  def("zip", (args) => {
    const lists: BirrV[][] = args.map(a => {
      if (a instanceof BirrList) return a.items;
      if (a instanceof BirrTuple) return a.items;
      if (typeof a === "string") return [...a];
      throw new TypeError2(`zip() not supported for ${typeofValue(a)}`);
    });
    const n = Math.min(...lists.map(l => l.length));
    const out: BirrV[] = [];
    for (let i = 0; i < n; i++) out.push(new BirrTuple(lists.map(l => l[i]!)));
    return new BirrList(out);
  });
  def("any", (args) => {
    const v = arg(args, 0);
    const items = v instanceof BirrList ? v.items : v instanceof BirrTuple ? v.items : v instanceof BirrSet ? [...v.entries.values()] : null;
    if (items) return items.some(truthy);
    if (v instanceof BirrRange) { for (const x of v.iter()) if (truthy(x)) return true; return false; }
    return truthy(v);
  });
  def("all", (args) => {
    const v = arg(args, 0);
    const items = v instanceof BirrList ? v.items : v instanceof BirrTuple ? v.items : v instanceof BirrSet ? [...v.entries.values()] : null;
    if (items) return items.every(truthy);
    if (v instanceof BirrRange) { for (const x of v.iter()) if (!truthy(x)) return false; return true; }
    return truthy(v);
  });
  def("chr", (args) => {
    const c = arg(args, 0);
    if (typeof c !== "bigint") throw new TypeError2("chr() expects an Int");
    const n = Number(c);
    if (!Number.isInteger(n) || n < 0 || n > 0x10ffff) {
      throw new ValueError(`chr() expects an Int in 0 to 1114111 (a Unicode code point), got ${c}`);
    }
    return String.fromCodePoint(n);
  });
  def("ord", (args) => {
    const s = arg(args, 0);
    if (typeof s !== "string" || [...s].length !== 1) throw new TypeError2("ord() expects a single-character string");
    return BigInt(s.codePointAt(0)!);
  });
  def("hash", (args) => {
    // FNV-1a over the display string
    const s = toDisplayString(arg(args, 0));
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    for (let i = 0; i < s.length; i++) {
      h ^= BigInt(s.charCodeAt(i));
      h = (h * prime) & 0xffffffffffffffffn;
    }
    return h;
  });

  def("now", () => new Date().toISOString());
  def("timestamp", () => BigInt(Date.now()));
  def("sleep", async (args) => {
    const ms = Number(arg(args, 0) ?? 0);
    await new Promise<void>(r => setTimeout(r, ms));
    return null;
  });

  // null-safety helpers
  def("require", (args) => {
    const v = arg(args, 0);
    if (v === null) throw new NullError(arg(args, 1) ? toDisplayString(arg(args, 1)) : "required value was nothing");
    return v;
  });
  def("assert", (args) => {
    const v = arg(args, 0);
    if (!truthy(v)) throw new ValueError(arg(args, 1) ? toDisplayString(arg(args, 1)) : "assertion failed");
    return null;
  });

  // equality helper exposed for user code
  def("equals", (args) => equals(arg(args, 0), arg(args, 1)));
}

// Astaghfirullaaha wa atoobu ilayh.
