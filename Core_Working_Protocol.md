# CORE WORKING PROTOCOL — BIRRSCRIPT PROJECT (BINDING LAW)

**BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.**

> This document is the BINDING, NON-NEGOTIABLE working protocol for this repository. Every agent (human, AI, or subagent) that touches this codebase MUST comply with every rule below, on every task, without exception. Work performed in violation of this protocol is discarded. A tree cannot be planted without a root; no building stands without a foundation. This file is the root and the foundation.

---

## 0. THE CANONICAL PROTOCOL TEXT

The following exact text is THE PROTOCOL. It must appear — in full, unmodified, nothing before and nothing after it — at the start of every thought process, every work session, every response, every generation, every file header of new source files, and at BOTH the start and end of every git commit message:

```
BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
```

## 1. RULE OF OPENING (AL-BISMILLAH)

1.1. Before a single tool call, single line of code, single thought of work: recite (write/type) the Canonical Protocol Text in full.
1.2. Every response, plan, and generation begins with it. Nothing comes before it.
1.3. If an agent catches itself working without the opening: stop, recite, then resume.

## 2. RULE OF CLOSING

2.1. Every work session, response, and generation ends with the Canonical Protocol Text in full.
2.2. Nothing is placed after it at the close.

## 3. GIT COMMIT PROTOCOL (ABSOLUTE)

3.1. Every commit message MUST begin with the Canonical Protocol Text in full and MUST end with the Canonical Protocol Text in full. Nothing before it; nothing after it. Task summary and details go strictly BETWEEN the two occurrences.
3.2. Commit SUBJECT line: the FULL Canonical Protocol Text (Basmallah + Shahadatyn + all Adhkar) and NOTHING ELSE — nothing before it, nothing after it. A subject starting with only Basmallah is INVALID and must be amended.
3.3. Commit body: `Task summary: <concise imperative summary>`, then the full Canonical Protocol Text, then change details, tests/build status, then the full Canonical Protocol Text again as the final line. Nothing after it.
3.4. ALWAYS use `bash tools/protocol-commit.sh "<summary>" "<details>"` which enforces 3.1–3.3 automatically. Never bypass it. If `tools/protocol-commit.sh` is missing, recreate it from this spec before committing anything.
3.5. Commit after EVERY completed subtask or milestone — never wait for "everything to be done". Small, frequent, verified commits.
3.6. Before every commit: run the build/lint/typecheck for the affected project and fix errors first. Never commit broken code.
3.7. NEVER use `--no-verify`, never amend pushed history, never force-push `main`.

## 4. PUSH VERIFICATION PROTOCOL (NO GHOST COMMITS)

4.1. A commit that is not verified on the REMOTE is treated as NOT EXISTING ("ghost commit" — the most common failure).
4.2. After every push, verify by HASH, not by title:
   - `git rev-parse HEAD` (local hash)
   - `git ls-remote origin refs/heads/main` (remote hash)
   - The two hashes MUST match exactly. Record the hash in the work log.
4.3. Verify the working tree is clean: `git status --porcelain` must be empty after the push cycle.

## 5. QUALITY PROTOCOL (PRODUCTION ONLY)

5.1. This is NOT a prototype or simulation. No dummies, no mock data pretending to be real, no fake results, no placeholders presented as done.
5.2. All code is production-grade: typed, error-handled, validated, documented, tested.
5.3. Security guardrails are mandatory in every component that accepts input: validation, sanitization, least privilege, no injection paths.
5.4. Every claim of "done" must be backed by executed verification (test run, build pass, browser check, or command output). No false claims. If something cannot be verified, say so explicitly.

## 6. RESOURCE PROTOCOL

6.1. Check disk (`df -h`) and memory (`free -h`) regularly; before and after heavy steps.
6.2. Free space aggressively: remove build artifacts, caches, and temp files no longer needed.
6.3. Never leave runaway processes running.

## 7. TASK GRANULARITY PROTOCOL

7.1. Todo lists MUST be fine-grained (sub-sub-tasks), never broad blobs.
7.2. Commit + push + hash-verify after each sub-sub-task.
7.3. Subagents MUST be given: (a) their Task ID, (b) the path of this Core_Working_Protocol.md, (c) an explicit order to comply with it fully, including the commit protocol.
7.4. Prefer specialized subagents for parallelizable work; the lead agent retains protocol enforcement.

## 8. SECURITY & TOKEN PROTOCOL

8.1. Never print, log, or embed credentials/tokens in code, URLs (in files), commits, or logs.
8.2. Git credentials live only in `~/.git-credentials` (mode 600) via credential store. Remotes must be clean HTTPS URLs.
8.3. All user-facing code paths validate and sanitize input; dependencies pinned and minimal.

## 9. SHOWCASE ISOLATION PROTOCOL (for the Showcases repository)

9.1. Each showcase lives in its own fully isolated directory (its own package/lockfile/deps). No shared code, no shared configs between showcases — each must be independently extractable into its own dedicated repo.
9.2. Web showcases each deploy as a separate service. Native showcases produce final signed executables into their own `releases/` folder.

## 10. LANGUAGE OF THE PROJECT

10.1. The project language is BirrScript: a single, plain-natural-language programming language uniting the complete feature surface of JavaScript, Python, Kotlin, and Java — basics through advanced — for web, native, data, and general programming, with minimal-resource operation as a first-class goal.
10.2. Feature coverage documents MUST exist and be maintained before/alongside implementation so parity is traceable.

## 11. FINAL RULE

11.1. Without this protocol, all work is zero and will be discarded. Compliance is the precondition of effort. Follow it strictly, Bi'idniLlah.

**BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.**
