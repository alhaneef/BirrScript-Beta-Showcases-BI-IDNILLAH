/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * Runtime enforcement of optional type annotations (spec section 3 / gradual typing).
 */
import type * as A from "./ast.js";
import type { BirrV, BirrList, BirrMap, BirrSet } from "./values.js";
import { typeofValue } from "./values.js";
import { TypeError2 } from "./errors.js";
import type { Interpreter } from "./interpreter.js";

export function checkTypeAnnotation(interp: Interpreter, v: BirrV, ann: A.TypeNode, span: A.Span): void {
  const ok = checkInner(interp, v, ann);
  if (!ok) {
    const expected = typeToString(ann);
    throw new TypeError2(`type violation: expected ${expected}, got ${typeofValue(v)}`).withPosition(
      { type: 0, value: "", line: span.line, column: span.column, parts: null } as never,
    );
  }
}

function typeToString(ann: A.TypeNode): string {
  let s: string;
  if (ann.kind === "generic") s = `${ann.name}<${ann.args.map(typeToString).join(", ")}>`;
  else if (ann.kind === "function") s = `Function`;
  else s = ann.name;
  if (ann.nullable) s += "?";
  return s;
}

function checkInner(interp: Interpreter, v: BirrV, ann: A.TypeNode): boolean {
  if (v === null) return ann.nullable;
  const tn = typeofValue(v);
  if (ann.kind === "simple") {
    return simpleMatches(tn, v, ann.name, interp);
  }
  if (ann.kind === "generic") {
    if (ann.name === "List") {
      if (tn !== "List") return false;
      if (ann.args.length === 0) return true;
      const list = v as BirrList;
      return list.items.every(item => checkInner(interp, item, ann.args[0]));
    }
    if (ann.name === "Map") {
      if (tn !== "Map") return false;
      if (ann.args.length < 2) return true;
      const map = v as BirrMap;
      for (const { key, value } of map.entries.values()) {
        if (!checkInner(interp, key, ann.args[0])) return false;
        if (!checkInner(interp, value, ann.args[1])) return false;
      }
      return true;
    }
    if (ann.name === "Set") {
      if (tn !== "Set") return false;
      if (ann.args.length === 0) return true;
      const set = v as BirrSet;
      for (const item of set.entries.values()) {
        if (!checkInner(interp, item, ann.args[0])) return false;
      }
      return true;
    }
    return simpleMatches(tn, v, ann.name, interp);
  }
  // function type: accept any Function in v1
  return tn === "Function";
}

function simpleMatches(tn: string, v: BirrV, name: string, interp: Interpreter): boolean {
  switch (name) {
    case "Int": case "BigInt": return tn === "Int";
    case "Float": case "Number": return tn === "Float" || tn === "Int";
    case "Decimal": return tn === "Decimal";
    case "String": return tn === "String";
    case "Bool": return tn === "Bool";
    case "List": return tn === "List";
    case "Map": return tn === "Map";
    case "Set": return tn === "Set";
    case "Tuple": return tn === "Tuple";
    case "Range": return tn === "Range";
    case "Function": return tn === "Function";
    case "Task": return tn === "Task";
    case "Channel": return tn === "Channel";
    case "Nothing": return v === null;
    case "Any": return true;
    default: {
      // user class or error class: delegate to interpreter's type view
      return interp.valueIsAPublic(v, name);
    }
  }
}

// Astaghfirullaaha wa atoobu ilayh.
