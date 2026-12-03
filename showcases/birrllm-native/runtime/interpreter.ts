/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript interpreter — tree-walking evaluator with native async (spec sections 3-11).
 */
import type * as A from "./ast.js";
import type { Token, StringPart } from "./token.js";
import {
  BirrError, TypeError2, ValueError, NameError, IndexError, KeyError,
  AttributeError, NullError, MatchError, ImportError,
  ArithmeticError, ZeroDivisionError, FileError, FileNotFoundError,
  NetworkError, TaskCancelledError, ChannelClosedError, PermissionError, UserError,
  RecursionError, nearestWord,
} from "./errors.js";
import {
  BirrV, BirrList, BirrMap, BirrSet, BirrTuple, BirrRange, BirrDecimal,
  BirrFunctionValue, BirrClass, BirrObject, BirrEnumValue, BirrModule,
  TaskValue, ChannelValue, GeneratorValue, BirrParam,
  typeofValue, truthy, equals, compareValues, mapKeyOf, toDisplayString, toRepr,
  numAdd, numSub, numMul, numDiv, numFloorDiv, numMod, numPow,
  MAX_MATERIALIZED,
} from "./values.js";
import { Environment } from "./environment.js";
import { buildNativeMethods, NativeMethod } from "./methods.js";
import { createGlobalBuiltins } from "./builtins.js";
import { resolveModule, ModuleResolver } from "./modules.js";
import { checkTypeAnnotation } from "./types.js";

export class ReturnSignalValue extends Error {
  constructor(public value: BirrV) { super("return"); }
}
export class BreakSignalValue extends Error {
  constructor(public label: string | null) { super("break"); }
}
export class ContinueSignalValue extends Error {
  constructor(public label: string | null) { super("continue"); }
}

export class BirrErrorValue extends BirrError {
  constructor(
    public className: string,
    message: string,
    public fields: Map<string, BirrV>,
    cause: BirrErrorValue | null,
    public nativeError: BirrError | null = null,
  ) {
    super(message);
    this.type = className;
    this.name = className;
    this.cause = cause;
  }
  display(): string {
    return `${this.className}: ${this.message}`;
  }
}

export interface InterpreterOptions {
  filePath?: string;
  capabilities?: Set<string>;
  stdout?: (s: string) => void;
  stderr?: (s: string) => void;
  input?: () => Promise<string>;
  /** Maximum Birr-level call depth before a RecursionError (spec §11/§14). Default 10000. */
  maxCallDepth?: number;
}

interface ParallelScope {
  tasks: TaskValue[];
}

export class Interpreter {
  globals = new Environment();
  private moduleCache = new Map<string, BirrModule>();
  private extensions = new Map<string, Map<string, { def: A.FuncDef; closure: Environment; isProperty: boolean }>>();
  private nativeMethods = new Map<string, Map<string, NativeMethod>>();
  private parallelStack: ParallelScope[] = [];
  private userErrorClasses = new Set<string>();
  /** builtin error type names usable as `extends` targets for error classes */
  builtinErrorNames = new Set<string>();
  enumOrders = new Map<string, string[]>();
  private classModule = new Map<string, string | null>();
  filePath: string | null;
  capabilities: Set<string>;
  stdout: (s: string) => void;
  stderr: (s: string) => void;
  inputFn: () => Promise<string>;
  /** Configurable call-depth guard (default 10000; spec §14 resource caps). */
  readonly maxCallDepth: number;
  private callDepth = 0;
  public modules: ModuleResolver;

  constructor(opts: InterpreterOptions = {}) {
    this.filePath = opts.filePath ?? null;
    this.capabilities = opts.capabilities ?? new Set(["fs", "http", "env", "io"]);
    this.maxCallDepth = Math.max(1, opts.maxCallDepth ?? 10_000);
    this.stdout = opts.stdout ?? ((s) => process.stdout.write(s));
    this.stderr = opts.stderr ?? ((s) => process.stderr.write(s));
    this.inputFn = opts.input ?? (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
      return Buffer.concat(chunks).toString("utf8");
    });
    // Builtins live in a parent scope so user code can shadow them (Python-style rebinding).
    const builtinsEnv = new Environment(null);
    builtinsEnv.rootBoundary = true;
    this.globals = new Environment(builtinsEnv);
    this.modules = resolveModule(this);
    this.nativeMethods = buildNativeMethods(this);
    createGlobalBuiltins(this, builtinsEnv);
    this.registerBuiltinClasses();
  }

  /** Register builtin error classes and the Channel primitive as `new`-constructible. */
  private registerBuiltinClasses(): void {
    const errorCtors: Array<[string, new (msg: string) => BirrError]> = [
      ["BirrError", BirrError],
      ["TypeError", TypeError2],
      ["ValueError", ValueError],
      ["NameError", NameError],
      ["IndexError", IndexError],
      ["KeyError", KeyError],
      ["AttributeError", AttributeError],
      ["ArithmeticError", ArithmeticError],
      ["ZeroDivisionError", ZeroDivisionError],
      ["NullError", NullError],
      ["MatchError", MatchError],
      ["ImportError", ImportError],
      ["FileError", FileError],
      ["FileNotFoundError", FileNotFoundError],
      ["NetworkError", NetworkError],
      ["TaskCancelledError", TaskCancelledError],
      ["ChannelClosedError", ChannelClosedError],
      ["PermissionError", PermissionError],
      ["UserError", UserError],
      ["RecursionError", RecursionError],
    ];
    for (const [name, ctor] of errorCtors) {
      this.builtinErrorNames.add(name);
      this.builtinClasses.set(name, async (args) => {
        const message = args.length > 0 ? toDisplayString(args[0]) : "";
        const fields = new Map<string, BirrV>();
        for (let i = 1; i < args.length; i++) fields.set(`arg${i}`, args[i]!);
        return new BirrErrorValue(name, message, fields, null, new ctor(message));
      });
    }
    this.builtinClasses.set("Channel", async (args, typeArg) => {
      const capacity = typeof args[0] === "bigint" ? Number(args[0]) : (typeof args[0] === "number" ? args[0] : 0);
      void typeArg;
      return new ChannelValue(capacity);
    });
  }

  // ---- program execution ----
  async run(stmts: A.Stmt[]): Promise<BirrV | null> {
    const startBlocks = stmts.filter(s => s.kind === "StartBlock") as A.StartBlock[];
    const rest = stmts.filter(s => s.kind !== "StartBlock");
    let result: BirrV | null = null;
    for (const stmt of rest) {
      result = await this.evalStmt(stmt, this.globals);
    }
    for (const start of startBlocks) {
      for (const stmt of start.body) {
        result = await this.evalStmt(stmt, this.globals);
      }
    }
    return result;
  }

  // ---- statements ----
  async evalStmt(stmt: A.Stmt, env: Environment): Promise<BirrV | null> {
    try {
      return await this.evalStmtInner(stmt, env);
    } catch (e) {
      // error-quality law (spec §11): every runtime error carries its location.
      // The innermost failing statement stamps positionless errors first.
      if (e instanceof BirrError && e.line === null && stmt.span && stmt.span.line) {
        e.withPosition(this.pos(stmt.span), this.filePath);
      }
      throw e;
    }
  }

  private async evalStmtInner(stmt: A.Stmt, env: Environment): Promise<BirrV | null> {
    switch (stmt.kind) {
      case "VarDecl": return this.evalVarDecl(stmt, env);
      case "ConstDecl": {
        const value = await this.evalExpr(stmt.value, env);
        if (stmt.typeAnn) this.checkAnn(value, stmt.typeAnn, stmt.span);
        env.declare(stmt.name, value, true);
        return null;
      }
      case "AssignStmt": {
        const value = await this.evalExpr(stmt.value, env);
        await this.assignTo(stmt.target, value, env, stmt.span);
        return null;
      }
      case "AugAssignStmt": {
        const cur = await this.evalExpr(stmt.target, env);
        const delta = await this.evalExpr(stmt.value, env);
        const next = stmt.op === "+" ? numAdd(cur, delta)
          : stmt.op === "-" ? numSub(cur, delta)
          : stmt.op === "*" ? numMul(cur, delta)
          : numDiv(cur, delta);
        await this.assignTo(stmt.target, next, env, stmt.span);
        return null;
      }
      case "SwapStmt": {
        const a = await this.evalExpr(stmt.a, env);
        const b = await this.evalExpr(stmt.b, env);
        this.assignWithoutEval(stmt.a, b, env);
        this.assignWithoutEval(stmt.b, a, env);
        return null;
      }
      case "UnsetStmt": {
        env.unset(stmt.name);
        return null;
      }
      case "ExprStmt": {
        // capture the parallel scope BEFORE evaluation: the expression may push
        // its own scopes while running (e.g. the entry async task suspends inside
        // a parallel block), so comparing afterwards would misattribute the task
        const scopeBefore = this.parallelStack.length > 0 ? this.parallelStack[this.parallelStack.length - 1] : null;
        const v = await this.evalExpr(stmt.expr, env);
        if (v instanceof TaskValue) {
          const currentTop = this.parallelStack.length > 0 ? this.parallelStack[this.parallelStack.length - 1] : null;
          if (scopeBefore !== null && currentTop === scopeBefore) {
            // fire-and-forget inside an active parallel scope: join it (structured concurrency)
            scopeBefore.tasks.push(v);
            v.promise.catch(() => {});
          } else {
            // top-level bare async call (`call main()`): structured concurrency
            // awaits it here so the program waits for its entry task
            await this.awaitTaskValue(v, stmt.span);
          }
        }
        // the value flows to callers: match/if/try expressions and implicit
        // single-expression bodies (evalBody last-value semantics)
        return v;
      }
      case "CommandCall": return this.evalCommandCall(stmt, env);
      case "IfStmt": return this.evalIf(stmt, env);
      case "WhileStmt": return this.evalWhile(stmt, env);
      case "RepeatTimesStmt": return this.evalRepeatTimes(stmt, env);
      case "RepeatUntilStmt": return this.evalRepeatUntil(stmt, env);
      case "ForInStmt": return this.evalForIn(stmt, env);
      case "ForRangeStmt": return this.evalForRange(stmt, env);
      case "LoopStmt": return this.evalLoop(stmt, env);
      case "MatchStmt": {
        await this.evalMatch(stmt, env, null);
        return null;
      }
      case "TryStmt": return this.evalTry(stmt, env);
      case "UseStmt": return this.evalUse(stmt, env);
      case "FuncDef": {
        const fn = new BirrFunctionValue(
          stmt.name, stmt.params as unknown as BirrParam[], stmt, stmt.returningExpr,
          env, stmt.isAsync, stmt.isGenerator,
        );
        env.declare(stmt.name!, fn);
        return null;
      }
      case "ClassDef": return this.evalClassDef(stmt, env);
      case "InterfaceDef": {
        // interfaces are advisory in v1 runtime; registered for docs and future checker
        const iface = new BirrModule(`interface:${stmt.name}`, new Map());
        env.declare(stmt.name, iface);
        return null;
      }
      case "EnumDef": return this.evalEnumDef(stmt, env);
      case "ObjectDef": return this.evalObjectDef(stmt, env);
      case "ExtensionDef": {
        const typeName = stmt.typeName;
        if (!this.extensions.has(typeName)) this.extensions.set(typeName, new Map());
        this.extensions.get(typeName)!.set(stmt.memberName, {
          def: stmt.def, closure: env, isProperty: stmt.isProperty,
        });
        return null;
      }
      case "ImportStmt": return this.evalImport(stmt, env);
      case "ReturnStmt": {
        const v = stmt.value ? await this.evalExpr(stmt.value, env) : null;
        throw new ReturnSignalValue(v);
      }
      case "RaiseStmt": {
        if (stmt.value === null) {
          throw new ValueError("bare raise outside catch context");
        }
        const errVal = await this.evalExpr(stmt.value, env);
        const err = this.asError(errVal, stmt.span);
        if (stmt.cause) {
          const causeVal = await this.evalExpr(stmt.cause, env);
          err.cause = this.asError(causeVal, stmt.span);
        }
        throw err;
      }
      case "BreakStmt": throw new BreakSignalValue(stmt.label);
      case "ContinueStmt": {
        if (stmt.when && !truthy(await this.evalExpr(stmt.when, env))) return null;
        throw new ContinueSignalValue(stmt.label);
      }
      case "YieldStmt":
        throw new ValueError("yield outside of a generator function");
      case "SpawnStmt": {
        const v = await this.evalExpr(stmt.expr, env);
        if (v instanceof TaskValue) this.registerTask(v);
        else throw new TypeError2("spawn expects an async call");
        return null;
      }
      case "ParallelStmt": return this.evalParallel(stmt, env);
      case "AsyncBlockStmt":
        throw new TypeError2("async block must be assigned or spawned");
      case "StartBlock": return null; // handled in run()
      case "LabeledBlock": {
        try {
          for (const s of stmt.body) await this.evalStmt(s, env);
        } catch (e) {
          if (e instanceof BreakSignalValue && e.label === stmt.label) return null;
          throw e;
        }
        return null;
      }
      default:
        throw new TypeError2(`unknown statement kind '${(stmt as A.Stmt).kind}'`);
    }
  }

  private async evalVarDecl(stmt: A.VarDecl, env: Environment): Promise<BirrV | null> {
    const value = await this.evalExpr(stmt.value, env);
    for (const name of stmt.names) {
      this.bindDestructure(name, value, env, stmt.typeAnn, stmt.span);
    }
    return null;
  }

  /**
   * Name binding for `set` (spec §4): a typed declaration always declares;
   * an untyped `set x to v` assigns the nearest declared binding in the scope
   * chain and only declares locally when no binding exists anywhere.
   */
  private bindSetName(name: string, value: BirrV, env: Environment, ann: A.TypeNode | null, span: A.Span): void {
    if (ann) {
      this.checkAnn(value, ann, span);
      env.declare(name, value);
      return;
    }
    if (env.nearestAssignable(name)) {
      env.assign(name, value);
    } else {
      env.declare(name, value);
    }
  }

  private bindDestructure(target: A.DestructureTarget, value: BirrV, env: Environment, typeAnn: A.TypeNode | null, span: A.Span): void {
    if (target.kind === "name") {
      const ann = target.typeAnn ?? typeAnn;
      this.bindSetName(target.name, value, env, ann, span);
      return;
    }
    if (target.kind === "list") {
      if (!(value instanceof BirrList) && !(value instanceof BirrTuple)) {
        throw new TypeError2(`cannot destructure ${typeofValue(value)} as a list`).withPosition(this.pos(span));
      }
      const items = value.items;
      for (let i = 0; i < target.items.length; i++) {
        const item = i < items.length ? items[i] : null;
        this.bindDestructure(target.items[i], item, env, null, span);
      }
      if (target.restName) {
        env.declare(target.restName, new BirrList(items.slice(target.items.length)));
      }
      return;
    }
    // map destructure
    if (!(value instanceof BirrMap)) {
      throw new TypeError2(`cannot destructure ${typeofValue(value)} as a map`).withPosition(this.pos(span));
    }
    for (const { key, target: sub } of target.entries) {
      const v = value.entries.get(mapKeyOf(key))?.value ?? null;
      this.bindDestructure(sub, v, env, null, span);
    }
  }

  private pos(span: A.Span): Token {
    return { type: 0, value: "", line: span.line, column: span.column, parts: null } as unknown as Token;
  }

  private assignWithoutEval(target: A.Expr, value: BirrV, env: Environment): void {
    if (target.kind === "IdentExpr") {
      env.assign(target.name, value);
      return;
    }
    throw new TypeError2("swap supports variables only in this version");
  }

  private async assignTo(target: A.Expr, value: BirrV, env: Environment, span: A.Span): Promise<void> {
    if (target.kind === "IdentExpr") {
      env.assign(target.name, value);
      return;
    }
    if (target.kind === "MemberExpr") {
      const obj = await this.evalExpr(target.obj, env);
      if (obj instanceof BirrObject) {
        obj.fields.set(target.member, value);
        return;
      }
      if (obj instanceof BirrMap) {
        obj.entries.set(mapKeyOf(target.member), { key: target.member, value });
        return;
      }
      throw new TypeError2(`cannot set member '${target.member}' on ${typeofValue(obj)}`).withPosition(this.pos(span));
    }
    if (target.kind === "IndexExpr") {
      const obj = await this.evalExpr(target.obj, env);
      const idx = await this.evalExpr(target.index, env);
      if (obj instanceof BirrList) {
        const i = this.intIndex(idx, obj.items.length, span);
        obj.items[i] = value;
        return;
      }
      if (obj instanceof BirrMap) {
        obj.entries.set(mapKeyOf(idx), { key: idx, value });
        return;
      }
      if (obj instanceof BirrObject) {
        const setter = this.findConvention(obj, "set");
        if (setter) {
          await this.callFunction(setter, [idx, value], obj);
          return;
        }
        throw new TypeError2(`cannot index-assign on ${typeofValue(obj)}`).withPosition(this.pos(span));
      }
      throw new TypeError2(`cannot index-assign on ${typeofValue(obj)}`).withPosition(this.pos(span));
    }
    throw new TypeError2("invalid assignment target").withPosition(this.pos(span));
  }

  private intIndex(idx: BirrV, length: number, span: A.Span): number {
    if (typeof idx !== "bigint") {
      throw new TypeError2(`index must be an Int, got ${typeofValue(idx)}`).withPosition(this.pos(span));
    }
    let i = Number(idx);
    if (i < 0) i += length;
    if (i < 0 || i >= length) {
      throw new IndexError(`index ${idx} out of range for length ${length}`).withPosition(this.pos(span));
    }
    return i;
  }

  private async evalCommandCall(stmt: A.CommandCall, env: Environment): Promise<BirrV | null> {
    const callee = env.tryGet(stmt.callee);
    if (callee === undefined) {
      throw new NameError(`'${stmt.callee}' is not defined`).withPosition(this.pos(stmt.span));
    }
    if (callee instanceof BirrFunctionValue) {
      const args = await this.bindArgs(callee, stmt.args, env, stmt.span);
      return await this.callFunction(callee, args, null);
    }
    if (callee instanceof BirrClass) {
      const args = await this.evalArgs(stmt.args, env);
      return await this.instantiate(callee, args, stmt.span, env);
    }
    throw new TypeError2(`'${stmt.callee}' is not callable`).withPosition(this.pos(stmt.span));
  }

  // ---- control flow ----
  private async evalIf(stmt: A.IfStmt, env: Environment): Promise<BirrV | null> {
    const branchEnv = new Environment(env);
    if (truthy(await this.evalExpr(stmt.cond, branchEnv))) {
      return await this.evalBody(stmt.then, branchEnv);
    }
    for (const elif of stmt.elifs) {
      if (truthy(await this.evalExpr(elif.cond, branchEnv))) {
        return await this.evalBody(elif.body, branchEnv);
      }
    }
    if (stmt.elseBody) return await this.evalBody(stmt.elseBody, branchEnv);
    return null;
  }

  private async evalBody(body: A.Stmt[], env: Environment): Promise<BirrV | null> {
    let last: BirrV | null = null;
    for (const s of body) {
      last = await this.evalStmt(s, env);
    }
    return last;
  }

  private async runLoopBody(body: A.Stmt[], env: Environment, label: string | null): Promise<"normal" | "break"> {
    const loopEnv = new Environment(env);
    try {
      for (const s of body) {
        await this.evalStmt(s, loopEnv);
      }
      return "normal";
    } catch (e) {
      if (e instanceof BreakSignalValue) {
        if (e.label === null || e.label === label) return "break";
        throw e;
      }
      if (e instanceof ContinueSignalValue) {
        if (e.label === null || e.label === label) return "normal";
        throw e;
      }
      throw e;
    }
  }

  private async evalWhile(stmt: A.WhileStmt, env: Environment): Promise<BirrV | null> {
    for (;;) {
      if (!truthy(await this.evalExpr(stmt.cond, env))) break;
      const r = await this.runLoopBody(stmt.body, env, stmt.label);
      if (r === "break") break;
    }
    return null;
  }

  private async evalRepeatTimes(stmt: A.RepeatTimesStmt, env: Environment): Promise<BirrV | null> {
    const countV = await this.evalExpr(stmt.count, env);
    if (typeof countV !== "bigint") {
      throw new TypeError2(`repeat count must be an Int, got ${typeofValue(countV)}`).withPosition(this.pos(stmt.span));
    }
    const n = Number(countV);
    if (n < 0) throw new ValueError("repeat count cannot be negative").withPosition(this.pos(stmt.span));
    if (n > MAX_MATERIALIZED) {
      throw new ValueError(`repeat count ${countV} exceeds the safe cap of ${MAX_MATERIALIZED} iterations`).withPosition(this.pos(stmt.span));
    }
    for (let i = 0; i < n; i++) {
      const r = await this.runLoopBody(stmt.body, env, stmt.label);
      if (r === "break") break;
    }
    return null;
  }

  private async evalRepeatUntil(stmt: A.RepeatUntilStmt, env: Environment): Promise<BirrV | null> {
    if (stmt.postCondition) {
      // `repeat <body> until <cond>` — body runs at least once, checked after each pass
      for (;;) {
        await this.runLoopBody(stmt.body, env, stmt.label);
        if (truthy(await this.evalExpr(stmt.cond, env))) break;
      }
      return null;
    }
    // `repeat until <cond> do <body>` — pre-condition: pass only while cond is false
    for (;;) {
      if (truthy(await this.evalExpr(stmt.cond, env))) break;
      await this.runLoopBody(stmt.body, env, stmt.label);
    }
    return null;
  }

  private async evalForIn(stmt: A.ForInStmt, env: Environment): Promise<BirrV | null> {
    const iterable = await this.evalExpr(stmt.iter, env);
    let counter = 0n;
    for await (const item of this.asyncIterate(iterable, stmt.span)) {
      const iterEnv = new Environment(env);
      if (stmt.indexName !== null) {
        // maps yield (key, value) tuples; sequences enumerate by position
        if (item instanceof BirrTuple && item.items.length === 2) {
          iterEnv.declare(stmt.indexName, item.items[0] as BirrV);
          iterEnv.declare(stmt.varName, item.items[1] as BirrV);
        } else {
          iterEnv.declare(stmt.indexName, counter++);
          iterEnv.declare(stmt.varName, item);
        }
      } else {
        iterEnv.declare(stmt.varName, item);
      }
      const r = await this.runLoopBody(stmt.body, iterEnv, stmt.label);
      if (r === "break") break;
    }
    return null;
  }

  private async evalForRange(stmt: A.ForRangeStmt, env: Environment): Promise<BirrV | null> {
    const fromV = await this.evalExpr(stmt.from, env);
    const toV = await this.evalExpr(stmt.to, env);
    if (typeof fromV !== "bigint" || typeof toV !== "bigint") {
      throw new TypeError2("for-range bounds must be Int").withPosition(this.pos(stmt.span));
    }
    let step = 1n;
    if (stmt.step) {
      const sv = await this.evalExpr(stmt.step, env);
      if (typeof sv !== "bigint") throw new TypeError2("for-range step must be Int");
      step = sv;
    }
    if (step === 0n) throw new ValueError("for-range step cannot be zero");
    let i = fromV;
    const dir = step > 0n ? 1n : -1n;
    for (;;) {
      const cont = stmt.inclusive ? (dir > 0n ? i <= toV : i >= toV) : (dir > 0n ? i < toV : i > toV);
      if (!cont) break;
      const iterEnv = new Environment(env);
      iterEnv.declare(stmt.varName, i);
      const r = await this.runLoopBody(stmt.body, iterEnv, stmt.label);
      if (r === "break") break;
      i += step;
    }
    return null;
  }

  private async evalLoop(stmt: A.LoopStmt, env: Environment): Promise<BirrV | null> {
    for (;;) {
      const r = await this.runLoopBody(stmt.body, env, stmt.label);
      if (r === "break") break;
    }
    return null;
  }

  // ---- match ----
  private async evalMatch(stmt: A.MatchStmt, env: Environment, subjectOverride: BirrV | null): Promise<BirrV | null> {
    const subject = subjectOverride ?? await this.evalExpr(stmt.subject, env);
    for (const arm of stmt.arms) {
      let armEnv = new Environment(env);
      let matched = false;
      const saveIdx = new Map<string, BirrV>();
      for (const pattern of arm.patterns) {
        saveIdx.clear();
        if (this.matchPattern(pattern, subject, armEnv, saveIdx)) {
          matched = true;
          break;
        }
        armEnv = new Environment(env);
      }
      if (!matched) continue;
      for (const [k, v] of saveIdx) armEnv.declare(k, v);
      if (arm.guard) {
        const gv = await this.evalExpr(arm.guard, armEnv);
        if (!truthy(gv)) continue;
      }
      return await this.evalBody(arm.body, armEnv);
    }
    if (stmt.elseBody) {
      return await this.evalBody(stmt.elseBody, new Environment(env));
    }
    throw new MatchError(`no match arm matched ${toRepr(subject)}`).withPosition(this.pos(stmt.span));
  }

  /** Try pattern; bindings that succeed are committed to env via save map. */
  private matchPattern(pattern: A.Pattern, subject: BirrV, env: Environment, saved: Map<string, BirrV>): boolean {
    switch (pattern.kind) {
      case "literal": {
        const lit = this.constToValue(pattern.value);
        return equals(subject, lit);
      }
      case "wildcard":
        return true;
      case "binding":
        saved.set(pattern.name, subject);
        return true;
      case "list": {
        if (!(subject instanceof BirrList)) return false;
        if (pattern.restName === null && subject.items.length !== pattern.items.length) return false;
        if (pattern.restName !== null && subject.items.length < pattern.items.length) return false;
        for (let i = 0; i < pattern.items.length; i++) {
          if (!this.matchPattern(pattern.items[i], subject.items[i], env, saved)) return false;
        }
        if (pattern.restName) {
          saved.set(pattern.restName, new BirrList(subject.items.slice(pattern.items.length)));
        }
        return true;
      }
      case "map": {
        if (!(subject instanceof BirrMap)) return false;
        for (const { key, target } of pattern.entries) {
          const v = subject.entries.get(mapKeyOf(key))?.value;
          if (v === undefined) return false;
          if (!this.matchPattern(target, v, env, saved)) return false;
        }
        return true;
      }
      case "classMatch": {
        const cls = this.findClass(pattern.className, env);
        if (!cls) return false;
        if (!(subject instanceof BirrObject)) return false;
        if (!this.classIsA(subject.classRef, cls)) return false;
        for (const { name, target } of pattern.fields) {
          const v = subject.fields.get(name);
          if (v === undefined) return false;
          if (!this.matchPattern(target, v, env, saved)) return false;
        }
        return true;
      }
      case "typeTest": {
        const ok = this.valueIsA(subject, pattern.typeName, env);
        if (!pattern.negate) {
          if (!ok) return false;
          saved.set(pattern.name, subject);
          return true;
        }
        if (ok) return false;
        saved.set(pattern.name, subject);
        return true;
      }
      default:
        return false;
    }
  }

  private constToValue(cv: A.ConstValue): BirrV {
    switch (cv.type) {
      case "int": return cv.value;
      case "float": return cv.value;
      case "bigint": return cv.value;
      case "decimal": return BirrDecimal.parse(cv.value);
      case "string": return cv.value;
      case "bool": return cv.value;
      case "nothing": return null;
    }
  }

  // ---- try/catch/finally + use ----
  private async evalTry(stmt: A.TryStmt, env: Environment): Promise<BirrV | null> {
    let last: BirrV | null = null;
    // JS finally guarantees the Birr `finally` body runs on every exit path:
    // normal completion, handled error, unhandled error, and return/break/continue signals.
    try {
      try {
        // Python-style: the try body executes in the ENCLOSING scope; assignments persist
        last = await this.evalBody(stmt.body, env);
      } catch (e) {
        // Control-flow signals (return/break/continue) are not errors: propagate them
        // through try/catch/finally untouched (spec §6.4).
        if (e instanceof ReturnSignalValue || e instanceof BreakSignalValue || e instanceof ContinueSignalValue) {
          throw e;
        }
        const errVal = this.toErrorValue(e);
        if (errVal === null) throw e;
        let handled = false;
        for (const c of stmt.catches) {
          if (c.errType === null || this.errorIsA(errVal, c.errType)) {
            // catch body also runs in the enclosing scope; the alias shadows locally
            if (c.alias) env.declare(c.alias, errVal);
            last = await this.evalBody(c.body, env);
            handled = true;
            break;
          }
        }
        if (!handled) throw e;
      }
    } finally {
      if (stmt.finallyBody) await this.evalBody(stmt.finallyBody, new Environment(env));
    }
    return last;
  }

  private async evalUse(stmt: A.UseStmt, env: Environment): Promise<BirrV | null> {
    const useEnv = new Environment(env);
    const resources: Array<{ name: string; res: BirrV }> = [];
    for (const b of stmt.bindings) {
      const res = await this.evalExpr(b.resource, useEnv);
      useEnv.declare(b.name, res);
      resources.push({ name: b.name, res });
    }
    let last: BirrV | null = null;
    try {
      last = await this.evalBody(stmt.body, useEnv);
    } finally {
      for (const { res } of resources.reverse()) {
        await this.closeResource(res);
      }
    }
    return last;
  }

  private async closeResource(res: BirrV): Promise<void> {
    if (res instanceof BirrObject) {
      const close = this.findMethod(res, "close") ?? this.findConvention(res, "dispose");
      if (close) await this.callFunction(close, [], res);
      return;
    }
    const m = this.nativeMethods.get(typeofValue(res))?.get("close");
    if (m) await m(res, []);
  }

  // ---- async model ----
  private registerTask(t: TaskValue): void {
    if (this.parallelStack.length > 0) {
      this.parallelStack[this.parallelStack.length - 1].tasks.push(t);
    } else {
      // top-level spawned tasks are awaited at program end via fire-and-forget guard
      t.promise.catch(() => {}); // avoid unhandled rejection; awaited only if wait for
    }
  }

  private async evalParallel(stmt: A.ParallelStmt, env: Environment): Promise<BirrV | null> {
    const scope: ParallelScope = { tasks: [] };
    this.parallelStack.push(scope);
    try {
      // bindings made inside parallel land in the ENCLOSING scope so results
      // assigned by concurrent branches are visible after the join
      await this.evalBody(stmt.body, env);
    } finally {
      this.parallelStack.pop();
    }
    // structured join: all children must finish; failure cancels siblings
    if (scope.tasks.length > 0) {
      try {
        await Promise.all(scope.tasks.map(t => t.promise));
      } catch (e) {
        for (const t of scope.tasks) t.cancelled.v = true;
        throw e;
      }
    }
    return null;
  }

  // ---- classes ----
  private async evalClassDef(stmt: A.ClassDef, env: Environment): Promise<BirrV | null> {
    let superClass: BirrClass | null = null;
    if (stmt.superName) {
      if (this.builtinErrorNames.has(stmt.superName)) {
        // error classes extending builtin error types: value-style error instances
        this.userErrorClasses.add(stmt.name);
        if (stmt.superName !== "BirrError") this.userErrorParent.set(stmt.name, stmt.superName);
        superClass = null;
      } else {
        const sc = this.findClass(stmt.superName, env);
        if (sc) {
          superClass = sc;
        } else if (this.userErrorClasses.has(stmt.superName)) {
          // user error class extending another user error class
          this.userErrorClasses.add(stmt.name);
          this.userErrorParent.set(stmt.name, stmt.superName);
          superClass = null;
        } else {
          throw new NameError(`unknown class '${stmt.superName}'`).withPosition(this.pos(stmt.span));
        }
      }
    }
    const methods = new Map<string, BirrFunctionValue>();
    const cls = new BirrClass(
      stmt.name, superClass, stmt.properties, stmt.constructorFn,
      methods, stmt.isData, stmt.isSealed, stmt.dataParams,
      this.currentModule,
    );
    cls.defEnv = env;
    for (const m of stmt.methods) {
      methods.set(m.name!, new BirrFunctionValue(m.name, m.params as unknown as BirrParam[], m, m.returningExpr, env, m.isAsync, m.isGenerator));
    }
    env.declareClass(cls);
    this.classModule.set(stmt.name, this.currentModule);
    // interface implements check is advisory in v1 (runtime notes only)
    return null;
  }

  private currentModule: string | null = null;
  get currentModulePublic(): string | null {
    return this.currentModule;
  }
  set currentModulePublic(v: string | null) {
    this.currentModule = v;
  }

  findClass(name: string, env: Environment): BirrClass | undefined {
    const c = env.findClass(name);
    if (c) return c;
    return undefined;
  }

  /** Convert an arbitrary thrown/evaluated value into a BirrErrorValue (or null). */
  toErrorValue(e: unknown): BirrErrorValue | null {
    if (e instanceof BirrErrorValue) return e;
    if (e instanceof BirrError) {
      const ev = new BirrErrorValue(e.type, e.message, new Map(), null, e);
      if (e.cause) ev.cause = new BirrErrorValue(e.cause.type, e.cause.message, new Map(), null, e.cause);
      return ev;
    }
    if (e instanceof Error) {
      const t = e.name === "TypeError" ? "TypeError" : e.name === "RangeError" ? "IndexError" : "Error";
      return new BirrErrorValue(t, e.message, new Map(), null, null);
    }
    return null;
  }

  /** Ensure an evaluated raise value is an error value. */
  asError(v: BirrV, span: A.Span): BirrErrorValue {
    if (v instanceof BirrErrorValue) return v;
    const ev = this.toErrorValue(v instanceof Error ? v : new Error(toDisplayString(v)));
    if (ev === null) {
      throw new TypeError2("raise expects an error value").withPosition(this.pos(span));
    }
    return ev;
  }

  /** Public type-test helper used by the annotation checker. */
  valueIsAPublic(v: BirrV, typeName: string): boolean {
    return this.valueIsA(v, typeName, this.globals);
  }

  findClassPublic(name: string): BirrClass | undefined {
    return this.findClass(name, this.globals);
  }

  private classIsA(cls: BirrClass | null, target: BirrClass): boolean {
    let c = cls;
    while (c) {
      if (c === target) return true;
      c = c.superClass;
    }
    return false;
  }

  private valueIsA(v: BirrV, typeName: string, env: Environment): boolean {
    const tn = typeofValue(v);
    if (tn === typeName) return true;
    if (v instanceof BirrObject) {
      const target = this.findClass(typeName, env);
      if (target && this.classIsA(v.classRef, target)) return true;
    }
    if (v instanceof BirrErrorValue) {
      return this.errorIsA(v, typeName);
    }
    // numeric compatibility: Int passes Number-style names? keep strict.
    return false;
  }

  private errorIsA(err: BirrErrorValue, typeName: string): boolean {
    let cn: string | null = err.className;
    while (cn) {
      if (cn === typeName) return true;
      if (cn === "BirrError") cn = null;
      else {
        // walk user error inheritance (single level registry)
        cn = this.userErrorParent.get(cn) ?? null;
      }
    }
    if (err.nativeError) {
      let e: BirrError | null = err.nativeError;
      while (e) {
        if (e.type === typeName) return true;
        const proto = Object.getPrototypeOf(e);
        e = proto instanceof BirrError ? proto : null;
        if (e && e.type === "BirrError") break;
      }
      // built-in hierarchy fallbacks
      if (typeName === "BirrError") return true;
    }
    return typeName === "BirrError";
  }
  private userErrorParent = new Map<string, string>();

  private async evalEnumDef(stmt: A.EnumDef, env: Environment): Promise<BirrV | null> {
    const order: string[] = [];
    for (const m of stmt.members) {
      const fields = new Map<string, BirrV>();
      for (const f of m.fields) {
        fields.set(f.name, await this.evalExpr(f.value, env));
      }
      // apply field defaults from fieldDefs
      for (const fd of stmt.fieldDefs) {
        if (!fields.has(fd.name)) {
          fields.set(fd.name, fd.def ? await this.evalExpr(fd.def as A.Expr, env) : null);
        }
      }
      const ev = new BirrEnumValue(stmt.name, m.name, fields);
      env.declare(m.name, ev);
      order.push(m.name);
      const enumRegistryKey = `__enum_${stmt.name}`;
      if (!env.tryGet(enumRegistryKey)) {
        env.declare(enumRegistryKey, new BirrModule(stmt.name, new Map()));
      }
    }
    this.enumOrders.set(stmt.name, order);
    const mod = new BirrModule(stmt.name, new Map());
    for (const m of stmt.members) {
      mod.exports.set(m.name, env.tryGet(m.name)!);
    }
    env.declare(stmt.name, mod);
    return null;
  }

  private async evalObjectDef(stmt: A.ObjectDef, env: Environment): Promise<BirrV | null> {
    const obj = new BirrObject();
    const cls = new BirrClass(stmt.name, null, stmt.properties, null, new Map(), false, false, null, this.currentModule);
    for (const m of stmt.methods) {
      cls.methods.set(m.name!, new BirrFunctionValue(m.name, m.params as unknown as BirrParam[], m, m.returningExpr, env, m.isAsync, m.isGenerator));
    }
    obj.classRef = cls;
    const objEnv = new Environment(env);
    objEnv.declare("this", obj);
    for (const p of stmt.properties) {
      const v = p.def ? await this.evalExpr(p.def, objEnv) : null;
      obj.fields.set(p.name, v);
    }
    env.declare(stmt.name, obj);
    return null;
  }

  /** Run the parent constructor chain (base-most first). */
  private async runParentConstructors(startFrom: BirrClass, obj: BirrObject, args: BirrV[], env: Environment): Promise<void> {
    const chain: BirrClass[] = [];
    let c: BirrClass | null = startFrom;
    while (c) { chain.unshift(c); c = c.superClass; }
    for (const cls of chain) {
      const ctor = cls.constructorFn as A.FuncDef | null;
      if (!ctor) continue;
      const ctorEnv = new Environment((cls.defEnv as Environment | null) ?? env);
      ctorEnv.declare("this", obj);
      await this.bindParamsToEnv(ctor.params as unknown as A.Param[], args, ctorEnv, ctor.span, cls.name);
      try {
        await this.evalBody(ctor.body, ctorEnv);
      } catch (e) {
        if (!(e instanceof ReturnSignalValue)) throw e;
      }
      // primary-constructor shorthand auto-bind for this level
      const props = (cls.properties as unknown as A.PropertyDef[]);
      for (const p of ctor.params as unknown as A.Param[]) {
        if (obj.fields.has(p.name) && obj.fields.get(p.name) !== null) continue;
        if (props.some(pp => pp.name === p.name) && ctorEnv.tryGet(p.name) !== undefined) {
          obj.fields.set(p.name, ctorEnv.tryGet(p.name)!);
        }
      }
    }
  }

  private async instantiate(cls: BirrClass, args: BirrV[], span: A.Span, env: Environment): Promise<BirrV> {
    if (this.userErrorClasses.has(cls.name)) {
      return this.instantiateErrorClass(cls, args, span);
    }
    // constructor recursion shares the call-depth guard
    if (++this.callDepth > this.maxCallDepth) {
      this.callDepth--;
      throw new RecursionError(
        `recursion too deep: constructor chain for '${cls.name}' exceeded ${this.maxCallDepth} levels`,
      ).withHint("a constructor must not create instances of its own class without a stopping condition");
    }
    try {
      return await this.instantiateInner(cls, args, span, env);
    } finally {
      this.callDepth--;
    }
  }

  private async instantiateInner(cls: BirrClass, args: BirrV[], span: A.Span, env: Environment): Promise<BirrV> {
    const obj = new BirrObject();
    obj.classRef = cls;
    // constructors execute in the class's declaration scope (definition closure),
    // matching method semantics and Java/Kotlin constructor scoping.
    const ctorEnv = new Environment((cls.defEnv as Environment | null) ?? env);
    ctorEnv.declare("this", obj);
    // property defaults evaluated in instance env (this available)
    const props: A.PropertyDef[] = [];
    let c: BirrClass | null = cls;
    const chain: BirrClass[] = [];
    while (c) { chain.unshift(c); c = c.superClass; }
    for (const k of chain) {
      props.push(...(k.properties as unknown as A.PropertyDef[]));
    }
    for (const p of props) {
      if (p.def) {
        obj.fields.set(p.name, await this.evalExpr(p.def, ctorEnv));
      } else {
        obj.fields.set(p.name, null);
      }
    }
    // constructor params
    let ctor = cls.constructorFn as A.FuncDef | null;
    if (!ctor && !cls.isData) {
      // inherited constructor: nearest ancestor constructor runs with `this` bound
      let c = cls.superClass;
      while (c) {
        if (c.constructorFn) { ctor = c.constructorFn as A.FuncDef; break; }
        c = c.superClass;
      }
    }
    if (cls.isData && cls.dataParams && !ctor) {
      ctor = {
        kind: "FuncDef", name: "constructor",
        params: cls.dataParams, body: [], returningExpr: null,
        isAsync: false, isGenerator: false, span: span,
      } as A.FuncDef;
    }
    if (ctor) {
      await this.bindParamsToEnv(ctor.params as unknown as A.Param[], args, ctorEnv, span, cls.name);
      try {
        await this.evalBody(ctor.body, ctorEnv);
      } catch (e) {
        if (!(e instanceof ReturnSignalValue)) throw e;
      }
      // data classes: dataParams are the fields — bind directly
      if (cls.isData && cls.dataParams) {
        for (const p of cls.dataParams) {
          const v = ctorEnv.tryGet(p.name);
          if (v !== undefined) obj.fields.set(p.name, v);
        }
      }
      // primary-constructor shorthand: params matching properties auto-bind if unset
      for (const p of ctor.params as unknown as A.Param[]) {
        if (obj.fields.has(p.name) && obj.fields.get(p.name) !== null) continue;
        const hasProp = props.some(pp => pp.name === p.name);
        if (hasProp && ctorEnv.tryGet(p.name) !== undefined) {
          obj.fields.set(p.name, ctorEnv.tryGet(p.name)!);
        }
      }
    } else if (args.length > 0) {
      // no constructor here: implicit super chain receives the args (JS semantics)
      if (cls.superClass) {
        await this.runParentConstructors(cls.superClass, obj, args, env);
      } else {
        throw new TypeError2(`class '${cls.name}' has no constructor but was given ${args.length} argument(s)`).withPosition(this.pos(span));
      }
    } else if (cls.superClass) {
      await this.runParentConstructors(cls.superClass, obj, [], env);
    }
    return obj;
  }

  private async instantiateErrorClass(cls: BirrClass, args: BirrV[], span: A.Span): Promise<BirrErrorValue> {
    const fields = new Map<string, BirrV>();
    let message = "";
    const params = (cls.constructorFn as A.FuncDef | null)?.params as unknown as A.Param[] ?? cls.dataParams ?? [];
    if (params.length === 0 && args.length > 0) {
      // no declared constructor: first argument is the message, rest become fields
      message = toDisplayString(args[0]);
      for (let i = 1; i < args.length; i++) fields.set(`arg${i}`, args[i]!);
      return new BirrErrorValue(cls.name, message, fields, null);
    }
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      const v = i < args.length ? args[i] : (p.def ? await this.evalExpr(p.def, this.globals) : null);
      if (p.name === "message") message = v === null ? "" : toDisplayString(v);
      else fields.set(p.name, v);
    }
    // named args
    return new BirrErrorValue(cls.name, message, fields, null);
  }

  private async runConstructorBody(
    ctor: A.FuncDef, cls: BirrClass, obj: BirrObject,
    ctorEnv: Environment, boundNames: string[], parentEnv: Environment, span: A.Span,
  ): Promise<void> {
    try {
      await this.evalBody(ctor.body, ctorEnv);
    } catch (e) {
      if (e instanceof ReturnSignalValue) return;
      throw e;
    }
  }

  private async bindParamsToEnv(params: A.Param[], args: BirrV[], env: Environment, span: A.Span, fnName: string): Promise<string[]> {
    const bound: string[] = [];
    let positional = 0;
    const restParam = params.find(p => p.rest);
    for (const p of params) {
      if (p.rest) continue;
      let v: BirrV | undefined;
      if (positional < args.length) {
        v = args[positional++];
      } else if (p.def) {
        v = await this.evalExpr(p.def, env);
      } else {
        throw new TypeError2(`${fnName}() is missing required argument '${p.name}'`).withPosition(this.pos(span));
      }
      if (p.typeAnn) this.checkAnn(v as BirrV, p.typeAnn, span);
      env.declare(p.name, v as BirrV);
      bound.push(p.name);
    }
    if (restParam) {
      env.declare(restParam.name, new BirrList(args.slice(positional)));
      bound.push(restParam.name);
      positional = args.length;
    } else if (positional < args.length) {
      throw new TypeError2(`${fnName}() takes at most ${params.length} argument(s), got ${args.length}`).withPosition(this.pos(span));
    }
    return bound;
  }

  private async bindArgs(fn: BirrFunctionValue, argNodes: A.Arg[], env: Environment, span: A.Span): Promise<BirrV[]> {
    // Native builtins with no declared parameters accept arbitrary arguments.
    if (fn.native && fn.params.length === 0) {
      const out: BirrV[] = [];
      for (const a of argNodes) out.push(await this.evalExpr(a.value, env));
      return out;
    }
    // returns positional list honoring named args mapped to param names
    const params = fn.params;
    const positional: BirrV[] = [];
    const named = new Map<string, BirrV>();
    let posCount = 0;
    for (const a of argNodes) {
      const v = await this.evalExpr(a.value, env);
      if (a.name) named.set(a.name, v);
      else { positional.push(v); posCount++; }
    }
    const restParam = params.find(p => p.rest);
    const out: BirrV[] = [];
    let posIdx = 0;
    let restItems: BirrV[] = [];
    for (const p of params) {
      if (p.rest) continue;
      if (named.has(p.name)) {
        out.push(named.get(p.name)!);
        named.delete(p.name);
      } else if (posIdx < positional.length) {
        out.push(positional[posIdx++]);
      } else if (p.def) {
        out.push(await this.evalExpr(p.def as A.Expr, env));
      } else {
        throw new TypeError2(`${fn.name ?? "function"}() is missing required argument '${p.name}'`).withPosition(this.pos(span));
      }
    }
    if (restParam) {
      // push rest items individually — bindParamsToEnv performs the final rest
      // binding as one list from the flat positional arguments (never pre-wrap)
      while (posIdx < positional.length) out.push(positional[posIdx++]);
    } else if (posIdx < positional.length) {
      throw new TypeError2(`${fn.name ?? "function"}() takes at most ${params.length} argument(s), got ${argNodes.length}`).withPosition(this.pos(span));
    }
    if (named.size > 0) {
      throw new TypeError2(`unknown argument(s) '${[...named.keys()].join("', '")}' for ${fn.name ?? "function"}()`).withPosition(this.pos(span));
    }
    return out;
  }

  private async evalArgs(argNodes: A.Arg[], env: Environment): Promise<BirrV[]> {
    const out: BirrV[] = [];
    for (const a of argNodes) out.push(await this.evalExpr(a.value, env));
    return out;
  }

  // ---- calls ----
  async callFunction(fn: BirrFunctionValue, args: BirrV[], thisBinding: BirrV | null): Promise<BirrV> {
    if (fn.native) {
      const r = await (fn.native as (a: BirrV[]) => BirrV | Promise<BirrV>)(args);
      return r;
    }
    // call-depth guard (spec §11/§14): runaway recursion raises a clear RecursionError
    // instead of exhausting the host stack or hanging the process
    if (++this.callDepth > this.maxCallDepth) {
      this.callDepth--;
      const name = fn.name ? ` '${fn.name}'` : "";
      throw new RecursionError(
        `recursion too deep: call depth exceeded ${this.maxCallDepth} while calling${name}`,
      ).withHint("check that every recursive call moves toward a base case, or raise the limit with the maxCallDepth host option");
    }
    try {
      return await this.callFunctionInner(fn, args, thisBinding);
    } finally {
      this.callDepth--;
    }
  }

  private async callFunctionInner(fn: BirrFunctionValue, args: BirrV[], thisBinding: BirrV | null): Promise<BirrV> {
    const callEnv = new Environment(fn.closureEnv as Environment);
    if (thisBinding !== null && thisBinding !== undefined) {
      callEnv.declare("this", thisBinding);
    }
    const span: A.Span = { line: 0, column: 0 };
    await this.bindParamsToEnv(fn.params as unknown as A.Param[], args, callEnv, span, fn.name ?? "function");

    if (fn.isGenerator) {
      return new GeneratorValue(this.execGeneratorBody(fn, callEnv));
    }

    const exec = async (): Promise<BirrV> => {
      if (fn.returningExpr !== null && fn.returningExpr !== undefined) {
        try {
          return await this.evalExpr(fn.returningExpr as A.Expr, callEnv);
        } catch (e) {
          if (e instanceof ReturnSignalValue) return e.value;
          throw e;
        }
      }
      const body = this.functionBody(fn);
      try {
        let last: BirrV | null = null;
        for (const s of body) {
          last = await this.evalStmt(s, callEnv);
        }
        return last ?? null;
      } catch (e) {
        if (e instanceof ReturnSignalValue) return e.value;
        throw e;
      }
    };

    if (fn.isAsync) {
      const task = new TaskValue(exec());
      return task;
    }
    return await exec();
  }

  /** BirrFunctionValue.body may be a FuncDef node (statement-created) or a Stmt[]; normalize. */
  functionBody(fn: BirrFunctionValue): A.Stmt[] {
    const b = fn.body as unknown;
    if (Array.isArray(b)) return b as A.Stmt[];
    if (b && typeof b === "object" && (b as A.FuncDef).kind === "FuncDef") {
      return (b as A.FuncDef).body;
    }
    return [];
  }

  private execGeneratorBody(fn: BirrFunctionValue, callEnv: Environment): AsyncGenerator<BirrV, BirrV, void> {
    const self = this;
    async function* run(): AsyncGenerator<BirrV, BirrV, void> {
      const body = self.functionBody(fn);
      const ret = fn.returningExpr as A.Expr | null;
      try {
        if (ret !== null && ret !== undefined) {
          yield await self.evalExpr(ret, callEnv);
          return null;
        }
        for (const s of body) {
          const yielded = yield* self.execGenStmt(s, callEnv);
          void yielded;
        }
        return null;
      } catch (e) {
        if (e instanceof ReturnSignalValue) return e.value;
        throw e;
      }
    }
    return run();
  }

  /** Generator-form statement executor: yields produced values. */
  private async *execGenStmt(stmt: A.Stmt, env: Environment): AsyncGenerator<BirrV, BirrV, void> {
    switch (stmt.kind) {
      case "YieldStmt": {
        if (stmt.from) {
          const src = await this.evalExpr(stmt.from, env);
          for await (const item of this.asyncIterate(src, stmt.span)) {
            yield item;
          }
          return null;
        }
        const v = stmt.value ? await this.evalExpr(stmt.value, env) : null;
        yield v;
        return null;
      }
      case "VarDecl": { await this.evalVarDecl(stmt, env); return null; }
      case "ConstDecl": { await this.evalStmt(stmt, env); return null; }
      case "AssignStmt": { await this.evalStmt(stmt, env); return null; }
      case "AugAssignStmt": { await this.evalStmt(stmt, env); return null; }
      case "IfStmt": {
        if (truthy(await this.evalExpr(stmt.cond, env))) {
          yield* this.execGenBody(stmt.then, new Environment(env));
        } else {
          let done = false;
          for (const elif of stmt.elifs) {
            if (truthy(await this.evalExpr(elif.cond, env))) {
              yield* this.execGenBody(elif.body, new Environment(env));
              done = true;
              break;
            }
          }
          if (!done && stmt.elseBody) yield* this.execGenBody(stmt.elseBody, new Environment(env));
        }
        return null;
      }
      case "WhileStmt": {
        for (;;) {
          if (!truthy(await this.evalExpr(stmt.cond, env))) break;
          const sig = yield* this.runGenLoop(stmt.body, env, stmt.label);
          if (sig === "break") break;
        }
        return null;
      }
      case "ForInStmt": {
        const iterable = await this.evalExpr(stmt.iter, env);
        let counter = 0n;
        for await (const item of this.asyncIterate(iterable, stmt.span)) {
          const itEnv = new Environment(env);
          if (stmt.indexName !== null) {
            if (item instanceof BirrTuple && item.items.length === 2) {
              itEnv.declare(stmt.indexName, item.items[0] as BirrV);
              itEnv.declare(stmt.varName, item.items[1] as BirrV);
            } else {
              itEnv.declare(stmt.indexName, counter++);
              itEnv.declare(stmt.varName, item);
            }
          } else {
            itEnv.declare(stmt.varName, item);
          }
          const sig = yield* this.runGenLoop(stmt.body, itEnv, stmt.label);
          if (sig === "break") break;
        }
        return null;
      }
      case "ForRangeStmt": {
        const fromG = await this.evalExpr(stmt.from, env);
        const toG = await this.evalExpr(stmt.to, env);
        if (typeof fromG !== "bigint" || typeof toG !== "bigint") {
          throw new TypeError2("for-range bounds must be Int");
        }
        let stepG = 1n;
        if (stmt.step) {
          const sv = await this.evalExpr(stmt.step, env);
          if (typeof sv !== "bigint") throw new TypeError2("for-range step must be Int");
          stepG = sv;
        }
        let i: bigint = fromG;
        const dir = stepG > 0n ? 1n : -1n;
        for (;;) {
          const cont = stmt.inclusive ? (dir > 0n ? i <= toG : i >= toG) : (dir > 0n ? i < toG : i > toG);
          if (!cont) break;
          const itEnv = new Environment(env);
          itEnv.declare(stmt.varName, i);
          const sig = yield* this.runGenLoop(stmt.body, itEnv, stmt.label);
          if (sig === "break") break;
          i += stepG;
        }
        return null;
      }
      case "RepeatTimesStmt": {
        const n = Number(await this.evalExpr(stmt.count, env));
        for (let i = 0; i < n; i++) {
          const sig = yield* this.runGenLoop(stmt.body, new Environment(env), stmt.label);
          if (sig === "break") break;
        }
        return null;
      }
      case "LoopStmt": {
        for (;;) {
          const sig = yield* this.runGenLoop(stmt.body, new Environment(env), stmt.label);
          if (sig === "break") break;
        }
        return null;
      }
      case "MatchStmt": {
        const subject = await this.evalExpr(stmt.subject, env);
        for (const arm of stmt.arms) {
          const armEnv = new Environment(env);
          const saved = new Map<string, BirrV>();
          let matched = false;
          for (const pattern of arm.patterns) {
            if (this.matchPattern(pattern, subject, armEnv, saved)) { matched = true; break; }
          }
          if (!matched) continue;
          for (const [k, v] of saved) armEnv.declare(k, v);
          if (arm.guard && !truthy(await this.evalExpr(arm.guard, armEnv))) continue;
          yield* this.execGenBody(arm.body, armEnv);
          return null;
        }
        if (stmt.elseBody) yield* this.execGenBody(stmt.elseBody, new Environment(env));
        return null;
      }
      case "TryStmt": {
        try {
          try {
            yield* this.execGenBody(stmt.body, env);
          } catch (e) {
            if (e instanceof ReturnSignalValue || e instanceof BreakSignalValue || e instanceof ContinueSignalValue) {
              throw e;
            }
            const errVal = this.toErrorValue(e);
            if (errVal === null) throw e;
            let handled = false;
            for (const c of stmt.catches) {
              if (c.errType === null || this.errorIsA(errVal, c.errType)) {
                if (c.alias) env.declare(c.alias, errVal);
                yield* this.execGenBody(c.body, env);
                handled = true;
                break;
              }
            }
            if (!handled) throw e;
          }
        } finally {
          if (stmt.finallyBody) yield* this.execGenBody(stmt.finallyBody, new Environment(env));
        }
        return null;
      }
      case "ReturnStmt": {
        const v = stmt.value ? await this.evalExpr(stmt.value, env) : null;
        throw new ReturnSignalValue(v);
      }
      case "BreakStmt": throw new BreakSignalValue(stmt.label);
      case "ContinueStmt": throw new ContinueSignalValue(null);
      case "ParallelStmt": { await this.evalParallel(stmt, env); return null; }
      case "UseStmt": { await this.evalUse(stmt, env); return null; }
      case "FuncDef": case "ClassDef": case "EnumDef": case "ObjectDef":
      case "ImportStmt": case "ExtensionDef": case "InterfaceDef": {
        await this.evalStmt(stmt, env);
        return null;
      }
      case "CommandCall": { await this.evalCommandCall(stmt, env); return null; }
      case "SpawnStmt": { await this.evalStmt(stmt, env); return null; }
      case "SwapStmt": case "UnsetStmt": case "RepeatUntilStmt": {
        await this.evalStmt(stmt, env);
        return null;
      }
      case "StartBlock": case "AsyncBlockStmt": case "LabeledBlock": {
        await this.evalStmt(stmt, env);
        return null;
      }
      default:
        await this.evalStmt(stmt, env);
        return null;
    }
  }

  private async *execGenBody(body: A.Stmt[], env: Environment): AsyncGenerator<BirrV, void, void> {
    for (const s of body) {
      yield* this.execGenStmt(s, env);
    }
  }

  /** Generator-form loop runner: returns the loop signal via TReturn. */
  private async *runGenLoop(body: A.Stmt[], env: Environment, label: string | null): AsyncGenerator<BirrV, "normal" | "break", void> {
    const loopEnv = new Environment(env);
    try {
      yield* this.execGenBody(body, loopEnv);
      return "normal";
    } catch (e) {
      if (e instanceof BreakSignalValue) {
        if (e.label === null || e.label === label) return "break";
        throw e;
      }
      if (e instanceof ContinueSignalValue) {
        if (e.label === null || e.label === label) return "normal";
        throw e;
      }
      throw e;
    }
  }

  // ---- iteration abstraction ----
  async *asyncIterate(v: BirrV, span: A.Span): AsyncGenerator<BirrV> {
    if (v instanceof BirrList) { for (const x of [...v.items]) yield x; return; }
    if (v instanceof BirrTuple) { for (const x of v.items) yield x; return; }
    if (v instanceof BirrSet) { for (const x of [...v.entries.values()]) yield x; return; }
    if (v instanceof BirrRange) { for (const x of v.iter()) yield x; return; }
    if (typeof v === "string") { for (const ch of [...v]) yield ch; return; }
    if (v instanceof BirrMap) {
      // snapshot at loop start: mutating a collection during for-each cannot
      // loop forever or skip elements — the loop walks the original shape (spec §5.2)
      for (const { key, value } of [...v.entries.values()]) yield new BirrTuple([key, value]);
      return;
    }
    if (v instanceof GeneratorValue) {
      for await (const x of v.gen) yield x;
      return;
    }
    if (v instanceof BirrObject) {
      const iter = this.findConvention(v, "iterate");
      if (iter) {
        const gen = await this.callFunction(iter, [], v);
        if (gen instanceof GeneratorValue) { for await (const x of gen.gen) yield x; return; }
        if (gen instanceof BirrList) { for (const x of gen.items) yield x; return; }
      }
      throw new TypeError2(`${typeofValue(v)} is not iterable`).withPosition(this.pos(span));
    }
    throw new TypeError2(`${typeofValue(v)} is not iterable`).withPosition(this.pos(span));
  }

  // ---- expressions ----
  async evalExpr(expr: A.Expr, env: Environment): Promise<BirrV> {
    switch (expr.kind) {
      case "IntLit": case "FloatLit": case "BigIntLit": return expr.value;
      case "DecimalLit": return BirrDecimal.parse(expr.value);
      case "BoolLit": return expr.value;
      case "NothingLit": return null;
      case "StringLit": {
        const text = expr.parts.map(p => (p.kind === "text" ? p.text : "")).join("");
        return text;
      }
      case "InterpString": return await this.evalInterpString(expr.parts, env);
      case "ListLit": {
        const items: BirrV[] = [];
        for (const it of expr.items) items.push(await this.evalExpr(it, env));
        return new BirrList(items);
      }
      case "TupleLit": {
        const items: BirrV[] = [];
        for (const it of expr.items) items.push(await this.evalExpr(it, env));
        return new BirrTuple(items);
      }
      case "MapLit": {
        const map = new BirrMap();
        for (const e of expr.entries) {
          const k = typeof e.key === "string" ? e.key : await this.evalExpr(e.key as A.Expr, env);
          const v = await this.evalExpr(e.value, env);
          map.entries.set(mapKeyOf(k), { key: k, value: v });
        }
        return map;
      }
      case "SetLit": case "SetOfExpr": {
        const set = new BirrSet();
        for (const it of expr.items) {
          const v = await this.evalExpr(it, env);
          set.entries.set(mapKeyOf(v), v);
        }
        return set;
      }
      case "Comprehension": return await this.evalComprehension(expr, env);
      case "MapComprehension": return await this.evalMapComprehension(expr, env);
      case "RangeExpr": {
        const from = await this.evalExpr(expr.from, env);
        const to = expr.to ? await this.evalExpr(expr.to, env) : null;
        if (typeof from !== "bigint" || (to !== null && typeof to !== "bigint")) {
          throw new TypeError2("range bounds must be Int").withPosition(this.pos(expr.span));
        }
        let step = 1n;
        if (expr.step) {
          const s = await this.evalExpr(expr.step, env);
          if (typeof s !== "bigint") throw new TypeError2("range step must be Int").withPosition(this.pos(expr.span));
          if (s === 0n) throw new ValueError("range step cannot be zero").withPosition(this.pos(expr.span));
          step = s;
        }
        return new BirrRange(from, to, expr.inclusive, step);
      }
      case "IdentExpr": {
        const v = env.tryGet(expr.name);
        if (v === undefined) throw new NameError(`'${expr.name}' is not defined`).withPosition(this.pos(expr.span));
        return v;
      }
      case "ThisExpr": {
        const v = env.tryGet("this");
        if (v === undefined) throw new NameError("'this' outside of class context").withPosition(this.pos(expr.span));
        return v;
      }
      case "SuperExpr": return await this.evalSuperMember(expr, env);
      case "MemberExpr": return await this.evalMember(expr, env);
      case "SafeMemberExpr": {
        const obj = await this.evalExpr(expr.obj, env);
        if (obj === null) return null;
        return await this.getMember(obj, expr.member, env, expr.span);
      }
      case "IndexExpr": return await this.evalIndex(expr, env);
      case "SafeIndexExpr": {
        const obj = await this.evalExpr(expr.obj, env);
        if (obj === null) return null;
        const idx = await this.evalExpr(expr.index, env);
        return await this.safeIndex(obj, idx, env, expr.span);
      }
      case "SliceExpr": {
        const obj = await this.evalExpr(expr.obj, env);
        const fromV = expr.from ? await this.evalExpr(expr.from, env) : null;
        const toV = expr.to ? await this.evalExpr(expr.to, env) : null;
        const stepV = expr.step ? await this.evalExpr(expr.step, env) : null;
        return this.evalSlice(obj, fromV, toV, expr.inclusive, stepV, expr.span);
      }
      case "CallExpr": return await this.evalCall(expr, env);
      case "BinExpr": return await this.evalBinExpr(expr, env);
      case "LogicalExpr": {
        const l = await this.evalExpr(expr.left, env);
        if (expr.op === "and") {
          if (!truthy(l)) return l;
          return await this.evalExpr(expr.right, env);
        }
        if (truthy(l)) return l;
        return await this.evalExpr(expr.right, env);
      }
      case "UnaryExpr": {
        const v = await this.evalExpr(expr.operand, env);
        if (typeof v !== "bigint" && typeof v !== "number" && !(v instanceof BirrDecimal)) {
          throw new TypeError2(`unary minus expects a numeric value, got ${typeofValue(v)}`).withPosition(this.pos(expr.span));
        }
        return numSub(0 as BirrV, v);
      }
      case "NotExpr": {
        const v = await this.evalExpr(expr.operand, env);
        return !truthy(v);
      }
      case "NullCoalesce": {
        const l = await this.evalExpr(expr.left, env);
        if (l !== null) return l;
        return await this.evalExpr(expr.right, env);
      }
      case "NullAssert": {
        const v = await this.evalExpr(expr.operand, env);
        if (v === null) throw new NullError("null assertion failed ('!' on nothing)").withPosition(this.pos(expr.span));
        return v;
      }
      case "TypeTest": {
        const v = await this.evalExpr(expr.operand, env);
        return this.valueIsA(v, expr.typeName, env);
      }
      case "TypeTestNegated": {
        const v = await this.evalExpr(expr.operand, env);
        if (expr.typeName === null) return v !== null;
        return !this.valueIsA(v, expr.typeName, env);
      }
      case "AsCast": {
        const v = await this.evalExpr(expr.operand, env);
        return this.castValue(v, expr.typeName, env, expr.span);
      }
      case "InExpr": {
        const item = await this.evalExpr(expr.item, env);
        const container = await this.evalExpr(expr.container, env);
        return await this.containsValue(container, item, env, expr.span);
      }
      case "ContainsExpr": {
        const container = await this.evalExpr(expr.container, env);
        const item = await this.evalExpr(expr.item, env);
        return await this.containsValue(container, item, env, expr.span);
      }
      case "IfExpr": {
        const branchEnv = new Environment(env);
        if (truthy(await this.evalExpr(expr.cond, branchEnv))) {
          return (await this.evalBody(expr.thenStmts, branchEnv)) ?? null;
        }
        for (const elif of expr.elifs) {
          if (truthy(await this.evalExpr(elif.cond, branchEnv))) {
            return (await this.evalBody(elif.body, branchEnv)) ?? null;
          }
        }
        if (expr.elseStmts) return (await this.evalBody(expr.elseStmts, branchEnv)) ?? null;
        return null;
      }
      case "MatchExpr": {
        return (await this.evalMatch(expr.match, env, null)) ?? null;
      }
      case "TryExpr": {
        return (await this.evalTry(expr.try, env)) ?? null;
      }
      case "AsyncExpr": {
        const p = (async () => {
          let last: BirrV | null = null;
          for (const s of expr.body) last = await this.evalStmt(s, new Environment(env));
          return last;
        })();
        return new TaskValue(p);
      }
      case "FuncExpr": {
        return new BirrFunctionValue(
          expr.def.name, expr.def.params as unknown as BirrParam[], expr.def,
          expr.def.returningExpr, env, expr.def.isAsync, expr.def.isGenerator,
        );
      }
      case "ArrowFunc": {
        const def: A.FuncDef = {
          kind: "FuncDef", name: null,
          params: expr.params, body: [], returningExpr: expr.body,
          isAsync: false, isGenerator: false, span: expr.span,
        };
        return new BirrFunctionValue(null, expr.params as unknown as BirrParam[], def, expr.body, env, false, false);
      }
      case "NewExpr": return await this.evalNew(expr, env);
      case "BlockExpr": {
        // multi-statement block used as an expression (lambda bodies, do-blocks)
        const blockEnv = new Environment(env);
        let last: BirrV | null = null;
        for (const s of expr.body) last = await this.evalStmt(s, blockEnv);
        return last;
      }
      case "WaitForExpr": return await this.evalWaitFor(expr, env);
      case "GroupExpr": return await this.evalExpr(expr.expr, env);
      default:
        throw new TypeError2(`unknown expression kind '${(expr as A.Expr).kind}'`);
    }
  }

  private async evalInterpString(parts: StringPart[], env: Environment): Promise<string> {
    let out = "";
    for (const p of parts) {
      if (p.kind === "text") {
        out += p.text;
      } else {
        try {
          // parse the interpolation source (tokens are not pre-lexed for parts)
          const { tokenize } = await import("./lexer.js");
          const { Parser } = await import("./parser.js");
          const toks = tokenize(p.source);
          const ast = new Parser(toks).parseProgram();
          let v: BirrV = null;
          for (const s of ast) {
            if (s.kind === "ExprStmt") v = await this.evalExpr(s.expr, env);
            else v = await this.evalStmt(s, env);
          }
          out += v === null ? "nothing" : toDisplayString(v);
        } catch (e) {
          // errors inside `{...}` interpolation come from a sub-parse whose
          // coordinates are relative to the fragment — re-point them at the
          // interpolation's real position in the source (spec §11)
          if (e instanceof BirrError && p.line) {
            e.line = p.line;
            e.column = p.column ?? 1;
            if (this.filePath) e.filePath = this.filePath;
          }
          throw e;
        }
      }
    }
    return out;
  }

  private async evalComprehension(expr: A.Comprehension, env: Environment): Promise<BirrV> {
    const out: BirrV[] = [];
    const compEnv = new Environment(env);
    await this.runCompClauses(expr.clauses, 0, compEnv, async (e: Environment) => {
      out.push(await this.evalExpr(expr.expr, e));
    });
    return new BirrList(out);
  }

  private async evalMapComprehension(expr: A.MapComprehension, env: Environment): Promise<BirrV> {
    const map = new BirrMap();
    const compEnv = new Environment(env);
    await this.runCompClauses(expr.clauses, 0, compEnv, async (e: Environment) => {
      const k = await this.evalExpr(expr.keyExpr, e);
      const v = await this.evalExpr(expr.valueExpr, e);
      map.entries.set(mapKeyOf(k), { key: k, value: v });
    });
    return map;
  }

  private async runCompClauses(clauses: A.CompClause[], i: number, env: Environment, emit: (e: Environment) => Promise<void>): Promise<void> {
    if (i >= clauses.length) {
      await emit(env);
      return;
    }
    const clause = clauses[i];
    if (clause.kind === "if") {
      if (truthy(await this.evalExpr(clause.cond, env))) {
        await this.runCompClauses(clauses, i + 1, env, emit);
      }
      return;
    }
    const iterVal = await this.evalExpr(clause.iter, env);
    let counter = 0n;
    for await (const item of this.asyncIterate(iterVal, { line: 0, column: 0 })) {
      const itEnv = new Environment(env);
      if (clause.indexName !== null) {
        if (item instanceof BirrTuple && item.items.length === 2) {
          itEnv.declare(clause.indexName, item.items[0] as BirrV);
          itEnv.declare(clause.varName, item.items[1] as BirrV);
        } else {
          itEnv.declare(clause.indexName, counter++);
          itEnv.declare(clause.varName, item);
        }
      } else {
        itEnv.declare(clause.varName, item);
      }
      await this.runCompClauses(clauses, i + 1, itEnv, emit);
    }
  }

  // ---- operators ----
  private async evalBinExpr(expr: A.BinExpr, env: Environment): Promise<BirrV> {
    const left = await this.evalExpr(expr.left, env);
    const right = await this.evalExpr(expr.right, env);
    try {
      return await this.applyBinOp(expr, left, right);
    } catch (e) {
      // common pitfall: `print -1` parses as (print) - 1 because print is a plain
      // builtin function (spec §2.2) — guide the programmer instead of a cryptic error
      if (e instanceof TypeError2 && (left instanceof BirrFunctionValue) && ["+", "-", "*", "/", "//", "%", "**"].includes(expr.op)) {
        throw new TypeError2(
          `cannot use the function '${(expr.left as { name?: string }).name ?? "value"}' in arithmetic (operator '${expr.op}')`,
        ).withHint("functions are called with parentheses — for example: print(-1)").withPosition(this.pos(expr.span));
      }
      throw e;
    }
  }

  private async applyBinOp(expr: A.BinExpr, left: BirrV, right: BirrV): Promise<BirrV> {
    switch (expr.op) {
      case "+": {
        if (left instanceof BirrObject) {
          const m = this.findConvention(left, "plus");
          if (m) return await this.callFunction(m, [right], left);
        }
        if (typeof left === "string" || typeof right === "string") {
          return toDisplayString(left) + toDisplayString(right);
        }
        if (left instanceof BirrList && right instanceof BirrList) return new BirrList([...left.items, ...right.items]);
        if (left instanceof BirrMap && right instanceof BirrMap) {
          const m = new BirrMap();
          for (const [k, e] of left.entries) m.entries.set(k, e);
          for (const [k, e] of right.entries) m.entries.set(k, e);
          return m;
        }
        if (left instanceof BirrSet && right instanceof BirrSet) {
          const s = new BirrSet();
          for (const [k, v] of left.entries) s.entries.set(k, v);
          for (const [k, v] of right.entries) s.entries.set(k, v);
          return s;
        }
        return numAdd(left, right);
      }
      case "-": {
        if (left instanceof BirrObject) {
          const m = this.findConvention(left, "minus");
          if (m) return await this.callFunction(m, [right], left);
        }
        if (left instanceof BirrSet && right instanceof BirrSet) {
          const s = new BirrSet();
          for (const [k, v] of left.entries) if (!right.entries.has(k)) s.entries.set(k, v);
          return s;
        }
        return numSub(left, right);
      }
      case "*": {
        if (left instanceof BirrObject) {
          const m = this.findConvention(left, "times");
          if (m) return await this.callFunction(m, [right], left);
        }
        if (typeof left === "string" && typeof right === "bigint") {
          // repeat semantics (spec §3.3): count <= 0 yields the empty string;
          // oversized repeats are refused instead of exhausting memory
          const n = Number(right);
          if (n <= 0) return "";
          if (n * left.length > MAX_MATERIALIZED) {
            throw new ValueError(`string repeat of ${n} copies exceeds the safe cap of ${MAX_MATERIALIZED} characters`).withPosition(this.pos(expr.span));
          }
          return left.repeat(n);
        }
        if (left instanceof BirrList && typeof right === "bigint") {
          const n = Number(right);
          if (n <= 0) return new BirrList([]);
          if (n * left.items.length > MAX_MATERIALIZED) {
            throw new ValueError(`list repeat of ${n} copies exceeds the safe cap of ${MAX_MATERIALIZED} elements`).withPosition(this.pos(expr.span));
          }
          const out: BirrV[] = [];
          for (let i = 0; i < n; i++) out.push(...left.items);
          return new BirrList(out);
        }
        return numMul(left, right);
      }
      case "/": {
        if (left instanceof BirrObject) {
          const m = this.findConvention(left, "dividedBy");
          if (m) return await this.callFunction(m, [right], left);
        }
        return numDiv(left, right);
      }
      case "//": return numFloorDiv(left, right);
      case "%": return numMod(left, right);
      case "**": return numPow(left, right);
      case "==": {
        if (left instanceof BirrObject) {
          const eq = this.findConvention(left, "equals");
          if (eq) return truthy(await this.callFunction(eq, [right], left));
        }
        return equals(left, right);
      }
      case "!=": {
        if (left instanceof BirrObject) {
          const eq = this.findConvention(left, "equals");
          if (eq) return !truthy(await this.callFunction(eq, [right], left));
        }
        return !equals(left, right);
      }
      case "<": case ">": case "<=": case ">=": {
        let c: number;
        if (left instanceof BirrObject) {
          const cmp = this.findConvention(left, "compare");
          if (cmp) {
            const r = await this.callFunction(cmp, [right], left);
            c = typeof r === "bigint" ? Number(r) : (typeof r === "number" ? r : (truthy(r) ? -1 : 1));
          } else c = compareValues(left, right);
        } else {
          c = compareValues(left, right);
        }
        switch (expr.op) {
          case "<": return c < 0;
          case ">": return c > 0;
          case "<=": return c <= 0;
          default: return c >= 0;
        }
      }
      default:
        throw new TypeError2(`unknown operator '${expr.op}'`);
    }
  }

  // ---- members / methods ----
  private async evalMember(expr: A.MemberExpr, env: Environment): Promise<BirrV> {
    const obj = await this.evalExpr(expr.obj, env);
    return await this.getMember(obj, expr.member, env, expr.span);
  }

  async getMember(obj: BirrV, name: string, env: Environment, span: A.Span): Promise<BirrV> {
    if (obj instanceof BirrObject) {
      // method?
      const m = this.findMethod(obj, name);
      if (m) return m;
      // computed property (getter)
      const prop = this.findProperty(obj.classRef, name);
      if (prop && prop.getter) {
        const getterEnv = new Environment(env);
        getterEnv.declare("this", obj);
        if (prop.byLazy) {
          if (obj.lazyCache.has(name)) return obj.lazyCache.get(name)!;
          let v: BirrV = null;
          for (const s of prop.getter) {
            if (s.kind === "ReturnStmt" && s.value) v = await this.evalExpr(s.value, getterEnv);
          }
          obj.lazyCache.set(name, v);
          return v;
        }
        let v: BirrV = null;
        for (const s of prop.getter) {
          if (s.kind === "ReturnStmt" && s.value) v = await this.evalExpr(s.value, getterEnv);
        }
        return v;
      }
      if (obj.fields.has(name)) return obj.fields.get(name)!;
      // extension property
      const ext = this.extensions.get(typeofValue(obj))?.get(name);
      if (ext && ext.isProperty) {
        const fn = new BirrFunctionValue(name, ext.def.params as unknown as BirrParam[], ext.def, ext.def.returningExpr, ext.closure, false, false);
        return await this.callFunction(fn, [], obj);
      }
      // map-like fallbacks on object
      if (name === "keys") return new BirrList([...obj.fields.keys()]);
      throw new AttributeError(`${typeofValue(obj)} has no member '${name}'`).withPosition(this.pos(span));
    }
    if (obj instanceof BirrErrorValue) {
      if (name === "message") return obj.message;
      if (name === "type" || name === "name") return obj.className;
      if (name === "cause") return obj.cause instanceof BirrErrorValue ? obj.cause : null;
      if (obj.fields.has(name)) return obj.fields.get(name)!;
      throw new AttributeError(`error '${obj.className}' has no member '${name}'`).withPosition(this.pos(span));
    }
    if (obj instanceof BirrModule) {
      const v = obj.exports.get(name);
      if (v !== undefined) return v;
      throw new AttributeError(`module '${obj.name}' has no member '${name}'`).withPosition(this.pos(span));
    }
    if (obj instanceof BirrEnumValue) {
      if (obj.fields.has(name)) return obj.fields.get(name)!;
      if (name === "name") return obj.memberName;
      throw new AttributeError(`enum '${obj.enumName}' has no member '${name}'`).withPosition(this.pos(span));
    }
    if (obj instanceof BirrMap) {
      const e = obj.entries.get(mapKeyOf(name));
      if (e) return e.value;
      // dot access on a map is attribute-style: missing keys yield nothing (bracket access raises KeyError)
      return null;
    }
    // extension property on native types
    const ext = this.extensions.get(typeofValue(obj))?.get(name);
    if (ext && ext.isProperty) {
      const fn = new BirrFunctionValue(name, ext.def.params as unknown as BirrParam[], ext.def, ext.def.returningExpr, ext.closure, false, false);
      return await this.callFunction(fn, [], obj);
    }
    if (obj instanceof BirrClass) {
      // class-level: name
      if (name === "name") return obj.name;
      throw new AttributeError(`class '${obj.name}' has no static member '${name}'`).withPosition(this.pos(span));
    }
    // native method without call? return bound native marker via call wrapper
    const registry = this.nativeMethods.get(typeofValue(obj));
    if (registry && registry.has(name)) {
      return new BirrFunctionValue(name, [], null, null, null, false, false,
        async (args: BirrV[]) => await registry.get(name)!(obj, args));
    }
    throw new AttributeError(`${typeofValue(obj)} has no member '${name}'`).withPosition(this.pos(span));
  }

  private findMethod(obj: BirrObject, name: string): BirrFunctionValue | null {
    let c = obj.classRef;
    while (c) {
      const m = c.methods.get(name);
      if (m) return m;
      c = c.superClass;
    }
    return null;
  }

  private findProperty(cls: BirrClass | null, name: string): A.PropertyDef | null {
    let c = cls;
    while (c) {
      const p = (c.properties as unknown as A.PropertyDef[]).find(pp => pp.name === name);
      if (p) return p;
      c = c.superClass;
    }
    return null;
  }

  private findConvention(obj: BirrObject, convention: string): BirrFunctionValue | null {
    return this.findMethod(obj, convention);
  }

  private async evalSuperMember(expr: A.SuperExpr, env: Environment): Promise<BirrV> {
    const thisVal = env.tryGet("this");
    if (!(thisVal instanceof BirrObject) || !thisVal.classRef) {
      throw new NameError("'super' outside of class context").withPosition(this.pos(expr.span));
    }
    const parent = thisVal.classRef.superClass;
    if (!parent) throw new NameError("'super' used in class without parent").withPosition(this.pos(expr.span));
    if (expr.member === "constructor") {
      throw new TypeError2("use 'call super with ...' inside constructor").withPosition(this.pos(expr.span));
    }
    let c: BirrClass | null = parent;
    while (c) {
      const m = c.methods.get(expr.member);
      if (m) return m;
      c = c.superClass;
    }
    throw new AttributeError(`superclass has no method '${expr.member}'`).withPosition(this.pos(expr.span));
  }

  // ---- index / slice ----
  private async evalIndex(expr: A.IndexExpr, env: Environment): Promise<BirrV> {
    const obj = await this.evalExpr(expr.obj, env);
    const idx = await this.evalExpr(expr.index, env);
    return await this.doIndex(obj, idx, env, expr.span, false);
  }

  private async safeIndex(obj: BirrV, idx: BirrV, env: Environment, span: A.Span): Promise<BirrV> {
    return await this.doIndex(obj, idx, env, span, true);
  }

  private async doIndex(obj: BirrV, idx: BirrV, env: Environment, span: A.Span, safe: boolean): Promise<BirrV> {
    try {
      if (obj instanceof BirrList) {
        const i = this.intIndex(idx, obj.items.length, span);
        return obj.items[i];
      }
      if (obj instanceof BirrTuple) {
        const i = this.intIndex(idx, obj.items.length, span);
        return obj.items[i];
      }
      if (obj instanceof BirrMap) {
        const k = mapKeyOf(idx);
        const e = obj.entries.get(k);
        if (!e) {
          const err = new KeyError(`key ${toRepr(idx)} not found in map with ${obj.entries.size} entr${obj.entries.size === 1 ? "y" : "ies"}`);
          // "did you mean" only makes sense for text keys
          if (typeof idx === "string") {
            const suggestion = nearestWord(idx, [...obj.entries.values()].map(en => en.key).filter((k2): k2 is string => typeof k2 === "string"));
            if (suggestion) err.withHint(`did you mean '${suggestion}'?`);
          }
          throw err.withPosition(this.pos(span));
        }
        return e.value;
      }
      if (typeof obj === "string") {
        const chars = [...obj];
        const i = this.intIndex(idx, chars.length, span);
        return chars[i];
      }
      if (obj instanceof BirrRange) {
        const i = typeof idx === "bigint" ? Number(idx) : NaN;
        if (!Number.isInteger(i)) {
          throw new TypeError2(`range index must be an Int, got ${typeofValue(idx)}`).withPosition(this.pos(span));
        }
        let n = i;
        if (n < 0) {
          const l = Number(obj.length);
          if (Math.abs(i) <= l) n += l;
        }
        if (n < 0) throw new IndexError(`range index ${i} out of range`).withPosition(this.pos(span));
        let c = 0;
        for (const x of obj.iter()) {
          if (c === n) return x;
          c++;
          if (c > n) break;
        }
        throw new IndexError(`range index ${i} out of range for length ${obj.length}`).withPosition(this.pos(span));
      }
      if (obj instanceof BirrObject) {
        const get = this.findConvention(obj, "get");
        if (get) return await this.callFunction(get, [idx], obj);
        if (obj.fields.has(toDisplayString(idx))) return obj.fields.get(toDisplayString(idx))!;
        throw new KeyError(`index ${toRepr(idx)} not found`).withPosition(this.pos(span));
      }
      throw new TypeError2(`${typeofValue(obj)} is not indexable`).withPosition(this.pos(span));
    } catch (e) {
      if (safe && (e instanceof IndexError || e instanceof KeyError)) return null;
      throw e;
    }
  }

  private evalSlice(obj: BirrV, fromV: BirrV | null, toV: BirrV | null, inclusive: boolean, stepV: BirrV | null, span: A.Span): BirrV {
    const step = stepV === null ? 1 : Number(stepV);
    if (stepV !== null && typeof stepV !== "bigint" && !Number.isInteger(step)) {
      throw new TypeError2(`slice step must be an Int, got ${typeofValue(stepV)}`).withPosition(this.pos(span));
    }
    if (step === 0) throw new ValueError("slice step cannot be zero").withPosition(this.pos(span));
    const intBound = (v: BirrV | null, what: string): number | null => {
      if (v === null) return null;
      if (typeof v !== "bigint") {
        throw new TypeError2(`${what} must be an Int, got ${typeofValue(v)}`).withPosition(this.pos(span));
      }
      return Number(v);
    };
    const fromRaw = intBound(fromV, "slice start");
    const toRaw = intBound(toV, "slice end");
    const lenOf = (v: BirrV): number => {
      if (v instanceof BirrList || v instanceof BirrTuple) return v.items.length;
      if (typeof v === "string") return [...v].length;
      return 0;
    };
    const len = lenOf(obj);
    // start: default 0 for forward slices, last element for reverse slices (Python rule)
    let a = fromRaw === null ? (step > 0 ? 0 : len - 1) : fromRaw;
    if (a < 0) a += len;
    if (a > len) a = len;
    if (a < 0) a = 0;
    // end window: default past-the-end forward, before-the-start reverse
    let b: number;
    if (toRaw === null) {
      b = step > 0 ? len : -1;
    } else {
      let t = toRaw;
      if (t < 0) t += len;
      if (t < 0) t = step > 0 ? 0 : -1;
      if (t > len) t = len;
      // `to` is inclusive by default: widen the window in the walking direction
      b = inclusive ? (step > 0 ? t + 1 : t - 1) : t;
    }
    const collect = (n: number, at: (i: number) => BirrV): BirrV[] => {
      const out: BirrV[] = [];
      if (step > 0) {
        for (let i = Math.min(a, n); i < b && i < n; i += step) out.push(at(i));
      } else {
        for (let i = Math.min(a, n - 1); i > b && i >= 0; i += step) out.push(at(i));
      }
      return out;
    };
    if (obj instanceof BirrList) {
      return new BirrList(collect(obj.items.length, i => obj.items[i]!));
    }
    if (typeof obj === "string") {
      const chars = [...obj];
      return collect(chars.length, i => chars[i]!).join("");
    }
    if (obj instanceof BirrTuple) {
      return new BirrTuple(collect(obj.items.length, i => obj.items[i]!));
    }
    throw new TypeError2(`${typeofValue(obj)} is not sliceable`).withPosition(this.pos(span));
  }

  // ---- calls ----
  private async evalCall(expr: A.CallExpr, env: Environment): Promise<BirrV> {
    const callee = expr.callee;
    if (callee.kind === "SuperExpr" && expr.callSuper) {
      // `call super with args` inside a constructor: run parent constructor chain
      const thisVal = env.tryGet("this");
      if (!(thisVal instanceof BirrObject) || !thisVal.classRef) {
        throw new NameError("'call super' outside of a constructor").withPosition(this.pos(expr.span));
      }
      const parentCls = thisVal.classRef.superClass;
      if (!parentCls) {
        throw new NameError("class has no parent to call super on").withPosition(this.pos(expr.span));
      }
      const args = await this.evalArgs(expr.args, env);
      await this.runParentConstructors(parentCls, thisVal, args, env);
      return null;
    }
    if (callee.kind === "IdentExpr") {
      const v = env.tryGet(callee.name);
      if (v === undefined) throw new NameError(`'${callee.name}' is not defined`).withPosition(this.pos(expr.span));
      if (v instanceof BirrClass) {
        const clsParams = (v.dataParams ?? ((v.constructorFn as A.FuncDef | null)?.params ?? [])) as unknown as A.Param[];
        const args = await this.mapClassArgs(clsParams, expr.args, env, expr.span);
        return await this.instantiate(v, args, expr.span, env);
      }
      if (v instanceof BirrFunctionValue) {
        const args = await this.bindArgs(v, expr.args, env, expr.span);
        return await this.callFunction(v, args, null);
      }
      if (v instanceof TaskValue) {
        throw new TypeError2(`'${callee.name}' is a Task; use 'wait for ${callee.name}'`).withPosition(this.pos(expr.span));
      }
      throw new TypeError2(`'${callee.name}' is not callable`).withPosition(this.pos(expr.span));
    }
    if (callee.kind === "MemberExpr" || callee.kind === "SafeMemberExpr") {
      const obj = await this.evalExpr(callee.obj, env);
      if (obj === null && callee.kind === "SafeMemberExpr") return null;
      const name = callee.member;
      // class instantiation via member? no — methods and properties
      if (obj instanceof BirrObject) {
        const m = this.findMethod(obj, name);
        if (m) {
          const args = await this.bindArgs(m, expr.args, env, expr.span);
          return await this.callFunction(m, args, obj);
        }
        // field holding a function
        const fv = obj.fields.get(name);
        if (fv instanceof BirrFunctionValue) {
          const args = await this.bindArgs(fv, expr.args, env, expr.span);
          return await this.callFunction(fv, args, obj);
        }
        // extension method
        const ext = this.extensions.get(typeofValue(obj))?.get(name);
        if (ext && !ext.isProperty) {
          const fn = new BirrFunctionValue(name, ext.def.params as unknown as BirrParam[], ext.def, ext.def.returningExpr, ext.closure, false, false);
          const args = await this.bindArgs(fn, expr.args, env, expr.span);
          return await this.callFunction(fn, args, obj);
        }
        // operator conventions are not callable directly by name in v1
        throw new AttributeError(`'${typeofValue(obj)}' has no method '${name}'`).withPosition(this.pos(expr.span));
      }
      // native method registry
      const registry = this.nativeMethods.get(typeofValue(obj));
      if (registry && registry.has(name)) {
        const rawArgs: BirrV[] = [];
        for (const a of expr.args) rawArgs.push(await this.evalExpr(a.value, env));
        const result = await registry.get(name)!(obj, rawArgs);
        return result;
      }
      // extension methods on native values
      const ext = this.extensions.get(typeofValue(obj))?.get(name);
      if (ext && !ext.isProperty) {
        const fn = new BirrFunctionValue(name, ext.def.params as unknown as BirrParam[], ext.def, ext.def.returningExpr, ext.closure, false, false);
        const args = await this.bindArgs(fn, expr.args, env, expr.span);
        return await this.callFunction(fn, args, obj);
      }
      if (obj instanceof BirrModule) {
        const fn = obj.exports.get(name);
        if (fn instanceof BirrFunctionValue) {
          const args = await this.bindArgs(fn, expr.args, env, expr.span);
          return await this.callFunction(fn, args, null);
        }
        throw new AttributeError(`module '${obj.name}' has no function '${name}'`).withPosition(this.pos(expr.span));
      }
      // function-valued member on other native containers
      const memberVal = await this.getMember(obj, name, env, expr.span);
      if (memberVal instanceof BirrFunctionValue) {
        const args = await this.bindArgs(memberVal, expr.args, env, expr.span);
        return await this.callFunction(memberVal, args, obj);
      }
      throw new TypeError2(`${typeofValue(obj)}.${name} is not callable`).withPosition(this.pos(expr.span));
    }
    if (callee.kind === "SuperExpr") {
      const m = await this.evalSuperMember(callee, env);
      if (m instanceof BirrFunctionValue) {
        const args = await this.bindArgs(m, expr.args, env, expr.span);
        const thisVal = env.tryGet("this");
        return await this.callFunction(m, args, thisVal ?? null);
      }
      throw new TypeError2("super member is not callable").withPosition(this.pos(expr.span));
    }
    const fnVal = await this.evalExpr(callee, env);
    if (fnVal instanceof BirrFunctionValue) {
      const args = await this.bindArgs(fnVal, expr.args, env, expr.span);
      return await this.callFunction(fnVal, args, null);
    }
    if (fnVal instanceof BirrClass) {
      const args = await this.evalArgs(expr.args, env);
      return await this.instantiate(fnVal, args, expr.span, env);
    }
    throw new TypeError2(`value of type ${typeofValue(fnVal)} is not callable`).withPosition(this.pos(expr.span));
  }

  builtinClasses = new Map<string, (args: BirrV[], typeArg: A.TypeNode | null, env: Environment) => Promise<BirrV>>();

  /** Map constructor call args (positional or named) onto the parameter list. */
  private async mapClassArgs(params: A.Param[], argNodes: A.Arg[], env: Environment, span: A.Span): Promise<BirrV[]> {
    const positional: BirrV[] = [];
    const named = new Map<string, BirrV>();
    for (const a of argNodes) {
      const v = await this.evalExpr(a.value, env);
      if (a.name) named.set(a.name, v);
      else positional.push(v);
    }
    const out: BirrV[] = [];
    let posIdx = 0;
    for (const p of params) {
      if (p.rest) continue;
      if (named.has(p.name)) {
        out.push(named.get(p.name)!);
        named.delete(p.name);
      } else if (posIdx < positional.length) {
        out.push(positional[posIdx++]);
      } else if (p.def) {
        out.push(await this.evalExpr(p.def, env));
      } else {
        out.push(null);
      }
    }
    if (posIdx < positional.length) {
      throw new TypeError2(`too many arguments for constructor: expected at most ${params.length}`).withPosition(this.pos(span));
    }
    if (named.size > 0) {
      throw new TypeError2(`unknown argument(s) '${[...named.keys()].join("', '")}' for constructor`).withPosition(this.pos(span));
    }
    return out;
  }

  private async evalNew(expr: A.NewExpr, env: Environment): Promise<BirrV> {
    // builtin classes first (Channel, errors, Random...)
    const cls = this.findClass(expr.className, env);
    if (cls) {
      if (this.userErrorClasses.has(cls.name)) {
        // error classes accept a message (plus extra fields) without a declared constructor
        const args = await this.evalArgs(expr.args, env);
        return await this.instantiate(cls, args, expr.span, env);
      }
      let clsParams = (cls.dataParams ?? ((cls.constructorFn as A.FuncDef | null)?.params ?? [])) as unknown as A.Param[];
      if (clsParams.length === 0 && !cls.isData) {
        // no local constructor: delegate args to the nearest ancestor constructor
        let c = cls.superClass;
        while (c) {
          const p = (c.constructorFn as A.FuncDef | null)?.params;
          if (p && p.length > 0) { clsParams = p as unknown as A.Param[]; break; }
          c = c.superClass;
        }
      }
      const args = await this.mapClassArgs(clsParams, expr.args, env, expr.span);
      return await this.instantiate(cls, args, expr.span, env);
    }
    const args = await this.evalArgs(expr.args, env);
    const builtin = this.builtinClasses.get(expr.className);
    if (builtin) return await builtin(args, expr.typeArg, env);
    throw new NameError(`unknown class '${expr.className}'`).withPosition(this.pos(expr.span));
  }

  private async evalWaitFor(expr: A.WaitForExpr, env: Environment): Promise<BirrV> {
    const what = await this.evalExpr(expr.what, env);
    if (expr.combinator === "single") {
      return await this.awaitTaskValue(what, expr.span);
    }
    if (!(what instanceof BirrList)) {
      throw new TypeError2(`wait for ${expr.combinator} expects a list of tasks`).withPosition(this.pos(expr.span));
    }
    const tasks = what.items.map(t => {
      if (t instanceof TaskValue) return t;
      throw new TypeError2(`wait for ${expr.combinator} expects tasks, got ${typeofValue(t)}`);
    });
    if (expr.combinator === "all") {
      const results = await Promise.all(tasks.map(t => t.promise));
      return new BirrList(results);
    }
    if (expr.combinator === "any") {
      return await Promise.any(tasks.map(t => t.promise));
    }
    return await Promise.race(tasks.map(t => t.promise));
  }

  private async awaitTaskValue(v: BirrV, span: A.Span): Promise<BirrV> {
    if (v instanceof TaskValue) {
      try {
        return await v.promise;
      } catch (e) {
        if (e instanceof BirrError) throw e;
        throw e;
      }
    }
    if (v instanceof BirrList) {
      // wait for [t1, t2] — implicit all
      const results = await Promise.all(v.items.map(t => {
        if (t instanceof TaskValue) return t.promise;
        return Promise.resolve(t);
      }));
      return new BirrList(results);
    }
    void span;
    return v;
  }

  // ---- contains ----
  private async containsValue(container: BirrV, item: BirrV, env: Environment, span: A.Span): Promise<BirrV> {
    if (container instanceof BirrObject) {
      const c = this.findConvention(container, "contains");
      if (c) return truthy(await this.callFunction(c, [item], container));
    }
    if (typeof container === "string") {
      if (typeof item !== "string") return false;
      return container.includes(item);
    }
    if (container instanceof BirrMap) return container.entries.has(mapKeyOf(item));
    if (container instanceof BirrSet) return container.entries.has(mapKeyOf(item));
    if (container instanceof BirrList || container instanceof BirrTuple) {
      return container.items.some(x => equals(x, item));
    }
    if (container instanceof BirrRange) {
      if (typeof item !== "bigint") return false;
      if (container.to === null) return false;
      if (container.step === 0n) return false;
      // mirror the iterator's natural-language auto-downward rule: `10 to 1` counts down
      let step = container.step;
      if (step > 0n && container.to < container.from) step = -step;
      const dir = step > 0n ? 1n : -1n;
      const beforeEnd = dir > 0n ? (container.inclusive ? item > container.to : item >= container.to)
        : (container.inclusive ? item < container.to : item <= container.to);
      if (beforeEnd) return false;
      if (dir > 0n ? item < container.from : item > container.from) return false;
      return ((item - container.from) % (step > 0n ? step : -step)) === 0n;
    }
    if (container instanceof BirrObject) {
      throw new TypeError2(`${typeofValue(container)} does not support 'contains'`).withPosition(this.pos(span));
    }
    void env;
    return false;
  }

  // ---- cast / type enforcement ----
  private castValue(v: BirrV, typeName: string, env: Environment, span: A.Span): BirrV {
    if (this.valueIsA(v, typeName, env)) return v;
    if (v === null) {
      throw new NullError(`cannot cast nothing to ${typeName}`).withPosition(this.pos(span));
    }
    throw new TypeError2(`cannot cast ${typeofValue(v)} to ${typeName}`).withPosition(this.pos(span));
  }

  checkAnn(v: BirrV, ann: A.TypeNode, span: A.Span): void {
    checkTypeAnnotation(this, v, ann, span);
  }

  // ---- imports ----
  private async evalImport(stmt: A.ImportStmt, env: Environment): Promise<BirrV | null> {
    const mod = await this.modules.resolve(stmt.module, env, this);
    if (stmt.form === "all") {
      for (const [k, v] of mod.exports) {
        if (!k.startsWith("_")) env.declare(k, v);
      }
      return null;
    }
    if (stmt.form === "default") {
      env.declare(stmt.names[0], mod);
      return null;
    }
    for (const name of stmt.names) {
      const v = mod.exports.get(name);
      if (v === undefined) {
        throw new ImportError(`module '${stmt.module}' has no export '${name}'`).withPosition(this.pos(stmt.span));
      }
      env.declare(name, v);
    }
    return null;
  }

  moduleEnvCache = new Map<string, BirrModule>();

  async reportError(e: unknown): Promise<void> {
    if (e instanceof BirrError) {
      this.stderr(e.describe() + "\n");
      return;
    }
    this.stderr(String(e) + "\n");
  }
}

// Astaghfirullaaha wa atoobu ilayh.
