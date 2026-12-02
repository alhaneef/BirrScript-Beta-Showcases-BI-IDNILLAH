/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-builder orchestrator: plan -> generate -> validate -> persist -> report.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { BirrLLMAlpha1 } from "../engine/src/index.js";
import type { BuildPlan, GeneratedFile } from "./templates.js";
import { generateBirrScript, generatePythonCli, generateWebApp } from "./templates.js";
import { planBuild } from "./planner.js";

export interface BuildResult {
  appName: string;
  outDir: string;
  plan: BuildPlan;
  grounding: { id: string; source: string }[];
  files: { name: string; bytes: number; checks: string[] }[];
  ok: boolean;
  problems: string[];
}

function validateHtml(content: string): string[] {
  const checks: string[] = [];
  if (content.includes("<!DOCTYPE html>")) checks.push("doctype");
  if (content.includes("</html>")) checks.push("closing-tag");
  if (content.includes("<script>") && content.includes("</script>")) checks.push("inline-script");
  return checks;
}

function validateJsSyntax(content: string): { ok: boolean; error?: string } {
  try {
    // Bun transpiler parse check (throws on syntax errors)
    new Function(content);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "syntax error" };
  }
}

function validatePython(content: string): string[] {
  const checks: string[] = [];
  if (content.includes("def main()")) checks.push("main-def");
  if (content.includes('if __name__ == "__main__"')) checks.push("entry-guard");
  return checks;
}

export async function buildApp(engine: BirrLLMAlpha1, prompt: string, baseDir: string, language?: string): Promise<BuildResult> {
  const { plan, grounding } = await planBuild(engine, prompt);
  if (language && ["web-static", "web-fullstack", "python-cli", "birrscript"].includes(language)) {
    plan.language = language as BuildPlan["language"];
  }

  let files: GeneratedFile[];
  switch (plan.language) {
    case "python-cli": files = generatePythonCli(plan); break;
    case "birrscript": files = generateBirrScript(plan); break;
    default: files = generateWebApp(plan); break;
  }

  const appSlug = plan.appName.replace(/[^a-z0-9-]/g, "").slice(0, 40) || "generated-app";
  let outDir = path.join(baseDir, appSlug);
  let n = 2;
  while (fs.existsSync(outDir)) {
    outDir = path.join(baseDir, `${appSlug}-${n++}`);
  }
  fs.mkdirSync(outDir, { recursive: true });

  const problems: string[] = [];
  const report: BuildResult["files"] = [];

  for (const file of files) {
    const checks: string[] = [];
    if (file.name.endsWith(".html")) {
      for (const c of validateHtml(file.content)) checks.push(c);
      const scriptMatch = file.content.match(/<script>([\s\S]*?)<\/script>/);
      if (scriptMatch) {
        const syntax = validateJsSyntax(scriptMatch[1]);
        if (syntax.ok) checks.push("js-syntax-ok");
        else problems.push(`${file.name}: JS syntax error: ${syntax.error}`);
      }
    }
    if (file.name.endsWith(".js")) {
      const syntax = validateJsSyntax(file.content);
      if (syntax.ok) checks.push("js-syntax-ok");
      else problems.push(`${file.name}: JS syntax error: ${syntax.error}`);
    }
    if (file.name.endsWith(".py")) {
      for (const c of validatePython(file.content)) checks.push(c);
    }
    if (file.name.endsWith(".json")) {
      try {
        JSON.parse(file.content);
        checks.push("json-valid");
      } catch {
        problems.push(`${file.name}: invalid JSON`);
      }
    }
    if (file.name.endsWith(".md")) checks.push("readme");

    fs.writeFileSync(path.join(outDir, file.name), file.content, "utf8");
    report.push({ name: file.name, bytes: Buffer.byteLength(file.content), checks });
  }

  // persist the plan for transparency
  fs.writeFileSync(path.join(outDir, "plan.json"), JSON.stringify({ ...plan, grounding }, null, 2), "utf8");

  return {
    appName: plan.appName,
    outDir,
    plan,
    grounding,
    files: report,
    ok: problems.length === 0,
    problems,
  };
}

// Astaghfirullaaha wa atoobu ilayh.
