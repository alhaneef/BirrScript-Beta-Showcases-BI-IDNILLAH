/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript parser — recursive descent; traces against docs/spec/LANGUAGE_SPEC.md sections 4-9.
 * Newlines are statement separators (lexer suppresses them inside brackets and after
 * line-ending continuations).
 */
import { Tok, Token } from "./token.js";
import { SyntaxError2 } from "./errors.js";
import * as A from "./ast.js";

/** Tokens that may start a command-call argument in statement position.
 *  Deliberately EXCLUDES LParen (regular call) and Minus (binary vs unary ambiguity). */
const COMMAND_ARG_STARTERS = new Set<Tok>([
  Tok.Int, Tok.Float, Tok.BigIntLit, Tok.DecimalLit, Tok.String, Tok.True,
  Tok.False, Tok.Nothing, Tok.Ident, Tok.LBracket, Tok.LBrace, Tok.HashBrace,
  Tok.SetOf, Tok.WaitFor, Tok.New, Tok.If, Tok.Match, Tok.Try, Tok.Function,
]);

export class Parser {
  private toks: Token[];
  private idx = 0;
  /** expression nesting depth — guards against pathological inputs (spec §14) */
  private exprDepth = 0;
  private static MAX_EXPR_DEPTH = 1000;

  constructor(tokens: Token[]) {
    this.toks = tokens;
  }

  // ---- token helpers ----
  private peek(offset = 0): Token {
    return this.toks[Math.min(this.idx + offset, this.toks.length - 1)];
  }
  private at(type: Tok, offset = 0): boolean {
    return this.peek(offset).type === type;
  }
  private atAny(types: Tok[], offset = 0): boolean {
    return types.includes(this.peek(offset).type);
  }
  private advance(): Token {
    const t = this.toks[this.idx];
    if (this.idx < this.toks.length - 1) this.idx++;
    return t;
  }
  private expect(type: Tok, what: string): Token {
    const t = this.peek();
    if (t.type !== type) {
      throw new SyntaxError2(`expected ${what} but found '${this.describe(t)}'`).withPosition(t);
    }
    return this.advance();
  }
  private describe(t: Token): string {
    if (t.type === Tok.Newline) return "<newline>";
    if (t.type === Tok.Eof) return "<end of file>";
    return t.value || Tok[t.type];
  }
  private match(type: Tok): Token | null {
    if (this.at(type)) return this.advance();
    return null;
  }
  private skipNewlines(): void {
    while (this.at(Tok.Newline) || this.at(Tok.Semicolon)) this.advance();
  }
  private span(t: Token): A.Span {
    return { line: t.line, column: t.column };
  }
  private spanOf(): A.Span {
    return this.span(this.peek());
  }

  // ---- program & blocks ----
  parseProgram(): A.Stmt[] {
    const stmts: A.Stmt[] = [];
    this.skipNewlines();
    while (!this.at(Tok.Eof)) {
      stmts.push(this.parseStatement());
      this.skipNewlines();
    }
    return stmts;
  }

  private parseBlock(stopTokens: Tok[]): A.Stmt[] {
    const stmts: A.Stmt[] = [];
    this.skipNewlines();
    while (!this.at(Tok.Eof) && !this.at(Tok.End) && !this.atAny(stopTokens)) {
      stmts.push(this.parseStatement());
      this.skipNewlines();
    }
    return stmts;
  }

  private consumeEnd(keyword?: Tok, keywordName = "end"): void {
    this.expect(Tok.End, `'${keywordName}'`);
    if (keyword !== undefined && this.at(keyword)) {
      this.advance();
    }
  }

  // ---- statements ----
  parseStatement(): A.Stmt {
    const t = this.peek();
    switch (t.type) {
      case Tok.Set: return this.parseSetStatement();
      case Tok.SetOf: return this.wrapExprStmt(this.parseSetOfExpr());
      case Tok.Constant: return this.parseConstantStatement();
      case Tok.If: return this.parseIfStatement();
      case Tok.While: return this.parseWhileStatement(null);
      case Tok.RepeatUntil: return this.parseRepeatUntilMerged(this.advance(), null);
      case Tok.Repeat: return this.parseRepeatStatement(null);
      case Tok.For: return this.parseForStatement(null);
      case Tok.ForEach: return this.parseForEachRest(t, null);
      case Tok.Loop: return this.parseLoopStatement(null);
      case Tok.Match: return this.parseMatchStatement();
      case Tok.Try: return this.parseTryStatement();
      case Tok.Use: return this.parseUseStatement();
      case Tok.Function: return this.parseFunctionDef(true, false);
      case Tok.Async: {
        if (this.at(Tok.Function, 1)) {
          this.advance(); // async
          return this.parseFunctionDef(true, true);
        }
        if (this.at(Tok.Do, 1)) {
          return this.wrapExprStmt(this.parseAsyncExpr());
        }
        break;
      }
      case Tok.Data: {
        this.advance(); // data
        return this.parseClassDecl({ data: true, sealed: false });
      }
      case Tok.Sealed: {
        this.advance(); // sealed
        return this.parseClassDecl({ data: false, sealed: true });
      }
      case Tok.Class: return this.parseClassDecl({ data: false, sealed: false });
      case Tok.Interface: return this.parseInterfaceDef();
      case Tok.Enum: return this.parseEnumDef();
      case Tok.Object: return this.parseObjectDef();
      case Tok.Extension: return this.parseExtensionDef();
      case Tok.Import: return this.parseImport();
      case Tok.Export: {
        this.advance();
        return this.parseStatement();
      }
      case Tok.Return: return this.parseReturn();
      case Tok.Raise: return this.parseRaise();
      case Tok.Break: return this.parseBreak();
      case Tok.Continue: return this.parseContinue();
      case Tok.Yield: case Tok.YieldFrom: return this.parseYield();
      case Tok.Spawn: return this.parseSpawn();
      case Tok.In: {
        if (this.at(Tok.Parallel, 1)) {
          this.advance(); // in
          this.advance(); // parallel
          const body = this.parseBlock([]);
          this.consumeEnd(Tok.Parallel, "end parallel");
          return { kind: "ParallelStmt", body, span: this.span(t) } as A.ParallelStmt;
        }
        break;
      }
      case Tok.Parallel: {
        // bare parallel block: parallel ... end parallel (structured concurrency)
        this.advance();
        const body = this.parseBlock([]);
        this.consumeEnd(Tok.Parallel, "end parallel");
        return { kind: "ParallelStmt", body, span: this.span(t) } as A.ParallelStmt;
      }
      case Tok.Start: {
        this.advance(); // merged `start here`
        const body = this.parseBlock([]);
        this.consumeEnd(Tok.Start, "end start");
        return { kind: "StartBlock", body, span: this.span(t) } as A.StartBlock;
      }
      case Tok.Swap: return this.parseSwap();
      case Tok.Increase: return this.parseNaturalAug("increase");
      case Tok.Decrease: return this.parseNaturalAug("decrease");
      case Tok.Multiply: return this.parseNaturalAug("multiply");
      case Tok.Divide: return this.parseNaturalAug("divide");
      case Tok.Unset: {
        this.advance();
        const name = this.expect(Tok.Ident, "variable name").value;
        return { kind: "UnsetStmt", name, span: this.span(t) } as A.UnsetStmt;
      }
      case Tok.Call: {
        // `call super with args` — super constructor invocation (natural form)
        this.advance();
        if (this.at(Tok.Super)) {
          const superTok = this.advance();
          let args: A.Arg[];
          if (this.match(Tok.With) !== null) {
            args = this.parseWithArgs();
          } else {
            args = this.parseCallArgs();
          }
          return {
            kind: "ExprStmt",
            expr: {
              kind: "CallExpr",
              callee: { kind: "SuperExpr", member: "constructor", span: this.span(superTok) } as A.SuperExpr,
              args,
              callSuper: true,
              span: this.span(superTok),
            } as A.CallExpr,
            span: this.span(superTok),
          } as A.ExprStmt;
        }
        // generic call statement: call main() / call worker with n: 3
        const callExpr = this.parsePostfix();
        return this.wrapExprStmt(callExpr);
      }
      case Tok.Super: {
        // `super(args)` symbolic super constructor call
        this.advance();
        const args = this.parseCallArgs();
        return {
          kind: "ExprStmt",
          expr: {
            kind: "CallExpr",
            callee: { kind: "SuperExpr", member: "constructor", span: this.span(t) } as A.SuperExpr,
            args,
            callSuper: true,
            span: this.span(t),
          } as A.CallExpr,
          span: this.span(t),
        } as A.ExprStmt;
      }
      case Tok.Newline: case Tok.Semicolon: {
        this.advance();
        return { kind: "ExprStmt", expr: { kind: "NothingLit", span: this.span(t) } as A.NothingLit, span: this.span(t) } as A.ExprStmt;
      }
    }

    if (t.type === Tok.Ident) {
      // label?  name: while/for/repeat/loop
      if (this.at(Tok.Colon, 1) && this.atAny([Tok.While, Tok.For, Tok.Repeat, Tok.Loop], 2)) {
        const label = this.advance().value;
        this.advance(); // colon
        switch (this.peek().type) {
          case Tok.While: return this.parseWhileStatement(label);
          case Tok.Repeat: return this.parseRepeatStatement(label);
          case Tok.For: return this.parseForStatement(label);
          default: return this.parseLoopStatement(label);
        }
      }
      // command call?  print "x"  /  greet with name: "Ali"
      if (this.isCommandCallAhead()) {
        return this.parseCommandCall();
      }
    }

    return this.wrapExprStmt(this.parseExpression());
  }

  private isCommandCallAhead(): boolean {
    const next = this.peek(1);
    if (next.type === Tok.With) return true;
    return COMMAND_ARG_STARTERS.has(next.type);
  }

  private parseCommandCall(): A.Stmt {
    const t = this.advance(); // ident
    const args: A.Arg[] = [];
    if (this.at(Tok.With)) {
      this.advance();
      args.push(...this.parseWithArgs());
    } else {
      do {
        const v = this.parseExpression();
        args.push({ name: null, value: v, span: this.span(t) });
      } while (this.match(Tok.Comma) !== null);
    }
    return {
      kind: "CommandCall",
      callee: t.value,
      args,
      withKwargs: args.some(a => a.name !== null),
      span: this.span(t),
    } as A.CommandCall;
  }

  /** Parse args after `with`: either `name: value` pairs or positional expressions. */
  private parseWithArgs(): A.Arg[] {
    if (this.at(Tok.Ident) && this.at(Tok.Colon, 1)) {
      const args: A.Arg[] = [];
      do {
        const nameTok = this.expect(Tok.Ident, "argument name");
        this.expect(Tok.Colon, "':' after argument name");
        args.push({ name: nameTok.value, value: this.parseExpression(), span: this.span(nameTok) });
      } while (this.match(Tok.Comma) !== null);
      return args;
    }
    const args: A.Arg[] = [];
    do {
      const v = this.parseExpression();
      args.push({ name: null, value: v, span: this.spanOf() });
    } while (this.match(Tok.Comma) !== null);
    return args;
  }

  private wrapExprStmt(expr: A.Expr): A.ExprStmt {
    return { kind: "ExprStmt", expr, span: expr.span } as A.ExprStmt;
  }

  // set x to 5 | set x of Int to 5 | set [a, b] to pair | set {k, v} to person
  // set obj.x to 5 | set list[0] to 5 | set x to 5 (reassignment)
  private parseSetStatement(): A.Stmt {
    const t = this.advance(); // set
    const span = this.span(t);
    if (this.at(Tok.LBracket) || this.at(Tok.LBrace)) {
      const target = this.parseDestructure();
      this.expectAssignMarker();
      const value = this.parseExpression();
      return { kind: "VarDecl", names: [target], typeAnn: null, value, span } as A.VarDecl;
    }
    if (this.at(Tok.Ident) || this.at(Tok.This)) {
      const firstTok = this.advance();
      const isThis = firstTok.type === Tok.This;
      const after = this.peek();
      if (after.type === Tok.Of && firstTok.type === Tok.Ident) {
        this.advance();
        const typeAnn = this.parseType();
        this.expectAssignMarker();
        const value = this.parseExpression();
        return {
          kind: "VarDecl",
          names: [{ kind: "name", name: firstTok.value, typeAnn }],
          typeAnn: null,
          value,
          span,
        } as A.VarDecl;
      }
      if (after.type === Tok.Dot || after.type === Tok.LBracket) {
        let target: A.Expr = isThis
          ? { kind: "ThisExpr", span: this.span(firstTok) } as A.ThisExpr
          : { kind: "IdentExpr", name: firstTok.value, span: this.span(firstTok) } as A.IdentExpr;
        target = this.parsePostfixFrom(target, this.span(firstTok));
        this.expectAssignMarker();
        const value = this.parseExpression();
        return { kind: "AssignStmt", target, value, span } as A.AssignStmt;
      }
      if ((after.type === Tok.Assign || after.type === Tok.To) && !isThis) {
        this.advance();
        const value = this.parseExpression();
        return {
          kind: "VarDecl",
          names: [{ kind: "name", name: firstTok.value, typeAnn: null }],
          typeAnn: null,
          value,
          span,
        } as A.VarDecl;
      }
      throw new SyntaxError2("expected 'to' after variable name in 'set' statement").withPosition(after);
    }
    throw new SyntaxError2("expected a variable name after 'set'").withPosition(this.peek());
  }

  /** Assignment marker: natural `to` or symbolic `=`. */
  private expectAssignMarker(): void {
    if (this.match(Tok.To) !== null) return;
    if (this.match(Tok.Assign) !== null) return;
    throw new SyntaxError2("expected 'to' (or '=') in assignment").withPosition(this.peek());
  }

  private parseDestructure(): A.DestructureTarget {
    const t = this.peek();
    void t;
    if (this.at(Tok.LBracket)) {
      this.advance();
      const items: A.DestructureTarget[] = [];
      let restName: string | null = null;
      while (!this.at(Tok.RBracket)) {
        if (this.at(Tok.Ellipsis)) {
          this.advance();
          restName = this.expect(Tok.Ident, "rest variable name").value;
          break;
        }
        items.push(this.parseDestructure());
        if (this.match(Tok.Comma) === null) break;
      }
      this.expect(Tok.RBracket, "']'");
      return { kind: "list", items, restName };
    }
    if (this.at(Tok.LBrace)) {
      this.advance();
      const entries: Array<{ key: string; target: A.DestructureTarget }> = [];
      while (!this.at(Tok.RBrace)) {
        const key = this.expect(Tok.Ident, "map key").value;
        if (this.match(Tok.Colon) !== null) {
          entries.push({ key, target: this.parseDestructure() });
        } else {
          entries.push({ key, target: { kind: "name", name: key, typeAnn: null } });
        }
        if (this.match(Tok.Comma) === null) break;
      }
      this.expect(Tok.RBrace, "'}'");
      return { kind: "map", entries };
    }
    const name = this.expect(Tok.Ident, "variable name").value;
    let typeAnn: A.TypeNode | null = null;
    if (this.match(Tok.Of) !== null) typeAnn = this.parseType();
    return { kind: "name", name, typeAnn };
  }

  private parseConstantStatement(): A.Stmt {
    const t = this.advance(); // constant
    const name = this.expect(Tok.Ident, "constant name").value;
    let typeAnn: A.TypeNode | null = null;
    if (this.match(Tok.Of) !== null) typeAnn = this.parseType();
    if (this.match(Tok.Is) === null && this.match(Tok.Assign) === null) {
      throw new SyntaxError2("expected 'is' (or '=') after constant name").withPosition(this.peek());
    }
    const value = this.parseExpression();
    return { kind: "ConstDecl", name, typeAnn, value, span: this.span(t) } as A.ConstDecl;
  }

  // ---- control flow ----
  private parseIfStatement(): A.IfStmt {
    const t = this.advance(); // if
    const cond = this.parseExpression();
    const hasThen = this.match(Tok.Then) !== null;
    let then: A.Stmt[];
    if (hasThen && !this.at(Tok.Newline) && !this.at(Tok.Eof)) {
      // single-line form: if cond then <one statement>
      then = [this.parseSingleStatement()];
    } else {
      then = this.parseBlock([Tok.Elif, Tok.Else]);
    }
    const elifs: Array<{ cond: A.Expr; body: A.Stmt[] }> = [];
    while (this.at(Tok.Elif)) {
      this.advance();
      const c = this.parseExpression();
      const thenTok = this.match(Tok.Then) !== null;
      let body: A.Stmt[];
      if (thenTok && !this.at(Tok.Newline)) {
        body = [this.parseSingleStatement()];
      } else {
        body = this.parseBlock([Tok.Elif, Tok.Else]);
      }
      elifs.push({ cond: c, body });
    }
    let elseBody: A.Stmt[] | null = null;
    if (this.match(Tok.Else) !== null) {
      elseBody = this.parseBlock([]);
    }
    this.consumeEnd(Tok.If, "end if");
    return { kind: "IfStmt", cond, then, elifs, elseBody, asExpression: false, span: this.span(t) } as A.IfStmt;
  }

  /** One statement in single-line form (consumes trailing newline). */
  private parseSingleStatement(): A.Stmt {
    const s = this.parseStatement();
    this.match(Tok.Newline);
    return s;
  }

  private parseWhileStatement(label: string | null): A.WhileStmt {
    const t = this.advance(); // while
    const cond = this.parseExpression();
    this.match(Tok.Do);
    const body = this.parseBlock([]);
    this.consumeEnd(Tok.While, "end while");
    return { kind: "WhileStmt", cond, body, label, span: this.span(t) } as A.WhileStmt;
  }

  private parseRepeatStatement(label: string | null): A.Stmt {
    const t = this.advance(); // repeat
    if (this.at(Tok.Until)) {
      this.advance();
      const cond = this.parseExpression();
      const body = this.parseBlock([]);
      this.consumeEnd(Tok.Repeat, "end repeat");
      return { kind: "RepeatUntilStmt", cond, body, label, span: this.span(t) } as A.RepeatUntilStmt;
    }
    // post-condition form: `repeat` + newline + body + `until <cond>` (do-while parity)
    if (this.at(Tok.Newline) || this.at(Tok.Do)) {
      this.match(Tok.Do);
      const body = this.parseBlock([Tok.Until]);
      this.expect(Tok.Until, "'until' after repeat body");
      const cond = this.parseExpression();
      return { kind: "RepeatUntilStmt", cond, body, postCondition: true, label, span: this.span(t) } as A.RepeatUntilStmt;
    }
    // count parses at unary level so `times` is the loop keyword, not multiplication
    const count = this.parseUnary();
    this.expect(Tok.Times, "'times' after repeat count");
    const body = this.parseBlock([]);
    this.consumeEnd(Tok.Repeat, "end repeat");
    return { kind: "RepeatTimesStmt", count, body, label, span: this.span(t) } as A.RepeatTimesStmt;
  }

  /** merged `repeat until <cond>` token: pre-condition loop (checked before each pass) */
  private parseRepeatUntilMerged(t: Token, label: string | null): A.Stmt {
    const cond = this.parseExpression();
    this.match(Tok.Do);
    const body = this.parseBlock([]);
    this.consumeEnd(Tok.Repeat, "end repeat");
    return { kind: "RepeatUntilStmt", cond, body, label, span: this.span(t) } as A.RepeatUntilStmt;
  }

  private parseForStatement(label: string | null): A.Stmt {
    const t = this.advance(); // for or merged `for each`
    if (t.type === Tok.ForEach) {
      return this.parseForEachRest(t, label);
    }
    if (this.at(Tok.Each)) {
      this.advance();
      return this.parseForEachRest(t, label);
    }
    // for i from 1 to 10 step 2
    const varName = this.expect(Tok.Ident, "loop variable").value;
    this.expect(Tok.From, "'from' in for-range loop");
    const from = this.parseAdditive();
    let inclusive = true;
    let to: A.Expr;
    if (this.match(Tok.To) !== null) {
      inclusive = true;
      to = this.parseRangeBoundValue();
    } else if (this.match(Tok.Until) !== null) {
      inclusive = false;
      to = this.parseRangeBoundValue();
    } else {
      throw new SyntaxError2("expected 'to' or 'until' in for-range loop").withPosition(this.peek());
    }
    let step: A.Expr | null = null;
    if (this.match(Tok.Step) !== null) step = this.parseAdditive();
    this.match(Tok.Do);
    const body = this.parseBlock([]);
    this.consumeEnd(Tok.For, "end for");
    return { kind: "ForRangeStmt", varName, from, to, inclusive, step, body, label, span: this.span(t) } as A.ForRangeStmt;
  }

  private parseForEachRest(t: Token, label: string | null): A.Stmt {
    if (this.at(Tok.ForEach)) this.advance(); // consume merged `for each` when entered directly
    const first = this.expect(Tok.Ident, "loop variable");
    let indexName: string | null = null;
    let varName = first.value;
    if (this.match(Tok.And) !== null) {
      indexName = first.value;
      varName = this.expect(Tok.Ident, "item variable after 'and'").value;
    } else if (this.match(Tok.Comma) !== null) {
      indexName = first.value;
      varName = this.expect(Tok.Ident, "value variable after ','").value;
    }
    this.expect(Tok.In, "'in'");
    const iter = this.parseExpression();
    this.match(Tok.Do);
    const body = this.parseBlock([]);
    this.consumeEnd(Tok.For, "end for");
    return { kind: "ForInStmt", varName, indexName, iter, body, label, span: this.span(t) } as A.ForInStmt;
  }

  /** `to`-bound value: allows `end` keyword as open bound; no range consumption. */
  private parseRangeBoundValue(): A.Expr {
    if (this.at(Tok.End)) {
      const t = this.advance();
      return { kind: "NothingLit", span: this.span(t) } as A.NothingLit; // open bound marker
    }
    return this.parseAdditive();
  }

  private parseLoopStatement(label: string | null): A.LoopStmt {
    const t = this.advance(); // loop
    const body = this.parseBlock([]);
    this.consumeEnd(Tok.Loop, "end loop");
    return { kind: "LoopStmt", body, label, span: this.span(t) } as A.LoopStmt;
  }

  private parseMatchStatement(): A.MatchStmt {
    const t = this.advance(); // match
    const subject = this.parseExpression();
    this.expect(Tok.With, "'with' after match subject");
    const arms: A.MatchArm[] = [];
    let elseBody: A.Stmt[] | null = null;
    this.skipNewlines();
    while (this.at(Tok.When)) {
      const armTok = this.advance();
      const patterns: A.Pattern[] = [this.parsePattern()];
      while (this.match(Tok.Comma) !== null) {
        patterns.push(this.parsePattern());
      }
      let guard: A.Expr | null = null;
      if (this.match(Tok.Where) !== null) {
        guard = this.parseExpression();
      }
      this.match(Tok.Do);
      const body = this.parseBlock([Tok.When, Tok.Else]);
      arms.push({ patterns, guard, body, span: this.span(armTok) });
      this.skipNewlines();
    }
    if (this.match(Tok.Else) !== null) {
      elseBody = this.parseBlock([]);
    }
    this.consumeEnd(Tok.Match, "end match");
    return { kind: "MatchStmt", subject, arms, elseBody, span: this.span(t) } as A.MatchStmt;
  }

  private parsePattern(): A.Pattern {
    const t = this.peek();
    if (t.type === Tok.LBracket) {
      this.advance();
      const items: A.Pattern[] = [];
      let restName: string | null = null;
      while (!this.at(Tok.RBracket)) {
        if (this.at(Tok.Ellipsis)) {
          this.advance();
          restName = this.expect(Tok.Ident, "rest name").value;
          break;
        }
        items.push(this.parsePattern());
        if (this.match(Tok.Comma) === null) break;
      }
      this.expect(Tok.RBracket, "']'");
      return { kind: "list", items, restName };
    }
    if (t.type === Tok.LBrace) {
      this.advance();
      const entries: Array<{ key: string; target: A.Pattern }> = [];
      while (!this.at(Tok.RBrace)) {
        const key = this.expect(Tok.Ident, "map key in pattern").value;
        if (this.match(Tok.Colon) !== null) {
          entries.push({ key, target: this.parsePattern() });
        } else {
          entries.push({ key, target: { kind: "binding", name: key } });
        }
        if (this.match(Tok.Comma) === null) break;
      }
      this.expect(Tok.RBrace, "'}'");
      return { kind: "map", entries };
    }
    if (t.type === Tok.Ident && this.at(Tok.LParen, 1)) {
      const nameTok = this.advance();
      this.advance(); // (
      const fields: Array<{ name: string; target: A.Pattern }> = [];
      while (!this.at(Tok.RParen)) {
        const fname = this.expect(Tok.Ident, "field name in class pattern").value;
        if (this.match(Tok.Colon) !== null) {
          fields.push({ name: fname, target: this.parsePattern() });
        } else {
          // bare field name binds the field value (Kotlin-style: when Point(x, y))
          fields.push({ name: fname, target: { kind: "binding", name: fname } });
        }
        if (this.match(Tok.Comma) === null) break;
      }
      this.expect(Tok.RParen, "')'");
      return { kind: "classMatch", className: nameTok.value, fields };
    }
    if (t.type === Tok.Int) { this.advance(); return { kind: "literal", value: { type: "int", value: BigInt(t.value) } }; }
    if (t.type === Tok.Float) { this.advance(); return { kind: "literal", value: { type: "float", value: Number(t.value) } }; }
    if (t.type === Tok.BigIntLit) { this.advance(); return { kind: "literal", value: { type: "bigint", value: BigInt(t.value) } }; }
    if (t.type === Tok.DecimalLit) { this.advance(); return { kind: "literal", value: { type: "decimal", value: t.value } }; }
    if (t.type === Tok.String) {
      this.advance();
      if (t.parts && t.parts.some(p => p.kind === "expr")) {
        throw new SyntaxError2("interpolated strings are not allowed in match patterns").withPosition(t);
      }
      const text = t.parts ? t.parts.map(p => (p.kind === "text" ? p.text : "")).join("") : t.value;
      return { kind: "literal", value: { type: "string", value: text, parts: null } };
    }
    if (t.type === Tok.True) { this.advance(); return { kind: "literal", value: { type: "bool", value: true } }; }
    if (t.type === Tok.False) { this.advance(); return { kind: "literal", value: { type: "bool", value: false } }; }
    if (t.type === Tok.Nothing) { this.advance(); return { kind: "literal", value: { type: "nothing" } }; }
    if (t.type === Tok.Ident && t.value === "_" && !this.at(Tok.Dot, 1)) {
      this.advance();
      return { kind: "wildcard" };
    }
    if (t.type === Tok.Ident && this.at(Tok.Is, 1)) {
      const name = this.advance().value;
      this.advance(); // is
      const typeName = this.expect(Tok.Ident, "type name").value;
      return { kind: "typeTest", name, typeName, negate: false };
    }
    if (t.type === Tok.Ident && this.at(Tok.IsNot, 1)) {
      const name = this.advance().value;
      this.advance(); // is not
      const typeName = this.expect(Tok.Ident, "type name").value;
      return { kind: "typeTest", name, typeName, negate: true };
    }
    if (t.type === Tok.Ident) {
      this.advance();
      return { kind: "binding", name: t.value };
    }
    throw new SyntaxError2(`invalid match pattern at '${this.describe(t)}'`).withPosition(t);
  }

  private parseTryStatement(): A.TryStmt {
    const t = this.advance(); // try
    const body = this.parseBlock([Tok.Catch, Tok.Finally]);
    const catches: Array<{ errType: string | null; alias: string | null; body: A.Stmt[] }> = [];
    this.skipNewlines();
    while (this.at(Tok.Catch)) {
      this.advance();
      let errType: string | null = null;
      let alias: string | null = null;
      if (this.at(Tok.Ident)) {
        const idTok = this.advance();
        if (this.match(Tok.As) !== null) {
          // `catch ValueError as err` — typed catch with alias
          errType = idTok.value;
          alias = this.expect(Tok.Ident, "error alias").value;
        } else if (/^[A-Z]/.test(idTok.value)) {
          // `catch ValueError` — typed catch without alias (error classes are Capitalized)
          errType = idTok.value;
        } else {
          // `catch e` — catch-all binding the error to a lowercase alias
          alias = idTok.value;
        }
      }
      const cbody = this.parseBlock([Tok.Catch, Tok.Finally]);
      catches.push({ errType, alias, body: cbody });
      this.skipNewlines();
    }
    let finallyBody: A.Stmt[] | null = null;
    if (this.match(Tok.Finally) !== null) {
      finallyBody = this.parseBlock([]);
    }
    this.consumeEnd(Tok.Try, "end try");
    return { kind: "TryStmt", body, catches, finallyBody, span: this.span(t) } as A.TryStmt;
  }

  private parseUseStatement(): A.UseStmt {
    const t = this.advance(); // use
    const bindings: Array<{ name: string; resource: A.Expr }> = [];
    do {
      const name = this.expect(Tok.Ident, "resource name").value;
      this.expect(Tok.To, "'to' in use statement");
      const resource = this.parseAdditive(); // no range `to` consumption
      bindings.push({ name, resource });
    } while (this.match(Tok.Comma) !== null);
    const body = this.parseBlock([]);
    this.consumeEnd(Tok.Use, "end use");
    return { kind: "UseStmt", bindings, body, span: this.span(t) } as A.UseStmt;
  }

  // ---- definitions ----
  private parseFunctionDef(requireName: boolean, isAsync: boolean): A.FuncDef {
    const t = this.peek();
    this.advance(); // function
    let name: string | null = null;
    if (this.at(Tok.Ident)) name = this.advance().value;
    if (requireName && name === null) {
      throw new SyntaxError2("expected function name").withPosition(this.peek());
    }
    let params: A.Param[] = [];
    if (this.match(Tok.With) !== null) {
      params = this.parseParams();
    } else if (this.at(Tok.LParen)) {
      params = this.parseParenParams();
    }
    this.skipNewlines(); // body may open on the next line; `doing` is optional
    let body: A.Stmt[] = [];
    let returningExpr: A.Expr | null = null;
    if (this.match(Tok.Returning) !== null) {
      returningExpr = this.parseExpression();
      this.skipNewlines();
      // consume `end function` when present; a bare `end <other>` (e.g. `end class`)
      // belongs to the enclosing construct — single-expression functions auto-close
      if (this.at(Tok.End) && this.at(Tok.Function, 1)) {
        this.consumeEnd(Tok.Function, "end function");
      }
    } else {
      this.match(Tok.Do); // optional `doing`
      body = this.parseBlock([]);
      this.consumeEnd(Tok.Function, "end function");
    }
    const isGenerator = bodyHasYield(body);
    return { kind: "FuncDef", name, params, body, returningExpr, isAsync, isGenerator, span: this.span(t) } as A.FuncDef;
  }

  private parseParams(): A.Param[] {
    const params: A.Param[] = [];
    do {
      const p = this.parseParam();
      if (p) params.push(p);
    } while (this.match(Tok.Comma) !== null);
    return params;
  }

  private parseParam(): A.Param | null {
    if (this.at(Tok.Ident) && this.peek().value === "rest" && this.at(Tok.Ident, 1)) {
      this.advance(); // rest
      const name = this.expect(Tok.Ident, "rest parameter name").value;
      let typeAnn: A.TypeNode | null = null;
      if (this.match(Tok.Of) !== null) typeAnn = this.parseType();
      return { name, typeAnn, def: null, rest: true };
    }
    const nameTok = this.expect(Tok.Ident, "parameter name");
    let typeAnn: A.TypeNode | null = null;
    let def: A.Expr | null = null;
    if (this.match(Tok.Of) !== null) typeAnn = this.parseType();
    if (this.match(Tok.DefaultingTo) !== null) def = this.parseExpression();
    return { name: nameTok.value, typeAnn, def, rest: false };
  }

  private parseParenParams(): A.Param[] {
    this.expect(Tok.LParen, "'('");
    const params: A.Param[] = [];
    while (!this.at(Tok.RParen)) {
      const name = this.expect(Tok.Ident, "parameter name").value;
      let def: A.Expr | null = null;
      if (this.match(Tok.Assign) !== null) def = this.parseExpression();
      params.push({ name, typeAnn: null, def, rest: false });
      if (this.match(Tok.Comma) === null) break;
    }
    this.expect(Tok.RParen, "')'");
    return params;
  }

  parseClassDecl(markers: { data: boolean; sealed: boolean }): A.ClassDef {
    const t = this.expect(Tok.Class, "'class'");
    const name = this.expect(Tok.Ident, "class name").value;
    let superName: string | null = null;
    const interfaces: string[] = [];
    if (this.match(Tok.Extends) !== null) {
      superName = this.expect(Tok.Ident, "parent class name").value;
    }
    if (this.match(Tok.Implements) !== null) {
      do {
        interfaces.push(this.expect(Tok.Ident, "interface name").value);
      } while (this.match(Tok.Comma) !== null);
    }
    let dataParams: A.Param[] | null = null;
    if (markers.data && this.match(Tok.With) !== null) {
      dataParams = this.parseParams();
    }
    // Class body handling: explicit `end class`, member statements, or auto-closed
    // single-line form (`data class Point with x of Int, y of Int` followed by other code).
    this.skipNewlines();
    const memberStarters: Tok[] = [Tok.Property, Tok.Function, Tok.Constructor, Tok.Class, Tok.Data, Tok.Sealed, Tok.Interface, Tok.Object];
    const properties: A.PropertyDef[] = [];
    let constructorFn: A.FuncDef | null = null;
    const methods: A.FuncDef[] = [];
    const nestedClasses: A.ClassDef[] = [];

    if (this.at(Tok.End)) {
      // explicit empty class: `class X` / `end class`
      this.consumeEnd(Tok.Class, "end class");
      return {
        kind: "ClassDef", name, isData: markers.data, isSealed: markers.sealed,
        superName, interfaces, properties, constructorFn, methods, nestedClasses,
        dataParams, span: this.span(t),
      } as A.ClassDef;
    }
    if (!this.atAny(memberStarters)) {
      // single-line auto-closed class form
      return {
        kind: "ClassDef", name, isData: markers.data, isSealed: markers.sealed,
        superName, interfaces, properties, constructorFn, methods, nestedClasses,
        dataParams, span: this.span(t),
      } as A.ClassDef;
    }

    this.skipNewlines();
    while (!this.at(Tok.End) && !this.at(Tok.Eof)) {
      let visibility: "public" | "private" | "internal" = "public";
      if (this.at(Tok.Ident) && this.atAny([Tok.Property, Tok.Function, Tok.Constructor], 1)) {
        const visTok = this.advance();
        if (visTok.value === "private") visibility = "private";
        else if (visTok.value === "internal") visibility = "internal";
        else throw new SyntaxError2(`unknown visibility '${visTok.value}'`).withPosition(visTok);
      }
      if (this.match(Tok.Property) !== null) {
        properties.push(this.parseProperty(visibility));
      } else if (this.match(Tok.Constructor) !== null) {
        let params: A.Param[] = [];
        if (this.match(Tok.With) !== null) params = this.parseParams();
        else if (this.at(Tok.LParen)) params = this.parseParenParams();
        this.skipNewlines();
        this.match(Tok.Do); // optional `doing`
        const body = this.parseBlock([]);
        this.consumeEnd(Tok.Constructor, "end constructor");
        constructorFn = { kind: "FuncDef", name: "constructor", params, body, returningExpr: null, isAsync: false, isGenerator: false, span: this.span(t) } as A.FuncDef;
      } else if (this.match(Tok.Function) !== null) {
        methods.push(this.parseMethodAfterKeyword());
      } else if (this.at(Tok.Data) && this.at(Tok.Class, 1)) {
        this.advance();
        nestedClasses.push(this.parseClassDecl({ data: true, sealed: false }));
      } else if (this.at(Tok.Sealed) && this.at(Tok.Class, 1)) {
        this.advance();
        nestedClasses.push(this.parseClassDecl({ data: false, sealed: true }));
      } else if (this.at(Tok.Class)) {
        nestedClasses.push(this.parseClassDecl({ data: false, sealed: false }));
      } else {
        throw new SyntaxError2(`unexpected '${this.describe(this.peek())}' in class body`).withPosition(this.peek());
      }
      this.skipNewlines();
    }
    this.consumeEnd(Tok.Class, "end class");
    return {
      kind: "ClassDef", name, isData: markers.data, isSealed: markers.sealed,
      superName, interfaces, properties, constructorFn, methods, nestedClasses,
      dataParams, span: this.span(t),
    } as A.ClassDef;
  }

  private parseMethodAfterKeyword(): A.FuncDef {
    const nameTok = this.expect(Tok.Ident, "method name");
    let params: A.Param[] = [];
    if (this.match(Tok.With) !== null) params = this.parseParams();
    else if (this.at(Tok.LParen)) params = this.parseParenParams();
    this.skipNewlines();
    let body: A.Stmt[] = [];
    let returningExpr: A.Expr | null = null;
    if (this.match(Tok.Returning) !== null) {
      returningExpr = this.parseExpression();
      this.skipNewlines();
      // same rule as parseFunctionDef: `end function` consumed when present;
      // otherwise the method auto-closes (single-expression method bodies)
      if (this.at(Tok.End) && this.at(Tok.Function, 1)) {
        this.consumeEnd(Tok.Function, "end function");
      }
    } else {
      this.match(Tok.Do); // optional `doing`
      body = this.parseBlock([]);
      this.consumeEnd(Tok.Function, "end function");
    }
    return {
      kind: "FuncDef", name: nameTok.value, params, body, returningExpr,
      isAsync: false, isGenerator: bodyHasYield(body), span: this.span(nameTok),
    } as A.FuncDef;
  }

  private parseProperty(visibility: "public" | "private" | "internal"): A.PropertyDef {
    const t = this.peek();
    const name = this.expect(Tok.Ident, "property name").value;
    let typeAnn: A.TypeNode | null = null;
    let def: A.Expr | null = null;
    let getter: A.Stmt[] | null = null;
    let byLazy = false;
    if (this.match(Tok.Of) !== null) typeAnn = this.parseType();
    if (this.match(Tok.Returning) !== null) {
      getter = [{ kind: "ReturnStmt", value: this.parseExpression(), span: this.span(t) } as A.ReturnStmt];
    } else if (this.at(Tok.By) && this.at(Tok.Ident, 1) && this.peek(1).value === "lazy") {
      this.advance(); // by
      this.advance(); // lazy
      byLazy = true;
      this.expect(Tok.Do, "'doing' after by lazy");
      getter = this.parseBlock([]);
      this.consumeEnd(Tok.Property, "end property");
    } else if (this.match(Tok.DefaultingTo) !== null) {
      def = this.parseExpression();
    } else if (this.match(Tok.Assign) !== null) {
      def = this.parseExpression();
    }
    return { kind: "PropertyDef", name, typeAnn, def, visibility, getter, setter: null, byLazy, span: this.span(t) } as A.PropertyDef;
  }

  private parseInterfaceDef(): A.InterfaceDef {
    const t = this.advance(); // interface
    const name = this.expect(Tok.Ident, "interface name").value;
    const methods: Array<{ def: A.FuncDef; hasDefault: boolean }> = [];
    const properties: string[] = [];
    this.skipNewlines();
    while (!this.at(Tok.End) && !this.at(Tok.Eof)) {
      if (this.match(Tok.Property) !== null) {
        properties.push(this.expect(Tok.Ident, "property name").value);
      } else if (this.match(Tok.Function) !== null) {
        const nameTok = this.expect(Tok.Ident, "method name").value;
        let params: A.Param[] = [];
        if (this.match(Tok.With) !== null) params = this.parseParams();
        else if (this.at(Tok.LParen)) params = this.parseParenParams();
        let hasDefault = false;
        let body: A.Stmt[] = [];
        if (this.match(Tok.Returning) !== null) {
          if (this.at(Tok.Do)) {
            this.advance();
            body = this.parseBlock([]);
            hasDefault = true;
          } else {
            this.parseType(); // signature type annotation
            if (this.match(Tok.Do) !== null) {
              body = this.parseBlock([]);
              hasDefault = true;
            }
          }
        } else if (this.match(Tok.Do) !== null) {
          body = this.parseBlock([]);
          hasDefault = true;
        }
        methods.push({
          def: {
            kind: "FuncDef", name: nameTok, params, body, returningExpr: null,
            isAsync: false, isGenerator: false, span: this.span(t),
          } as A.FuncDef,
          hasDefault,
        });
      } else {
        throw new SyntaxError2(`unexpected '${this.describe(this.peek())}' in interface body`).withPosition(this.peek());
      }
      this.skipNewlines();
    }
    this.consumeEnd(Tok.Interface, "end interface");
    return { kind: "InterfaceDef", name, methods, properties, span: this.span(t) } as A.InterfaceDef;
  }

  private parseEnumDef(): A.EnumDef {
    const t = this.advance(); // enum
    const name = this.expect(Tok.Ident, "enum name").value;
    const fieldDefs: A.Param[] = [];
    if (this.match(Tok.With) !== null) {
      fieldDefs.push(...this.parseParams());
    }
    const members: Array<{ name: string; fields: Array<{ name: string; value: A.Expr }>; span: A.Span }> = [];
    this.skipNewlines();
    while (!this.at(Tok.End) && !this.at(Tok.Eof)) {
      const mt = this.expect(Tok.Ident, "enum member");
      const fields: Array<{ name: string; value: A.Expr }> = [];
      if (this.match(Tok.With) !== null) {
        do {
          const fname = this.expect(Tok.Ident, "field name").value;
          this.expect(Tok.Colon, "':' after field name");
          fields.push({ name: fname, value: this.parseExpression() });
        } while (this.match(Tok.Comma) !== null);
      }
      members.push({ name: mt.value, fields, span: this.span(mt) });
      this.match(Tok.Comma); // optional separator: one member per line or comma-separated
      this.skipNewlines();
    }
    this.consumeEnd(Tok.Enum, "end enum");
    return { kind: "EnumDef", name, members, fieldDefs, span: this.span(t) } as A.EnumDef;
  }

  private parseObjectDef(): A.ObjectDef {
    const t = this.advance(); // object
    const name = this.expect(Tok.Ident, "object name").value;
    const properties: A.PropertyDef[] = [];
    const methods: A.FuncDef[] = [];
    this.skipNewlines();
    while (!this.at(Tok.End) && !this.at(Tok.Eof)) {
      if (this.match(Tok.Property) !== null) {
        properties.push(this.parseProperty("public"));
      } else if (this.match(Tok.Function) !== null) {
        methods.push(this.parseMethodAfterKeyword());
      } else {
        throw new SyntaxError2(`unexpected '${this.describe(this.peek())}' in object body`).withPosition(this.peek());
      }
      this.skipNewlines();
    }
    this.consumeEnd(Tok.Object, "end object");
    return { kind: "ObjectDef", name, properties, methods, span: this.span(t) } as A.ObjectDef;
  }

  private parseExtensionDef(): A.ExtensionDef {
    const t = this.advance(); // extension
    const typeName = this.expect(Tok.Ident, "extension target type").value;
    this.expect(Tok.Dot, "'.' after extension type");
    const memberName = this.expect(Tok.Ident, "extension member name").value;
    let params: A.Param[] = [];
    if (this.match(Tok.With) !== null) params = this.parseParams();
    else if (this.at(Tok.LParen)) params = this.parseParenParams();
    let body: A.Stmt[] = [];
    let returningExpr: A.Expr | null = null;
    let isProperty = false;
    if (this.match(Tok.Returning) !== null) {
      returningExpr = this.parseExpression();
      isProperty = params.length === 0;
    } else {
      this.match(Tok.Do); // optional `doing`
      body = this.parseBlock([]);
    }
    this.consumeEnd(Tok.Extension, "end extension");
    const def: A.FuncDef = {
      kind: "FuncDef", name: memberName, params, body, returningExpr,
      isAsync: false, isGenerator: bodyHasYield(body), span: this.span(t),
    } as A.FuncDef;
    return { kind: "ExtensionDef", typeName, memberName, def, isProperty, span: this.span(t) } as A.ExtensionDef;
  }

  private parseImport(): A.ImportStmt {
    const t = this.advance(); // import
    if (this.at(Tok.Ident) && this.peek().value === "all" && this.at(Tok.From, 1)) {
      this.advance(); // all
      this.advance(); // from
      const mod = this.expectModulePath();
      return { kind: "ImportStmt", form: "all", names: [], alias: null, module: mod, span: this.span(t) } as A.ImportStmt;
    }
    const names: string[] = [];
    do {
      names.push(this.expect(Tok.Ident, "import name").value);
    } while (this.match(Tok.Comma) !== null);
    this.expect(Tok.From, "'from' in import");
    const mod = this.expectModulePath();
    return {
      kind: "ImportStmt",
      form: names.length === 1 ? "default" : "named",
      names,
      alias: null,
      module: mod,
      span: this.span(t),
    } as A.ImportStmt;
  }

  /** String token content lives in `parts`, not `value` — extract the module path. */
  private expectModulePath(): string {
    const tok = this.expect(Tok.String, "module path string");
    if (tok.parts && tok.parts.length > 0 && tok.parts[0].kind === "text") {
      return tok.parts[0].text;
    }
    return tok.value;
  }

  private parseReturn(): A.ReturnStmt {
    const t = this.advance();
    let value: A.Expr | null = null;
    if (!this.atStatementEnd()) {
      value = this.parseExpression();
    }
    return { kind: "ReturnStmt", value, span: this.span(t) } as A.ReturnStmt;
  }

  private atStatementEnd(): boolean {
    return this.at(Tok.Newline) || this.at(Tok.Semicolon) || this.at(Tok.Eof) ||
      this.at(Tok.End) || this.at(Tok.Else) || this.at(Tok.Elif) ||
      this.at(Tok.Catch) || this.at(Tok.Finally) || this.at(Tok.When);
  }

  private parseRaise(): A.RaiseStmt {
    const t = this.advance();
    let value: A.Expr | null = null;
    let cause: A.Expr | null = null;
    if (!this.atStatementEnd()) {
      value = this.parseExpression();
      if (this.at(Tok.Ident) && this.peek().value === "causing") {
        this.advance();
        cause = this.parseExpression();
      }
    }
    return { kind: "RaiseStmt", value, cause, span: this.span(t) } as A.RaiseStmt;
  }

  private parseBreak(): A.BreakStmt {
    const t = this.advance();
    let label: string | null = null;
    // an identifier directly after `break` can only be a loop label (`break outer`)
    if (this.at(Tok.Ident)) label = this.advance().value;
    return { kind: "BreakStmt", label, span: this.span(t) } as A.BreakStmt;
  }

  private parseContinue(): A.ContinueStmt {
    const t = this.advance();
    let label: string | null = null;
    // an identifier directly after `continue` can only be a loop label (`continue outer`)
    if (this.at(Tok.Ident)) label = this.advance().value;
    let when: A.Expr | null = null;
    if (this.match(Tok.When) !== null) {
      when = this.parseExpression();
    }
    return { kind: "ContinueStmt", when, label, span: this.span(t) } as A.ContinueStmt;
  }

  private parseYield(): A.YieldStmt {
    const t = this.advance();
    // "yield from ..." / "yield all from ..." lex as a single YieldFrom token,
    // so the statement may START at YieldFrom without a leading plain `yield`
    if (t.type === Tok.YieldFrom) {
      const from = this.parseExpression();
      return { kind: "YieldStmt", value: null, from, span: this.span(t) } as A.YieldStmt;
    }
    if (this.at(Tok.YieldFrom)) {
      this.advance();
      const from = this.parseExpression();
      return { kind: "YieldStmt", value: null, from, span: this.span(t) } as A.YieldStmt;
    }
    let value: A.Expr | null = null;
    if (!this.atStatementEnd()) {
      value = this.parseExpression();
    }
    return { kind: "YieldStmt", value, from: null, span: this.span(t) } as A.YieldStmt;
  }

  private parseSpawn(): A.SpawnStmt {
    const t = this.advance();
    const expr = this.parseExpression();
    return { kind: "SpawnStmt", expr, span: this.span(t) } as A.SpawnStmt;
  }

  private parseSwap(): A.SwapStmt {
    const t = this.advance();
    // the first operand is parsed WITHOUT the logical-and level so the `and`
    // separating the two operands is not swallowed as a conjunction
    const a = this.parseNot();
    this.expect(Tok.And, "'and' in swap statement");
    const b = this.parseExpression();
    return { kind: "SwapStmt", a, b, span: this.span(t) } as A.SwapStmt;
  }

  private parseNaturalAug(form: "increase" | "decrease" | "multiply" | "divide"): A.AugAssignStmt {
    const t = this.advance();
    const target = this.parsePostfix();
    this.expect(Tok.By, "'by' after target");
    const value = this.parseExpression();
    const op: "+" | "-" | "*" | "/" =
      form === "increase" ? "+" : form === "decrease" ? "-" : form === "multiply" ? "*" : "/";
    return { kind: "AugAssignStmt", op, target, value, form, span: this.span(t) } as A.AugAssignStmt;
  }

  // ---- expressions ----
  parseExpression(): A.Expr {
    return this.parseOr();
  }

  private parseOr(): A.Expr {
    let left = this.parseAnd();
    while (this.at(Tok.Or)) {
      this.advance();
      const right = this.parseAnd();
      left = { kind: "LogicalExpr", op: "or", left, right, span: left.span } as A.LogicalExpr;
    }
    return left;
  }

  private parseAnd(): A.Expr {
    let left = this.parseNot();
    while (this.at(Tok.And)) {
      this.advance();
      const right = this.parseNot();
      left = { kind: "LogicalExpr", op: "and", left, right, span: left.span } as A.LogicalExpr;
    }
    return left;
  }

  private parseNot(): A.Expr {
    if (this.at(Tok.Not)) {
      const t = this.advance();
      const operand = this.parseNot();
      return { kind: "NotExpr", operand, span: this.span(t) } as A.NotExpr;
    }
    return this.parseEquality();
  }

  private parseEquality(): A.Expr {
    let left = this.parseComparison();
    while (this.atAny([Tok.IsEqual, Tok.IsNotEqual])) {
      const op = this.advance();
      const right = this.parseComparison();
      left = {
        kind: "BinExpr",
        op: op.type === Tok.IsEqual ? "==" : "!=",
        left, right, span: left.span,
      } as A.BinExpr;
    }
    return left;
  }

  private parseComparison(): A.Expr {
    let left = this.parseIsIn();
    while (this.atAny([Tok.IsLess, Tok.IsGreater, Tok.IsAtMost, Tok.IsAtLeast])) {
      const op = this.advance();
      const right = this.parseIsIn();
      const opMap: Record<string, A.BinExpr["op"]> = {
        IsLess: "<", IsGreater: ">", IsAtMost: "<=", IsAtLeast: ">=",
      };
      left = { kind: "BinExpr", op: opMap[Tok[op.type]], left, right, span: left.span } as A.BinExpr;
    }
    return left;
  }

  private parseIsIn(): A.Expr {
    let left = this.parseOtherwise();
    for (;;) {
      if (this.at(Tok.Is) || this.at(Tok.IsA) || this.at(Tok.IsNot)) {
        const t = this.advance();
        const negated = t.type === Tok.IsNot;
        if (this.at(Tok.Nothing)) {
          this.advance();
          const eq = {
            kind: "BinExpr", op: "==", left,
            right: { kind: "NothingLit", span: left.span } as A.NothingLit,
            span: left.span,
          } as A.BinExpr;
          left = negated ? ({ kind: "NotExpr", operand: eq, span: left.span } as A.NotExpr) : eq;
          continue;
        }
        const typeName = this.expect(Tok.Ident, "type name after 'is'");
        left = negated
          ? { kind: "TypeTestNegated", operand: left, typeName: typeName.value, span: left.span } as A.TypeTestNegated
          : { kind: "TypeTest", operand: left, typeName: typeName.value, span: left.span } as A.TypeTest;
        continue;
      }
      if (this.at(Tok.IsIn) || this.at(Tok.In)) {
        const t = this.advance();
        const container = this.parseOtherwise();
        if (t.value === "contains") {
          left = { kind: "ContainsExpr", container: left, item: container, span: left.span } as A.ContainsExpr;
        } else {
          left = { kind: "InExpr", item: left, container, span: left.span } as A.InExpr;
        }
        continue;
      }
      if (this.at(Tok.NotIn)) {
        this.advance();
        const container = this.parseOtherwise();
        left = {
          kind: "NotExpr",
          operand: { kind: "InExpr", item: left, container, span: left.span } as A.InExpr,
          span: left.span,
        } as A.NotExpr;
        continue;
      }
      break;
    }
    return left;
  }

  private parseOtherwise(): A.Expr {
    let left = this.parseRange();
    while (this.at(Tok.QuestionQ) || this.at(Tok.Otherwise)) {
      this.advance();
      const right = this.parseRange();
      left = { kind: "NullCoalesce", left, right, span: left.span } as A.NullCoalesce;
    }
    return left;
  }

  private fluentEnabled = true;

  private parseRange(): A.Expr {
    let from = this.parseAdditive();
    if (this.at(Tok.To) || this.at(Tok.Until) || this.at(Tok.RangeDotDot) || this.at(Tok.RangeDotDotLt)) {
      const t = this.advance();
      const inclusive = t.type === Tok.To || t.type === Tok.RangeDotDot;
      let to: A.Expr | null = null;
      if (this.at(Tok.End)) {
        this.advance(); // open bound: 1 to end
      } else {
        // bound parses WITHOUT fluent chaining so `1 to 5 toList()` chains on the range
        const saved = this.fluentEnabled;
        this.fluentEnabled = false;
        to = this.parseAdditive();
        this.fluentEnabled = saved;
      }
      let step: A.Expr | null = null;
      if (this.match(Tok.Step) !== null) step = this.parseAdditive();
      const range = { kind: "RangeExpr", from, to, inclusive, step, span: from.span } as A.RangeExpr;
      // postfix chains continue on the range: (1 to 5).toList() or 1 to 5 toList()
      from = this.parsePostfixFrom(range, range.span);
    }
    return from;
  }

  private parseAdditive(): A.Expr {
    let left = this.parseMultiplicative();
    while (this.atAny([Tok.Plus, Tok.Minus])) {
      const op = this.advance();
      const right = this.parseMultiplicative();
      left = { kind: "BinExpr", op: op.type === Tok.Plus ? "+" : "-", left, right, span: left.span } as A.BinExpr;
    }
    return left;
  }

  private parseMultiplicative(): A.Expr {
    let left = this.parsePower();
    while (this.atAny([Tok.Times, Tok.DividedBy, Tok.FloorDividedBy, Tok.Mod])) {
      const op = this.advance();
      const opMap: Record<string, A.BinExpr["op"]> = {
        Times: "*", DividedBy: "/", FloorDividedBy: "//", Mod: "%",
      };
      const right = this.parsePower();
      left = { kind: "BinExpr", op: opMap[Tok[op.type]], left, right, span: left.span } as A.BinExpr;
    }
    return left;
  }

  private parsePower(): A.Expr {
    let left = this.parseUnary();
    while (this.at(Tok.Power)) {
      this.advance();
      const right = this.parseUnary();
      left = { kind: "BinExpr", op: "**", left, right, span: left.span } as A.BinExpr;
    }
    return left;
  }

  private parseUnary(): A.Expr {
    if (this.at(Tok.Minus)) {
      const t = this.advance();
      const operand = this.parseUnary();
      if (operand.kind === "IntLit") {
        return { kind: "IntLit", value: -operand.value, span: this.span(t) } as A.IntLit;
      }
      if (operand.kind === "FloatLit") {
        return { kind: "FloatLit", value: -operand.value, span: this.span(t) } as A.FloatLit;
      }
      return { kind: "UnaryExpr", op: "-", operand, span: this.span(t) } as A.UnaryExpr;
    }
    if (this.at(Tok.Plus)) {
      this.advance();
      return this.parseUnary();
    }
    return this.parsePostfix();
  }

  parsePostfix(): A.Expr {
    const primary = this.parsePrimary();
    return this.parsePostfixFrom(primary, primary.span);
  }

  private parsePostfixFrom(expr: A.Expr, span: A.Span): A.Expr {
    for (;;) {
      if (this.at(Tok.Dot)) {
        this.advance();
        const member = this.expect(Tok.Ident, "member name").value;
        expr = { kind: "MemberExpr", obj: expr, member, span } as A.MemberExpr;
        continue;
      }
      // fluent method call without dot:  1 to 5 toList()  /  nums map(f)
      if (this.fluentEnabled && this.at(Tok.Ident) && this.at(Tok.LParen, 1)) {
        const member = this.advance().value;
        expr = { kind: "MemberExpr", obj: expr, member, span } as A.MemberExpr;
        continue;
      }
      if (this.at(Tok.QuestionDot)) {
        this.advance();
        const member = this.expect(Tok.Ident, "member name after '?.'").value;
        expr = { kind: "SafeMemberExpr", obj: expr, member, span } as A.SafeMemberExpr;
        continue;
      }
      if (this.at(Tok.LParen)) {
        const args = this.parseCallArgs();
        expr = { kind: "CallExpr", callee: expr, args, callSuper: false, span } as A.CallExpr;
        continue;
      }
      // natural named-argument call in expression position: greet with name: "Ali", age: 25
      // requires the named form (ident + colon) so `match x with ...` is not mistaken for a call
      if (this.at(Tok.With) && expr.kind === "IdentExpr" && this.at(Tok.Ident, 1) && this.at(Tok.Colon, 2)) {
        this.advance();
        const args = this.parseWithArgs();
        expr = { kind: "CallExpr", callee: expr, args, callSuper: false, span } as A.CallExpr;
        continue;
      }
      if (this.at(Tok.LBracket) || this.at(Tok.QuestionBracket)) {
        const safe = this.at(Tok.QuestionBracket);
        this.advance();
        const index = this.parseExpression();
        this.expect(Tok.RBracket, "']'");
        if (index.kind === "RangeExpr") {
          const r = index as A.RangeExpr;
          expr = { kind: "SliceExpr", obj: expr, from: r.from, to: r.to, inclusive: r.inclusive, step: r.step, span } as A.SliceExpr;
        } else if (safe) {
          expr = { kind: "SafeIndexExpr", obj: expr, index, span } as A.SafeIndexExpr;
        } else {
          expr = { kind: "IndexExpr", obj: expr, index, span } as A.IndexExpr;
        }
        continue;
      }
      if (this.at(Tok.BangPost)) {
        this.advance();
        expr = { kind: "NullAssert", operand: expr, span } as A.NullAssert;
        continue;
      }
      if (this.at(Tok.As)) {
        this.advance();
        const tn = this.parseType();
        const simple = tn.kind === "simple" || tn.kind === "generic" ? tn.name : "Function";
        expr = { kind: "AsCast", operand: expr, typeName: simple, span } as A.AsCast;
        continue;
      }
      break;
    }
    return expr;
  }

  private parseCallArgs(): A.Arg[] {
    this.expect(Tok.LParen, "'('");
    const args: A.Arg[] = [];
    while (!this.at(Tok.RParen)) {
      if (this.at(Tok.Ident) && this.at(Tok.Colon, 1)) {
        const nameTok = this.advance();
        this.advance(); // colon
        args.push({ name: nameTok.value, value: this.parseExpression(), span: this.span(nameTok) });
      } else {
        args.push({ name: null, value: this.parseExpression(), span: this.spanOf() });
      }
      if (this.match(Tok.Comma) === null) break;
    }
    this.expect(Tok.RParen, "')'");
    return args;
  }

  private parsePrimary(): A.Expr {
    // nesting guard: deeply nested brackets/expressions must fail with a clear
    // syntax error instead of a host stack overflow (spec §14 stress stability)
    if (++this.exprDepth > Parser.MAX_EXPR_DEPTH) {
      const t = this.peek();
      this.exprDepth--;
      throw new SyntaxError2(
        `expression is nested too deeply (more than ${Parser.MAX_EXPR_DEPTH} levels)`,
      ).withPosition(t);
    }
    try {
      return this.parsePrimaryInner();
    } finally {
      this.exprDepth--;
    }
  }

  private parsePrimaryInner(): A.Expr {
    const t = this.peek();
    const span = this.span(t);
    switch (t.type) {
      case Tok.Int:
        this.advance();
        return { kind: "IntLit", value: BigInt(t.value), span } as A.IntLit;
      case Tok.Float:
        this.advance();
        return { kind: "FloatLit", value: Number(t.value), span } as A.FloatLit;
      case Tok.BigIntLit:
        this.advance();
        return { kind: "BigIntLit", value: BigInt(t.value), span } as A.BigIntLit;
      case Tok.DecimalLit:
        this.advance();
        return { kind: "DecimalLit", value: t.value, span } as A.DecimalLit;
      case Tok.True:
        this.advance();
        return { kind: "BoolLit", value: true, span } as A.BoolLit;
      case Tok.False:
        this.advance();
        return { kind: "BoolLit", value: false, span } as A.BoolLit;
      case Tok.Nothing:
        this.advance();
        return { kind: "NothingLit", span } as A.NothingLit;
      case Tok.String: {
        this.advance();
        const parts = t.parts ?? [{ kind: "text", text: t.value } as const];
        if (parts.some(p => p.kind === "expr")) {
          return { kind: "InterpString", parts, span } as A.InterpString;
        }
        return { kind: "StringLit", parts, span } as A.StringLit;
      }
      case Tok.Minus:
        return this.parseUnary();
      case Tok.LBracket: {
        this.advance();
        if (this.match(Tok.RBracket) !== null) {
          return { kind: "ListLit", items: [], span } as A.ListLit;
        }
        const first = this.parseExpression();
        if (this.at(Tok.ForEach)) {
          const clauses = this.parseCompClauses();
          this.expect(Tok.RBracket, "']'");
          return { kind: "Comprehension", expr: first, clauses, span } as A.Comprehension;
        }
        const items: A.Expr[] = [first];
        while (this.match(Tok.Comma) !== null) {
          if (this.at(Tok.RBracket)) break;
          items.push(this.parseExpression());
        }
        this.expect(Tok.RBracket, "']'");
        return { kind: "ListLit", items, span } as A.ListLit;
      }
      case Tok.HashBrace: {
        this.advance();
        const items: A.Expr[] = [];
        while (!this.at(Tok.RBrace)) {
          items.push(this.parseExpression());
          if (this.match(Tok.Comma) === null) break;
        }
        this.expect(Tok.RBrace, "'}'");
        return { kind: "SetLit", items, span } as A.SetLit;
      }
      case Tok.SetOf:
        return this.parseSetOfExpr();
      case Tok.LBrace: {
        this.advance();
        if (this.match(Tok.RBrace) !== null) {
          return { kind: "MapLit", entries: [], span } as A.MapLit;
        }
        const firstKey = this.parseMapKey();
        this.expect(Tok.Colon, "':' after map key");
        const firstValue = this.parseExpression();
        if (this.at(Tok.ForEach)) {
          const clauses = this.parseCompClauses();
          this.expect(Tok.RBrace, "'}'");
          // bare keys in comprehensions resolve as variables per spec §6 ({k: v * 2 for each k, v in pairs});
          // quoted string keys stay literal
          const keyExpr: A.Expr = typeof firstKey === "string"
            ? { kind: "IdentExpr", name: firstKey, span: this.span(t) } as A.IdentExpr
            : firstKey;
          return { kind: "MapComprehension", keyExpr, valueExpr: firstValue, clauses, span } as A.MapComprehension;
        }
        const entries: Array<{ key: A.Expr | string; value: A.Expr }> = [{ key: firstKey, value: firstValue }];
        while (this.match(Tok.Comma) !== null) {
          if (this.at(Tok.RBrace)) break;
          const k = this.parseMapKey();
          this.expect(Tok.Colon, "':' after map key");
          const v = this.parseExpression();
          entries.push({ key: k, value: v });
        }
        this.expect(Tok.RBrace, "'}'");
        return { kind: "MapLit", entries, span } as A.MapLit;
      }
      case Tok.LParen: {
        if (this.looksLikeArrowParams()) {
          return this.parseArrowFunc();
        }
        this.advance();
        if (this.match(Tok.RParen) !== null) {
          return { kind: "TupleLit", items: [], span } as A.TupleLit;
        }
        const first = this.parseExpression();
        if (this.at(Tok.Comma)) {
          const items: A.Expr[] = [first];
          while (this.match(Tok.Comma) !== null) {
            if (this.at(Tok.RParen)) break;
            items.push(this.parseExpression());
          }
          this.expect(Tok.RParen, "')'");
          return { kind: "TupleLit", items, span } as A.TupleLit;
        }
        this.expect(Tok.RParen, "')'");
        return first; // grouping
      }
      case Tok.If: {
        const stmt = this.parseIfStatement();
        return { kind: "IfExpr", cond: stmt.cond, thenStmts: stmt.then, elifs: stmt.elifs, elseStmts: stmt.elseBody, span } as A.IfExpr;
      }
      case Tok.Match: {
        const stmt = this.parseMatchStatement();
        return { kind: "MatchExpr", match: stmt, span } as A.MatchExpr;
      }
      case Tok.Try: {
        const stmt = this.parseTryStatement();
        return { kind: "TryExpr", try: stmt, span } as A.TryExpr;
      }
      case Tok.Async:
        return this.parseAsyncExpr();
      case Tok.Task: {
        // `task fn(...)` starts an async task eagerly; async calls already
        // evaluate to a TaskValue, so the keyword is an explicit marker
        this.advance();
        return this.parsePostfix();
      }
      case Tok.Function: {
        const def = this.parseFunctionDef(false, false);
        return { kind: "FuncExpr", def, span } as A.FuncExpr;
      }
      case Tok.New: {
        this.advance();
        const className = this.expect(Tok.Ident, "class name after 'new'").value;
        let typeArg: A.TypeNode | null = null;
        let args: A.Arg[] = [];
        if (this.match(Tok.Of) !== null) {
          typeArg = this.parseType();
          if (this.match(Tok.With) !== null) {
            args = this.parseWithArgs();
          }
        } else if (this.at(Tok.LParen)) {
          args = this.parseCallArgs();
        } else if (this.match(Tok.With) !== null) {
          args = this.parseWithArgs();
        }
        return { kind: "NewExpr", className, args, typeArg, span } as A.NewExpr;
      }
      case Tok.This:
        this.advance();
        return { kind: "ThisExpr", span } as A.ThisExpr;
      case Tok.Super: {
        this.advance();
        const member = this.expect(Tok.Ident, "member name after 'super'").value;
        return { kind: "SuperExpr", member, span } as A.SuperExpr;
      }
      case Tok.WaitFor: {
        this.advance();
        let combinator: "single" | "all" | "any" | "race" = "single";
        if (this.at(Tok.Ident) && this.atAny([Tok.LBracket, Tok.LParen], 1) &&
            ["all", "any", "race"].includes(this.peek().value)) {
          combinator = this.advance().value as "all" | "any" | "race";
        }
        const what = this.parseExpression();
        return { kind: "WaitForExpr", what, combinator, span } as A.WaitForExpr;
      }
      case Tok.Ident: {
        this.advance();
        return { kind: "IdentExpr", name: t.value, span } as A.IdentExpr;
      }
      default:
        throw new SyntaxError2(`unexpected token '${this.describe(t)}'`).withPosition(t);
    }
  }

  private parseSetOfExpr(): A.Expr {
    const t = this.advance(); // `set of`
    const span = this.span(t);
    const items: A.Expr[] = [this.parseExpression()];
    while (this.match(Tok.Comma) !== null) {
      if (this.at(Tok.Newline) || this.at(Tok.RBracket) || this.at(Tok.RParen)) break;
      items.push(this.parseExpression());
    }
    return { kind: "SetOfExpr", items, span } as A.SetOfExpr;
  }

  private parseMapKey(): A.Expr | string {
    if (this.at(Tok.Ident)) {
      return this.advance().value;
    }
    return this.parseExpression();
  }

  private parseCompClauses(): A.CompClause[] {
    const clauses: A.CompClause[] = [];
    while (this.at(Tok.ForEach)) {
      this.advance();
      const first = this.expect(Tok.Ident, "comprehension variable").value;
      let indexName: string | null = null;
      let varName = first;
      if (this.match(Tok.And) !== null) {
        indexName = first;
        varName = this.expect(Tok.Ident, "item variable").value;
      } else if (this.match(Tok.Comma) !== null) {
        indexName = first;
        varName = this.expect(Tok.Ident, "value variable").value;
      }
      this.expect(Tok.In, "'in' in comprehension");
      const iter = this.parseExpression();
      clauses.push({ kind: "forIn", varName, indexName, iter });
      while (this.match(Tok.Where) !== null) {
        clauses.push({ kind: "if", cond: this.parseExpression() });
      }
    }
    return clauses;
  }

  private looksLikeArrowParams(): boolean {
    let i = this.idx + 1;
    const tok = this.toks[i];
    if (!tok) return false;
    if (tok.type === Tok.RParen) {
      const after = this.toks[i + 1];
      // (x) -> expr  or  (x) do ... end do  are both lambda forms
      return after !== undefined && (after.type === Tok.Arrow || after.type === Tok.Do);
    }
    while (i < this.toks.length) {
      const t = this.toks[i];
      if (t.type !== Tok.Ident) return false;
      i++;
      if (this.toks[i] && this.toks[i].type === Tok.Comma) { i++; continue; }
      if (this.toks[i] && this.toks[i].type === Tok.RParen) {
        const after = this.toks[i + 1];
        return after !== undefined && (after.type === Tok.Arrow || after.type === Tok.Do);
      }
      return false;
    }
    return false;
  }

  private parseArrowFunc(): A.Expr {
    const params: A.Param[] = [];
    this.expect(Tok.LParen, "'('");
    while (!this.at(Tok.RParen)) {
      const name = this.expect(Tok.Ident, "parameter name").value;
      params.push({ name, typeAnn: null, def: null, rest: false });
      if (this.match(Tok.Comma) === null) break;
    }
    this.expect(Tok.RParen, "')'");
    // multi-statement lambda body: (x) do ... end do
    if (this.at(Tok.Do)) {
      const t = this.advance();
      const bodyStmts = this.parseBlock([]);
      this.consumeEnd(Tok.Do, "end do");
      const body: A.Expr = { kind: "BlockExpr", body: bodyStmts, span: this.span(t) } as unknown as A.Expr;
      return { kind: "ArrowFunc", params, body, isAsync: false, span: this.span(t) } as A.ArrowFunc;
    }
    this.expect(Tok.Arrow, "'->'");
    const body = this.parseExpression();
    return { kind: "ArrowFunc", params, body, isAsync: false, span: body.span } as A.ArrowFunc;
  }

  private parseAsyncExpr(): A.Expr {
    const t = this.expect(Tok.Async, "'async'");
    if (this.match(Tok.Do) !== null) {
      const body = this.parseBlock([]);
      this.consumeEnd(Tok.Async, "end async");
      return { kind: "AsyncExpr", body, span: this.span(t) } as A.AsyncExpr;
    }
    if (this.at(Tok.Function)) {
      this.advance();
      const def = this.parseFunctionDef(false, true);
      return { kind: "FuncExpr", def, span: this.span(t) } as A.FuncExpr;
    }
    throw new SyntaxError2("expected 'doing' or 'function' after 'async'").withPosition(this.peek());
  }

  private parseType(): A.TypeNode {
    const name = this.expect(Tok.Ident, "type name").value;
    let nullable = false;
    let args: A.TypeNode[] | null = null;
    if (this.at(Tok.IsLess)) {
      this.advance(); // <
      args = [];
      do {
        args.push(this.parseType());
      } while (this.match(Tok.Comma) !== null);
      this.expect(Tok.IsGreater, "'>' closing generic type");
    }
    if (this.match(Tok.Question) !== null) nullable = true;
    if (args !== null) return { kind: "generic", name, args, nullable };
    return { kind: "simple", name, nullable };
  }
}

function bodyHasYield(body: A.Stmt[]): boolean {
  for (const s of body) {
    if (s.kind === "YieldStmt") return true;
    if (s.kind === "IfStmt") {
      if (bodyHasYield(s.then) || s.elifs.some(e => bodyHasYield(e.body)) || (s.elseBody && bodyHasYield(s.elseBody))) return true;
    }
    if (s.kind === "WhileStmt" && bodyHasYield(s.body)) return true;
    if (s.kind === "ForInStmt" && bodyHasYield(s.body)) return true;
    if (s.kind === "ForRangeStmt" && bodyHasYield(s.body)) return true;
    if (s.kind === "RepeatTimesStmt" && bodyHasYield(s.body)) return true;
    if (s.kind === "RepeatUntilStmt" && bodyHasYield(s.body)) return true;
    if (s.kind === "LoopStmt" && bodyHasYield(s.body)) return true;
    if (s.kind === "TryStmt") {
      if (bodyHasYield(s.body)) return true;
      if (s.catches.some(c => bodyHasYield(c.body))) return true;
      if (s.finallyBody && bodyHasYield(s.finallyBody)) return true;
    }
    if (s.kind === "MatchStmt") {
      if (s.arms.some(a => bodyHasYield(a.body))) return true;
      if (s.elseBody && bodyHasYield(s.elseBody)) return true;
    }
    if (s.kind === "ParallelStmt" && bodyHasYield(s.body)) return true;
    if (s.kind === "StartBlock" && bodyHasYield(s.body)) return true;
    if (s.kind === "LabeledBlock" && bodyHasYield(s.body)) return true;
    if (s.kind === "ExprStmt" && s.expr.kind === "IfExpr") {
      const ie = s.expr as A.IfExpr;
      if (bodyHasYield(ie.thenStmts) || ie.elifs.some(e => bodyHasYield(e.body)) || (ie.elseStmts && bodyHasYield(ie.elseStmts))) return true;
    }
  }
  return false;
}

export function parse(tokens: Token[]): A.Stmt[] {
  return new Parser(tokens).parseProgram();
}

// Astaghfirullaaha wa atoobu ilayh.
