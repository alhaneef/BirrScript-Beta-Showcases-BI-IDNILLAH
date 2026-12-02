#!/usr/bin/env bash
# BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
# wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
# Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
# SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
# wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
#
# build-five.sh — Showcase E: the Agentic App Builder builds five real apps from prompts.
set -euo pipefail
cd "$(dirname "$0")/.."

OUT="built-apps"
mkdir -p "$OUT"

echo "BismiLLAH. Building five showcase apps from plain prompts..."

bun run src/cli.ts "Build a zakah calculator web app called zakah-calculator" --out "$OUT" --lang web-static
bun run src/cli.ts "Build a prayer times offline web app called prayer-times-companion" --out "$OUT" --lang web-static
bun run src/cli.ts "Build a daily dashboard web app called daily-noor with verse of the day and knowledge facts" --out "$OUT" --lang web-static
bun run src/cli.ts "Build an expense and sadaqah tracker web app called barakah-tracker" --out "$OUT" --lang web-static
bun run src/cli.ts "Build a python todo task list cli app called day-todo" --out "$OUT" --lang python-cli

echo ""
echo "AlhamduliLLAH. Five apps generated in $OUT/:"
ls -1 "$OUT"
