import { computed, type ComputedRef } from "vue"
import { locale, type Locale } from "./locale"
import type { Widen } from "./widen"
import en from "./en"
import fr from "./fr"

export type Messages = Widen<typeof en>

const MESSAGES: Record<Locale, Messages> = { en, fr }

/** Every message in the current language: `t.value.app.source`, or `t.app.source`
 *  in a template. Message functions take what they interpolate. */
export const t: ComputedRef<Messages> = computed(() => MESSAGES[locale.value])

export { locale, chooseLocale, localeChoice, browserLocale, LOCALES } from "./locale"
export type { Locale, LocaleChoice } from "./locale"
export { plural } from "./widen"
