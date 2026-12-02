/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript token model. Multi-word natural operators ("divided by", "is equal to") are
 * single tokens (spec 2.5).
 */

export enum Tok {
  // literals
  Int, Float, BigIntLit, DecimalLit, String, RawString, True, False, Nothing,
  // identifiers & keywords
  Ident, Set, Constant, If, Then, Elif, Else, End, While, Until, Repeat, Times,
  For, Each, From, To, Step, By, In, On, Do, Loop, Break, Continue, Match, When,
  Where, DefaultingTo, Otherwise, Try, Catch, Finally, Raise, Use, As, Import,
  Export, Function, Class, Interface, Data, Sealed, Constructor, Property, Of, With, This,
  Super, New, Extends, Implements, Async, Await, WaitFor, Spawn, Parallel,
  Task, Channel, Send, Receive, Yield, YieldFrom, Extension, Start, Print,
  Object, Enum, Call, Swap, Increase, Decrease, Multiply, Divide, Unset, Return,
  Returning, SetOf, And, Or, Not, Assign, RepeatUntil, ForEach,
  // multi-word natural operators
  Plus, Minus, DividedBy, FloorDividedBy, Mod, Power,
  IsEqual, IsNotEqual, IsLess, IsGreater, IsAtMost, IsAtLeast,
  Is, IsNot, IsA, IsIn, NotIn,
  // symbolic operators
  PlusEq, MinusEq, StarEq, SlashEq, QuestionDot, QuestionBracket, QuestionQ,
  Question, BangPost, Arrow, Colon, Comma, Dot, LParen, RParen, LBracket, RBracket,
  LBrace, RBrace, HashBrace, Bang, Semicolon, RangeDotDot, RangeDotDotLt,
  Ellipsis,
  // structural
  Newline, Eof,
}

export interface Token {
  type: Tok;
  value: string;
  line: number;
  column: number;
  /** for String tokens: interpolated parts; null when plain */
  parts: StringPart[] | null;
}

export type StringPart =
  | { kind: "text"; text: string }
  | { kind: "expr"; source: string; line: number; column: number };

export const KEYWORDS = new Set<string>([
  "set", "constant", "if", "then", "elif", "else", "end", "while", "until",
  "repeat", "times", "for", "each", "from", "to", "step", "by", "in", "on",
  "do", "loop", "break", "continue", "match", "when", "where", "defaulting",
  "otherwise", "try", "catch", "finally", "raise", "use", "as", "import",
  "export", "function", "class", "interface", "data", "sealed", "constructor",
  "property", "this", "super", "new", "extends", "implements", "async", "await",
  "wait", "spawn", "parallel", "task", "channel", "send", "receive", "yield",
  "extension", "start", "print", "object", "enum", "call", "swap", "increase",
  "decrease", "multiply", "divide", "unset", "return", "true", "false",
  "nothing", "and", "or", "not", "plus", "minus", "times", "mod", "modulo",
  "power", "equals", "contains", "certainly", "self",
]);

export const MULTIWORD: Array<[string[], Tok]> = [
  // longest phrases first — matching iterates in this order (maximal munch)
  [["is", "less", "than", "or", "equal", "to"], Tok.IsAtMost],
  [["is", "greater", "than", "or", "equal", "to"], Tok.IsAtLeast],
  [["is", "not", "equal", "to"], Tok.IsNotEqual],
  [["to", "the", "power", "of"], Tok.Power],
  [["floor", "divided", "by"], Tok.FloorDividedBy],
  [["yield", "all", "from"], Tok.YieldFrom],
  [["is", "equal", "to"], Tok.IsEqual],
  [["is", "less", "than"], Tok.IsLess],
  [["is", "greater", "than"], Tok.IsGreater],
  [["is", "at", "most"], Tok.IsAtMost],
  [["is", "at", "least"], Tok.IsAtLeast],
  [["defaulting", "to"], Tok.DefaultingTo],
  [["is", "not", "a"], Tok.IsNot],
  [["is", "not", "an"], Tok.IsNot],
  [["divided", "by"], Tok.DividedBy],
  [["safely", "access"], Tok.QuestionDot],
  [["wait", "for"], Tok.WaitFor],
  [["is", "not"], Tok.IsNot],
  [["is", "a"], Tok.IsA],
  [["is", "an"], Tok.IsA],
  [["is", "in"], Tok.IsIn],
  [["not", "in"], Tok.NotIn],
  [["yield", "from"], Tok.YieldFrom],
  [["start", "here"], Tok.Start],
  [["set", "of"], Tok.SetOf],
  [["repeat", "until"], Tok.RepeatUntil],
  [["for", "each"], Tok.ForEach],
];

export const REPEAT_UNTIL: Tok = Tok.RepeatUntil;
export const FOR_EACH: Tok = Tok.ForEach;

export function tokenName(t: Tok): string {
  return Tok[t];
}

// Astaghfirullaaha wa atoobu ilayh.
