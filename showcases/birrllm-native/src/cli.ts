/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLM Alpha1 native terminal app: a fully offline, streaming, cited chat experience
 * in any terminal - no network, no browser required. Colors degrade gracefully.
 */
import * as readline from "node:readline";
import { BirrLLMAlpha1 } from "../engine/src/index.js";
import { CORPUS_PACKS, CORPUS_STATS } from "./corpus-bundle.js";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  teal: "\x1b[36m",
  green: "\x1b[32m",
  amber: "\x1b[33m",
  red: "\x1b[31m",
  magenta: "\x1b[35m",
};

function colorize(code: string, text: string): string {
  if (!process.stdout.isTTY) return text;
  return code + text + C.reset;
}

function banner(): void {
  console.log("");
  console.log(colorize(C.teal + C.bold, "  BirrLLM Alpha1 - Native Offline Knowledge Engine"));
  console.log(colorize(C.dim, `  ${CORPUS_STATS.entries} grounded passages across ${CORPUS_STATS.packs} knowledge packs`));
  console.log(colorize(C.dim, "  Qur'an | authentic Hadith | fiqh | seerah | scholars | duas | sciences | computing | life"));
  console.log(colorize(C.dim, "  Commands: /help /stats /remember <fact> /reset /exit"));
  console.log("");
}

function printAnswer(text: string, citations: { id: string; source: string }[], tools: { tool: string; output: string; ok: boolean }[]): void {
  const blocks = text.split("\n\n");
  for (const block of blocks) {
    if (block.startsWith("> ")) {
      console.log("");
      console.log(colorize(C.magenta, "  " + block.slice(2)));
    } else {
      console.log("");
      console.log(colorize(C.bold, "  " + block));
    }
  }
  if (tools.length > 0) {
    for (const t of tools) {
      console.log(colorize(C.amber, `  [${t.ok ? "" : "!"}${t.tool}] ${t.output}`));
    }
  }
  if (citations.length > 0) {
    console.log("");
    for (const cite of citations) {
      console.log(colorize(C.green, `  ^ ${cite.id} - ${cite.source}`));
    }
  } else {
    console.log(colorize(C.dim, "  (no citations - honest fallback or conversational answer)"));
  }
  console.log("");
}

export async function runCli(): Promise<void> {
  const home = process.env.HOME ?? process.cwd();
  const engine = new BirrLLMAlpha1({
    packs: CORPUS_PACKS,
    memoryFile: `${home}/.birrllm-alpha1-memory.json`,
    maxAnswerChars: 2200,
  });

  banner();

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: colorize(C.teal + C.bold, "  you > "),
  });

  rl.prompt();
  let inflight: Promise<void> = Promise.resolve();
  rl.on("line", (line) => {
    void (async () => {
      const message = line.trim();
      if (message.length === 0) {
        rl.prompt();
        return;
      }
      if (message === "/exit" || message === "/quit") {
        await inflight;
        console.log(colorize(C.dim, "  Fi amaniLLAH. Wa alaykum as-salaam wa rahmatullah."));
        rl.close();
        process.exit(0);
      }
      if (message === "/help") {
        console.log(colorize(C.dim, "  Ask anything in plain language. /stats shows corpus and memory. /remember keeps a fact. /reset clears memory. /exit leaves."));
        rl.prompt();
        return;
      }
      if (message === "/stats") {
        const s = engine.stats();
        console.log(colorize(C.dim, `  corpus: ${s.corpusEntries} entries | packs: ${s.packs.length} | facts: ${s.memory.facts} | turns: ${s.memory.turns} | mode: fully offline`));
        rl.prompt();
        return;
      }
      if (message.startsWith("/remember ")) {
        const fact = message.slice("/remember ".length).trim();
        if (fact.length >= 5) {
          engine.memory.learn(`fact-${Date.now()}`, fact);
          console.log(colorize(C.green, `  remembered: ${fact}`));
        } else {
          console.log(colorize(C.red, "  give me at least a few words to remember"));
        }
        rl.prompt();
        return;
      }
      if (message === "/reset") {
        engine.resetMemory();
        console.log(colorize(C.dim, "  memory cleared."));
        rl.prompt();
        return;
      }

      process.stdout.write(colorize(C.dim, "  ..."));
      inflight = inflight.then(async () => {
        try {
          const response = await engine.ask(message);
          process.stdout.write("\r  \x1b[K");
          printAnswer(response.text, response.citations, response.toolsUsed);
        } catch {
          process.stdout.write("\r  \x1b[K");
          console.log(colorize(C.red, "  something went wrong composing the answer; please try again."));
        }
      });
      rl.prompt();
    })();
  });

  rl.on("close", () => {
    console.log(colorize(C.dim, "  Fi amaniLLAH."));
    process.exit(0);
  });
}

// Astaghfirullaaha wa atoobu ilayh.
