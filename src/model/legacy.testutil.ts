import { parseMacroplan } from "./parse"

/** Parse a fixture as `macroplan_version = 3` unless it pins a version itself.
 *  Nested [[feature]] blocks are the legacy (v2/v3) spelling of Steps, and
 *  `[[step]]` is rejected here: use `parseMacroplan` for current-format fixtures.
 *  Import it under this name only — aliasing it to `parseMacroplan` hides
 *  which format a test reads. */
export const parseAsV3 = (source: string) =>
  parseMacroplan(/^macroplan_version/m.test(source) ? source : `macroplan_version = 3\n${source}`)
