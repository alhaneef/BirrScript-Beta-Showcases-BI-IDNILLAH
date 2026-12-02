#!/usr/bin/env bash
# BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
# wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
# Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
# SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
# wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
#
# build-store.sh — builds the compact knowledge store for deployment from the
# jsDelivr-hosted authentic sources (Qur'an editions incl. English translations and
# Maududi tafsir, the ten hadith collections) plus the vendored curated corpus packs.
# No HuggingFace dependency — resilient on CI/CD. Astaghfirullaaha wa atoobu ilayh.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
RAW="$HERE/.raw-store"
mkdir -p "$RAW/quran" "$RAW/hadith"

# prefer vendored seed data (offline-deterministic builds), fetch anything missing
if [ -d "$HERE/tools/seed" ]; then
  cp -n "$HERE/tools/seed/quran/"*.json "$RAW/quran/" 2>/dev/null || true
  cp -n "$HERE/tools/seed/hadith/"*.json "$RAW/hadith/" 2>/dev/null || true
fi

fetch() { curl -sL --retry 3 --max-time 120 -A "BirrLLM-corpus/1.0" "$1" -o "$2"; }

echo "[build-store] fetching Qur'an editions (Arabic core + English core + tafsir)"
QBASE="https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions"
for ed in ara_quranacademy ara_quranbazzi ara_kingfahadquranc eng_abulalamaududi eng_maududi eng_abdelhaleem eng_ahmedali eng_abdullahyusufal eng_aishabewley eng_aliquliqarai urd_abulaalamaududi; do
  if [ ! -s "$RAW/quran/${ed}.json" ]; then
    fetch "$QBASE/${ed//_/-}.json" "$RAW/quran/${ed}.json" && echo "  ok $ed" || echo "  FAIL $ed"
    sleep 0.2
  fi
done

echo "[build-store] fetching hadith collections (Arabic + English, full editions)"
HBASE="https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions"
for ed in ara-bukhari eng-bukhari ara-muslim eng-muslim ara-abudawud eng-abudawud ara-tirmidhi eng-tirmidhi ara-nasai eng-nasai ara-ibnmajah eng-ibnmajah ara-malik eng-malik ara-nawawi eng-nawawi ara-qudsi eng-qudsi ara-dehlawi eng-dehlawi; do
  if [ ! -s "$RAW/hadith/${ed}.json" ]; then
    fetch "$HBASE/${ed}.json" "$RAW/hadith/${ed}.json" && echo "  ok $ed" || echo "  FAIL $ed"
    sleep 0.3
  fi
done

echo "[build-store] compiling compact store"
cd "$HERE/engine-store-builder" 2>/dev/null || true
cd "$HERE"
bun "$HERE/../../birrllm-alpha1/tools/compile-store.ts" --raw "$RAW" --out "$HERE/store/birr-knowledge.db" || \
  bun "$HERE/tools/compile-store-standalone.ts" --raw "$RAW" --out "$HERE/store/birr-knowledge.db"
ls -la "$HERE/store/"
echo "[build-store] done — AlhamduliLLAH"
