/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-builder conformance tests: planning, generation, validation, endpoints, preview.
 */
import { describe, test, expect } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { BirrLLMAlpha1 } from "../engine/src/index.js";
import { detectFeatures, detectLanguage, deriveName, planBuild } from "../src/planner.js";
import { buildApp } from "../src/build.js";
import app from "../server.js";

const engine = new BirrLLMAlpha1({ corpusDir: path.join(import.meta.dir, "../engine/corpus") });

describe("birrllm-builder planner", () => {
  test("detects languages from prompts", () => {
    expect(detectLanguage("build a python todo cli")).toBe("python-cli");
    expect(detectLanguage("make a birrscript demo")).toBe("birrscript");
    expect(detectLanguage("build a fullstack app with a server")).toBe("web-fullstack");
    expect(detectLanguage("a simple calculator page")).toBe("web-static");
  });

  test("detects features from prompts", () => {
    const f = detectFeatures("a zakah calculator with expense tracking and a quiz");
    expect(f).toContain("calculator");
    expect(f).toContain("tracker");
    expect(f).toContain("quiz");
    const p = detectFeatures("a prayer times app");
    expect(p).toContain("prayer-times");
  });

  test("derives names, respecting explicit names", () => {
    expect(deriveName("an app called iman-quiz with a quiz", ["quiz"])).toBe("iman-quiz");
    expect(deriveName("build a zakah calculator", ["calculator"])).toBe("zakah-calculator");
  });

  test("plan is grounded in engine knowledge", async () => {
    const { plan, grounding } = await planBuild(engine, "a web app for zakah calculation");
    expect(plan.appName.length).toBeGreaterThan(2);
    expect(plan.features).toContain("calculator");
    expect(plan.rationale.length).toBeGreaterThan(2);
    expect(Array.isArray(grounding)).toBe(true);
  });
});

describe("birrllm-builder generation", () => {
  test("generates a valid multi-feature web app", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "builder-web-"));
    try {
      const result = await buildApp(engine, "build an expense tracker with calculator and notes", tmp);
      expect(result.ok).toBe(true);
      expect(result.files.map((f) => f.name)).toContain("index.html");
      const html = fs.readFileSync(path.join(result.outDir, "index.html"), "utf8");
      expect(html).toContain("localStorage");
      expect(html).toContain("BirrLLM Alpha1 App Builder");
      expect(fs.existsSync(path.join(result.outDir, "plan.json"))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("generates a runnable fullstack app with a safe static server", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "builder-fs-"));
    try {
      const result = await buildApp(engine, "a fullstack prayer times app with a server", tmp, "web-fullstack");
      expect(result.ok).toBe(true);
      const server = fs.readFileSync(path.join(result.outDir, "server.js"), "utf8");
      expect(server).toContain("/api/health");
      expect(server).toContain("createReadStream");
      const pkg = JSON.parse(fs.readFileSync(path.join(result.outDir, "package.json"), "utf8")) as { scripts: { start: string } };
      expect(pkg.scripts.start).toBe("node server.js");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("generates a python CLI with entry guard", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "builder-py-"));
    try {
      const result = await buildApp(engine, "a python quiz app", tmp, "python-cli");
      const py = fs.readFileSync(path.join(result.outDir, "main.py"), "utf8");
      expect(py).toContain('if __name__ == "__main__"');
      expect(py).toContain("def quiz()");
      expect(result.ok).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("birrllm-builder API", () => {
  test("health reports the engine", async () => {
    const res = await app.request("/api/health");
    const data = (await res.json()) as { ok: boolean; built: number };
    expect(data.ok).toBe(true);
    expect(data.built).toBeGreaterThan(2000);
  });

  test("build endpoint generates and validates an app", async () => {
    const res = await app.request("/api/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "build a todo app called api-test-todo" }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; appName: string; previewUrl: string; files: unknown[] };
    expect(data.ok).toBe(true);
    expect(data.appName).toBe("api-test-todo");
    expect(data.files.length).toBeGreaterThan(0);
    expect(data.previewUrl).toContain("/preview/");
  });

  test("rejects too-short prompts", async () => {
    const res = await app.request("/api/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "hi" }),
    });
    expect(res.status).toBe(400);
  });

  test("job listing reflects builds", async () => {
    const res = await app.request("/api/jobs");
    const data = (await res.json()) as { jobs: { appName: string }[] };
    expect(Array.isArray(data.jobs)).toBe(true);
  });
});

// Astaghfirullaaha wa atoobu ilayh.
