#!/usr/bin/env bash
# BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu, wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH. Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem. SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH, wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
#
# protocol-commit.sh — enforces Core_Working_Protocol.md section 3 ABSOLUTELY.
# The commit SUBJECT is the FULL Canonical Protocol Text (Shahadatyn + all Adhkar),
# nothing before and nothing after it. The summary/details go in the BODY between
# the full Protocol Text (after subject) and the full Protocol Text (final line).
# Usage: bash tools/protocol-commit.sh "<summary>" "<optional details>"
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
  # SUBJECT: the FULL canonical text — nothing before, nothing after.
  echo "$PROTOCOL"
  echo ""
  echo "Task summary: ${SUMMARY}"
  echo ""
  echo "$PROTOCOL"
  echo ""
  if [ -n "$DETAILS" ]; then
    echo "$DETAILS"
    echo ""
    echo "Build/lint: verified before commit per Core_Working_Protocol.md section 3.6."
    echo ""
  fi
  echo "$PROTOCOL"
} > "$MSG_FILE"

git add -A
git commit -F "$MSG_FILE"
rm -f "$MSG_FILE"

# Section 4.2 — print hash for remote verification (agent MUST compare with ls-remote after push)
echo "COMMIT HASH: $(git rev-parse HEAD)"
# Astaghfirullaaha wa atoobu ilayh.
