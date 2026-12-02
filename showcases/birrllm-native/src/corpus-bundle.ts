/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * The complete BirrLLM Alpha1 knowledge corpus embedded as one typed module, so the
 * compiled native binary carries ALL knowledge inside a single self-contained file.
 */
import type { CorpusPack } from "../engine/src/types.js";
import ai_ml from "../engine/corpus/ai-ml.json" with { type: "json" };
import aqeedah_core from "../engine/corpus/aqeedah-core.json" with { type: "json" };
import astronomy_space from "../engine/corpus/astronomy-space.json" with { type: "json" };
import biology from "../engine/corpus/biology.json" with { type: "json" };
import chemistry from "../engine/corpus/chemistry.json" with { type: "json" };
import computing_fundamentals from "../engine/corpus/computing-fundamentals.json" with { type: "json" };
import cultures_languages from "../engine/corpus/cultures-languages.json" with { type: "json" };
import databases_data from "../engine/corpus/databases-data.json" with { type: "json" };
import dua_adhkar from "../engine/corpus/dua-adhkar.json" with { type: "json" };
import earth_environment from "../engine/corpus/earth-environment.json" with { type: "json" };
import economics_business from "../engine/corpus/economics-business.json" with { type: "json" };
import fiqh_basics from "../engine/corpus/fiqh-basics.json" with { type: "json" };
import general_core from "../engine/corpus/general-core.json" with { type: "json" };
import hadith_akhlaq from "../engine/corpus/hadith-akhlaq.json" with { type: "json" };
import hadith_core from "../engine/corpus/hadith-core.json" with { type: "json" };
import hadith_ibadat from "../engine/corpus/hadith-ibadat.json" with { type: "json" };
import hadith_muamalat from "../engine/corpus/hadith-muamalat.json" with { type: "json" };
import islamic_history from "../engine/corpus/islamic-history.json" with { type: "json" };
import literature_philosophy from "../engine/corpus/literature-philosophy.json" with { type: "json" };
import mathematics from "../engine/corpus/mathematics.json" with { type: "json" };
import medicine_body from "../engine/corpus/medicine-body.json" with { type: "json" };
import networking_security from "../engine/corpus/networking-security.json" with { type: "json" };
import physics from "../engine/corpus/physics.json" with { type: "json" };
import practical_life from "../engine/corpus/practical-life.json" with { type: "json" };
import programming_languages from "../engine/corpus/programming-languages.json" with { type: "json" };
import quran_core from "../engine/corpus/quran-core.json" with { type: "json" };
import quran_topics from "../engine/corpus/quran-topics.json" with { type: "json" };
import sahaba_scholars from "../engine/corpus/sahaba-scholars.json" with { type: "json" };
import seerah from "../engine/corpus/seerah.json" with { type: "json" };
import web_dev from "../engine/corpus/web-dev.json" with { type: "json" };
import world_geography from "../engine/corpus/world-geography.json" with { type: "json" };
import world_history from "../engine/corpus/world-history.json" with { type: "json" };

export const CORPUS_PACKS: CorpusPack[] = [
  ai_ml as unknown as CorpusPack,
  aqeedah_core as unknown as CorpusPack,
  astronomy_space as unknown as CorpusPack,
  biology as unknown as CorpusPack,
  chemistry as unknown as CorpusPack,
  computing_fundamentals as unknown as CorpusPack,
  cultures_languages as unknown as CorpusPack,
  databases_data as unknown as CorpusPack,
  dua_adhkar as unknown as CorpusPack,
  earth_environment as unknown as CorpusPack,
  economics_business as unknown as CorpusPack,
  fiqh_basics as unknown as CorpusPack,
  general_core as unknown as CorpusPack,
  hadith_akhlaq as unknown as CorpusPack,
  hadith_core as unknown as CorpusPack,
  hadith_ibadat as unknown as CorpusPack,
  hadith_muamalat as unknown as CorpusPack,
  islamic_history as unknown as CorpusPack,
  literature_philosophy as unknown as CorpusPack,
  mathematics as unknown as CorpusPack,
  medicine_body as unknown as CorpusPack,
  networking_security as unknown as CorpusPack,
  physics as unknown as CorpusPack,
  practical_life as unknown as CorpusPack,
  programming_languages as unknown as CorpusPack,
  quran_core as unknown as CorpusPack,
  quran_topics as unknown as CorpusPack,
  sahaba_scholars as unknown as CorpusPack,
  seerah as unknown as CorpusPack,
  web_dev as unknown as CorpusPack,
  world_geography as unknown as CorpusPack,
  world_history as unknown as CorpusPack,
];

export const CORPUS_STATS = { packs: CORPUS_PACKS.length, entries: CORPUS_PACKS.reduce((n, p) => n + p.entries.length, 0) };

// Astaghfirullaaha wa atoobu ilayh.
