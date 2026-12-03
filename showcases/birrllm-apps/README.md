# BirrLLM Alpha1 — apps built from plain prompts through the REAL engine pipeline

BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laH,
wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

These apps are NOT hand-written and NOT template-picked. Each one was produced by
BirrLLM Alpha1's v3 code intelligence (engine/codesynth.birr): the engine parsed the
plain prompt, planned an algorithm, synthesized the code in the requested language,
validated it (BirrScript through the real BirrScript parser; others through structural
analysis), and persisted the build. Every app below was executed and verified.

| app | language | prompt (plain) | verified run |
|---|---|---|---|
| zakah-calculator | BirrScript | "Build me a zakah calculator app that computes zakat due on wealth above the nisab" | computes 250.0 on 10,000 wealth (2.5% above nisab) |
| knowledge-quiz | JavaScript | "Build an Islamic knowledge quiz app that asks questions and checks answers" | prints Score: 5 of 5 |
| habits-tracker | JavaScript (single-file HTML app) | "Build a daily habits tracker app where I add habits and mark them done" | offline HTML app, add/complete/list UI |
| adhkar-companion | JavaScript | "Build a daily adhkar companion app with morning dhikr counting" | prints Morning dhikr total: 100 (33+33+34) |
| unit-converter | Python | "Build a unit converter app" | prints 6.21371 (10 km to mi) and 98.6 (37 C to F) |
| iman-check | BirrScript | "Build an iman checker app with reminders about tawheed and shirk" | runs clean through the real parser |

Each folder carries the engine's plan.json (prompt, synthesis metadata, validation).
The builder that produced them: showcases/birrllm-builder (deployed on Render).
Astaghfirullaaha wa atoobu ilayh.
