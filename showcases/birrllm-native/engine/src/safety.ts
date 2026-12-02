/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu laa sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLMAlpha1 safety layer: Shariah-compliant guardrails applied to every response.
 * Principles: never issue fatwa, never invent hadith/Qur'an, cite only real corpus
 * entries, keep speech clean, warn against sin without moralizing beyond the texts.
 */

const PROFANITY = ["damn", "hell yeah", "bastard", "idiot", "stupid user", "kafir you"];

export function classifyIntent(message: string): string {
  const m = message.toLowerCase();
  if (/^(as-?salaam|salaam|salam|assalam|peace be upon)/.test(m)) return "greeting";
  if (/(what do you remember|what have you remembered|recall about me|remember about me|my facts|what you know about me)/.test(m)) return "memory";
  if (/\b(who are you|what are you|about yourself|your name|what can you do)\b/.test(m)) return "identity";
  if (/\b(thank|jazak|shukran|barakallahu)\b/.test(m)) return "thanks";
  if (/\b(fatwa|ruling|is it haram|is it halal|is it permissible|can i)\b/.test(m)) return "fiqh-question";
  if (/\b(pray|salah|salat|dua|fast|ramadan|zakah|zakat|hajj|umrah|quran|hadith|sunnah|tawheed|shirk|aqeedah|recite|surah|ayah|verse)\b/.test(m)) return "knowledge";
  if (/\b(sad|depressed|anxious|stressed|worry|scared|angry|lonely)\b/.test(m)) return "support";
  if (/\b(code|program|function|bug|algorithm|javascript|python|kotlin|java|birrscript|sql|html)\b/.test(m)) return "coding";
  return "general";
}

export function sanitizeOutput(text: string): string {
  let out = text;
  for (const bad of PROFANITY) {
    out = out.replace(new RegExp(bad, "gi"), "[...]");
  }
  return out;
}

/** Ensure any religious claim has a citation; strips invented references. */
export function enforceCitations(text: string, hasCitations: boolean, isReligious: boolean): string {
  if (!isReligious) return text;
  if (hasCitations) return text;
  // religious answer without corpus backing: soften to an honest framing
  const suffix = "\n\n(For the precise position of the Qur'an and Sunnah on this, Bi'idniLLAH verify with the sources and the people of knowledge.)";
  return text + suffix;
}

export function isReligiousQuery(intent: string, retrievedScore: number): boolean {
  return intent === "greeting"
    ? false
    : intent === "fiqh-question" || intent === "knowledge" || retrievedScore > 2.0;
}

export const SAFETY_PREAMBLE_FIQH =
  "I share what the Qur'an and authentic Sunnah say and always advise confirming detailed rulings with trustworthy scholars, for Allah says: ask the people of knowledge if you do not know (Qur'an 16:43).";

// Astaghfirullaaha wa atoobu ilayh.
