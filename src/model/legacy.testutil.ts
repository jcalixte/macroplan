import { parseMacroplan } from "./parse"

/** Nested [[feature]] blocks are the legacy (v2/v3) spelling of Steps: fixtures
 *  using them read as v3 unless they pin a version themselves. */
export const parseLegacy = (source: string) =>
  parseMacroplan(/^macroplan_version/m.test(source) ? source : `macroplan_version = 3\n${source}`)
