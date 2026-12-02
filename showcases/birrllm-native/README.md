# BirrLLM Alpha1 - Native Offline App

BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.

A **fully offline native app** powered by BirrLLM Alpha1: terminal chat, localhost GUI and an
installable offline PWA - all carrying the complete knowledge corpus inside themselves. This
showcase is fully independent (it vendors its own copy of the engine under `engine/`).

## What ships

### 1. Native compiled binaries (`releases/`)
Self-contained executables: runtime + full 32-pack corpus (2,905 grounded passages) embedded.
Zero dependencies, zero network, zero install steps. Integrity signed with SHA-256 (free signing).

| File | Platform | Size |
|---|---|---|
| `birrllm-alpha1-linux` | Linux x64 | ~91 MB |
| `birrllm-alpha1-linux-arm64` | Linux ARM64 (Android Termux compatible) | ~91 MB |
| `birrllm-alpha1-windows-x64.exe` | Windows x64 | ~95 MB |
| `birrllm-alpha1-darwin-arm64` | macOS Apple Silicon | ~63 MB |
| `birrllm-alpha1-darwin-x64` | macOS Intel | ~68 MB |
| `SHA256SUMS.txt` | integrity manifest for every binary | - |

Verify integrity: `sha256sum -c SHA256SUMS.txt` (from the `releases/` folder).

Run: `./birrllm-alpha1-linux` (terminal chat with commands `/help /stats /remember <fact> /reset /exit`).
GUI mode: `./birrllm-alpha1-linux --gui` (opens `http://127.0.0.1:3170`, localhost only, never networked).

### 2. Offline PWA (`pwa/`) - the Android installable
The same engine compiled for the browser (1.5 MB bundle with the entire corpus embedded).
Serve the `pwa/` folder once from any static server (or `file://`), open in Chrome on Android,
**Add to Home Screen** - the app installs and works with no internet, forever (service worker
caches everything).

Quick local serve: `bunx serve pwa` or `python3 -m http.server -d pwa 8080`.

### 3. Source (for developers)
- `src/main.ts` - entry (CLI by default, `--gui` for localhost interface)
- `src/cli.ts` - streaming terminal chat (ANSI colors, citations, tools, persistent memory at `~/.birrllm-alpha1-memory.json`)
- `src/gui.ts` - Hono server bound strictly to 127.0.0.1
- `src/pwa-main.ts` + `pwa/` - browser build (engine-browser copy strips node builtins)
- `src/corpus-bundle.ts` - the whole corpus statically imported so compiled binaries are self-contained
- `engine/` - vendored BirrLLM Alpha1 engine (with `packs` injection option)
- `tools/build-release.sh` - reproduces all binaries + SHA256SUMS (`bun run build:release`)

## Test

```bash
bun run test        # 5 conformance tests (embedded corpus, engine, GUI endpoints)
bun run typecheck
```

## iOS note
An iOS installable requires Xcode/macOS toolchains; the PWA above is the recommended iOS path
(Safari: Share -> Add to Home Screen), which is fully supported and offline-capable.

// Astaghfirullaaha wa atoobu ilayh.
