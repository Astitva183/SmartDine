import { DINER_LANGUAGES, DINER_LANGUAGE_INFO, type DinerLanguage } from '@smartdine/shared';

/** Indic scripts the six table languages are written in; English is the only Latin one. */
const INDIC = /[ऀ-ॿಀ-೿஀-௿ఀ-౿ഀ-ൿ]/;

/** Sarvam's language code ("hi-IN") as a table language, or null if it is not one of the six. */
export function dinerLanguageFromCode(code: string | null | undefined): DinerLanguage | null {
  if (!code) return null;
  return DINER_LANGUAGES.find((l) => DINER_LANGUAGE_INFO[l].sttCode === code) ?? null;
}

/**
 * Which language to answer a spoken message in, when Sarvam detected the language itself.
 *
 * Diners in Bengaluru mix languages all the time: "ondu masala dosa, less spicy please" is
 * Kannada with English in it. Saaras's code-mix mode writes each word in its own script, and
 * reports the main language. So:
 * - Another Indian language detected: answer in that one (a Hindi speaker at a Kannada table).
 * - English detected: only switch to English when nothing was written in an Indian script and
 *   it is more than a couple of words, since dish names alone ("masala dosa") read as English.
 * - Nothing detected, or a language outside the six: keep the table's language.
 */
export function replyLanguageFor(tableLanguage: DinerLanguage, detectedCode: string | null | undefined, transcript: string): DinerLanguage {
  const detected = dinerLanguageFromCode(detectedCode);
  if (!detected || detected === tableLanguage) return tableLanguage;
  if (detected !== 'en') return detected;
  const words = transcript.trim().split(/\s+/).filter(Boolean);
  return !INDIC.test(transcript) && words.length >= 3 ? 'en' : tableLanguage;
}
