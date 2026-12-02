/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLM Alpha1 native app entry point.
 *   default: terminal chat      -> birrllm-alpha1 (or: bun run src/main.ts)
 *   --gui   : localhost GUI    -> birrllm-alpha1-gui
 */
import { runCli } from "./cli.js";
import { startGui } from "./gui.js";

const mode = process.argv.find((a) => a === "--gui" || a === "gui");

if (mode) {
  startGui(Number(process.env.PORT ?? 3170));
} else {
  await runCli();
}

// Astaghfirullaaha wa atoobu ilayh.
