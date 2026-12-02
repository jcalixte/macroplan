import { shallowRef, type ShallowRef } from "vue"
import type { HighlighterCore } from "shiki/core"

// One highlighter for the whole app: the editor and the Format reference share
// it, so Shiki's chunk loads once, whichever asks first.
let loading: Promise<HighlighterCore> | undefined
const highlighter = shallowRef<HighlighterCore>()

function load(): Promise<HighlighterCore> {
  // Lazy-load Shiki as its own chunk so it stays out of the initial bundle.
  // Fine-grained: only the TOML grammar + a light/dark theme pair, JS engine (no
  // WASM). The -default pair, not github-light/dark: their weakest text token
  // is 4.55:1 / 5.15:1 on base-100, where github-dark's comments fall to 3.3:1.
  loading ??= Promise.all([
    import("shiki/core"),
    import("shiki/engine/javascript"),
    import("shiki/langs/toml.mjs"),
    import("shiki/themes/github-light-default.mjs"),
    import("shiki/themes/github-dark-default.mjs"),
  ]).then(async ([core, engine, toml, light, dark]) => {
    const hl = await core.createHighlighterCore({
      themes: [light.default, dark.default],
      langs: [toml.default],
      engine: engine.createJavaScriptRegexEngine(),
    })
    highlighter.value = hl
    return hl
  })
  return loading
}

/** The shared TOML highlighter, undefined until Shiki has loaded. */
export function useTomlHighlighter(): ShallowRef<HighlighterCore | undefined> {
  void load()
  return highlighter
}

/** TOML as Shiki HTML carrying both Themes' colours as --shiki-light and
 *  --shiki-dark, so switching Theme recolours it without highlighting again.
 *  Plain escaped text until the highlighter is ready. */
export function tomlToHtml(hl: HighlighterCore | undefined, code: string): string {
  if (!hl) return `<pre class="shiki"><code>${escapeHtml(code)}</code></pre>`
  return hl.codeToHtml(code, {
    lang: "toml",
    themes: { light: "github-light-default", dark: "github-dark-default" },
    defaultColor: false,
  })
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)
}
