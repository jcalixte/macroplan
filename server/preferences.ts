import type { Database } from "./db.ts"

/** Languages a Colleague may pick; keep in step with src/i18n/locale.ts. */
export const LOCALES = ["en", "fr"] as const
export type Locale = (typeof LOCALES)[number]

export interface Preferences {
  /** null: follow the browser's language. */
  locale: Locale | null
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value)
}

/** A Colleague's preferences, kept by Google `sub` so they outlive any session. */
export function readPreferences(db: Database, sub: string): Preferences {
  const row = db.prepare("SELECT locale FROM preferences WHERE sub = ?").get(sub) as
    | { locale: string | null }
    | undefined
  return { locale: isLocale(row?.locale) ? row.locale : null }
}

export function writePreferences(db: Database, sub: string, prefs: Preferences): Preferences {
  db.prepare(
    "INSERT INTO preferences (sub, locale) VALUES (?, ?) ON CONFLICT(sub) DO UPDATE SET locale = excluded.locale",
  ).run(sub, prefs.locale)
  return readPreferences(db, sub)
}
