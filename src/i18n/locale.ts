import { computed, ref } from "vue"

export const LOCALES = ["en", "fr"] as const
export type Locale = (typeof LOCALES)[number]
/** A Locale the reader picked, or null to follow the browser. */
export type LocaleChoice = Locale | null

export const LOCALE_KEY = "macroplan:locale"

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value)
}

/** The first browser language we speak, by its primary subtag; English otherwise. */
export function detectLocale(
  languages: readonly string[] = typeof navigator === "undefined"
    ? []
    : navigator.languages?.length
      ? navigator.languages
      : [navigator.language],
): Locale {
  for (const tag of languages) {
    const primary = tag?.toLowerCase().split("-")[0]
    if (isLocale(primary)) return primary
  }
  return "en"
}

/** The stored choice; anything else (missing, garbled, blocked) means "browser". */
export function readLocaleChoice(): LocaleChoice {
  try {
    const v = localStorage.getItem(LOCALE_KEY)
    return isLocale(v) ? v : null
  } catch {
    return null
  }
}

const browser = ref<Locale>(detectLocale())
const choice = ref<LocaleChoice>(readLocaleChoice())

/** The language the app speaks right now. */
export const locale = computed<Locale>(() => choice.value ?? browser.value)
export const localeChoice = computed(() => choice.value)
export const browserLocale = computed(() => browser.value)

function applyLang(root = typeof document === "undefined" ? null : document.documentElement) {
  if (root) root.lang = locale.value
}
applyLang()

/** Pick a Locale (null follows the browser). Kept in this browser, so the next
 *  visit opens in it before any server answers. */
export function chooseLocale(next: LocaleChoice) {
  choice.value = next
  applyLang()
  try {
    if (next) localStorage.setItem(LOCALE_KEY, next)
    else localStorage.removeItem(LOCALE_KEY)
  } catch {
    /* storage blocked: the choice still holds for this visit */
  }
}

/** Tests only: re-read the browser and storage. */
export function resetLocale(languages?: readonly string[]) {
  browser.value = detectLocale(languages)
  choice.value = readLocaleChoice()
  applyLang()
}
