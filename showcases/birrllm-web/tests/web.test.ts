/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-web server conformance tests: health, stats, chat grounding, safety limits.
 */
import { describe, test, expect } from "bun:test";
import app from "../server.js";

describe("birrllm-web API", () => {
  test("health reports the engine", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; service: string; engine: string };
    expect(data.ok).toBe(true);
    expect(data.service).toBe("birrllm-web");
    expect(data.engine).toBe("BirrLLM Alpha1");
  });

  test("stats expose the comprehensive corpus", async () => {
    const res = await app.request("/api/stats");
    const data = (await res.json()) as { corpusEntries: number; packs: number; packNames: string[] };
    expect(data.corpusEntries).toBeGreaterThan(2000);
    expect(data.packs).toBeGreaterThanOrEqual(32);
    expect(data.packNames).toContain("quran-core");
    expect(data.packNames).toContain("physics");
  });

  test("chat answers a knowledge question with citation", async () => {
    const res = await app.request("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "What is tawheed?" }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { text: string; citations: unknown[] };
    expect(data.text.length).toBeGreaterThan(0);
    expect(data.citations.length).toBeGreaterThan(0);
  });

  test("chat answers world knowledge", async () => {
    const res = await app.request("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "What is photosynthesis?" }),
    });
    const data = (await res.json()) as { text: string; citations: unknown[] };
    expect(data.text.toLowerCase()).toContain("photosynthesis");
    expect(data.citations.length).toBeGreaterThan(0);
  });

  test("rejects oversized messages", async () => {
    const res = await app.request("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "x".repeat(3000) }),
    });
    expect(res.status).toBe(413);
  });

  test("rejects invalid JSON", async () => {
    const res = await app.request("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not json",
    });
    expect(res.status).toBe(400);
  });

  test("streaming endpoint emits SSE events with final payload", async () => {
    const res = await app.request("/api/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "What is ayat al kursi?" }),
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("event: start");
    expect(text).toContain("event: delta");
    expect(text).toContain("event: final");
    expect(text.length).toBeGreaterThan(100);
  });

  test("reset clears memory", async () => {
    const res = await app.request("/api/reset");
    const data = (await res.json()) as { ok: boolean };
    expect(data.ok).toBe(true);
  });
});

// Astaghfirullaaha wa atoobu ilayh.
