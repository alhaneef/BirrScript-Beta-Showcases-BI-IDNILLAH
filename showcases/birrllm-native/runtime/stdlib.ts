/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * Standard library modules (spec section 12): std/math, std/random, std/string, std/json,
 * std/time, std/fs, std/io, std/http, std/args, std/env, std/base64, std/hash, std/itertools.
 * Capability-gated modules enforce the security model.
 */
import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as pathMod from "node:path";
import * as crypto from "node:crypto";
import { Interpreter } from "./interpreter.js";
import { BirrModule, BirrList, BirrMap, BirrSet, BirrTuple, BirrRange, BirrFunctionValue, BirrV, BirrFile, GeneratorValue, mapKeyOf, toDisplayString, toRepr, typeofValue, truthy, MAX_MATERIALIZED } from "./values.js";
import { BirrError, ValueError, TypeError2, PermissionError, FileNotFoundError, NetworkError, FileError, IndexError, wrapNative } from "./errors.js";
import { tokenize } from "./lexer.js";
import { Parser } from "./parser.js";

type Impl = (args: BirrV[]) => BirrV | Promise<BirrV>;

function fn(name: string, impl: Impl): BirrFunctionValue {
  return new BirrFunctionValue(name, [], null, null, null, false, false, async (args: BirrV[]) => {
    try {
      return await impl(args);
    } catch (e) {
      if (e instanceof BirrError) throw e;
      // native host errors (ENOENT, JSON syntax, ...) surface as proper BirrErrors
      throw wrapNative(e);
    }
  });
}
function arg(args: BirrV[], i: number): BirrV {
  return i < args.length ? args[i] : null;
}
function s(v: BirrV, what: string): string {
  if (typeof v === "string") return v;
  throw new TypeError2(`${what} must be a String, got ${typeofValue(v)}`);
}

// ---- deterministic seeded PRNG (resource-light LCG; spec determinism rule) ----
class BirrRandom {
  private state: bigint;
  constructor(seed: bigint | null = null) {
    this.state = seed ?? BigInt(Date.now()) ^ BigInt(Math.floor(Math.random() * 2 ** 31));
  }
  next(): number {
    this.state = (this.state * 6364136223846793005n + 1442695040888963407n) & 0xffffffffffffffffn;
    return Number(this.state >> 11n) / (2 ** 53);
  }
  int(min: number, max: number): bigint {
    return BigInt(Math.floor(this.next() * (max - min + 1)) + min);
  }
}

// ---- File resource for `use file to open(...)` — BirrFile lives in values.ts; host supplies the IO adapter ----
const nodeFileIO = {
  openSync(path: string, mode: string): unknown {
    return fs.openSync(path, mode as fs.OpenMode);
  },
  readAllSync(path: string): string {
    return fs.readFileSync(path, "utf8");
  },
  writeSync(fd: unknown, text: string): void {
    fs.writeFileSync(fd as number, text, "utf8");
  },
  closeSync(fd: unknown): void {
    fs.closeSync(fd as number);
  },
};

export function buildStdlibModule(name: string, interp: Interpreter): BirrModule | null {
  const exports = new Map<string, BirrV>();
  const mod = new BirrModule(`std/${name}`, exports);
  const def = (k: string, v: BirrV): void => { exports.set(k, v); };
  const needCap = (cap: string): void => {
    if (!interp.capabilities.has(cap)) {
      throw new PermissionError(`capability '${cap}' is not granted to this program`);
    }
  };

  switch (name) {
    case "math": {
      def("sqrt", fn("sqrt", (a) => Math.sqrt(Number(arg(a, 0)))));
      def("cbrt", fn("cbrt", (a) => Math.cbrt(Number(arg(a, 0)))));
      def("abs", fn("abs", (a) => Math.abs(Number(arg(a, 0)))));
      def("floor", fn("floor", (a) => BigInt(Math.floor(Number(arg(a, 0))))));
      def("ceil", fn("ceil", (a) => BigInt(Math.ceil(Number(arg(a, 0))))));
      def("round", fn("round", (a) => BigInt(Math.round(Number(arg(a, 0))))));
      def("pow", fn("pow", (a) => Math.pow(Number(arg(a, 0)), Number(arg(a, 1)))));
      def("exp", fn("exp", (a) => Math.exp(Number(arg(a, 0)))));
      def("log", fn("log", (a) => Math.log(Number(arg(a, 0)))));
      def("log2", fn("log2", (a) => Math.log2(Number(arg(a, 0)))));
      def("log10", fn("log10", (a) => Math.log10(Number(arg(a, 0)))));
      def("sin", fn("sin", (a) => Math.sin(Number(arg(a, 0)))));
      def("cos", fn("cos", (a) => Math.cos(Number(arg(a, 0)))));
      def("tan", fn("tan", (a) => Math.tan(Number(arg(a, 0)))));
      def("asin", fn("asin", (a) => Math.asin(Number(arg(a, 0)))));
      def("acos", fn("acos", (a) => Math.acos(Number(arg(a, 0)))));
      def("atan", fn("atan", (a) => Math.atan(Number(arg(a, 0)))));
      def("atan2", fn("atan2", (a) => Math.atan2(Number(arg(a, 0)), Number(arg(a, 1)))));
      def("hypot", fn("hypot", (a) => Math.hypot(...a.map(Number))));
      def("isNaN", fn("isNaN", (a) => Number.isNaN(Number(arg(a, 0)))));
      def("isFinite", fn("isFinite", (a) => Number.isFinite(Number(arg(a, 0)))));
      def("factorial", fn("factorial", (a) => {
        const n = Number(arg(a, 0));
        if (n < 0 || !Number.isInteger(n)) throw new ValueError("factorial expects a non-negative Int");
        let r = 1n;
        for (let i = 2; i <= n; i++) r *= BigInt(i);
        return r;
      }));
      const gcd2 = (a: bigint, b: bigint): bigint => b === 0n ? a : gcd2(b, a % b);
      def("gcd", fn("gcd", (a) => gcd2(BigInt(arg(a, 0) as bigint), BigInt(arg(a, 1) as bigint))));
      def("lcm", fn("lcm", (a) => {
        const x = BigInt(arg(a, 0) as bigint);
        const y = BigInt(arg(a, 1) as bigint);
        return (x * y) / gcd2(x, y);
      }));
      def("toRadians", fn("toRadians", (a) => (Number(arg(a, 0)) * Math.PI) / 180));
      def("toDegrees", fn("toDegrees", (a) => (Number(arg(a, 0)) * 180) / Math.PI));
      def("pi", Math.PI);
      def("e", Math.E);
      def("tau", Math.PI * 2);
      def("inf", Infinity);
      def("nan", NaN);
      return mod;
    }
    case "random": {
      const rng = new BirrRandom();
      def("seed", fn("seed", (a) => {
        const sv = arg(a, 0);
        (rng as unknown as { state: bigint }).state = typeof sv === "bigint" ? sv : BigInt(Math.floor(Number(sv)));
        return null;
      }));
      def("int", fn("int", (a) => rng.int(Number(arg(a, 0)), Number(arg(a, 1)))));
      def("float", fn("float", () => rng.next()));
      def("choice", fn("choice", (a) => {
        const l = arg(a, 0);
        if (!(l instanceof BirrList) || l.items.length === 0) throw new ValueError("choice expects a non-empty list");
        return l.items[Number(rng.int(0, l.items.length - 1))]!;
      }));
      def("sample", fn("sample", (a) => {
        const l = arg(a, 0);
        if (!(l instanceof BirrList)) throw new ValueError("sample expects a list");
        const n = Number(arg(a, 1));
        const pool = [...l.items];
        const out: BirrV[] = [];
        for (let i = 0; i < n && pool.length > 0; i++) {
          out.push(pool.splice(Number(rng.int(0, pool.length - 1)), 1)[0]!);
        }
        return new BirrList(out);
      }));
      def("shuffle", fn("shuffle", (a) => {
        const l = arg(a, 0);
        if (!(l instanceof BirrList)) throw new ValueError("shuffle expects a list");
        const items = [...l.items];
        for (let i = items.length - 1; i > 0; i--) {
          const j = Number(rng.int(0, i));
          [items[i], items[j]] = [items[j]!, items[i]!];
        }
        return new BirrList(items);
      }));
      def("uuid", fn("uuid", () => crypto.randomUUID()));
      return mod;
    }
    case "string": {
      const strCount = (v: BirrV, what: string): number => {
        const n = Math.trunc(Number(v));
        if (Number.isNaN(n)) throw new TypeError2(`${what} must be a non-negative integer, got ${typeofValue(v)}`);
        if (n < 0) throw new ValueError(`${what} cannot be negative, got ${n}`);
        if (n > MAX_MATERIALIZED) throw new ValueError(`${what} ${n} exceeds the safe cap of ${MAX_MATERIALIZED}`);
        return n;
      };
      def("pad", fn("pad", (a) => s(arg(a, 0), "value").padStart(strCount(arg(a, 1) ?? 0, "pad length"))));
      def("truncate", fn("truncate", (a) => {
        const str = s(arg(a, 0), "value");
        const n = Number(arg(a, 1));
        return str.length <= n ? str : str.slice(0, Math.max(0, n - 1)) + "…";
      }));
      def("slug", fn("slug", (a) => s(arg(a, 0), "value").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")));
      def("camelCase", fn("camelCase", (a) => {
        const parts = s(arg(a, 0), "value").split(/[\s_-]+/).filter(Boolean);
        return parts.map((p, i) => i === 0 ? p.toLowerCase() : p[0]!.toUpperCase() + p.slice(1).toLowerCase()).join("");
      }));
      def("snakeCase", fn("snakeCase", (a) => s(arg(a, 0), "value").replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[\s-]+/g, "_").toLowerCase()));
      def("kebabCase", fn("kebabCase", (a) => s(arg(a, 0), "value").replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[\s_]+/g, "-").toLowerCase()));
      def("join", fn("join", (a) => {
        const l = arg(a, 0);
        if (!(l instanceof BirrList)) throw new TypeError2("join expects a list");
        return l.items.map(x => toDisplayString(x)).join(s(arg(a, 1), "separator"));
      }));
      def("mask", fn("mask", (a) => "*".repeat(strCount(arg(a, 1) ?? 4, "mask length"))));
      def("repeat", fn("repeat", (a) => s(arg(a, 0), "value").repeat(strCount(arg(a, 1), "repeat count"))));
      return mod;
    }
    case "json": {
      const toJson = (v: BirrV): unknown => {
        if (v === null) return null;
        if (typeof v === "boolean" || typeof v === "number") return v;
        if (typeof v === "bigint") return Number(v);
        if (typeof v === "string") return v;
        if (v instanceof BirrList) return v.items.map(toJson);
        if (v instanceof BirrTuple) return v.items.map(toJson);
        if (v instanceof BirrMap) {
          const o: Record<string, unknown> = {};
          for (const { key, value } of v.entries.values()) o[toDisplayString(key)] = toJson(value);
          return o;
        }
        if (v instanceof BirrSet) return [...v.entries.values()].map(toJson);
        return toDisplayString(v);
      };
      const fromJson = (v: unknown): BirrV => {
        if (v === null || v === undefined) return null;
        if (typeof v === "boolean") return v;
        if (typeof v === "number") return Number.isInteger(v) ? BigInt(v) : v;
        if (typeof v === "string") return v;
        if (Array.isArray(v)) return new BirrList(v.map(fromJson));
        if (typeof v === "object") {
          const m = new BirrMap();
          for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
            m.entries.set(mapKeyOf(k), { key: k, value: fromJson(val) });
          }
          return m;
        }
        return null;
      };
      def("parse", fn("parse", (a) => fromJson(JSON.parse(s(arg(a, 0), "json text")))));
      def("stringify", fn("stringify", (a) => {
        const pretty = arg(a, 1);
        return JSON.stringify(toJson(arg(a, 0)), null, pretty ? 2 : undefined) ?? "nothing";
      }));
      return mod;
    }
    case "time": {
      needCap("io");
      def("now", fn("now", () => new Date().toISOString()));
      def("timestamp", fn("timestamp", () => BigInt(Date.now())));
      def("sleep", fn("sleep", async (a) => {
        await new Promise<void>(r => setTimeout(r, Number(arg(a, 0) ?? 0)));
        return null;
      }));
      def("datetime", fn("datetime", (a) => {
        const ms = typeof arg(a, 0) === "bigint" ? Number(arg(a, 0)) : Date.now();
        const d = new Date(ms);
        const m = new BirrMap();
        const set = (k: string, v: BirrV): void => { m.entries.set(mapKeyOf(k), { key: k, value: v }); };
        set("year", BigInt(d.getUTCFullYear()));
        set("month", BigInt(d.getUTCMonth() + 1));
        set("day", BigInt(d.getUTCDate()));
        set("hour", BigInt(d.getUTCHours()));
        set("minute", BigInt(d.getUTCMinutes()));
        set("second", BigInt(d.getUTCSeconds()));
        set("millisecond", BigInt(d.getUTCMilliseconds()));
        set("weekday", BigInt(d.getUTCDay()));
        set("iso", d.toISOString());
        return m;
      }));
      def("format", fn("format", (a) => {
        const ms = typeof arg(a, 0) === "bigint" ? Number(arg(a, 0)) : Date.now();
        const d = new Date(ms);
        const fmt = s(arg(a, 1) ?? "ISO", "format");
        if (fmt === "ISO") return d.toISOString();
        if (fmt === "date") return d.toISOString().slice(0, 10);
        if (fmt === "time") return d.toISOString().slice(11, 19);
        return d.toISOString();
      }));
      def("measure", fn("measure", async (a) => {
        const f = arg(a, 0);
        if (!(f instanceof BirrFunctionValue)) throw new TypeError2("measure expects a function");
        const t0 = Date.now();
        await interp.callFunction(f, [], null);
        return BigInt(Date.now() - t0);
      }));
      return mod;
    }
    case "fs": {
      needCap("fs");
      def("readText", fn("readText", (a) => fs.readFileSync(s(arg(a, 0), "path"), "utf8")));
      def("writeText", fn("writeText", (a) => {
        fs.writeFileSync(s(arg(a, 0), "path"), s(arg(a, 1), "content"), "utf8");
        return null;
      }));
      def("appendText", fn("appendText", (a) => {
        fs.appendFileSync(s(arg(a, 0), "path"), s(arg(a, 1), "content"), "utf8");
        return null;
      }));
      def("exists", fn("exists", (a) => fs.existsSync(s(arg(a, 0), "path"))));
      def("isFile", fn("isFile", (a) => fs.statSync(s(arg(a, 0), "path")).isFile()));
      def("isDir", fn("isDir", (a) => fs.statSync(s(arg(a, 0), "path")).isDirectory()));
      def("listDir", fn("listDir", (a) => new BirrList(fs.readdirSync(s(arg(a, 0), "path")))));
      def("mkdir", fn("mkdir", (a) => {
        fs.mkdirSync(s(arg(a, 0), "path"), { recursive: false });
        return null;
      }));
      def("mkdirs", fn("mkdirs", (a) => {
        fs.mkdirSync(s(arg(a, 0), "path"), { recursive: true });
        return null;
      }));
      def("remove", fn("remove", (a) => {
        fs.unlinkSync(s(arg(a, 0), "path"));
        return null;
      }));
      def("removeTree", fn("removeTree", (a) => {
        fs.rmSync(s(arg(a, 0), "path"), { recursive: true, force: true });
        return null;
      }));
      def("copy", fn("copy", (a) => {
        fs.copyFileSync(s(arg(a, 0), "source"), s(arg(a, 1), "destination"));
        return null;
      }));
      def("move", fn("move", (a) => {
        fs.renameSync(s(arg(a, 0), "source"), s(arg(a, 1), "destination"));
        return null;
      }));
      def("stat", fn("stat", (a) => {
        const st = fs.statSync(s(arg(a, 0), "path"));
        const m = new BirrMap();
        const set = (k: string, v: BirrV): void => { m.entries.set(mapKeyOf(k), { key: k, value: v }); };
        set("size", BigInt(st.size));
        set("isFile", st.isFile());
        set("isDir", st.isDirectory());
        set("modified", BigInt(st.mtimeMs));
        return m;
      }));
      def("cwd", fn("cwd", () => process.cwd()));
      def("join", fn("join", (a) => pathMod.join(...a.filter(x => typeof x === "string"))));
      def("glob", fn("glob", (a) => {
        const pattern = s(arg(a, 0), "pattern");
        const dir = arg(a, 1) ? s(arg(a, 1), "directory") : ".";
        // simple glob: * within segments, ** across segments (recursive scan)
        const out: string[] = [];
        const scan = (dirPath: string): void => {
          let entries: fs.Dirent[];
          try {
            entries = fs.readdirSync(dirPath, { withFileTypes: true });
          } catch {
            return;
          }
          for (const e of entries) {
            const full = pathMod.join(dirPath, e.name);
            if (e.isDirectory()) scan(full);
            if (simpleGlobMatch(pattern, full)) out.push(full);
          }
        };
        scan(dir);
        return new BirrList(out.sort());
      }));
      def("open", fn("open", (a) => new BirrFile(s(arg(a, 0), "path"), arg(a, 1) ? s(arg(a, 1), "mode") : "r", nodeFileIO)));
      return mod;
    }
    case "io": {
      needCap("io");
      def("readLine", fn("readLine", async () => {
        const chunks: string[] = [];
        for await (const chunk of process.stdin) {
          const text = typeof chunk === "string" ? chunk : (chunk as Buffer).toString("utf8");
          if (text.includes("\n")) {
            chunks.push(text.slice(0, text.indexOf("\n")));
            return chunks.join("");
          }
          chunks.push(text);
        }
        return chunks.length > 0 ? chunks.join("") : null;
      }));
      def("readAllInput", fn("readAllInput", async () => {
        const chunks: Buffer[] = [];
        for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
        return Buffer.concat(chunks).toString("utf8");
      }));
      return mod;
    }
    case "http": {
      needCap("http");
      const request = async (method: string, url: string, body: BirrV | null, headers: BirrMap | null): Promise<BirrV> => {
        try {
          const h: Record<string, string> = {};
          if (headers instanceof BirrMap) {
            for (const { key, value } of headers.entries.values()) h[toDisplayString(key)] = toDisplayString(value);
          }
          const res = await fetch(url, {
            method,
            headers: h,
            body: body === null || method === "GET" ? undefined : toDisplayString(body),
          });
          const text = await res.text();
          const m = new BirrMap();
          const set = (k: string, v: BirrV): void => { m.entries.set(mapKeyOf(k), { key: k, value: v }); };
          set("status", BigInt(res.status));
          set("ok", res.ok);
          set("body", text);
          set("headers", (() => {
            const hm = new BirrMap();
            res.headers.forEach((v, k) => hm.entries.set(mapKeyOf(k), { key: k, value: v }));
            return hm;
          })());
          return m;
        } catch (e) {
          throw new NetworkError(`${method} ${url} failed: ${(e as Error).message}`);
        }
      };
      def("get", fn("get", async (a) => await request("GET", s(arg(a, 0), "url"), null, arg(a, 1) as BirrMap | null)));
      def("post", fn("post", async (a) => await request("POST", s(arg(a, 0), "url"), arg(a, 1), arg(a, 2) as BirrMap | null)));
      def("put", fn("put", async (a) => await request("PUT", s(arg(a, 0), "url"), arg(a, 1), arg(a, 2) as BirrMap | null)));
      def("delete", fn("delete", async (a) => await request("DELETE", s(arg(a, 0), "url"), null, arg(a, 1) as BirrMap | null)));
      const getJson = async (a: BirrV[]): Promise<BirrV> => {
        const res = await request("GET", s(arg(a, 0), "url"), null, arg(a, 1) as BirrMap | null);
        const body = (res as BirrMap).entries.get(mapKeyOf("body"))!.value as string;
        return fromJsonSafe(body);
      };
      const postJson = async (a: BirrV[]): Promise<BirrV> => {
        const payload = JSON.stringify(toJsonSafe(arg(a, 1)));
        const res = await request("POST", s(arg(a, 0), "url"), payload, (() => {
          const h = (arg(a, 2) as BirrMap | null) ?? new BirrMap();
          h.entries.set(mapKeyOf("content-type"), { key: "content-type", value: "application/json" });
          return h;
        })());
        const body = (res as BirrMap).entries.get(mapKeyOf("body"))!.value as string;
        return fromJsonSafe(body);
      };
      def("getJson", fn("getJson", getJson));
      def("postJson", fn("postJson", postJson));
      return mod;
    }
    case "args": {
      def("argv", fn("argv", () => new BirrList(process.argv.slice(2))));
      def("get", fn("get", (a) => {
        const i = Number(arg(a, 0));
        const argv = process.argv.slice(2);
        return i < argv.length ? argv[i]! : null;
      }));
      return mod;
    }
    case "env": {
      needCap("env");
      def("get", fn("get", (a) => process.env[s(arg(a, 0), "name")] ?? null));
      def("has", fn("has", (a) => s(arg(a, 0), "name") in process.env));
      def("platform", fn("platform", () => process.platform));
      return mod;
    }
    case "base64": {
      def("encode", fn("encode", (a) => Buffer.from(s(arg(a, 0), "text"), "utf8").toString("base64")));
      def("decode", fn("decode", (a) => Buffer.from(s(arg(a, 0), "base64"), "base64").toString("utf8")));
      return mod;
    }
    case "hash": {
      def("sha256", fn("sha256", (a) => crypto.createHash("sha256").update(s(arg(a, 0), "text")).digest("hex")));
      def("sha512", fn("sha512", (a) => crypto.createHash("sha512").update(s(arg(a, 0), "text")).digest("hex")));
      def("md5", fn("md5", (a) => crypto.createHash("md5").update(s(arg(a, 0), "text")).digest("hex")));
      return mod;
    }
    case "webserver": {
      needCap("serve");
      type RespLike = { status?: number; headers?: Record<string, string>; body?: string; html?: string; json?: unknown; redirect?: string };
      type SrvLike = { port: number; stop(): void };
      let srv: SrvLike | null = null;
      const stopFn = fn("stop", async () => {
        try { srv?.stop(); } catch { /* already stopped */ }
        return null;
      });
      def("serve", fn("serve", async (a) => {
        const opts = arg(a, 0);
        const handler = arg(a, 1);
        let port = 3000;
        let hostname = "0.0.0.0";
        if (opts instanceof BirrMap) {
          const p = opts.entries.get(mapKeyOf("port"))?.value;
          if (p !== undefined && p !== null) port = Number(p);
          const h = opts.entries.get(mapKeyOf("hostname"))?.value;
          if (typeof h === "string") hostname = h;
        }
        if (!(handler instanceof BirrFunctionValue)) {
          throw new TypeError2("webserver.serve expects a handler function");
        }
        const toBirrMap = (o: Record<string, unknown>): BirrMap => {
          const m = new BirrMap();
          for (const [k, v] of Object.entries(o)) {
            m.entries.set(mapKeyOf(k), { key: k, value: (v === undefined ? null : v) as BirrV });
          }
          return m;
        };
        const handle = async (req: { method: string; url: string; headers: Record<string, string>; body: string }): Promise<Response> => {
          const u = new URL(req.url, "http://localhost");
          const query: Record<string, string> = {};
          u.searchParams.forEach((v, k) => { query[k] = v; });
          const reqMap = new BirrMap();
          reqMap.entries.set(mapKeyOf("method"), { key: "method", value: req.method });
          reqMap.entries.set(mapKeyOf("path"), { key: "path", value: u.pathname });
          reqMap.entries.set(mapKeyOf("query"), { key: "query", value: toBirrMap(query) });
          reqMap.entries.set(mapKeyOf("headers"), { key: "headers", value: toBirrMap(req.headers) });
          reqMap.entries.set(mapKeyOf("body"), { key: "body", value: req.body });
          const out = await interp.callFunction(handler, [reqMap], null);
          if (out instanceof BirrMap) {
            const get = (k: string): BirrV => out.entries.get(mapKeyOf(k))?.value ?? null;
            const status = typeof get("status") === "bigint" ? Number(get("status")) : typeof get("status") === "number" ? Number(get("status")) : 200;
            const html = get("html");
            const jsonV = get("json");
            const bodyRaw = get("body");
            const redirect = get("redirect");
            const headersM = get("headers");
            const headers: Record<string, string> = {};
            if (headersM instanceof BirrMap) {
              for (const { key, value } of headersM.entries.values()) headers[toDisplayString(key)] = toDisplayString(value);
            }
            if (typeof redirect === "string" && redirect.length > 0) {
              headers["location"] = redirect;
              return new Response(null, { status: status === 200 ? 302 : status, headers });
            }
            let body = "";
            if (jsonV !== null && jsonV !== undefined) {
              headers["content-type"] = headers["content-type"] ?? "application/json";
              body = JSON.stringify(toJsonSafe(jsonV));
            } else if (typeof html === "string") {
              headers["content-type"] = headers["content-type"] ?? "text/html; charset=utf-8";
              body = html;
            } else if (typeof bodyRaw === "string") {
              body = bodyRaw;
              headers["content-type"] = headers["content-type"] ?? "text/plain; charset=utf-8";
            }
            return new Response(body, { status, headers });
          }
          if (typeof out === "string") {
            return new Response(out, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
          }
          return new Response("no response", { status: 500 });
        };
        // Bun host
        try {
          const bunGlobal = (globalThis as unknown as { Bun?: { serve(o: unknown): SrvLike } }).Bun;
          if (bunGlobal) {
            srv = bunGlobal.serve({
              port,
              hostname,
              async fetch(req: Request): Promise<Response> {
                const method = req.method;
                const body = method === "GET" || method === "HEAD" ? "" : await req.text();
                const headers: Record<string, string> = {};
                req.headers.forEach((v, k) => { headers[k] = v; });
                return await handle({ method, url: req.url, headers, body });
              },
            });
            const m = new BirrMap();
            m.entries.set(mapKeyOf("port"), { key: "port", value: BigInt(srv.port) });
            m.entries.set(mapKeyOf("stop"), { key: "stop", value: stopFn });
            return m;
          }
        } catch { /* fall through to node */ }
        // Node host
        const httpMod = await import("node:http");
        const nodeSrv = httpMod.createServer(async (rq: { method?: string; url?: string; headers: Record<string, string | string[] | undefined> }, rs: { writeHead(u: number, h: Record<string, string>): void; end(b?: string): void }) => {
          const chunks: Buffer[] = [];
          (rq as unknown as { on(e: string, f: (c: Buffer) => void): void }).on("data", (c: Buffer) => chunks.push(c));
          (rq as unknown as { on(e: string, f: () => void): void }).on("end", async () => {
            try {
              const headers: Record<string, string> = {};
              for (const [k, v] of Object.entries(rq.headers ?? {})) {
                headers[k] = Array.isArray(v) ? v.join(", ") : String(v ?? "");
              }
              const res = await handle({ method: rq.method ?? "GET", url: rq.url ?? "/", headers, body: Buffer.concat(chunks).toString("utf8") });
              const hs: Record<string, string> = {};
              (res.headers as unknown as Headers).forEach((v, k) => { hs[k] = v; });
              rs.writeHead(res.status, hs);
              rs.end(await res.text());
            } catch (e) {
              try { rs.writeHead(500, { "content-type": "text/plain" }); rs.end(`server error: ${(e as Error).message}`); } catch { /* socket closed */ }
            }
          });
        });
        await new Promise<void>((resolve) => nodeSrv.listen(port, hostname, () => resolve()));
        srv = {
          port,
          stop(): void { nodeSrv.close(); },
        };
        const m2 = new BirrMap();
        m2.entries.set(mapKeyOf("port"), { key: "port", value: BigInt(port) });
        m2.entries.set(mapKeyOf("stop"), { key: "stop", value: stopFn });
        return m2;
      }));
      return mod;
    }
    case "itertools": {
      def("count", fn("count", (a) => {
        const start = typeof arg(a, 0) === "bigint" ? (arg(a, 0) as bigint) : 0n;
        const step = typeof arg(a, 1) === "bigint" ? (arg(a, 1) as bigint) : 1n;
        return new GeneratorValue((function* (): Generator<BirrV> {
          let x = start;
          for (;;) {
            yield x;
            x += step;
          }
        })());
      }));
      def("repeat", fn("repeat", (a) => {
        const v = arg(a, 0);
        const n = typeof arg(a, 1) === "bigint" ? Number(arg(a, 1)) : Infinity;
        return new GeneratorValue((function* (): Generator<BirrV> {
          for (let i = 0; i < n; i++) yield v;
        })());
      }));
      def("chain", fn("chain", (a) => {
        const lists = a.map(x => {
          if (x instanceof BirrList) return x.items;
          if (x instanceof BirrTuple) return x.items;
          throw new TypeError2("chain expects lists");
        });
        return new GeneratorValue((function* (): Generator<BirrV> {
          for (const l of lists) yield* l;
        })());
      }));
      def("take", fn("take", (a) => {
        const src = arg(a, 0);
        const n = Number(arg(a, 1));
        if (!(src instanceof GeneratorValue)) throw new TypeError2("take expects a generator");
        const gen = src.gen;
        return new GeneratorValue((async function* (): AsyncGenerator<BirrV, BirrV, void> {
          let i = 0;
          for await (const x of gen) {
            if (i++ >= n) break;
            yield x;
          }
          return null;
        })());
      }));
      def("toList", fn("toList", (a) => {
        const src = arg(a, 0);
        if (!(src instanceof GeneratorValue)) throw new TypeError2("toList expects a generator");
        return (async () => {
          const out: BirrV[] = [];
          for await (const x of src.gen) out.push(x);
          return new BirrList(out);
        })();
      }));
      return mod;
    }
    case "regex": {
      def("match", fn("match", (a) => {
        const pattern = s(arg(a, 0), "pattern");
        const text = s(arg(a, 1), "text");
        const m = new RegExp(pattern).exec(text);
        if (!m) return null;
        return new BirrList(m.map(x => x ?? null));
      }));
      def("findAll", fn("findAll", (a) => {
        const pattern = s(arg(a, 0), "pattern");
        const text = s(arg(a, 1), "text");
        const re = new RegExp(pattern, "g");
        const out: BirrV[] = [];
        let m: RegExpExecArray | null;
        while ((m = re.exec(text)) !== null) {
          out.push(m[0]!);
          if (m.index === re.lastIndex) re.lastIndex++;
        }
        return new BirrList(out);
      }));
      def("replace", fn("replace", (a) => {
        const pattern = s(arg(a, 0), "pattern");
        const text = s(arg(a, 1), "text");
        const replacement = s(arg(a, 2), "replacement");
        return text.replace(new RegExp(pattern, "g"), replacement);
      }));
      def("test", fn("test", (a) => new RegExp(s(arg(a, 0), "pattern")).test(s(arg(a, 1), "text"))));
      return mod;
    }
    case "sqlite": {
      needCap("sqlite");
      type SqlDb = {
        exec(sql: string): unknown;
        prepare(sql: string): {
          all(...params: unknown[]): unknown[];
          get(...params: unknown[]): unknown;
          run(...params: unknown[]): { changes?: unknown; lastInsertRowid?: unknown };
        };
        close(): void;
      };
      let hostDb: (new (path: string, opts?: Record<string, unknown>) => SqlDb) | null = null;
      let hostIsNode = false;
      const loadHost = async (): Promise<void> => {
        if (hostDb) return;
        try {
          const m = (await import("node:sqlite")) as unknown as Record<string, unknown>;
          hostDb = m.DatabaseSync as typeof hostDb;
          hostIsNode = true;
          return;
        } catch { /* not Node >= 22.5 or Bun without node:sqlite — fall through */ }
        try {
          const m = (await import("bun:sqlite")) as unknown as Record<string, unknown>;
          hostDb = m.Database as typeof hostDb;
          hostIsNode = false;
        } catch (e) {
          throw new PermissionError(`sqlite host unavailable: ${(e as Error).message}`);
        }
      };
      const toSqlParam = (v: BirrV): unknown => {
        if (v === null || v === undefined) return null;
        if (typeof v === "boolean") return v ? 1 : 0;
        if (typeof v === "bigint") return v;
        if (typeof v === "number") return v;
        if (typeof v === "string") return v;
        throw new TypeError2(`sqlite parameters must be Nothing, Bool, Int, Float or String, got ${typeofValue(v)}`);
      };
      const fromSqlVal = (v: unknown): BirrV => {
        if (v === null || v === undefined) return null;
        if (typeof v === "number") return Number.isInteger(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER ? BigInt(v) : v;
        if (typeof v === "bigint") return v;
        if (typeof v === "string") return v;
        if (typeof v === "boolean") return v;
        if (v instanceof Uint8Array) return new BirrList(Array.from(v, (b) => BigInt(b)));
        return String(v);
      };
      const rowToMap = (row: unknown): BirrV => {
        if (row === null || row === undefined) return null;
        const m = new BirrMap();
        for (const [k, val] of Object.entries(row as Record<string, unknown>)) {
          m.entries.set(mapKeyOf(k), { key: k, value: fromSqlVal(val) });
        }
        return m;
      };
      def("open", fn("open", async (a) => {
        const path = s(arg(a, 0), "path");
        let readOnly = false;
        const opts = arg(a, 1);
        if (opts instanceof BirrMap) {
          const ro = opts.entries.get(mapKeyOf("read_only"))?.value;
          if (ro !== undefined) readOnly = truthy(ro);
        }
        await loadHost();
        let db: SqlDb;
        try {
          if (hostIsNode) {
            db = new hostDb!(path, { open: true, readOnly });
          } else {
            db = new hostDb!(path, { readonly: readOnly, create: !readOnly });
          }
        } catch (e) {
          throw wrapNative(e);
        }
        const conn = new BirrMap();
        conn.entries.set(mapKeyOf("path"), { key: "path", value: path });
        conn.entries.set(mapKeyOf("read_only"), { key: "read_only", value: readOnly });
        const q = (a2: BirrV[]): unknown[] => {
          const params: unknown[] = [];
          for (let i = 1; i < a2.length; i++) {
            const p = a2[i];
            if (p === null || p === undefined) continue;
            if (p instanceof BirrList) {
              // a list argument spreads into individual bind parameters: query(sql, [1, "x"])
              for (const item of p.items) params.push(toSqlParam(item));
              continue;
            }
            params.push(toSqlParam(p));
          }
          return params;
        };
        const prep = (sql: string): { all(...params: unknown[]): unknown[]; get(...params: unknown[]): unknown; run(...params: unknown[]): { changes?: unknown; lastInsertRowid?: unknown } } => {
          const st = db.prepare(sql);
          // read INTEGER columns as BigInt on both hosts so Int64 round trips exactly
          try {
            const anySt = st as unknown as { safeIntegers?: (m: boolean) => void; setReadBigInts?: (m: boolean) => void };
            if (typeof anySt.safeIntegers === "function") anySt.safeIntegers(true);
            if (typeof anySt.setReadBigInts === "function") anySt.setReadBigInts(true);
          } catch { /* best effort across hosts */ }
          return st;
        };
        conn.entries.set(mapKeyOf("query"), { key: "query", value: fn("query", async (a2) => {
          const sql = s(arg(a2, 0), "sql");
          try {
            const st = prep(sql);
            const rows = st.all(...q(a2));
            return new BirrList(rows.map(rowToMap));
          } catch (e) { throw wrapNative(e); }
        }) });
        conn.entries.set(mapKeyOf("queryOne"), { key: "queryOne", value: fn("queryOne", async (a2) => {
          const sql = s(arg(a2, 0), "sql");
          try {
            const st = prep(sql);
            return rowToMap(st.get(...q(a2)));
          } catch (e) { throw wrapNative(e); }
        }) });
        conn.entries.set(mapKeyOf("execute"), { key: "execute", value: fn("execute", async (a2) => {
          const sql = s(arg(a2, 0), "sql");
          try {
            const hasParams = a2.length > 1 && a2.slice(1).some((p) => p !== null && p !== undefined);
            if (!hasParams) {
              db.exec(sql);
              return rowToMap({ changes: 0, lastInsertRowid: null });
            }
            const st = prep(sql);
            const res = st.run(...q(a2));
            return rowToMap({ changes: res.changes ?? 0, lastInsertRowid: res.lastInsertRowid ?? null });
          } catch (e) { throw wrapNative(e); }
        }) });
        conn.entries.set(mapKeyOf("close"), { key: "close", value: fn("close", async () => {
          try { db.close(); } catch { /* already closed */ }
          return null;
        }) });
        return conn;
      }));
      def("version", fn("version", async () => {
        await loadHost();
        const db = new hostDb!(":memory:");
        try {
          const st = db.prepare("select sqlite_version() as v");
          const row = st.get() as { v: string } | undefined;
          return row?.v ?? "unknown";
        } finally { db.close(); }
      }));
      return mod;
    }
    case "vm": {
      needCap("vm");
      def("run", fn("run", async (a) => {
        const src = s(arg(a, 0), "source");
        let caps = new Set<string>(["io"]);
        let filePath: string | null = null;
        let capture = true;
        const opts = arg(a, 1);
        if (opts instanceof BirrMap) {
          const c = opts.entries.get(mapKeyOf("capabilities"))?.value;
          if (c instanceof BirrList) {
            const requested = new Set(c.items.map((x) => toDisplayString(x)));
            for (const rc of requested) {
              if (!interp.capabilities.has(rc)) {
                throw new PermissionError(`vm cannot grant capability '${rc}' that the host program does not itself hold`);
              }
            }
            caps = requested;
          }
          const p = opts.entries.get(mapKeyOf("path"))?.value;
          if (typeof p === "string") filePath = p;
          const cap = opts.entries.get(mapKeyOf("capture_output"))?.value;
          if (cap !== undefined) capture = truthy(cap);
        }
        const childOut: string[] = [];
        const child = new Interpreter({
          capabilities: caps,
          filePath: filePath ?? undefined,
          stdout: (s2) => { if (capture) childOut.push(s2); else interp.stdout(s2); },
          stderr: (s2) => { if (capture) childOut.push(s2); else interp.stderr(s2); },
          input: async () => "",
        });
        const tokens = tokenize(src);
        const ast = new Parser(tokens).parseProgram();
        let last: BirrV = null;
        for (const stmt of ast) {
          const v = await child.evalStmt(stmt, child.globals);
          if (v !== null && v !== undefined) last = v;
        }
        const m = new BirrMap();
        m.entries.set(mapKeyOf("value"), { key: "value", value: last });
        m.entries.set(mapKeyOf("output"), { key: "output", value: childOut.join("") });
        return m;
      }));
      def("check", fn("check", (a) => {
        const src = s(arg(a, 0), "source");
        try {
          const tokens = tokenize(src);
          new Parser(tokens).parseProgram();
          return null;
        } catch (e) {
          return e instanceof BirrError ? e.describe() : (e as Error).message;
        }
      }));
      return mod;
    }
    default:
      return null;
  }
}

function simpleGlobMatch(pattern: string, filePath: string): boolean {
  // supports * within a segment and ** across segments
  const re = new RegExp(
    "^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*/g, ".*")
      .replace(/\*/g, "[^/]*") + "$",
  );
  return re.test(filePath);
}

function toJsonSafe(v: BirrV): unknown {
  if (v instanceof BirrMap) {
    const o: Record<string, unknown> = {};
    for (const { key, value } of v.entries.values()) o[toDisplayString(key)] = toJsonSafe(value);
    return o;
  }
  if (v instanceof BirrList) return v.items.map(toJsonSafe);
  return v;
}

function fromJsonSafe(text: string): BirrV {
  const v: unknown = JSON.parse(text);
  if (v === null || typeof v !== "object") return (v as BirrV) ?? null;
  const toBirr = (x: unknown): BirrV => {
    if (Array.isArray(x)) return new BirrList(x.map(toBirr));
    if (x !== null && typeof x === "object") {
      const m = new BirrMap();
      for (const [k, val] of Object.entries(x as Record<string, unknown>)) {
        m.entries.set(mapKeyOf(k), { key: k, value: toBirr(val) });
      }
      return m;
    }
    return (x as BirrV) ?? null;
  };
  return toBirr(v);
}

// Astaghfirullaaha wa atoobu ilayh.
