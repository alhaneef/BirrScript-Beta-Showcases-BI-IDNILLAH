/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * Native method registry — the unified collection/string pipeline API (spec section 7.3).
 * v1 note: pipeline methods evaluate eagerly; the lazy Sequence type is P1 (documented).
 */
import type { Interpreter } from "./interpreter.js";
import {
  BirrV, BirrList, BirrMap, BirrSet, BirrTuple, BirrRange, BirrFunctionValue,
  BirrObject, TaskValue, ChannelValue, GeneratorValue,
  typeofValue, equals, compareValues, mapKeyOf, toDisplayString,
  numAdd, numSub, numMul, numDiv, MAX_MATERIALIZED,
} from "./values.js";
import { ValueError, TypeError2, IndexError, KeyError, ChannelClosedError, ZeroDivisionError } from "./errors.js";

export type NativeMethod = (recv: BirrV, args: BirrV[]) => BirrV | Promise<BirrV>;

function arg(args: BirrV[], i: number): BirrV {
  return i < args.length ? args[i] : null;
}

function big(v: BirrV, what: string): bigint {
  if (typeof v === "bigint") return v;
  if (typeof v === "number" && Number.isInteger(v)) return BigInt(v);
  throw new TypeError2(`${what} must be an Int, got ${typeofValue(v)}`);
}

function fn(v: BirrV, what: string): BirrFunctionValue {
  if (v instanceof BirrFunctionValue) return v;
  throw new TypeError2(`${what} must be a function, got ${typeofValue(v)}`);
}

/** Count-like argument: must be a non-negative Int within the resource cap (spec §14). */
function count(v: BirrV, what: string): number {
  const n = Number(big(v, what));
  if (n < 0) throw new ValueError(`${what} cannot be negative, got ${n}`);
  if (n > MAX_MATERIALIZED) throw new ValueError(`${what} ${n} exceeds the safe cap of ${MAX_MATERIALIZED}`);
  return n;
}

export function buildNativeMethods(interp: Interpreter): Map<string, Map<string, NativeMethod>> {
  const call = (f: BirrFunctionValue, args: BirrV[], thisBinding: BirrV | null = null): Promise<BirrV> =>
    interp.callFunction(f, args, thisBinding);

  /** User functions receive (item) unless they declare 2+ params, then (item, index). */
  const callItem = (f: BirrFunctionValue, item: BirrV, index: number): Promise<BirrV> => {
    const args = f.params.length >= 2 ? [item, BigInt(index)] : [item];
    return call(f, args, null);
  };

  const methods = new Map<string, Map<string, NativeMethod>>();
  const reg = (typeName: string, name: string, impl: NativeMethod): void => {
    if (!methods.has(typeName)) methods.set(typeName, new Map());
    methods.get(typeName)!.set(name, impl);
  };

  // ---------- String ----------
  const S = "String";
  reg(S, "upper", (v) => (v as string).toUpperCase());
  reg(S, "lower", (v) => (v as string).toLowerCase());
  reg(S, "trim", (v) => (v as string).trim());
  reg(S, "trimStart", (v) => (v as string).trimStart());
  reg(S, "trimEnd", (v) => (v as string).trimEnd());
  reg(S, "split", (v, a) => {
    const sep = arg(a, 0);
    const parts = sep === null ? (v as string).split(/\s+/).filter(x => x.length > 0) : (v as string).split(sep as string);
    return new BirrList(parts);
  });
  reg(S, "join", (v, a) => {
    const list = arg(a, 0);
    if (!(list instanceof BirrList)) throw new TypeError2("join expects a list");
    return list.items.map(x => toDisplayString(x)).join(v as string);
  });
  reg(S, "replace", (v, a) => (v as string).split(arg(a, 0) as string).join(arg(a, 1) as string));
  reg(S, "contains", (v, a) => (v as string).includes(toDisplayString(arg(a, 0))));
  reg(S, "startsWith", (v, a) => (v as string).startsWith(toDisplayString(arg(a, 0))));
  reg(S, "endsWith", (v, a) => (v as string).endsWith(toDisplayString(arg(a, 0))));
  reg(S, "indexOf", (v, a) => {
    const i = (v as string).indexOf(toDisplayString(arg(a, 0)));
    return BigInt(i);
  });
  reg(S, "padStart", (v, a) => (v as string).padStart(count(arg(a, 0), "pad length"), (arg(a, 1) as string) || " "));
  reg(S, "padEnd", (v, a) => (v as string).padEnd(count(arg(a, 0), "pad length"), (arg(a, 1) as string) || " "));
  reg(S, "repeat", (v, a) => (v as string).repeat(count(arg(a, 0), "repeat count")));
  reg(S, "reverse", (v) => [...(v as string)].reverse().join(""));
  reg(S, "capitalize", (v) => {
    const s = v as string;
    return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1).toLowerCase();
  });
  reg(S, "toInt", (v) => {
    const s = (v as string).trim();
    if (!/^[+-]?\d+$/.test(s)) throw new ValueError(`cannot convert '${s}' to Int`);
    return BigInt(s);
  });
  reg(S, "toFloat", (v) => Number(v as string));
  reg(S, "length", (v) => BigInt([...(v as string)].length));
  reg(S, "size", (v) => BigInt([...(v as string)].length));
  reg(S, "isEmpty", (v) => (v as string).length === 0);
  reg(S, "isBlank", (v) => (v as string).trim().length === 0);
  reg(S, "chars", (v) => new BirrList([...(v as string)]));
  reg(S, "first", (v) => {
    const s = v as string;
    if (s.length === 0) throw new IndexError("first of empty string");
    return [...s][0]!;
  });
  reg(S, "last", (v) => {
    const s = v as string;
    if (s.length === 0) throw new IndexError("last of empty string");
    const chars = [...s];
    return chars[chars.length - 1]!;
  });
  reg(S, "toString", (v) => v as string);

  // ---------- List ----------
  const L = "List";
  reg(L, "add", (v, a) => { (v as BirrList).items.push(arg(a, 0)); return v; });
  reg(L, "push", (v, a) => { (v as BirrList).items.push(arg(a, 0)); return v; });
  reg(L, "pop", (v) => {
    const l = v as BirrList;
    if (l.items.length === 0) throw new IndexError("pop from empty list");
    return l.items.pop()!;
  });
  reg(L, "shift", (v) => {
    const l = v as BirrList;
    if (l.items.length === 0) throw new IndexError("shift from empty list");
    return l.items.shift()!;
  });
  reg(L, "unshift", (v, a) => { (v as BirrList).items.unshift(arg(a, 0)); return v; });
  reg(L, "insert", (v, a) => {
    const l = v as BirrList;
    const i = Number(big(arg(a, 0), "insert index"));
    if (i < 0 || i > l.items.length) throw new IndexError(`insert index ${i} out of range`);
    l.items.splice(i, 0, arg(a, 1));
    return v;
  });
  reg(L, "removeAt", (v, a) => {
    const l = v as BirrList;
    const i = Number(big(arg(a, 0), "removeAt index"));
    if (i < 0 || i >= l.items.length) throw new IndexError(`removeAt index ${i} out of range`);
    return l.items.splice(i, 1)[0]!;
  });
  reg(L, "remove", (v, a) => {
    const l = v as BirrList;
    const i = l.items.findIndex(x => equals(x, arg(a, 0)));
    if (i >= 0) { l.items.splice(i, 1); return true; }
    return false;
  });
  reg(L, "extend", (v, a) => {
    const other = arg(a, 0);
    if (!(other instanceof BirrList)) throw new TypeError2("extend expects a list");
    (v as BirrList).items.push(...other.items);
    return v;
  });
  reg(L, "clear", (v) => { (v as BirrList).items.length = 0; return v; });
  reg(L, "contains", (v, a) => (v as BirrList).items.some(x => equals(x, arg(a, 0))));
  reg(L, "indexOf", (v, a) => {
    const i = (v as BirrList).items.findIndex(x => equals(x, arg(a, 0)));
    return BigInt(i);
  });
  reg(L, "map", (v, a) => {
    const f = fn(arg(a, 0), "map");
    const l = v as BirrList;
    const out = l.items.map((x, i) => callItem(f, x, i));
    return Promise.all(out).then(rs => new BirrList(rs));
  });
  reg(L, "filter", (v, a) => {
    const f = fn(arg(a, 0), "filter");
    const l = v as BirrList;
    return Promise.all(l.items.map(async (x, i) => ({ x, keep: Boolean(await callItem(f, x, i)) })))
      .then(pairs => new BirrList(pairs.filter(p => p.keep).map(p => p.x)));
  });
  reg(L, "filterNot", (v, a) => {
    const f = fn(arg(a, 0), "filterNot");
    const l = v as BirrList;
    return Promise.all(l.items.map(async (x, i) => ({ x, keep: !(Boolean(await callItem(f, x, i))) })))
      .then(pairs => new BirrList(pairs.filter(p => p.keep).map(p => p.x)));
  });
  reg(L, "flatMap", (v, a) => {
    const f = fn(arg(a, 0), "flatMap");
    const l = v as BirrList;
    return Promise.all(l.items.map(x => call(f, [x], null).then(r => {
      if (r instanceof BirrList) return r.items;
      if (r instanceof BirrTuple) return r.items;
      return [r];
    }))).then(groups => new BirrList(groups.flat()));
  });
  reg(L, "take", (v, a) => new BirrList((v as BirrList).items.slice(0, count(arg(a, 0), "take count"))));
  reg(L, "drop", (v, a) => new BirrList((v as BirrList).items.slice(count(arg(a, 0), "drop count"))));
  reg(L, "zip", (v, a) => {
    const other = arg(a, 0);
    if (!(other instanceof BirrList)) throw new TypeError2("zip expects a list");
    const l = v as BirrList;
    const n = Math.min(l.items.length, other.items.length);
    const out: BirrV[] = [];
    for (let i = 0; i < n; i++) out.push(new BirrTuple([l.items[i], other.items[i]]));
    return new BirrList(out);
  });
  reg(L, "chunked", (v, a) => {
    const n = Number(big(arg(a, 0), "chunk size"));
    if (n <= 0) throw new ValueError("chunk size must be positive");
    const l = v as BirrList;
    const out: BirrV[] = [];
    for (let i = 0; i < l.items.length; i += n) out.push(new BirrList(l.items.slice(i, i + n)));
    return new BirrList(out);
  });
  reg(L, "windowed", (v, a) => {
    const n = Number(big(arg(a, 0), "window size"));
    if (n <= 0) throw new ValueError("window size must be positive");
    const l = v as BirrList;
    const out: BirrV[] = [];
    for (let i = 0; i + n <= l.items.length; i++) out.push(new BirrList(l.items.slice(i, i + n)));
    return new BirrList(out);
  });
  reg(L, "distinct", (v) => {
    const seen = new Set<string>();
    const out: BirrV[] = [];
    for (const x of (v as BirrList).items) {
      const k = mapKeyOf(x);
      if (!seen.has(k)) { seen.add(k); out.push(x); }
    }
    return new BirrList(out);
  });
  reg(L, "sorted", (v, a) => {
    const l = v as BirrList;
    const items = [...l.items];
    const keyF = arg(a, 0);
    if (keyF instanceof BirrFunctionValue) {
      return Promise.all(items.map(async x => ({ x, k: await call(keyF, [x], null) })))
        .then(pairs => {
          pairs.sort((p1, p2) => compareValues(p1.k, p2.k));
          return new BirrList(pairs.map(p => p.x));
        });
    }
    items.sort((x, y) => compareValues(x, y));
    return new BirrList(items);
  });
  reg(L, "sort", (v, a) => {
    const l = v as BirrList;
    const keyF = arg(a, 0);
    if (keyF instanceof BirrFunctionValue) {
      return Promise.all(l.items.map(async x => ({ x, k: await call(keyF, [x], null) })))
        .then(pairs => {
          pairs.sort((p1, p2) => compareValues(p1.k, p2.k));
          l.items = pairs.map(p => p.x);
          return v;
        });
    }
    l.items.sort((x, y) => compareValues(x, y));
    return v;
  });
  reg(L, "reversed", (v) => new BirrList([...(v as BirrList).items].reverse()));
  reg(L, "reverse", (v) => { (v as BirrList).items.reverse(); return v; });
  reg(L, "sortedBy", (v, a) => {
    const l = v as BirrList;
    const keyF = arg(a, 0);
    if (!(keyF instanceof BirrFunctionValue)) throw new TypeError2("sortedBy expects a key function");
    return Promise.all(l.items.map(async x => ({ x, k: await call(keyF, [x], null) })))
      .then(pairs => {
        pairs.sort((p1, p2) => compareValues(p1.k, p2.k));
        return new BirrList(pairs.map(p => p.x));
      });
  });
  reg(L, "copy", (v) => new BirrList([...(v as BirrList).items]));
  reg(L, "copyOf", (v) => new BirrList([...(v as BirrList).items]));
  reg(L, "join", (v, a) => (v as BirrList).items.map(x => toDisplayString(x)).join(a.length > 0 ? toDisplayString(arg(a, 0)) : ","));
  reg(L, "joinToString", (v, a) => (v as BirrList).items.map(x => toDisplayString(x)).join(a.length > 0 ? toDisplayString(arg(a, 0)) : ","));
  reg(L, "sum", (v) => {
    let acc: BirrV = typeof (v as BirrList).items[0] === "string" ? "" : BigInt(0);
    for (const x of (v as BirrList).items) acc = numAdd(acc, x);
    return acc;
  });
  reg(L, "average", (v) => {
    const l = v as BirrList;
    if (l.items.length === 0) throw new ValueError("average of empty list");
    let acc: BirrV = BigInt(0);
    for (const x of l.items) acc = numAdd(acc, x);
    return numDiv(acc, Number(l.items.length));
  });
  reg(L, "min", (v) => {
    const l = v as BirrList;
    if (l.items.length === 0) throw new ValueError("min of empty list");
    let best: BirrV = l.items[0]!;
    for (const x of l.items) if (compareValues(x, best) < 0) best = x;
    return best;
  });
  reg(L, "max", (v) => {
    const l = v as BirrList;
    if (l.items.length === 0) throw new ValueError("max of empty list");
    let best: BirrV = l.items[0]!;
    for (const x of l.items) if (compareValues(x, best) > 0) best = x;
    return best;
  });
  reg(L, "count", (v, a) => {
    const f = arg(a, 0);
    const l = v as BirrList;
    if (f instanceof BirrFunctionValue) {
      return Promise.all(l.items.map(x => call(f, [x], null)))
        .then(rs => BigInt(rs.filter(r => Boolean(r)).length));
    }
    // value argument: count occurrences (Python list.count semantics)
    return BigInt(l.items.filter(x => equals(x, f)).length);
  });
  reg(L, "reduce", (v, a) => {
    const f = fn(arg(a, 0), "reduce");
    const l = v as BirrList;
    if (l.items.length === 0) throw new ValueError("reduce of empty list");
    return (async () => {
      let acc2: BirrV = l.items[0]!;
      for (let i = 1; i < l.items.length; i++) {
        acc2 = await call(f, [acc2, l.items[i]!], null);
      }
      return acc2;
    })();
  });
  reg(L, "fold", (v, a) => {
    const init = arg(a, 0);
    const f = fn(arg(a, 1), "fold");
    const l = v as BirrList;
    return (async () => {
      let acc = init;
      for (const x of l.items) acc = await call(f, [acc, x], null);
      return acc;
    })();
  });
  reg(L, "joinToString", (v, a) => (v as BirrList).items.map(x => toDisplayString(x)).join((arg(a, 0) as string) ?? ", "));
  reg(L, "toSet", (v) => {
    const s = new BirrSet();
    for (const x of (v as BirrList).items) s.entries.set(mapKeyOf(x), x);
    return s;
  });
  reg(L, "toMap", (v) => {
    const m = new BirrMap();
    for (const x of (v as BirrList).items) {
      if (!(x instanceof BirrTuple) || x.items.length !== 2) {
        throw new TypeError2("toMap expects a list of (key, value) tuples");
      }
      m.entries.set(mapKeyOf(x.items[0]!), { key: x.items[0]!, value: x.items[1]! });
    }
    return m;
  });
  reg(L, "toList", (v) => v);
  reg(L, "forEach", (v, a) => {
    const f = fn(arg(a, 0), "forEach");
    const l = v as BirrList;
    return (async () => {
      for (let i = 0; i < l.items.length; i++) {
        await callItem(f, l.items[i]!, i);
      }
      return null;
    })();
  });
  reg(L, "find", (v, a) => {
    const f = fn(arg(a, 0), "find");
    const l = v as BirrList;
    return (async () => {
      for (const x of l.items) {
        if (Boolean(await call(f, [x], null))) return x;
      }
      return null;
    })();
  });
  reg(L, "first", (v, a) => {
    const l = v as BirrList;
    const f = arg(a, 0);
    if (f instanceof BirrFunctionValue) {
      return (async () => {
        for (const x of l.items) {
          if (Boolean(await call(f, [x], null))) return x;
        }
        throw new ValueError("no element matched the predicate");
      })();
    }
    if (l.items.length === 0) throw new IndexError("first of empty list");
    return l.items[0]!;
  });
  reg(L, "firstOrNull", (v, a) => {
    const l = v as BirrList;
    const f = arg(a, 0);
    if (f instanceof BirrFunctionValue) {
      return (async () => {
        for (const x of l.items) {
          if (Boolean(await call(f, [x], null))) return x;
        }
        return null;
      })();
    }
    return l.items.length > 0 ? l.items[0]! : null;
  });
  reg(L, "last", (v) => {
    const l = v as BirrList;
    if (l.items.length === 0) throw new IndexError("last of empty list");
    return l.items[l.items.length - 1]!;
  });
  reg(L, "lastOrNull", (v) => {
    const l = v as BirrList;
    return l.items.length > 0 ? l.items[l.items.length - 1]! : null;
  });
  reg(L, "single", (v) => {
    const l = v as BirrList;
    if (l.items.length !== 1) throw new ValueError("single expects exactly one element");
    return l.items[0]!;
  });
  reg(L, "any", (v, a) => {
    const l = v as BirrList;
    const f = arg(a, 0);
    if (f instanceof BirrFunctionValue) {
      return (async () => {
        for (const x of l.items) {
          if (Boolean(await call(f, [x], null))) return true;
        }
        return false;
      })();
    }
    return l.items.length > 0;
  });
  reg(L, "all", (v, a) => {
    const f = fn(arg(a, 0), "all");
    const l = v as BirrList;
    return (async () => {
      for (const x of l.items) {
        if (!Boolean(await call(f, [x], null))) return false;
      }
      return true;
    })();
  });
  reg(L, "none", (v, a) => {
    const f = fn(arg(a, 0), "none");
    const l = v as BirrList;
    return (async () => {
      for (const x of l.items) {
        if (Boolean(await call(f, [x], null))) return false;
      }
      return true;
    })();
  });
  reg(L, "groupBy", (v, a) => {
    const f = fn(arg(a, 0), "groupBy");
    const l = v as BirrList;
    return (async () => {
      const m = new BirrMap();
      for (const x of l.items) {
        const k = await call(f, [x], null);
        const key = mapKeyOf(k);
        if (!m.entries.has(key)) m.entries.set(key, { key: k, value: new BirrList([]) });
        (m.entries.get(key)!.value as BirrList).items.push(x);
      }
      return m;
    })();
  });
  reg(L, "associate", (v, a) => {
    const f = fn(arg(a, 0), "associate");
    const l = v as BirrList;
    return (async () => {
      const m = new BirrMap();
      for (const x of l.items) {
        const kv = await call(f, [x], null);
        if (!(kv instanceof BirrTuple) || kv.items.length !== 2) {
          throw new TypeError2("associate function must return a (key, value) tuple");
        }
        m.entries.set(mapKeyOf(kv.items[0]!), { key: kv.items[0]!, value: kv.items[1]! });
      }
      return m;
    })();
  });
  reg(L, "partition", (v, a) => {
    const f = fn(arg(a, 0), "partition");
    const l = v as BirrList;
    return (async () => {
      const yes: BirrV[] = [];
      const no: BirrV[] = [];
      for (const x of l.items) {
        (Boolean(await call(f, [x], null)) ? yes : no).push(x);
      }
      return new BirrTuple([new BirrList(yes), new BirrList(no)]);
    })();
  });
  reg(L, "size", (v) => BigInt((v as BirrList).items.length));
  reg(L, "isEmpty", (v) => (v as BirrList).items.length === 0);
  reg(L, "get", (v, a) => {
    const l = v as BirrList;
    const i = Number(big(arg(a, 0), "get index"));
    const ii = i < 0 ? i + l.items.length : i;
    if (ii < 0 || ii >= l.items.length) {
      const d = arg(a, 1);
      if (a.length > 1) return d;
      throw new IndexError(`index ${i} out of range for length ${l.items.length}`);
    }
    return l.items[ii]!;
  });

  // ---------- Map ----------
  const M = "Map";
  reg(M, "keys", (v) => new BirrList([...(v as BirrMap).entries.values()].map(e => e.key)));
  reg(M, "values", (v) => new BirrList([...(v as BirrMap).entries.values()].map(e => e.value)));
  reg(M, "items", (v) => new BirrList([...(v as BirrMap).entries.values()].map(e => new BirrTuple([e.key, e.value]))));
  reg(M, "get", (v, a) => {
    const m = v as BirrMap;
    const k = arg(a, 0);
    const e = m.entries.get(mapKeyOf(k));
    if (!e) {
      if (a.length > 1) return arg(a, 1);
      throw new KeyError(`key ${toDisplayString(k)} not found`);
    }
    return e.value;
  });
  reg(M, "put", (v, a) => {
    const m = v as BirrMap;
    const k = arg(a, 0);
    m.entries.set(mapKeyOf(k), { key: k, value: arg(a, 1) });
    return v;
  });
  reg(M, "remove", (v, a) => (v as BirrMap).entries.delete(mapKeyOf(arg(a, 0))));
  reg(M, "contains", (v, a) => (v as BirrMap).entries.has(mapKeyOf(arg(a, 0))));
  reg(M, "merge", (v, a) => {
    const m = v as BirrMap;
    const other = arg(a, 0);
    if (!(other instanceof BirrMap)) throw new TypeError2("merge expects a map");
    for (const [k, e] of other.entries) m.entries.set(k, e);
    return v;
  });
  reg(M, "getOrDefault", (v, a) => {
    const e = (v as BirrMap).entries.get(mapKeyOf(arg(a, 0)));
    return e ? e.value : arg(a, 1);
  });
  reg(M, "forEach", (v, a) => {
    const f = fn(arg(a, 0), "forEach");
    const m = v as BirrMap;
    return (async () => {
      for (const { key, value } of m.entries.values()) {
        await call(f, [key, value], null);
      }
      return null;
    })();
  });
  reg(M, "mapValues", (v, a) => {
    const f = fn(arg(a, 0), "mapValues");
    const m = v as BirrMap;
    return (async () => {
      const out = new BirrMap();
      for (const { key, value } of m.entries.values()) {
        out.entries.set(mapKeyOf(key), { key, value: await call(f, [key, value], null) });
      }
      return out;
    })();
  });
  reg(M, "toList", (v) => new BirrList([...(v as BirrMap).entries.values()].map(e => new BirrTuple([e.key, e.value]))));
  reg(M, "size", (v) => BigInt((v as BirrMap).entries.size));
  reg(M, "isEmpty", (v) => (v as BirrMap).entries.size === 0);
  reg(M, "clear", (v) => { (v as BirrMap).entries.clear(); return v; });
  reg(M, "toString", (v) => toDisplayString(v));

  // ---------- Set ----------
  const T = "Set";
  reg(T, "add", (v, a) => {
    const s = v as BirrSet;
    const item = arg(a, 0);
    s.entries.set(mapKeyOf(item), item);
    return v;
  });
  reg(T, "remove", (v, a) => (v as BirrSet).entries.delete(mapKeyOf(arg(a, 0))));
  reg(T, "contains", (v, a) => (v as BirrSet).entries.has(mapKeyOf(arg(a, 0))));
  reg(T, "union", (v, a) => {
    const s = v as BirrSet;
    const out = new BirrSet();
    for (const [k, x] of s.entries) out.entries.set(k, x);
    const other = arg(a, 0);
    if (!(other instanceof BirrSet)) throw new TypeError2("union expects a set");
    for (const [k, x] of other.entries) out.entries.set(k, x);
    return out;
  });
  reg(T, "intersection", (v, a) => {
    const s = v as BirrSet;
    const other = arg(a, 0);
    if (!(other instanceof BirrSet)) throw new TypeError2("intersection expects a set");
    const out = new BirrSet();
    for (const [k, x] of s.entries) if (other.entries.has(k)) out.entries.set(k, x);
    return out;
  });
  reg(T, "difference", (v, a) => {
    const s = v as BirrSet;
    const other = arg(a, 0);
    if (!(other instanceof BirrSet)) throw new TypeError2("difference expects a set");
    const out = new BirrSet();
    for (const [k, x] of s.entries) if (!other.entries.has(k)) out.entries.set(k, x);
    return out;
  });
  reg(T, "toList", (v) => new BirrList([...(v as BirrSet).entries.values()]));
  reg(T, "size", (v) => BigInt((v as BirrSet).entries.size));
  reg(T, "isEmpty", (v) => (v as BirrSet).entries.size === 0);
  reg(T, "clear", (v) => { (v as BirrSet).entries.clear(); return v; });
  reg(T, "forEach", (v, a) => {
    const f = fn(arg(a, 0), "forEach");
    const s = v as BirrSet;
    return (async () => {
      for (const x of s.entries.values()) await call(f, [x], null);
      return null;
    })();
  });
  reg(T, "map", (v, a) => {
    const f = fn(arg(a, 0), "map");
    const s = v as BirrSet;
    return (async () => {
      const out: BirrV[] = [];
      for (const x of s.entries.values()) out.push(await call(f, [x], null));
      return new BirrList(out);
    })();
  });

  // ---------- Range ----------
  const R = "Range";
  reg(R, "toList", (v) => {
    const out: BirrV[] = [];
    for (const x of (v as BirrRange).iter()) out.push(x);
    return new BirrList(out);
  });
  reg(R, "step", (v, a) => {
    const r = v as BirrRange;
    const n = arg(a, 0);
    if (typeof n !== "bigint" || n === 0n) throw new ValueError("range step must be a non-zero Int");
    return new BirrRange(r.from, r.to, r.inclusive, r.step > 0n ? (n > 0n ? n : -n) : (n > 0n ? -n : n));
  });
  reg(R, "reversed", (v) => {
    const r = v as BirrRange;
    if (r.to === null) throw new ValueError("open-ended range cannot be reversed");
    const last = r.inclusive ? r.to : r.to - (r.step > 0n ? 1n : -1n);
    return new BirrRange(last, r.from, true, r.step > 0n ? -r.step : -r.step);
  });
  reg(R, "sum", (v) => {
    let acc: BirrV = BigInt(0);
    for (const x of (v as BirrRange).iter()) acc = numAdd(acc, x);
    return acc;
  });
  reg(R, "size", (v) => (v as BirrRange).length);
  reg(R, "length", (v) => (v as BirrRange).length);
  reg(R, "count", (v) => (v as BirrRange).length);
  reg(R, "map", (v, a) => {
    const f = fn(arg(a, 0), "map");
    return (async () => {
      const out: BirrV[] = [];
      for (const x of (v as BirrRange).iter()) out.push(await call(f, [x], null));
      return new BirrList(out);
    })();
  });
  reg(R, "filter", (v, a) => {
    const f = fn(arg(a, 0), "filter");
    return (async () => {
      const out: BirrV[] = [];
      for (const x of (v as BirrRange).iter()) {
        if (Boolean(await call(f, [x], null))) out.push(x);
      }
      return new BirrList(out);
    })();
  });
  reg(R, "forEach", (v, a) => {
    const f = fn(arg(a, 0), "forEach");
    return (async () => {
      for (const x of (v as BirrRange).iter()) await call(f, [x], null);
      return null;
    })();
  });
  reg(R, "toString", (v) => toDisplayString(v));

  // ---------- Task ----------
  reg("Task", "withTimeout", (v, a) => {
    const t = v as TaskValue;
    const seconds = Number(arg(a, 0) ?? 30);
    const { TimeoutError2 } = timeoutErrors();
    const timer = new Promise<BirrV>((_, reject) => {
      const id = setTimeout(() => reject(new TimeoutError2(`task timed out after ${seconds}s`)), seconds * 1000);
      void id;
    });
    const raced = Promise.race([t.promise, timer]);
    const nt = new TaskValue(raced, t.cancelled);
    return nt;
  });
  reg("Task", "cancel", (v) => {
    const t = v as TaskValue;
    t.cancelled.v = true;
    return null;
  });
  reg("Task", "isCancelled", (v) => (v as TaskValue).cancelled.v);

  // ---------- Channel ----------
  reg("Channel", "send", (v, a) => {
    const ch = v as ChannelValue;
    return ch.send(arg(a, 0)).then(() => null);
  });
  reg("Channel", "receive", (v) => (v as ChannelValue).receive());
  reg("Channel", "close", (v) => {
    (v as ChannelValue).close();
    return null;
  });
  reg("Channel", "isClosed", (v) => (v as ChannelValue).closed);

  // ---------- Generator ----------
  reg("Generator", "toList", (v) => {
    const out: BirrV[] = [];
    return (async () => {
      for await (const x of (v as GeneratorValue).gen) out.push(x);
      return new BirrList(out);
    })();
  });
  reg("Generator", "forEach", (v, a) => {
    const f = fn(arg(a, 0), "forEach");
    return (async () => {
      for await (const x of (v as GeneratorValue).gen) await call(f, [x], null);
      return null;
    })();
  });
  reg("Generator", "count", (v) => {
    return (async () => {
      let c = 0;
      for await (const _ of (v as GeneratorValue).gen) { c++; void _; }
      return BigInt(c);
    })();
  });

  // ---------- Object (user class instances) ----------
  reg("Object", "toString", (v) => {
    const o = v as BirrObject;
    if (o.classRef && o.classRef.isData) {
      const parts = [...o.fields.entries()].map(([k, val]) => `${k}=${toDisplayString(val)}`);
      return `${o.classRef.name}(${parts.join(", ")})`;
    }
    return `<${o.classRef?.name ?? "Object"} object>`;
  });
  reg("Object", "keys", (v) => new BirrList([...(v as BirrObject).fields.keys()]));
  reg("Object", "hashCode", (v) => hashCodeOf(toDisplayString(v)));

  // ---------- Tuple ----------
  reg("Tuple", "toList", (v) => new BirrList([...(v as BirrTuple).items]));
  reg("Tuple", "size", (v) => BigInt((v as BirrTuple).items.length));

  return methods;
}

function hashCodeOf(s: string): bigint {
  // FNV-1a 64-bit
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * prime) & 0xffffffffffffffffn;
  }
  return h;
}

let timeoutErrs: { TimeoutError2: new (msg: string) => Error } | null = null;
function timeoutErrors() {
  if (!timeoutErrs) {
    timeoutErrs = { TimeoutError2: class TimeoutError extends Error {} };
  }
  return timeoutErrs;
}

// unused imports guard
void numSub; void numMul; void ZeroDivisionError; void ChannelClosedError;

// Astaghfirullaaha wa atoobu ilayh.
