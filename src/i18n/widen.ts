/** The shape another language must match: every English string becomes any
 *  string, every message function keeps its arguments. */
export type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => Widen<R>
    : T extends readonly (infer U)[]
      ? readonly Widen<U>[]
      : { [K in keyof T]: Widen<T[K]> }

/** `n week` / `n weeks`, by the language's own plural rule. */
export function plural(locale: string, n: number, one: string, other: string): string {
  return new Intl.PluralRules(locale).select(n) === "one" ? one : other
}
