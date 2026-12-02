/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-native conformance tests: embedded corpus, engine answers, GUI endpoints.
 */
import { describe, test, expect } from "bun:test";
import { BirrLLMAlpha1 } from "../engine/src/index.js";
import { CORPUS_PACKS, CORPUS_STATS } from "../src/corpus-bundle.js";
import app from "../src/gui.js";

describe("birrllm-native embedded corpus", () => {
  test("bundle carries the complete corpus statically", () => {
    expect(CORPUS_STATS.packs).toBe(32);
    expect(CORPUS_STATS.entries).toBeGreaterThan(2800);
    expect(CORPUS_PACKS.length).toBe(32);
    const names = CORPUS_PACKS.map((p) => p.pack);
    expect(names).toContain("quran-core");
    expect(names).toContain("physics");
    expect(names).toContain("practical-life");
  });

  test("engine built from injected packs answers with citations", async () => {
    const engine = new BirrLLMAlpha1({ packs: CORPUS_PACKS });
    const stats = engine.stats();
    expect(stats.corpusEntries).toBe(CORPUS_STATS.entries);
    const r = await engine.ask("What is tawheed?");
    expect(r.text.length).toBeGreaterThan(0);
    expect(r.citations.length).toBeGreaterThan(0);
  });
});

describe("birrllm-native GUI endpoints", () => {
  test("health reports offline native mode", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; mode: string; offline: boolean };
    expect(data.ok).toBe(true);
    expect(data.mode).toBe("native-gui");
    expect(data.offline).toBe(true);
  });

  test("chat answers grounded knowledge", async () => {
    const res = await app.request("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "What is photosynthesis?" }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { text: string; citations: unknown[] };
    expect(data.text.toLowerCase()).toContain("photosynthesis");
    expect(data.citations.length).toBeGreaterThan(0);
  });

  test("rejects oversized input", async () => {
    const res = await app.request("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "y".repeat(2500) }),
    });
    expect(res.status).toBe(400);
  });
});

// Astaghfirullaaha wa atoobu ilayh.
