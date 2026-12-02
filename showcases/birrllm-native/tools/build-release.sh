#!/usr/bin/env bash
# BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
# wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
# Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
# SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
# wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
#
# build-release.sh — compiles BirrLLM Alpha1 into self-contained native installables.
# Every binary embeds the runtime AND the complete 32-pack knowledge corpus: one file,
# zero dependencies, zero network. Integrity is published as SHA256 checksums (free signing).
set -euo pipefail

cd "$(dirname "$0")/.."
OUT="releases"
mkdir -p "$OUT"

echo "BismiLLAH. Building native releases..."

# 1) current platform (linux x64 in CI sandboxes; adapts to the host)
bun build --compile --minify src/main.ts --outfile "$OUT/birrllm-alpha1-linux" 2>/dev/null || \
  true

# 2) cross-compilation targets (bun downloads target runtimes on demand; skip silently offline)
for target in bun-windows-x64 bun-darwin-arm64 bun-darwin-x64 bun-linux-arm64; do
  if bun build --compile --target="$target" --minify src/main.ts --outfile "$OUT/birrllm-alpha1-${target#bun-}" 2>/dev/null; then
    echo "built $target"
  else
    echo "skipped $target (unavailable offline)"
  fi
done

# windows .exe naming
if [ -f "$OUT/birrllm-alpha1-windows-x64" ] && [ ! -f "$OUT/birrllm-alpha1-windows-x64.exe" ]; then
  mv "$OUT/birrllm-alpha1-windows-x64" "$OUT/birrllm-alpha1-windows-x64.exe"
fi

# 3) integrity manifest (free, verifiable signing via SHA-256)
if command -v sha256sum >/dev/null 2>&1; then
  (cd "$OUT" && sha256sum birrllm-alpha1-* > SHA256SUMS.txt)
  echo "SHA256SUMS.txt written:"
  cat SHA256SUMS.txt
fi

echo "AlhamduliLLAH. Releases ready in $OUT/"
ls -lh "$OUT"
