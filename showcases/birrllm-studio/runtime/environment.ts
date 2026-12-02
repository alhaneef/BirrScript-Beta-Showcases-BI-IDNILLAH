/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript lexical environments — block scoping (spec section 4).
 */
import type { BirrV, BirrClass } from "./values.js";
import { BirrClass as BirrClassValue } from "./values.js";
import { NameError } from "./errors.js";

export class Environment {
  private vars = new Map<string, { value: BirrV; isConst: boolean }>();
  public classes = new Map<string, BirrClass>();
  /** true for the builtins root: `set` never assigns through this boundary (spec: builtins shadowable, not mutable) */
  rootBoundary = false;
  constructor(public parent: Environment | null = null) {}

  declare(name: string, value: BirrV, isConst = false): void {
    if (this.vars.has(name)) {
      throw new NameError(`'${name}' is already defined in this scope`);
    }
    this.vars.set(name, { value, isConst });
  }

  /**
   * Is there a declared binding for `name` in the scope chain, excluding the
   * builtins root boundary? (spec §4: `set x to v` assigns the nearest declared
   * binding; if none exists anywhere, `set` declares locally)
   */
  nearestAssignable(name: string): boolean {
    if (this.vars.has(name)) return true;
    if (this.parent && !this.parent.rootBoundary) return this.parent.nearestAssignable(name);
    return false;
  }

  assign(name: string, value: BirrV): void {
    const slot = this.vars.get(name);
    if (slot) {
      if (slot.isConst) {
        throw new NameError(`cannot assign to constant '${name}'`);
      }
      slot.value = value;
      return;
    }
    if (this.parent) {
      this.parent.assign(name, value);
      return;
    }
    throw new NameError(`'${name}' is not defined`);
  }

  has(name: string): boolean {
    if (this.vars.has(name)) return true;
    return this.parent ? this.parent.has(name) : false;
  }

  get(name: string): BirrV {
    const slot = this.vars.get(name);
    if (slot) return slot.value;
    if (this.parent) return this.parent.get(name);
    throw new NameError(`'${name}' is not defined`);
  }

  tryGet(name: string): BirrV | undefined {
    try {
      return this.get(name);
    } catch {
      return undefined;
    }
  }

  unset(name: string): void {
    if (this.vars.has(name)) {
      this.vars.delete(name);
      return;
    }
    if (this.parent) this.parent.unset(name);
  }

  declareClass(cls: BirrClass): void {
    if (this.classes.has(cls.name)) {
      throw new NameError(`class '${cls.name}' is already defined in this scope`);
    }
    this.classes.set(cls.name, cls);
    this.declare(cls.name, cls as unknown as BirrV);
  }

  findClass(name: string): BirrClass | undefined {
    const c = this.classes.get(name);
    if (c) return c;
    // classes imported from modules arrive as variable values — resolve them too
    const v = this.vars.get(name);
    if (v && v.value instanceof BirrClassValue) return v.value;
    return this.parent ? this.parent.findClass(name) : undefined;
  }

  /** Own (non-inherited) variable names and values — used for module exports. */
  ownEntries(): Array<[string, BirrV]> {
    return [...this.vars.entries()].map(([k, v]) => [k, v.value]);
  }
}

// Astaghfirullaaha wa atoobu ilayh.
