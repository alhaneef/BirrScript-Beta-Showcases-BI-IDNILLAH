/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrScript lexer — spec section 2.
 * Handles: comments (# and #= =#), numbers (int/float/bigint/decimal, hex/bin/oct, underscores),
 * strings with interpolation parts, raw and multiline strings, keywords, multi-word natural
 * operators (single tokens), symbolic operators with maximal munch, and newline significance
 * (statement separators, suppressed by line-continuation rules).
 */
import { Tok, Token, StringPart, MULTIWORD, KEYWORDS } from "./token.js";
import { SyntaxError2 } from "./errors.js";

const CONTINUATION_OK = new Set<Tok>([
  Tok.Plus, Tok.Minus, Tok.Times, Tok.DividedBy, Tok.FloorDividedBy, Tok.Mod,
  Tok.Power, Tok.IsEqual, Tok.IsNotEqual, Tok.IsLess, Tok.IsGreater,
  Tok.IsAtMost, Tok.IsAtLeast, Tok.Is, Tok.IsNot, Tok.IsA, Tok.IsIn, Tok.NotIn,
  Tok.And, Tok.Or, Tok.Not, Tok.Comma, Tok.Arrow, Tok.QuestionQ, Tok.QuestionDot,
  Tok.In, Tok.Colon, Tok.Otherwise, Tok.DefaultingTo, Tok.LParen, Tok.LBracket,
  Tok.LBrace, Tok.HashBrace, Tok.With, Tok.Assign,
]);

// `=` plain assignment shares Tok.Assign (declared in enum).

function isDigit(c: string): boolean {
  return c >= "0" && c <= "9";
}
function isIdentStart(c: string): boolean {
  return /[A-Za-z_]/.test(c);
}
function isIdentPart(c: string): boolean {
  return /[A-Za-z0-9_]/.test(c);
}

export class Lexer {
  private src: string;
  private pos = 0;
  private line = 1;
  private col = 1;
  private tokens: Token[] = [];
  private bracketDepth = 0;

  constructor(source: string) {
    this.src = source;
  }

  tokenize(): Token[] {
    while (this.pos < this.src.length) {
      this.step();
    }
    if (this.tokens.length > 0 && this.tokens[this.tokens.length - 1].type !== Tok.Newline) {
      this.push(Tok.Newline, "");
    }
    this.push(Tok.Eof, "");
    return this.tokens;
  }

  private peek(offset = 0): string {
    return this.src[this.pos + offset] ?? "";
  }

  private push(type: Tok, value: string, parts: StringPart[] | null = null, at?: { line: number; column: number }): void {
    // tokens report the position where they START (error messages point at the token)
    this.tokens.push({ type, value, line: at?.line ?? this.line, column: at?.column ?? this.col, parts });
  }

  private advance(n = 1): void {
    for (let i = 0; i < n && this.pos < this.src.length; i++) {
      if (this.src[this.pos] === "\n") {
        this.line++;
        this.col = 1;
      } else {
        this.col++;
      }
      this.pos++;
    }
  }

  private step(): void {
    const c = this.peek();

    // whitespace
    if (c === " " || c === "\t" || c === "\r") {
      this.advance();
      return;
    }

    // newline (statement separator at depth 0 unless continuation)
    if (c === "\n") {
      if (this.bracketDepth === 0) {
        const prev = this.tokens[this.tokens.length - 1];
        const isContinuation =
          prev &&
          (CONTINUATION_OK.has(prev.type) ||
            (prev.type === Tok.Assign && prev.value === "="));
        if (!isContinuation) {
          this.advance();
          // collapse consecutive newlines: only push if last token isn't already Newline
          if (this.tokens.length > 0 && this.tokens[this.tokens.length - 1].type !== Tok.Newline) {
            this.push(Tok.Newline, "");
          }
          return;
        }
      }
      this.advance();
      return;
    }

    // block comments
    if (c === "#" && this.peek(1) === "=") {
      const startLine = this.line;
      const startCol = this.col;
      this.advance(2);
      while (this.pos < this.src.length && !(this.peek() === "=" && this.peek(1) === "#")) {
        this.advance();
      }
      if (this.pos >= this.src.length) {
        // the rest of the file was swallowed — fail loudly instead of silently (spec §11)
        throw new SyntaxError2("unterminated block comment '#= ... =#'").withPosition({ line: startLine, column: startCol });
      }
      this.advance(2);
      return;
    }

    // set literal #{ (must be checked before line comment)
    if (c === "#" && this.peek(1) === "{") {
      this.push(Tok.HashBrace, "#{");
      this.advance(2);
      this.bracketDepth++;
      return;
    }

    // line comments
    if (c === "#") {
      while (this.pos < this.src.length && this.peek() !== "\n") this.advance();
      return;
    }

    // strings: triple quotes first, then raw, then plain
    if (this.src.startsWith('"""', this.pos) || this.src.startsWith("'''", this.pos)) {
      this.lexString(this.peek(), false, true);
      return;
    }
    if ((c === "r" || c === "R") && (this.peek(1) === '"' || this.peek(1) === "'")) {
      this.advance();
      this.lexString(this.peek(), true, false);
      return;
    }
    if (c === "'" || c === '"') {
      this.lexString(c, false, false);
      return;
    }

    // numbers
    if (isDigit(c) || (c === "." && isDigit(this.peek(1)))) {
      this.lexNumber();
      return;
    }

    // identifiers / keywords / multiword
    if (isIdentStart(c)) {
      this.lexWord();
      return;
    }

    // symbolic operators
    this.lexSymbol();
  }

  /** Validate a \u escape's hex digits and append the decoded character (spec §2.4). */
  private appendCodePoint(hex: string, line: number, column: number, out: (s: string) => void): void {
    if (!/^[0-9a-fA-F]+$/.test(hex)) {
      throw new SyntaxError2(`invalid unicode escape '\\u${hex}' — expected hexadecimal digits`).withPosition({ line, column });
    }
    const cp = parseInt(hex, 16);
    if (cp > 0x10ffff) {
      throw new SyntaxError2(`unicode escape '\\u{${hex}}' is out of range (max U+10FFFF)`).withPosition({ line, column });
    }
    out(String.fromCodePoint(cp));
  }

  private lexString(quote: string, raw: boolean, triple: boolean): void {
    const startLine = this.line;
    const startCol = this.col;
    this.advance(triple ? 3 : 1);
    let text = "";
    const parts: StringPart[] = [];
    const flush = () => {
      if (text.length > 0) {
        parts.push({ kind: "text", text });
        text = "";
      }
    };

    while (this.pos < this.src.length) {
      if (triple) {
        if (this.src.startsWith(quote + quote + quote, this.pos)) {
          this.advance(3);
          flush();
          this.push(Tok.String, "", parts, { line: startLine, column: startCol });
          return;
        }
      } else if (this.peek() === quote) {
        this.advance();
        flush();
        this.push(Tok.String, "", parts, { line: startLine, column: startCol });
        return;
      }
      if (this.peek() === "\n" && !triple) {
        throw new SyntaxError2("unterminated string literal").withPosition(
          { line: startLine, column: startCol },
        );
      }

      if (!raw && this.peek() === "\\") {
        this.advance();
        const esc = this.peek();
        switch (esc) {
          case "n": text += "\n"; this.advance(); break;
          case "t": text += "\t"; this.advance(); break;
          case "r": text += "\r"; this.advance(); break;
          case "0": text += "\0"; this.advance(); break;
          case "\\": text += "\\"; this.advance(); break;
          case "'": text += "'"; this.advance(); break;
          case '"': text += '"'; this.advance(); break;
          case "{": text += "{"; this.advance(); break;
          case "}": text += "}"; this.advance(); break;
          case "u": {
            this.advance();
            if (this.peek() === "{") {
              this.advance();
              let hex = "";
              while (this.peek() !== "}" && this.pos < this.src.length) {
                hex += this.peek();
                this.advance();
              }
              if (this.pos >= this.src.length) {
                throw new SyntaxError2("unterminated unicode escape '\\u{' — expected '}'").withPosition({ line: startLine, column: startCol });
              }
              this.advance(); // }
              this.appendCodePoint(hex, startLine, startCol, s => (text += s));
            } else {
              let hex = "";
              for (let i = 0; i < 4; i++) {
                hex += this.peek();
                this.advance();
              }
              this.appendCodePoint(hex, startLine, startCol, s => (text += s));
            }
            break;
          }
          default:
            text += esc;
            this.advance();
        }
        continue;
      }

      if (!raw && this.peek() === "{" && this.peek(1) !== "{" && this.peek(1) !== "}") {
        // interpolation part
        flush();
        const exprLine = this.line;
        const exprCol = this.col;
        this.advance(); // {
        let depth = 1;
        let exprSrc = "";
        while (this.pos < this.src.length && depth > 0) {
          const ch = this.peek();
          if (ch === "{") depth++;
          else if (ch === "}") {
            depth--;
            if (depth === 0) break;
          }
          if (ch === quote && depth === 1) {
            // nested string inside interpolation: copy verbatim until close
            exprSrc += ch;
            this.advance();
            while (this.pos < this.src.length && this.peek() !== quote) {
              if (this.peek() === "\\") {
                exprSrc += this.peek() + this.peek(1);
                this.advance(2);
              } else {
                exprSrc += this.peek();
                this.advance();
              }
            }
            exprSrc += quote;
            this.advance();
            continue;
          }
          exprSrc += ch;
          this.advance();
        }
        if (depth !== 0) {
          throw new SyntaxError2("unterminated interpolation '{' in string").withPosition({
            line: exprLine,
            column: exprCol,
          });
        }
        this.advance(); // closing }
        parts.push({ kind: "expr", source: exprSrc, line: exprLine, column: exprCol });
        continue;
      }

      text += this.peek();
      this.advance();
    }
    throw new SyntaxError2("unterminated string literal").withPosition({
      line: startLine,
      column: startCol,
    });
  }

  private lexNumber(): void {
    const start = this.pos;
    const startLine = this.line;
    const startCol = this.col;

    // note: peek(1) returns "" past end-of-file; "" is contained in every string,
    // so guard it explicitly or a trailing "0" at EOF becomes a "malformed" literal
    const baseChar = this.peek(1);
    if (this.peek() === "0" && baseChar !== "" && "xXbBoO".includes(baseChar)) {
      const base = { x: 16, b: 2, o: 8 }[this.peek(1).toLowerCase()]!;
      this.advance(2);
      let digits = "";
      while (/[0-9a-fA-F_]/.test(this.peek())) {
        digits += this.peek();
        this.advance();
      }
      const cleaned = digits.replace(/_/g, "");
      if (cleaned.length === 0) {
        throw new SyntaxError2("malformed numeric literal").withPosition({ line: startLine, column: startCol });
      }
      this.push(Tok.Int, BigInt(parseInt(cleaned, base)).toString(), null, { line: startLine, column: startCol });
      return;
    }

    let seenDot = false;
    let seenExp = false;
    while (this.pos < this.src.length) {
      const ch = this.peek();
      if (isDigit(ch) || ch === "_") {
        this.advance();
      } else if (ch === "." && !seenDot && !seenExp && isDigit(this.peek(1))) {
        seenDot = true;
        this.advance();
      } else if (ch === "." && !seenDot && this.peek(1) === ".") {
        break; // range operator after int: 1..10
      } else if ((ch === "e" || ch === "E") && !seenExp && isDigit(this.peek(1))) {
        seenExp = true;
        this.advance();
      } else if ((ch === "e" || ch === "E") && !seenExp && (this.peek(1) === "+" || this.peek(1) === "-") && isDigit(this.peek(2))) {
        seenExp = true;
        this.advance(2);
      } else {
        break;
      }
    }

    const raw = this.src.slice(start, this.pos);
    const cleaned = raw.replace(/_/g, "");
    if (this.peek() === "n" && !seenDot) {
      this.advance();
      this.push(Tok.BigIntLit, cleaned, null, { line: startLine, column: startCol });
      return;
    }
    if (this.peek() === "d" && !seenExp) {
      this.advance();
      this.push(Tok.DecimalLit, cleaned, null, { line: startLine, column: startCol });
      return;
    }
    if (seenDot || seenExp) {
      this.push(Tok.Float, cleaned, null, { line: startLine, column: startCol });
    } else {
      this.push(Tok.Int, cleaned, null, { line: startLine, column: startCol });
    }
  }

  private lexWord(): void {
    const startLine = this.line;
    const startCol = this.col;
    // after a dot the next word is a member name — never a keyword or multiword phrase
    const afterDot = this.tokens.length > 0 && this.tokens[this.tokens.length - 1].type === Tok.Dot;
    // try multiword phrases first (longest match)
    if (!afterDot) {
    const words: string[] = [];
    let scanPos = this.pos;
    for (let i = 0; i < 8; i++) {
      if (!isIdentStart(this.src[scanPos])) break;
      let w = "";
      while (scanPos < this.src.length && isIdentPart(this.src[scanPos])) {
        w += this.src[scanPos];
        scanPos++;
      }
      words.push(w);
      // skip whitespace/newline? multiword phrases do not cross newlines
      while (scanPos < this.src.length && (this.src[scanPos] === " " || this.src[scanPos] === "\t")) scanPos++;
      if (this.src[scanPos] === "#") break; // comment interrupts phrase
    }

    for (const [phrase, type] of MULTIWORD) {
      if (words.length >= phrase.length && phrase.every((w, i) => words[i] === w)) {
        // do NOT match multiword if a longer phrase could also match later in list order;
        // MULTIWORD is ordered longest-first for overlapping entries.
        this.advanceWords(phrase.length);
        this.push(type, phrase.join(" "));
        return;
      }
    }
    } // end !afterDot

    // single word
    let word = "";
    while (this.pos < this.src.length && isIdentPart(this.peek())) {
      word += this.peek();
      this.advance();
    }

    // after a dot, a word is ALWAYS a member name (e.g. list.contains(x), range.step(2)) —
    // keywords are legal member names, so suppress keyword and multiword matching there
    const lastTok = this.tokens.length > 0 ? this.tokens[this.tokens.length - 1] : null;
    if (lastTok !== null && lastTok.type === Tok.Dot) {
      this.push(Tok.Ident, word, null, { line: startLine, column: startCol });
      return;
    }

    const tok = singleKeyword(word);
    if (tok !== null) {
      // `equals` and `set` are both keywords and global builtins; when directly
      // followed by a call parenthesis they must lex as identifiers so
      // `equals(a, b)` / `set([1, 2])` reach the builtins instead of a syntax error
      if ((word === "equals" && tok === Tok.IsEqual) || (word === "set" && tok === Tok.Set)) {
        let scan = this.pos;
        while (scan < this.src.length && (this.src[scan] === " " || this.src[scan] === "\t")) scan++;
        if (this.src[scan] === "(") {
          this.push(Tok.Ident, word, null, { line: startLine, column: startCol });
          return;
        }
      }
      this.push(tok, word, null, { line: startLine, column: startCol });
      return;
    }
    this.push(Tok.Ident, word, null, { line: startLine, column: startCol });
  }

  private advanceWords(n: number): void {
    for (let i = 0; i < n; i++) {
      while (this.pos < this.src.length && isIdentPart(this.peek())) this.advance();
      while (this.pos < this.src.length && (this.peek() === " " || this.peek() === "\t")) this.advance();
    }
  }

  private lexSymbol(): void {
    const c = this.peek();
    const c2 = this.peek(1);
    const two = c + c2;
    const three = c + c2 + this.peek(2);
    const startLine = this.line;
    const startCol = this.col;

    const tryPush = (type: Tok, len: number, trackBracket = false): void => {
      const value = this.src.slice(this.pos, this.pos + len);
      this.advance(len);
      this.push(type, value, null, { line: startLine, column: startCol });
      if (trackBracket) {
        if (type === Tok.LParen || type === Tok.LBracket || type === Tok.LBrace || type === Tok.HashBrace) this.bracketDepth++;
        if (type === Tok.RParen || type === Tok.RBracket || type === Tok.RBrace) this.bracketDepth = Math.max(0, this.bracketDepth - 1);
      }
    };

    // three-character operators must be checked before two-character prefixes
    // ("..<" and "..." would otherwise lex as "." + ".<" / "." + "..")
    switch (three) {
      case "..<": return tryPush(Tok.RangeDotDotLt, 3);
      case "...": return tryPush(Tok.Ellipsis, 3);
    }

    switch (two) {
      case "**": return tryPush(Tok.Power, 2);
      case "//": return tryPush(Tok.FloorDividedBy, 2);
      case "+=": return tryPush(Tok.PlusEq, 2);
      case "-=": return tryPush(Tok.MinusEq, 2);
      case "*=": return tryPush(Tok.StarEq, 2);
      case "/=": return tryPush(Tok.SlashEq, 2);
      case "==": return tryPush(Tok.IsEqual, 2);
      case "!=": return tryPush(Tok.IsNotEqual, 2);
      case "<=": return tryPush(Tok.IsAtMost, 2);
      case ">=": return tryPush(Tok.IsAtLeast, 2);
      case "?.": return tryPush(Tok.QuestionDot, 2);
      case "??": return tryPush(Tok.QuestionQ, 2);
      case "..": return tryPush(Tok.RangeDotDot, 2);
      case "->": return tryPush(Tok.Arrow, 2);
    }

    switch (c) {
      case "+": return tryPush(Tok.Plus, 1);
      case "-": return tryPush(Tok.Minus, 1);
      case "*": return tryPush(Tok.Times, 1);
      case "/": return tryPush(Tok.DividedBy, 1);
      case "%": return tryPush(Tok.Mod, 1);
      case "<": return tryPush(Tok.IsLess, 1);
      case ">": return tryPush(Tok.IsGreater, 1);
      case "=": return tryPush(Tok.Assign, 1);
      case "!": return tryPush(Tok.Bang, 1);
      case "?":
        if (c2 === "[") return tryPush(Tok.QuestionBracket, 2, true);
        return tryPush(Tok.Question, 1);
      case ":": return tryPush(Tok.Colon, 1);
      case ",": return tryPush(Tok.Comma, 1);
      case ".": return tryPush(Tok.Dot, 1);
      case "(": return tryPush(Tok.LParen, 1, true);
      case ")": return tryPush(Tok.RParen, 1, true);
      case "[": return tryPush(Tok.LBracket, 1, true);
      case "]": return tryPush(Tok.RBracket, 1, true);
      case "{": return tryPush(Tok.LBrace, 1, true);
      case "}": return tryPush(Tok.RBrace, 1, true);
      case ";": return tryPush(Tok.Semicolon, 1);
      default:
        throw new SyntaxError2(`unexpected character '${c}'`).withPosition({ line: this.line, column: this.col });
    }
  }
}

function singleKeyword(word: string): Tok | null {
  switch (word) {
    case "true": return Tok.True;
    case "false": return Tok.False;
    case "nothing": return Tok.Nothing;
    case "and": return Tok.And;
    case "or": return Tok.Or;
    case "not": return Tok.Not;
    case "is": return Tok.Is; // bare `is`: type tests and `is nothing` (multiword forms matched earlier)
    case "plus": return Tok.Plus;
    case "minus": return Tok.Minus;
    case "times": return Tok.Times;
    case "mod": case "modulo": return Tok.Mod;
    case "power": return Tok.Power;
    case "equals": return Tok.IsEqual;
    case "contains": return Tok.IsIn; // reversed meaning handled by parser
    case "certainly": return Tok.BangPost;
    case "set": return Tok.Set;
    case "constant": return Tok.Constant;
    case "if": return Tok.If;
    case "then": return Tok.Then;
    case "elif": return Tok.Elif;
    case "else": return Tok.Else;
    case "end": return Tok.End;
    case "while": return Tok.While;
    case "until": return Tok.Until;
    case "repeat": return Tok.Repeat;
    case "times": return Tok.Times;
    case "for": return Tok.For;
    case "each": return Tok.Each;
    case "from": return Tok.From;
    case "to": return Tok.To;
    case "step": return Tok.Step;
    case "by": return Tok.By;
    case "in": return Tok.In;
    case "on": return Tok.On;
    case "do": case "doing": return Tok.Do;
    case "loop": return Tok.Loop;
    case "break": return Tok.Break;
    case "continue": return Tok.Continue;
    case "match": return Tok.Match;
    case "when": return Tok.When;
    case "where": return Tok.Where;
    case "defaulting": return Tok.DefaultingTo;
    case "otherwise": return Tok.Otherwise;
    case "try": return Tok.Try;
    case "catch": return Tok.Catch;
    case "finally": return Tok.Finally;
    case "raise": return Tok.Raise;
    case "use": return Tok.Use;
    case "as": return Tok.As;
    case "import": return Tok.Import;
    case "export": return Tok.Export;
    case "function": return Tok.Function;
    case "class": return Tok.Class;
    case "interface": return Tok.Interface;
    case "data": return Tok.Data;
    case "sealed": return Tok.Sealed;
    case "constructor": return Tok.Constructor;
    case "property": return Tok.Property;
    case "of": return Tok.Of;
    case "with": return Tok.With;
    case "this": return Tok.This;
    case "self": return Tok.This;
    case "super": return Tok.Super;
    case "new": return Tok.New;
    case "extends": return Tok.Extends;
    case "implements": return Tok.Implements;
    case "async": return Tok.Async;
    case "await": return Tok.WaitFor;
    case "wait": return Tok.WaitFor;
    case "spawn": return Tok.Spawn;
    case "parallel": return Tok.Parallel;
    case "task": return Tok.Task;
    case "channel": return Tok.Channel;
    case "send": return Tok.Send;
    case "receive": return Tok.Receive;
    case "yield": return Tok.Yield;
    case "extension": return Tok.Extension;
    case "start": return Tok.Start;
    case "print": return Tok.Ident; // print is a builtin function, not a keyword
    case "object": return Tok.Object;
    case "enum": return Tok.Enum;
    case "call": return Tok.Call;
    case "swap": return Tok.Swap;
    case "increase": return Tok.Increase;
    case "decrease": return Tok.Decrease;
    case "multiply": return Tok.Multiply;
    case "divide": return Tok.Divide;
    case "unset": return Tok.Unset;
    case "return": return Tok.Return;
    case "returning": return Tok.Returning;
    default: return null;
  }
}

export function tokenize(source: string): Token[] {
  return new Lexer(source).tokenize();
}

// Astaghfirullaaha wa atoobu ilayh.
