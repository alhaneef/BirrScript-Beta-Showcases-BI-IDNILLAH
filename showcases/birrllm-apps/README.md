# birrllm-apps — Showcase E: five apps built by BirrLLM Alpha1 from plain prompts

BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

Every app in this folder was generated end-to-end by the BirrLLM Builder (Showcase D)
from a plain-language prompt, using BirrLLM Alpha1 for planning and guidance — and each
one was executed to verify it really runs. Each app keeps its original `plan.json`
(prompt, language, validation result, engine guidance).

| App | Prompt | Language | Verified |
|---|---|---|---|
| `zakah-calculator/` | "Build me a zakah calculator app for my savings" | BirrScript | executed: nisab logic computed correctly (5525.0 at 65/gram) |
| `knowledge-quiz/` | "Build a quiz app about the pillars of Islam" | BirrScript | parse-valid, runs interactively |
| `habits-tracker/` | "Build a daily habits and tasks tracker app" | JavaScript | loads and runs under bun |
| `adhkar-companion/` | "Build a daily adhkar and dhikr companion app" | JavaScript | loads and runs under bun |
| `unit-converter/` | "Build a unit converter app for distances and weights" | Python | runs under python3 (interactive) |

Run them:

```
# BirrScript apps (from the BirrScript-Beta repo):
bun /path/to/BirrScript-Beta/src/cli.ts run birrllm-apps/zakah-calculator/main.birr
# JavaScript apps:
bun birrllm-apps/habits-tracker/main.js
# Python app:
python3 birrllm-apps/unit-converter/main.py
```

Astaghfirullaaha wa atoobu ilayh.
