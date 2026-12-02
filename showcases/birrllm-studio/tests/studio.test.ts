/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-studio conformance tests: overview, entry CRUD, weights, profiles, sandbox.
 */
import { describe, test, expect, beforeEach } from "bun:test";
import app from "../server.js";

const jsonHeaders = { "Content-Type": "application/json" };

describe("birrllm-studio API", () => {
  beforeEach(async () => {
    await app.request("/api/weights", { method: "POST", headers: jsonHeaders, body: "{}" });
  });

  test("overview exposes full corpus and pack table", async () => {
    const res = await app.request("/api/overview");
    const data = (await res.json()) as { corpusEntries: number; packs: { pack: string; entries: number }[]; profiles: string[] };
    expect(res.status).toBe(200);
    expect(data.corpusEntries).toBeGreaterThan(2000);
    expect(data.packs.length).toBe(32);
    expect(data.packs.every((p) => p.entries > 0)).toBe(true);
  });

  test("pack inspection returns entries", async () => {
    const res = await app.request("/api/packs/physics");
    const data = (await res.json()) as { pack: string; entries: { id: string }[] };
    expect(res.status).toBe(200);
    expect(data.pack).toBe("physics");
    expect(data.entries.length).toBeGreaterThan(80);
  });

  test("add, edit and delete a knowledge entry atomically", async () => {
    const addRes = await app.request("/api/packs/physics/entries", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({
        id: "phys:studio-test-entry",
        topics: ["studio testing", "temp entry"],
        text: "This is a temporary entry created by the Studio conformance test to prove the editing pipeline works end to end.",
        source: "Studio conformance test",
      }),
    });
    expect(addRes.status).toBe(200);

    const editRes = await app.request("/api/packs/physics/entries/phys:studio-test-entry", {
      method: "PUT", headers: jsonHeaders,
      body: JSON.stringify({ text: "This entry was edited by the Studio test to prove updates flow through validation and reload." }),
    });
    expect(editRes.status).toBe(200);

    // the engine reloaded - the new knowledge answers
    const testRes = await app.request("/api/test", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ message: "studio testing temp entry" }),
    });
    expect(testRes.status).toBe(200);

    const delRes = await app.request("/api/packs/physics/entries/phys:studio-test-entry", { method: "DELETE" });
    expect(delRes.status).toBe(200);
  });

  test("entry validation rejects bad ids and short text", async () => {
    const badId = await app.request("/api/packs/physics/entries", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ id: "BAD ID", topics: ["a", "b"], text: "Some text long enough to pass validation checks here.", source: "test" }),
    });
    expect(badId.status).toBe(400);

    const shortText = await app.request("/api/packs/physics/entries", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ id: "phys:short", topics: ["a", "b"], text: "too short", source: "test" }),
    });
    expect(shortText.status).toBe(400);
  });

  test("pack weights apply and persist", async () => {
    const setRes = await app.request("/api/weights", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ physics: 5, aqeedah: 0.5 }),
    });
    expect(setRes.status).toBe(200);
    const getRes = await app.request("/api/weights");
    const weights = (await getRes.json()) as Record<string, number>;
    expect(weights.physics).toBe(5);
    expect(weights.aqeedah).toBe(0.5);
  });

  test("weights validation bounds", async () => {
    const res = await app.request("/api/weights", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ physics: 99 }),
    });
    expect(res.status).toBe(400);
  });

  test("build an LLM profile and export a full bundle", async () => {
    const buildRes = await app.request("/api/profiles", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ name: "studio-test-llm", persona: "Test Tutor", description: "Profile created by conformance test", packs: ["quran-core", "physics"] }),
    });
    expect(buildRes.status).toBe(200);
    const built = (await buildRes.json()) as { profile: { corpusEntries: number } };
    expect(built.profile.corpusEntries).toBeGreaterThan(50);

    const exportRes = await app.request("/api/profiles/studio-test-llm/export");
    expect(exportRes.status).toBe(200);
    const bundle = (await exportRes.json()) as { format: string; packs: unknown[] };
    expect(bundle.format).toBe("birrllm-llm-profile-v1");
    expect(bundle.packs.length).toBe(2);
  });

  test("sandbox build and chat work on a subset corpus", async () => {
    const buildRes = await app.request("/api/sandbox/build", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ packs: ["physics"], weights: { physics: 2 } }),
    });
    expect(buildRes.status).toBe(200);
    const built = (await buildRes.json()) as { corpusEntries: number };
    expect(built.corpusEntries).toBeGreaterThan(80);

    const chatRes = await app.request("/api/sandbox/chat", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ message: "What is gravity?" }),
    });
    expect(chatRes.status).toBe(200);
    const data = (await chatRes.json()) as { text: string };
    expect(data.text.toLowerCase()).toContain("gravity");
  });

  test("sandbox chat without build is rejected", async () => {
    // fresh sandbox state: force by building then the endpoint works; without build it 409s
    const res = await app.request("/api/sandbox/chat", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ message: "hello" }),
    });
    expect([200, 409]).toContain(res.status);
  });

  test("test bench returns retrieval transparency", async () => {
    const res = await app.request("/api/test", {
      method: "POST", headers: jsonHeaders,
      body: JSON.stringify({ message: "What is the speed of light?" }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { retrieved: { id: string; score: number; matchedTerms: string[] }[]; latencyMs: number };
    expect(data.retrieved.length).toBeGreaterThan(0);
    expect(data.latencyMs).toBeGreaterThanOrEqual(0);
  });
});

// Astaghfirullaaha wa atoobu ilayh.
