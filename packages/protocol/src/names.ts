/**
 * Display names that can't impersonate each other (SEC-06, security audit 2026-12-09).
 *
 * - `normalizeName`: NFKC, then drops invisible characters (Unicode default-ignorables, except the zero-width joiner
 *   and variation selector 16 that emoji sequences need) and every bidirectional control, so "Bob" plus a zero-width
 *   space or a right-to-left override is just "Bob".
 * - `mixesScripts`: Latin letters mixed with Cyrillic or Greek ones in one name ("Bоb" with a Cyrillic o).
 * - `nameSkeleton`: a comparison key that folds case, accents and common look-alikes (Cyrillic and Greek letters
 *   that look Latin, 0/O, 1/I/l, rn/m), so two names that look the same compare equal. The table refuses a name
 *   whose skeleton matches someone else's.
 */

const BIDI = /\p{Bidi_Control}/gu;
const INVISIBLE = /(?!\u200d|\ufe0f)\p{Default_Ignorable_Code_Point}/gu;
const LATIN = /\p{Script=Latin}/u;
const OTHER_LOOKALIKE_SCRIPT = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;

export function normalizeName(s: string): string {
  return s.normalize("NFKC").replace(BIDI, "").replace(INVISIBLE, "").trim().replace(/\s+/g, " ");
}

export function mixesScripts(s: string): boolean {
  return LATIN.test(s) && OTHER_LOOKALIKE_SCRIPT.test(s);
}

/** Cyrillic and Greek letters (lower case) that look like Latin ones. */
const LOOKALIKE: Readonly<Record<string, string>> = {
  а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", ѕ: "s",
  і: "i", ї: "i", ј: "j", ԁ: "d", ӏ: "l", ԛ: "q", ԝ: "w", ь: "b", г: "r", п: "n",
  α: "a", β: "b", γ: "y", ε: "e", η: "n", ι: "i", κ: "k", μ: "u", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ω: "w",
};

export function nameSkeleton(s: string): string {
  const base = normalizeName(s)
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/I/g, "l") // capital I looks like a small l
    .toLocaleLowerCase("en");
  let out = "";
  for (const ch of base) out += LOOKALIKE[ch] ?? ch;
  return out
    .replace(/[0]/g, "o")
    .replace(/[1|]/g, "l")
    .replace(/rn/g, "m")
    .replace(/vv/g, "w")
    .replace(/\s+/g, "");
}
