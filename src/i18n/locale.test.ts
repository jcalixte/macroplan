// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { chooseLocale, detectLocale, locale, LOCALE_KEY, resetLocale } from "./locale"
import { t } from "."

afterEach(() => {
  localStorage.clear()
  resetLocale(["en-US"])
})

describe("locale", () => {
  it("speaks the first browser language it knows, by its primary subtag", () => {
    expect(detectLocale(["fr-CA", "en"])).toBe("fr")
    expect(detectLocale(["de-DE", "fr", "en"])).toBe("fr")
    expect(detectLocale(["de-DE", "es"])).toBe("en")
    expect(detectLocale([])).toBe("en")
  })

  it("follows the browser until the reader picks, and remembers the pick", () => {
    resetLocale(["fr-FR"])
    expect(locale.value).toBe("fr")
    expect(document.documentElement.lang).toBe("fr")
    chooseLocale("en")
    expect(locale.value).toBe("en")
    expect(localStorage.getItem(LOCALE_KEY)).toBe("en")
    resetLocale(["fr-FR"])
    expect(locale.value).toBe("en")
    chooseLocale(null)
    expect(localStorage.getItem(LOCALE_KEY)).toBeNull()
    expect(locale.value).toBe("fr")
  })

  it("ignores a garbled stored value", () => {
    localStorage.setItem(LOCALE_KEY, "klingon")
    resetLocale(["en-US"])
    expect(locale.value).toBe("en")
  })

  it("swaps every message with the language", () => {
    chooseLocale("fr")
    expect(t.value.app.undo).toBe("Annuler")
    chooseLocale("en")
    expect(t.value.app.undo).toBe("Undo")
  })

  it("agrees the French unmet milestones with how many are unmet, not the total", () => {
    chooseLocale("fr")
    expect(t.value.header.milestonesUnmet(1, 3)).toBe(" jalon non tenu sur 3")
    expect(t.value.header.milestonesUnmet(2, 3)).toBe(" jalons non tenus sur 3")
  })
})
