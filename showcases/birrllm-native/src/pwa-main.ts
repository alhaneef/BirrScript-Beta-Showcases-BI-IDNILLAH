/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLM Alpha1 PWA browser engine: the full engine runs IN THE BROWSER with the whole
 * corpus embedded - a real offline Android installable (Add to Home Screen) with zero network.
 */
import { BirrLLMAlpha1 } from "../engine-browser/src/index.js";
import { CORPUS_PACKS, CORPUS_STATS } from "./corpus-browser.js";

const engine = new BirrLLMAlpha1({ packs: CORPUS_PACKS, maxAnswerChars: 2200 });

const chat = document.getElementById("chat") as HTMLElement;
const form = document.getElementById("f") as HTMLFormElement;
const input = document.getElementById("t") as HTMLTextAreaElement;
const badge = document.getElementById("badge") as HTMLElement;

function add(role: "u" | "a", text: string): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;
  wrap.appendChild(bubble);
  chat.appendChild(wrap);
  chat.scrollTop = chat.scrollHeight;
  return bubble;
}

function render(bubble: HTMLElement, data: { text: string; citations: { id: string; source: string }[]; toolsUsed: { tool: string; output: string; ok: boolean }[] }): void {
  bubble.textContent = "";
  for (const block of (data.text ?? "").split(/\n\n+/)) {
    const el = document.createElement("div");
    if (block.startsWith("> ")) {
      el.className = "arabic";
      el.textContent = block.slice(2);
    } else {
      el.textContent = block;
    }
    bubble.appendChild(el);
  }
  const chips = document.createElement("div");
  chips.className = "chips";
  for (const cite of data.citations ?? []) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = `${cite.id} - ${cite.source}`;
    chips.appendChild(chip);
  }
  for (const tool of data.toolsUsed ?? []) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = `${tool.tool}: ${tool.output}`;
    chips.appendChild(chip);
  }
  if (chips.childElementCount > 0) bubble.appendChild(chips);
  chat.scrollTop = chat.scrollHeight;
}

form.addEventListener("submit", async (e: SubmitEvent) => {
  e.preventDefault();
  const message = input.value.trim();
  if (!message) return;
  input.value = "";
  add("u", message);
  const bubble = add("a", "...");
  try {
    const response = await engine.ask(message);
    render(bubble, {
      text: response.text,
      citations: response.citations,
      toolsUsed: response.toolsUsed.map((t) => ({ tool: t.tool, output: t.output, ok: t.ok })),
    });
  } catch {
    bubble.textContent = "Something went wrong; please try again.";
  }
});

badge.textContent = `${CORPUS_STATS.entries} passages - ${CORPUS_STATS.packs} packs - offline`;

// Astaghfirullaaha wa atoobu ilayh.
