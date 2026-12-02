#!/usr/bin/env bash
# BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
#
# protocol-commit.sh — enforces the Core Working Protocol commit format (Core_Working_Protocol.md §3).
# Usage: bash tools/protocol-commit.sh "<summary>" "<optional details>"
# The message STARTS with the Canonical Protocol Text and ENDS with it. Nothing before, nothing after.
set -euo pipefail

PROTOCOL="BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh."

SUMMARY="${1:-}"
DETAILS="${2:-}"

if [ -z "$SUMMARY" ]; then
  echo "Usage: bash tools/protocol-commit.sh \"<summary>\" \"<optional details>\"" >&2
  exit 1
fi

MSG_FILE="$(mktemp)"
{
  echo "BismiLLAH Ar-Rahman Ar-Roheem. | ${SUMMARY} | ALLAHU AKBAR."
  echo ""
  echo "$PROTOCOL"
  echo ""
  if [ -n "$DETAILS" ]; then
    echo "$DETAILS"
    echo ""
    echo "Build/lint: run before commit per Core_Working_Protocol.md §3.6."
    echo ""
  fi
  echo "$PROTOCOL"
} > "$MSG_FILE"

git add -A
git commit -F "$MSG_FILE"
rm -f "$MSG_FILE"

# §4.2 — print hash for verification (agent must compare with ls-remote after push)
echo "COMMIT HASH: $(git rev-parse HEAD)"
# Astaghfirullaaha wa atoobu ilayh.
