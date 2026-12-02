/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript AST — mirrors docs/spec/LANGUAGE_SPEC.md.
 */
import type { Token, StringPart } from "./token.js";

export interface Span {
  line: number;
  column: number;
}

export type Node = Stmt | Expr;

export interface BaseNode {
  span: Span;
}

export type Stmt =
  | VarDecl
  | ConstDecl
  | AssignStmt
  | AugAssignStmt
  | SwapStmt
  | UnsetStmt
  | ExprStmt
  | CommandCall
  | IfStmt
  | WhileStmt
  | RepeatTimesStmt
  | RepeatUntilStmt
  | ForInStmt
  | ForRangeStmt
  | LoopStmt
  | MatchStmt
  | TryStmt
  | UseStmt
  | FuncDef
  | ClassDef
  | InterfaceDef
  | EnumDef
  | ObjectDef
  | ExtensionDef
  | ImportStmt
  | ReturnStmt
  | RaiseStmt
  | BreakStmt
  | ContinueStmt
  | YieldStmt
  | SpawnStmt
  | ParallelStmt
  | AsyncBlockStmt
  | StartBlock
  | LabeledBlock;

export interface VarDecl extends BaseNode {
  kind: "VarDecl";
  names: DestructureTarget[];
  typeAnn: TypeNode | null;
  value: Expr;
}
export interface ConstDecl extends BaseNode {
  kind: "ConstDecl";
  name: string;
  typeAnn: TypeNode | null;
  value: Expr;
}
export type DestructureTarget =
  | { kind: "name"; name: string; typeAnn: TypeNode | null }
  | { kind: "list"; items: DestructureTarget[]; restName: string | null }
  | { kind: "map"; entries: Array<{ key: string; target: DestructureTarget }> };

export interface AssignStmt extends BaseNode {
  kind: "AssignStmt";
  target: Expr; // Ident | Member | Index
  value: Expr;
}
export interface AugAssignStmt extends BaseNode {
  kind: "AugAssignStmt";
  op: "+" | "-" | "*" | "/";
  target: Expr;
  value: Expr;
  form: "symbolic" | "increase" | "decrease" | "multiply" | "divide";
}
export interface SwapStmt extends BaseNode {
  kind: "SwapStmt";
  a: Expr;
  b: Expr;
}
export interface UnsetStmt extends BaseNode {
  kind: "UnsetStmt";
  name: string;
}
export interface ExprStmt extends BaseNode {
  kind: "ExprStmt";
  expr: Expr;
}
export interface IfStmt extends BaseNode {
  kind: "IfStmt";
  cond: Expr;
  then: Stmt[];
  elifs: Array<{ cond: Expr; body: Stmt[] }>;
  elseBody: Stmt[] | null;
  asExpression: boolean;
}
export interface WhileStmt extends BaseNode {
  kind: "WhileStmt";
  cond: Expr;
  body: Stmt[];
  label: string | null;
}
export interface RepeatTimesStmt extends BaseNode {
  kind: "RepeatTimesStmt";
  count: Expr;
  body: Stmt[];
  label: string | null;
}
export interface RepeatUntilStmt extends BaseNode {
  kind: "RepeatUntilStmt";
  cond: Expr;
  body: Stmt[];
  /** post-condition form (`repeat <body> until <cond>`) runs the body at least once */
  postCondition?: boolean;
  label: string | null;
}
export interface ForInStmt extends BaseNode {
  kind: "ForInStmt";
  varName: string;
  indexName: string | null; // "for each index and item in ..."
  iter: Expr;
  body: Stmt[];
  label: string | null;
}
export interface ForRangeStmt extends BaseNode {
  kind: "ForRangeStmt";
  varName: string;
  from: Expr;
  to: Expr;
  inclusive: boolean;
  step: Expr | null;
  body: Stmt[];
  label: string | null;
}
export interface LoopStmt extends BaseNode {
  kind: "LoopStmt";
  body: Stmt[];
  label: string | null;
}
export interface MatchArm {
  patterns: Pattern[];
  guard: Expr | null;
  body: Stmt[];
  span: Span;
}
export interface MatchStmt extends BaseNode {
  kind: "MatchStmt";
  subject: Expr;
  arms: MatchArm[];
  elseBody: Stmt[] | null;
}
export type Pattern =
  | { kind: "literal"; value: ConstValue }
  | { kind: "binding"; name: string }
  | { kind: "wildcard" }
  | { kind: "list"; items: Pattern[]; restName: string | null }
  | { kind: "map"; entries: Array<{ key: string; target: Pattern }> }
  | { kind: "classMatch"; className: string; fields: Array<{ name: string; target: Pattern }> }
  | { kind: "typeTest"; name: string; typeName: string; negate: boolean };

export type ConstValue =
  | { type: "int"; value: bigint }
  | { type: "float"; value: number }
  | { type: "bigint"; value: bigint }
  | { type: "decimal"; value: string }
  | { type: "string"; value: string; parts: StringPart[] | null }
  | { type: "bool"; value: boolean }
  | { type: "nothing" };

export interface TryStmt extends BaseNode {
  kind: "TryStmt";
  body: Stmt[];
  catches: Array<{ errType: string | null; alias: string | null; body: Stmt[] }>;
  finallyBody: Stmt[] | null;
}
export interface UseStmt extends BaseNode {
  kind: "UseStmt";
  bindings: Array<{ name: string; resource: Expr }>;
  body: Stmt[];
}
export interface Param {
  name: string;
  typeAnn: TypeNode | null;
  def: Expr | null;
  rest: boolean;
}
export interface FuncDef extends BaseNode {
  kind: "FuncDef";
  name: string | null;
  params: Param[];
  body: Stmt[];
  returningExpr: Expr | null;
  isAsync: boolean;
  isGenerator: boolean; // detected: body contains yield
}
export interface PropertyDef extends BaseNode {
  kind: "PropertyDef";
  name: string;
  typeAnn: TypeNode | null;
  def: Expr | null;
  visibility: "public" | "private" | "internal";
  getter: Stmt[] | null;
  setter: Stmt[] | null; // parameter named `value`
  byLazy: boolean;
}
export interface ClassDef extends BaseNode {
  kind: "ClassDef";
  name: string;
  isData: boolean;
  isSealed: boolean;
  superName: string | null;
  interfaces: string[];
  properties: PropertyDef[];
  constructorFn: FuncDef | null;
  methods: FuncDef[];
  nestedClasses: ClassDef[];
  dataParams: Param[] | null; // for `data class Point with x of Int, y of Int`
}
export interface InterfaceDef extends BaseNode {
  kind: "InterfaceDef";
  name: string;
  methods: Array<{ def: FuncDef; hasDefault: boolean }>;
  properties: string[];
}
export interface EnumDef extends BaseNode {
  kind: "EnumDef";
  name: string;
  members: Array<{
    name: string;
    fields: Array<{ name: string; value: Expr }>;
    span: Span;
  }>;
  fieldDefs: Param[]; // `enum Planet with mass of Float, radius of Float`
}
export interface ObjectDef extends BaseNode {
  kind: "ObjectDef";
  name: string;
  properties: PropertyDef[];
  methods: FuncDef[];
}
export interface ExtensionDef extends BaseNode {
  kind: "ExtensionDef";
  typeName: string;
  memberName: string;
  def: FuncDef;
  isProperty: boolean;
}
export interface ImportStmt extends BaseNode {
  kind: "ImportStmt";
  form: "named" | "default" | "all";
  names: string[]; // for named
  alias: string | null; // for default
  module: string;
}
export interface ReturnStmt extends BaseNode {
  kind: "ReturnStmt";
  value: Expr | null;
}
export interface RaiseStmt extends BaseNode {
  kind: "RaiseStmt";
  value: Expr | null; // null = re-raise
  cause: Expr | null;
}
export interface BreakStmt extends BaseNode {
  kind: "BreakStmt";
  label: string | null;
}
export interface ContinueStmt extends BaseNode {
  kind: "ContinueStmt";
  when: Expr | null;
  label: string | null;
}
export interface YieldStmt extends BaseNode {
  kind: "YieldStmt";
  value: Expr | null;
  from: Expr | null;
}
export interface SpawnStmt extends BaseNode {
  kind: "SpawnStmt";
  expr: Expr;
}
export interface ParallelStmt extends BaseNode {
  kind: "ParallelStmt";
  body: Stmt[];
}
export interface AsyncBlockStmt extends BaseNode {
  kind: "AsyncBlockStmt";
  body: Stmt[];
}
export interface StartBlock extends BaseNode {
  kind: "StartBlock";
  body: Stmt[];
}
export interface LabeledBlock extends BaseNode {
  kind: "LabeledBlock";
  label: string;
  body: Stmt[];
}

// ---- Expressions ----

export type Expr =
  | IntLit
  | FloatLit
  | BigIntLit
  | DecimalLit
  | StringLit
  | BoolLit
  | NothingLit
  | ListLit
  | MapLit
  | SetLit
  | TupleLit
  | Comprehension
  | MapComprehension
  | RangeExpr
  | IdentExpr
  | MemberExpr
  | IndexExpr
  | SliceExpr
  | CallExpr
  | CommandCall
  | BinExpr
  | LogicalExpr
  | UnaryExpr
  | NotExpr
  | NullCoalesce
  | SafeMemberExpr
  | SafeIndexExpr
  | NullAssert
  | TypeTest
  | AsCast
  | TypeTestNegated
  | InExpr
  | ContainsExpr
  | TernaryIf
  | IfExpr
  | MatchExpr
  | TryExpr
  | AsyncExpr
  | FuncExpr
  | ArrowFunc
  | BlockExpr
  | NewExpr
  | ThisExpr
  | SuperExpr
  | InterpString
  | WaitForExpr
  | SpawnExpr
  | SetOfExpr
  | GroupExpr;

export interface IntLit extends BaseNode { kind: "IntLit"; value: bigint; }
export interface FloatLit extends BaseNode { kind: "FloatLit"; value: number; }
export interface BigIntLit extends BaseNode { kind: "BigIntLit"; value: bigint; }
export interface DecimalLit extends BaseNode { kind: "DecimalLit"; value: string; }
export interface StringLit extends BaseNode { kind: "StringLit"; parts: StringPart[]; }
export interface BoolLit extends BaseNode { kind: "BoolLit"; value: boolean; }
export interface NothingLit extends BaseNode { kind: "NothingLit"; }
export interface ListLit extends BaseNode { kind: "ListLit"; items: Expr[]; }
export interface MapLit extends BaseNode { kind: "MapLit"; entries: Array<{ key: Expr | string; value: Expr }>; }
export interface SetLit extends BaseNode { kind: "SetLit"; items: Expr[]; }
export interface TupleLit extends BaseNode { kind: "TupleLit"; items: Expr[]; }
export interface Comprehension extends BaseNode {
  kind: "Comprehension";
  expr: Expr;
  clauses: Array<CompClause>;
}
export interface MapComprehension extends BaseNode {
  kind: "MapComprehension";
  keyExpr: Expr;
  valueExpr: Expr;
  clauses: Array<CompClause>;
}
export type CompClause =
  | { kind: "forIn"; varName: string; indexName: string | null; iter: Expr }
  | { kind: "if"; cond: Expr };
export interface RangeExpr extends BaseNode {
  kind: "RangeExpr";
  from: Expr;
  to: Expr | null;
  inclusive: boolean;
  step: Expr | null;
}
export interface IdentExpr extends BaseNode { kind: "IdentExpr"; name: string; }
export interface MemberExpr extends BaseNode { kind: "MemberExpr"; obj: Expr; member: string; }
export interface IndexExpr extends BaseNode { kind: "IndexExpr"; obj: Expr; index: Expr; }
export interface SliceExpr extends BaseNode {
  kind: "SliceExpr";
  obj: Expr;
  from: Expr | null;
  to: Expr | null;
  inclusive: boolean;
  step: Expr | null;
}
export interface CallExpr extends BaseNode {
  kind: "CallExpr";
  callee: Expr;
  args: Arg[];
  callSuper: boolean;
}
export interface Arg { name: string | null; value: Expr; span: Span; }
export interface CommandCall extends BaseNode {
  kind: "CommandCall";
  callee: string;
  args: Arg[];
  withKwargs: boolean;
}
export interface CommandCallStmt extends BaseNode { kind: "CommandCallStmt"; }
export interface BinExpr extends BaseNode {
  kind: "BinExpr";
  op: "+" | "-" | "*" | "/" | "//" | "%" | "**" | "==" | "!=" | "<" | ">" | "<=" | ">=";
  left: Expr;
  right: Expr;
}
export interface LogicalExpr extends BaseNode { kind: "LogicalExpr"; op: "and" | "or"; left: Expr; right: Expr; }
export interface UnaryExpr extends BaseNode { kind: "UnaryExpr"; op: "-"; operand: Expr; }
export interface NotExpr extends BaseNode { kind: "NotExpr"; operand: Expr; }
export interface NullCoalesce extends BaseNode { kind: "NullCoalesce"; left: Expr; right: Expr; }
export interface SafeMemberExpr extends BaseNode { kind: "SafeMemberExpr"; obj: Expr; member: string; }
export interface SafeIndexExpr extends BaseNode { kind: "SafeIndexExpr"; obj: Expr; index: Expr; }
export interface NullAssert extends BaseNode { kind: "NullAssert"; operand: Expr; }
export interface TypeTest extends BaseNode { kind: "TypeTest"; operand: Expr; typeName: string; }
export interface AsCast extends BaseNode { kind: "AsCast"; operand: Expr; typeName: string; }
export interface TypeTestNegated extends BaseNode { kind: "TypeTestNegated"; operand: Expr; typeName: string | null; } // typeName null = "is not nothing"
export interface InExpr extends BaseNode { kind: "InExpr"; item: Expr; container: Expr; }
export interface ContainsExpr extends BaseNode { kind: "ContainsExpr"; container: Expr; item: Expr; }
export interface TernaryIf extends BaseNode { kind: "TernaryIf"; cond: Expr; then: Expr; else: Expr; }
export interface IfExpr extends BaseNode {
  kind: "IfExpr";
  cond: Expr;
  thenStmts: Stmt[];
  elifs: Array<{ cond: Expr; body: Stmt[] }>;
  elseStmts: Stmt[] | null;
}
export interface MatchExpr extends BaseNode { kind: "MatchExpr"; match: MatchStmt; }
/** Multi-statement lambda/block body used as an expression: (x) do ... end do */
export interface BlockExpr extends BaseNode { kind: "BlockExpr"; body: Stmt[]; }
export interface TryExpr extends BaseNode { kind: "TryExpr"; try: TryStmt; }
export interface AsyncExpr extends BaseNode { kind: "AsyncExpr"; body: Stmt[]; }
export interface FuncExpr extends BaseNode { kind: "FuncExpr"; def: FuncDef; }
export interface ArrowFunc extends BaseNode { kind: "ArrowFunc"; params: Param[]; body: Expr; isAsync: boolean; }
export interface NewExpr extends BaseNode { kind: "NewExpr"; className: string; args: Arg[]; typeArg: TypeNode | null; }
export interface ThisExpr extends BaseNode { kind: "ThisExpr"; }
export interface SuperExpr extends BaseNode { kind: "SuperExpr"; member: string; }
export interface InterpString extends BaseNode { kind: "InterpString"; parts: StringPart[]; }
export interface WaitForExpr extends BaseNode { kind: "WaitForExpr"; what: Expr; combinator: "single" | "all" | "any" | "race"; }
export interface SpawnExpr extends BaseNode { kind: "SpawnExpr"; expr: Expr; }
export interface SetOfExpr extends BaseNode { kind: "SetOfExpr"; items: Expr[]; }
export interface GroupExpr extends BaseNode { kind: "GroupExpr"; expr: Expr; }

// ---- Types (annotations) ----

export type TypeNode =
  | { kind: "simple"; name: string; nullable: boolean }
  | { kind: "generic"; name: string; args: TypeNode[]; nullable: boolean }
  | { kind: "function"; params: TypeNode[]; ret: TypeNode | null; nullable: boolean };

// Astaghfirullaaha wa atoobu ilayh.
