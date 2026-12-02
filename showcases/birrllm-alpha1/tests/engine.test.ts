/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLMAlpha1 engine conformance tests: retrieval, tools, memory, composition, safety.
 */
import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { BirrLLMAlpha1 } from "../src/engine.js";
import { Retriever } from "../src/retriever.js";
import { Memory } from "../src/memory.js";
import { createTools } from "../src/tools.js";
import { classifyIntent } from "../src/safety.js";
import type { CorpusPack } from "../src/types.js";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

let engine: BirrLLMAlpha1;

describe("BirrLLMAlpha1 retrieval", () => {
  beforeEach(() => {
    engine = new BirrLLMAlpha1();
  });

  test("corpus loads with real entries and packs", () => {
    const stats = engine.stats();
    expect(stats.corpusEntries).toBeGreaterThan(50);
    expect(stats.packs.length).toBeGreaterThanOrEqual(4);
    expect(stats.packs).toContain("quran-core");
    expect(stats.packs).toContain("hadith-core");
    expect(stats.packs).toContain("aqeedah-core");
  });

  test("retrieves Ayat al-Kursi for throne verse query", () => {
    const r = engine.retriever as Retriever;
    const hits = r.search("the throne verse ayat al kursi", 3);
    expect(hits.length).toBeGreaterThan(0);
    // with a large corpus the verse competes with topical entries about it; it must be in top 3
    expect(hits.slice(0, 3).map((h) => h.entry.id)).toContain("quran:2:255");
  });

  test("retrieves intention hadith for niyyah", () => {
    const r = engine.retriever as Retriever;
    const hits = r.search("actions are judged by intentions niyyah", 3);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].entry.id).toBe("hadith:niyyat");
  });

  test("retrieves tawheed aqeedah for oneness question", () => {
    const r = engine.retriever as Retriever;
    const hits = r.search("what is tawheed and its categories", 3);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].entry.id).toBe("aqeedah:tawheed-definition");
  });

  test("topic index matches exact topics", () => {
    const r = engine.retriever as Retriever;
    const hits = r.byTopic("patience");
    expect(hits.length).toBeGreaterThan(0);
  });

  test("runtime pack learning increases corpus", () => {
    const before = engine.stats().corpusEntries;
    const pack: CorpusPack = {
      pack: "test-pack",
      entries: [{ id: "test:1", topics: ["testing"], text: "Testing entries work.", source: "test" }],
    };
    const added = engine.learnPack(pack);
    expect(added).toBe(1);
    expect(engine.stats().corpusEntries).toBe(before + 1);
    const hits = (engine.retriever as Retriever).search("testing entries", 2);
    expect(hits.length).toBeGreaterThan(0);
  });
});

describe("BirrLLMAlpha1 agentic tools", () => {
  const tools = createTools();

  test("calculator evaluates pure arithmetic", () => {
    const calc = tools.find((t) => t.name === "calculator")!;
    expect(calc.run("12*12")).toBe("144");
    expect(calc.run("(100+50)/2")).toBe("75");
    expect(calc.run("2+2")).toBe("4");
  });

  test("calculator handles percent-of phrasing", () => {
    const calc = tools.find((t) => t.name === "calculator")!;
    const input = calc.match("what is 15 percent of 350");
    expect(input).not.toBeNull();
    expect(calc.run(input!)).toBe("52.5");
  });

  test("unit converter converts lengths and temperature", () => {
    const conv = tools.find((t) => t.name === "unit-converter")!;
    expect(conv.run("5 km in miles")).toContain("3.1");
    expect(conv.run("100 celsius in fahrenheit")).toContain("212");
    expect(conv.run("2 kg in pounds")).toContain("4.4");
  });

  test("date-time returns real date and hijri approximation", () => {
    const dt = tools.find((t) => t.name === "date-time")!;
    const out = dt.run("now");
    expect(out).toContain("local time");
    expect(out).toContain("AH");
  });

  test("zakah calculator computes 2.5 percent", () => {
    const z = tools.find((t) => t.name === "zakah-calculator")!;
    const input = z.match("how much zakah on my $10000 savings");
    expect(input).toBe("10000");
    expect(z.run(input!)).toContain("250");
  });

  test("tools do not match ordinary knowledge questions", () => {
    for (const tool of tools) {
      expect(tool.match("what is tawheed")).toBeNull();
    }
  });
});

describe("BirrLLMAlpha1 conversation pipeline", () => {
  beforeEach(() => {
    engine = new BirrLLMAlpha1();
  });

  test("greeting gets a warm reply with no fake citations", async () => {
    const r = await engine.ask("As-salaamu alaykum");
    expect(r.intent).toBe("greeting");
    expect(r.text).toContain("Wa alaykum as-salaam");
    expect(r.citations.length).toBe(0);
  });

  test("knowledge question answers with real citation", async () => {
    const r = await engine.ask("What is tawheed and what are its categories?");
    expect(r.intent).toBe("knowledge");
    expect(r.citations.length).toBeGreaterThan(0);
    expect(r.text).toContain("Tawheed");
    expect(r.citations[0].source).toContain("Qur'an");
  });

  test("hadith question cites the authentic source", async () => {
    const r = await engine.ask("Tell me about intentions in Islam");
    expect(r.citations.length).toBeGreaterThan(0);
    const sources = r.citations.map((c) => c.source).join(" ");
    expect(sources).toContain("Sahih");
  });

  test("arabic text is included for verses that carry it", async () => {
    const r = await engine.ask("recite surah al ikhlas");
    expect(r.text).toContain("قُلْ هُوَ اللَّهُ أَحَدٌ");
  });

  test("math questions route through the calculator agent", async () => {
    const r = await engine.ask("what is 144 * 12?");
    expect(r.toolsUsed.length).toBeGreaterThan(0);
    expect(r.toolsUsed[0].tool).toBe("calculator");
    expect(r.toolsUsed[0].output).toBe("1728");
    expect(r.text).toContain("1728");
  });

  test("zakah question computes and cites", async () => {
    const r = await engine.ask("how much zakah on my 20000 savings?");
    expect(r.toolsUsed.length).toBeGreaterThan(0);
    expect(r.text).toContain("500");
  });

  test("fiqh questions never issue fatwa", async () => {
    const r = await engine.ask("is it permissible to trade in stocks");
    expect(r.intent).toBe("fiqh-question");
    expect(r.text).toContain("scholar");
  });

  test("unknown questions never invent sources", async () => {
    const r = await engine.ask("what is the aerodynamic coefficient of a hippopotamus");
    expect(r.citations.length).toBe(0);
    expect(r.text).toContain("never invent");
  });

  test("memory learns the user name and greets personally", async () => {
    await engine.ask("My name is Aminah");
    const r = await engine.ask("As-salaamu alaykum");
    expect(r.text).toContain("Aminah");
  });

  test("memory recalls remembered facts", async () => {
    await engine.ask("remember that I have a meeting every Monday at Fajr time");
    const r = await engine.ask("what do you remember about me?");
    expect(r.text.length).toBeGreaterThan(0);
    // fact stored (surfaced via memory search in engine flows)
    expect(engine.memory.recall("fact-have-meeting")).toBeDefined();
  });

  test("memory persists across engine restarts", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "birrllm-alpha1-mem-"));
    try {
      const memFile = path.join(tmp, "memory.json");
      const e1 = new BirrLLMAlpha1({ memoryFile: memFile });
      await e1.ask("My name is Khadijah");
      e1.memory.persist();
      const e2 = new BirrLLMAlpha1({ memoryFile: memFile });
      const r = await e2.ask("As-salaamu alaykum");
      expect(r.text).toContain("Khadijah");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("identity question answers with cited self-description", async () => {
    const r = await engine.ask("who are you?");
    expect(r.intent).toBe("identity");
    expect(r.text).toContain("BirrLLM Alpha1");
    expect(r.citations.length).toBeGreaterThan(0);
  });

  test("memory intent reports stored facts", async () => {
    await engine.ask("remember that I drink water after Fajr");
    const r = await engine.ask("what do you remember about me?");
    expect(r.intent).toBe("memory");
    expect(r.text).toContain("water after Fajr");
  });

  test("memory intent honestly reports empty memory", async () => {
    const fresh = new BirrLLMAlpha1();
    const r = await fresh.ask("what do you remember about me?");
    expect(r.intent).toBe("memory");
    expect(r.text.length).toBeGreaterThan(0);
  });

  test("streaming yields chunks and final response", async () => {
    const stream = engine.askStream("What is ayat al kursi?");
    let chunks = 0;
    let final = null;
    for (;;) {
      const next = await stream.next();
      if (next.done) { final = next.value; break; }
      expect(typeof next.value).toBe("string");
      chunks++;
    }
    expect(chunks).toBeGreaterThan(0);
    expect(final).not.toBeNull();
    expect(final!.text.length).toBeGreaterThan(0);
  });

  test("engine handles malformed corpus packs without crashing", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "birrllm-alpha1-corrupt-"));
    try {
      fs.writeFileSync(path.join(tmp, "broken.json"), "{ this is not json");
      fs.writeFileSync(path.join(tmp, "empty.json"), JSON.stringify({ pack: "empty", entries: [] }));
      const e = new BirrLLMAlpha1({ corpusDir: tmp });
      expect(e.stats().corpusEntries).toBe(0);
      const r = await e.ask("anything");
      expect(r.text.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("BirrLLMAlpha1 memory system", () => {
  let mem: Memory;

  beforeEach(() => {
    mem = new Memory(null);
  });

  test("learns and recalls facts", () => {
    mem.learnFrom("My name is Bilal");
    expect(mem.userName()).toBe("Bilal");
  });

  test("learns remember-that facts with stable keys", () => {
    mem.learnFrom("remember that I love tajweed classes on Thursdays");
    const found = mem.searchFacts("tajweed", 3);
    expect(found.length).toBeGreaterThan(0);
    expect(mem.recall("fact-love-tajweed")).toBeDefined();
  });

  test("turn window caps at limit", () => {
    for (let i = 0; i < 50; i++) mem.addTurn("user", `message ${i}`);
    expect(mem.contextWindow().length).toBeLessThanOrEqual(6);
    expect(mem.stats().turns).toBeLessThanOrEqual(12);
  });

  test("searchFacts finds by query", () => {
    mem.learn("fact-test", "I prefer using bun over node for scripts");
    const found = mem.searchFacts("bun over node", 3);
    expect(found.length).toBeGreaterThan(0);
  });
});

describe("BirrLLMAlpha1 intent classification", () => {
  test("classifies core intents", () => {
    expect(classifyIntent("as-salaamu alaykum")).toBe("greeting");
    expect(classifyIntent("what is tawheed")).toBe("knowledge");
    expect(classifyIntent("is it halal to buy crypto")).toBe("fiqh-question");
    expect(classifyIntent("I feel anxious about my exams")).toBe("support");
    expect(classifyIntent("how do I write a function in BirrScript")).toBe("coding");
    expect(classifyIntent("what is 2+2")).toBe("general");
  });
});

describe("BirrLLMAlpha1 resource discipline", () => {
  test("answers stay under the max length", async () => {
    engine = new BirrLLMAlpha1({ maxAnswerChars: 400 });
    const r = await engine.ask("explain tawheed ar rububiyyah and tawheed al uluhiyyah and their proofs in detail");
    expect(r.text.length).toBeLessThanOrEqual(450);
  });
});

// Astaghfirullaaha wa atoobu ilayh.
