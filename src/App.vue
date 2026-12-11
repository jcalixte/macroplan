<script setup lang="ts">
import {
  ref,
  shallowRef,
  computed,
  watch,
  watchEffect,
  nextTick,
  onMounted,
  onBeforeUnmount,
  inject,
  defineAsyncComponent,
} from "vue"
import { useMacroplan } from "./composables/useMacroplan"
import { LIBRARY_KEY } from "./library/types"
import {
  usePngExport,
  exportFilename,
  areaExportFilename,
  canShareFiles,
  type ExportTarget,
} from "./composables/usePngExport"
import { sourceFilename, downloadSource } from "./composables/useSourceExport"
import { planLink, planFromHash } from "./library/planLink"
import PlanEditor from "./components/PlanEditor.vue"
import MacroplanGrid from "./components/MacroplanGrid.vue"
import PlanSwitcher from "./components/PlanSwitcher.vue"
import PresenceStack from "./components/PresenceStack.vue"
import PlanHeader from "./components/PlanHeader.vue"
import CommandPalette, { type Command } from "./components/CommandPalette.vue"
import FeatureSheet from "./components/FeatureSheet.vue"
import FormatReference from "./components/FormatReference.vue"
import RenameDialog from "./components/RenameDialog.vue"
import { isTaken, type Target } from "./model/rename"
import { stepId } from "./model/parse"
import { featureFacts } from "./model/facts"
import { areaPlan, areasPlan, type AreaKey } from "./model/areaPlan"
import type { Plan } from "./model/types"
import { useMedia, NARROW, TOUCH } from "./composables/useMedia"
import { useTheme } from "./composables/useTheme"
import { useZoom } from "./composables/useZoom"
import { useAreaFilter } from "./composables/useAreaFilter"
import { useSplitPane } from "./composables/useSplitPane"
import {
  matches,
  isTypingTarget,
  chordKeys,
  ariaChord,
  isApple,
  type Chord,
} from "./composables/shortcuts"
import { starterPlan } from "./data/starter"
import { t, locale, localeChoice, chooseLocale, LOCALES, type LocaleChoice } from "./i18n"
import { colorFor, initials, safePicture, textOn } from "./library/presenceView"
import PersonFace from "./components/PersonFace.vue"

// Only a shared Library has banners and signs in, so they stay out of the private bundle.
const SharedChrome = defineAsyncComponent(() => import("./shared/SharedChrome.vue"))
const PreferencesPage = defineAsyncComponent(() => import("./shared/PreferencesPage.vue"))

const {
  source,
  plan,
  error,
  errorLines,
  hints,
  versionHint,
  expanded,
  toggleExpanded,
  setExpanded,
  plans,
  activeId,
  selectPlan,
  newPlan,
  openSource,
  startTutorial,
  archivePlan,
  archived,
  restorePlan,
  shared,
} = inject(LIBRARY_KEY, null) ?? useMacroplan()
const { busy, toast, flash, holdToast, releaseToast, copyPng, downloadPng, sharePng } =
  usePngExport()

const exportRoot = ref<HTMLElement>()

// ── Area filter ──────────────────────────────────────────────────────────────
// The Macroplan pane draws only the chosen Areas, cut like an Area export.
const filter = useAreaFilter(plan, activeId)
const bandKeys = computed<AreaKey[]>(() => plan.value?.bands.map((b) => b.area ?? null) ?? [])
const hasNamedAreas = computed(() => bandKeys.value.some((k) => k !== null))
const areaLabel = (key: AreaKey) => key ?? t.value.app.noArea
const selectionLabel = computed(() => filter.keys.value.map(areaLabel).join(", "))
const shown = computed<Plan | null>(() => {
  if (!plan.value || !filter.active.value) return plan.value
  return areasPlan(plan.value, filter.keys.value, selectionLabel.value) ?? plan.value
})
const filterLabel = computed(() =>
  filter.active.value ? `${t.value.app.areas} · ${filter.keys.value.length}` : t.value.app.areas,
)
// A trailing newline closes the last line rather than opening an empty one.
const lineCount = computed(() => {
  const text = source.value.replace(/\n$/, "")
  return text === "" ? 0 : text.split("\n").length
})
const editor = ref<InstanceType<typeof PlanEditor>>()
const paletteOpen = ref(false)
const referenceOpen = ref(false)

// ── Shared Library ───────────────────────────────────────────────────────────
// A tutorial lesson lives in the tab, so it edits like a private plan.
const inLesson = computed(
  () => plans.value.find((p) => p.id === activeId.value)?.group === "Tutorial",
)
const synced = computed(() => !!shared && !inLesson.value)
// Presence only exists for a synced plan; a private Library or lesson passes none.
const presencePeople = computed(() => (synced.value ? shared?.presence.people.value : undefined))
const presenceByRow = computed(() => (synced.value ? shared?.presence.byRow.value : undefined))
const presenceCarets = computed(() => (synced.value ? shared?.presence.carets.value : undefined))
// Read-only until the open plan is live.
const readonly = computed(() => synced.value && shared?.status.value !== "live")

// Which panes are visible: the Source editor, the rendered Macroplan, or both.
// Kept in the URL (?view=…) so a layout is shareable/bookmarkable, not persisted.
type ViewMode = "source" | "split" | "macroplan"

function readViewMode(): ViewMode {
  const v = new URLSearchParams(location.search).get("view")
  return v === "source" || v === "macroplan" ? v : "split"
}

const mode = ref<ViewMode>(readViewMode())

// A phone is for reading and has no room side by side: Split falls back to
// the Macroplan there, and its button is hidden.
const narrow = useMedia(NARROW)
const touch = useMedia(TOUCH)
watchEffect(() => {
  if (narrow.value && mode.value === "split") mode.value = "macroplan"
})
const showSource = computed(() => mode.value !== "macroplan")
const showMacroplan = computed(() => mode.value !== "source")
const editMode = () => (narrow.value ? "source" : "split")

const mainEl = ref<HTMLElement>()
const sourcePane = ref<HTMLElement>()
const split = useSplitPane(mainEl, sourcePane)

// The Feature or Step whose details are open, by id. Cleared on a plan switch, and
// the sheet closes by itself if an edit removes the Feature.
const inspecting = ref<string | null>(null)
const inspected = computed(() =>
  inspecting.value && plan.value ? featureFacts(plan.value, inspecting.value) : undefined,
)
watch(activeId, () => (inspecting.value = null))

// Share replaces Copy where it exists: phones share files, and rarely let a
// page put an image on the clipboard.
const canShare = touch.value && canShareFiles()

function sharePlanPng() {
  const title = plan.value?.title ?? activeName.value
  return exportWhole((t) => sharePng(t, exportFilename(title), title))
}
const copyPlanPng = () => exportWhole((t) => copyPng(t))
const downloadPlanPng = () =>
  exportWhole((t) => downloadPng(t, exportFilename(plan.value?.title ?? "")))

// The current selection is what the Macroplan pane shows, drawn off-screen so
// it exports even while only the source is open.
const selectionFilename = () =>
  areaExportFilename(plan.value?.title ?? activeName.value, selectionLabel.value)
const exportSelection = (run: Run) => exportOffscreen(() => shown.value, run)
const copySelection = () => exportSelection((t) => copyPng(t))
const downloadSelection = () => exportSelection((t) => downloadPng(t, selectionFilename()))

function pickSelection() {
  ;(document.activeElement as HTMLElement | null)?.blur()
  if (!canShare) return copySelection()
  return exportSelection((t) => sharePng(t, selectionFilename(), shown.value?.title ?? ""))
}

// A Plan other than the one on screen (one Area, or the whole plan while the
// Areas are filtered) exports from a hidden host drawn only for the length of
// the export: the exporter clones what it is handed, but the host is ours to
// clear, whether the export worked or not.
const offscreen = shallowRef<Plan | null>(null)
const offscreenRoot = ref<HTMLElement>()

function offscreenTarget(make: () => Plan | null): () => Promise<HTMLElement> {
  return async () => {
    offscreen.value = make()
    await nextTick()
    if (!offscreenRoot.value) throw new Error("nothing to export")
    return offscreenRoot.value
  }
}

type Run = (target: ExportTarget | undefined) => Promise<void>

// The export call starts before any await, so a copy stays inside Safari's
// user-gesture window. While one export runs, a second is refused here: its
// cleanup would pull the host out from under the first.
async function exportOffscreen(make: () => Plan | null, run: Run) {
  if (busy.value) return
  try {
    await run(offscreenTarget(make))
  } finally {
    offscreen.value = null
  }
}

const exportArea = (area: string, run: Run) =>
  exportOffscreen(() => plan.value && areaPlan(plan.value, area), run)

// The whole plan, whatever the Area filter shows.
const exportWhole = (run: Run) =>
  filter.active.value ? exportOffscreen(() => plan.value, run) : run(exportRoot.value)

function areaFilename(area: string) {
  return areaExportFilename(plan.value?.title ?? activeName.value, area)
}

const copyArea = (area: string) => exportArea(area, (t) => copyPng(t))
const downloadArea = (area: string) => exportArea(area, (t) => downloadPng(t, areaFilename(area)))

const areas = computed(() => plan.value?.bands.flatMap(({ area }) => (area ? [area] : [])) ?? [])

const areaMenuLabel = computed(() => (canShare ? t.value.app.areaMenuShare : t.value.app.areaMenu))

// A pick from the menu beside Copy PNG exports that Area, then closes the menu:
// a DaisyUI dropdown stays open while focus is inside it.
function pickArea(area: string) {
  ;(document.activeElement as HTMLElement | null)?.blur()
  if (!canShare) return copyArea(area)
  const title = `${plan.value?.title ?? activeName.value} · ${area}`
  return exportArea(area, (t) => sharePng(t, areaFilename(area), title))
}

// Reflect the choice in the URL without stacking a history entry per toggle.
// "split" is the default, so drop the param to keep the URL clean.
watch(mode, (m) => {
  const url = new URL(location.href)
  if (m === "split") url.searchParams.delete("view")
  else url.searchParams.set("view", m)
  history.replaceState(history.state, "", url)
})

const activeName = computed(
  () => plans.value.find((p) => p.id === activeId.value)?.name ?? t.value.app.untitled,
)

// A plan link opens once, then leaves the address: nothing in it goes stale
// while the plan is edited. A broken link touches nothing in the Library.
async function openFromLink(open: (source: string) => void) {
  let source: string | null
  try {
    source = await planFromHash(location.hash)
  } catch {
    source = null
    flash("err", t.value.app.toast.linkBroken)
  }
  if (source !== null) {
    filter.carryOver(() => open(source))
  }
  if (location.hash.startsWith("#plan=")) {
    history.replaceState(history.state, "", location.pathname + location.search)
  }
}

function openLinkNow() {
  if (openSource) openFromLink(openSource)
}

// The clipboard write starts before any await, so it stays inside Safari's
// user-gesture window: the link goes in as a pending ClipboardItem, like the PNG.
async function copyLink() {
  // The Area filter travels with the link; the pane layout stays the reader's.
  const areas = new URLSearchParams(
    filter.active.value ? filter.keys.value.map((k) => ["area", k ?? ""]) : [],
  ).toString()
  const link = planLink(source.value, location.origin + location.pathname + (areas && `?${areas}`))
  if (canShare) {
    try {
      await navigator.share({ url: await link, title: plan.value?.title ?? activeName.value })
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        flash("err", t.value.app.toast.shareFailed)
      }
    }
    return
  }
  try {
    if (typeof ClipboardItem === "function") {
      const text = link.then((url) => new Blob([url], { type: "text/plain" }))
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })])
    } else {
      await navigator.clipboard.writeText(await link)
    }
    flash("ok", t.value.app.toast.linkCopied)
  } catch {
    flash("err", t.value.app.toast.linkCopyFailed)
  }
}

function downloadToml() {
  downloadSource(source.value, sourceFilename(plan.value?.title ?? activeName.value))
}

// Archive acts at once and offers Undo, rather than asking first: the risk is
// regretting it a minute later, which a confirm dialog never covered. The toast
// fades, but the plan stays in the Archive until the next one replaces it —
// and the toast says when that replacement deletes a plan for good.
const undoToast = ref<{ name: string; evicted: string | null } | null>(null)
let undoTimer: ReturnType<typeof setTimeout> | undefined
const UNDO_MS = 8000

function hideUndoLater() {
  clearTimeout(undoTimer)
  undoTimer = setTimeout(() => (undoToast.value = null), UNDO_MS)
}

function holdUndo() {
  clearTimeout(undoTimer)
}

function releaseUndo() {
  if (undoToast.value) hideUndoLater()
}

async function archive(id: string) {
  const name = plans.value.find((p) => p.id === id)?.name ?? t.value.app.untitled
  let evicted: string | null
  try {
    evicted = await archivePlan(id)
  } catch (e) {
    flash("err", e instanceof Error ? e.message : String(e))
    return
  }
  undoToast.value = { name, evicted }
  hideUndoLater()
}

function restoreArchived() {
  restorePlan()
  clearTimeout(undoTimer)
  undoToast.value = null
}

// ── Keyboard layer ───────────────────────────────────────────────────────────
// One list drives both the palette and the global shortcuts, so a chord shown
// in the palette is always the chord that works.

const PALETTE: Chord = { key: "k", mod: true }
// For browsers whose own ⌘K menu item swallows the keypress before the page.
const PALETTE_FALLBACK: Chord = { code: "KeyK", alt: true }

// A new plan opens on a starter that names the keys for help, in the reader's language.
function createPlan() {
  newPlan(
    starterPlan(new Date(), t.value.starter, {
      complete: isApple ? "⌥+Space" : "Ctrl+Space",
      palette: chordKeys(PALETTE).join("+"),
    }),
  )
}

function focusSource() {
  if (!showSource.value) mode.value = editMode()
  nextTick(() => editor.value?.focus())
}

// ── Rename ───────────────────────────────────────────────────────────────────
// What the editor's caret is on (a Feature, Step, Area, Milestone or Break),
// with every reference to it.
const renaming = ref<Target | null>(null)
const takenName = (to: string) => !!renaming.value && isTaken(source.value, renaming.value, to)

function startRename() {
  const target = editor.value?.targetAtCaret()
  if (target) renaming.value = target
  else flash("err", t.value.app.toast.noTargetAtCaret)
}

function finishRename(to: string) {
  const target = renaming.value
  renaming.value = null
  if (!target) return
  nextTick(() => {
    if (editor.value?.rename(target, to)) carryRename(target, to)
  })
}

/** Row ids are names, so a rename would fold the rows it renames, and drop a
 *  renamed Area from the filter: carry both over to the new name. */
function carryRename(target: Target, to: string) {
  if (target.kind === "area") return filter.rename(target.name, to)
  let move: ((id: string) => string) | undefined
  if (target.kind === "feature") {
    const prefix = stepId(target.name, "")
    move = (id) =>
      id === target.name ? to : id.startsWith(prefix) ? stepId(to, id.slice(prefix.length)) : id
  } else if (target.kind === "step") {
    const from = stepId(target.feature, target.name)
    move = (id) => (id === from ? stepId(target.feature, to) : id)
  }
  if (move) setExpanded([...expanded.value].map(move))
}

function cyclePlan(delta: number) {
  const list = plans.value
  const i = list.findIndex((p) => p.id === activeId.value)
  selectPlan(list[(i + delta + list.length) % list.length].id)
}

const parentNames = computed(() =>
  (shown.value?.rows ?? []).filter((r) => r.childCount > 0).map((r) => r.id),
)
const allUnfolded = computed(() => parentNames.value.every((id) => expanded.value.has(id)))
const foldAllLabel = computed(() =>
  allUnfolded.value ? t.value.app.foldAllLong : t.value.app.unfoldAllLong,
)
// Only the shown rows: a filtered-out Area keeps its folds.
function toggleFoldAll() {
  const hidden = [...expanded.value].filter((id) => !parentNames.value.includes(id))
  setExpanded(allUnfolded.value ? hidden : [...hidden, ...parentNames.value])
}

const { theme, choice: themeChoice, choose: chooseTheme, toggle: toggleTheme } = useTheme()
const otherTheme = computed(() => (theme.value === "dark" ? "light" : "dark"))
const { zoom, zoomIn, zoomOut, resetZoom, canZoomIn, canZoomOut } = useZoom()

// ── Preferences ──────────────────────────────────────────────────────────────
// Only a signed-in Colleague has an account to keep preferences on. The page
// lives at #preferences, so Back closes it and a reload keeps it open.
const PREFS_HASH = "#preferences"
const prefsOpen = ref(false)
const canOpenPrefs = computed(() => !!shared?.me.value)
const showPrefs = computed(() => prefsOpen.value && canOpenPrefs.value)
let prefsPushed = false

function syncPrefsFromHash() {
  prefsOpen.value = location.hash === PREFS_HASH
  if (!prefsOpen.value) prefsPushed = false
}
syncPrefsFromHash()

function openPrefs() {
  if (!canOpenPrefs.value || prefsOpen.value) return
  history.pushState(history.state, "", PREFS_HASH)
  prefsPushed = true
  prefsOpen.value = true
}

function closePrefs() {
  if (prefsPushed) return history.back()
  const url = new URL(location.href)
  url.hash = ""
  history.replaceState(history.state, "", url)
  prefsOpen.value = false
}

const myFace = computed(() => {
  const me = shared?.me.value
  if (!me) return null
  const color = colorFor(me.email)
  return { name: me.name, picture: safePicture(me.picture), color, ink: textOn(color) }
})

// Private, the language lives in this browser; signed in, on the Colleague's account.
async function setLanguage(choice: LocaleChoice) {
  if (!shared) return chooseLocale(choice)
  try {
    await shared.setLocale(choice)
  } catch (e) {
    flash("err", e instanceof Error ? e.message : String(e))
  }
}

const TO_LANGUAGE = { en: "Switch to English", fr: "Passer en français" } as const

const commands = computed<Command[]>(() => {
  const m = t.value.app
  const cmd = m.cmd
  const g = m.groups
  const list: Command[] = (
    [
      {
        id: "view-source",
        group: g.View,
        label: cmd.sourceOnly,
        chord: { code: "Digit1" },
        current: mode.value === "source",
        run: () => (mode.value = "source"),
      },
      {
        id: "view-split",
        group: g.View,
        label: cmd.split,
        chord: { code: "Digit2" },
        current: mode.value === "split",
        run: () => (mode.value = "split"),
      },
      {
        id: "view-macroplan",
        group: g.View,
        label: cmd.macroplanOnly,
        chord: { code: "Digit3" },
        current: mode.value === "macroplan",
        run: () => (mode.value = "macroplan"),
      },
      {
        id: "focus-source",
        group: g.View,
        label: cmd.editSource,
        chord: { key: "e" },
        run: focusSource,
      },
    ] as Command[]
  ).filter((c) => !(narrow.value && c.id === "view-split"))
  if (parentNames.value.length) {
    list.push({
      id: "fold-all-toggle",
      group: g.View,
      label: foldAllLabel.value,
      chord: { key: "f" },
      run: toggleFoldAll,
    })
  }

  if (hasNamedAreas.value) {
    const sole =
      filter.active.value && filter.keys.value.length === 1 ? filter.keys.value[0] : undefined
    for (const key of bandKeys.value) {
      list.push({
        id: `show-only:${key ?? ""}`,
        group: g.View,
        label: cmd.showOnly(areaLabel(key)),
        current: sole === key,
        run: () => filter.only(key),
      })
    }
    if (filter.active.value) {
      list.push({ id: "show-all-areas", group: g.View, label: cmd.showAllAreas, run: filter.clear })
    }
  }

  list.push({
    id: "theme-toggle",
    group: g.View,
    label: m.switchTheme(otherTheme.value),
    chord: { key: "t" },
    run: toggleTheme,
  })
  list.push(
    {
      id: "zoom-in",
      group: g.View,
      label: m.zoomIn,
      chord: { key: "+" },
      aliases: [{ key: "=" }], // + without Shift on a US keyboard
      run: zoomIn,
    },
    {
      id: "zoom-out",
      group: g.View,
      label: m.zoomOut,
      chord: { key: "-" },
      run: zoomOut,
    },
    {
      id: "zoom-reset",
      group: g.View,
      label: m.zoomReset,
      chord: { key: "0" },
      run: resetZoom,
    },
  )
  if (themeChoice.value) {
    list.push({
      id: "theme-system",
      group: g.View,
      label: m.followSystemTheme,
      run: () => chooseTheme(null),
    })
  }
  // Each offer is written in the language it switches to, so a reader who
  // cannot read the current one still finds their own.
  for (const l of LOCALES) {
    if (l === locale.value) continue
    list.push({
      id: `language-${l}`,
      group: g.View,
      label: TO_LANGUAGE[l],
      run: () => setLanguage(l),
    })
  }
  if (localeChoice.value) {
    list.push({
      id: "language-browser",
      group: g.View,
      label: cmd.followBrowserLanguage,
      run: () => setLanguage(null),
    })
  }

  list.push({ id: "new", group: g.Plan, label: cmd.newPlan, chord: { key: "n" }, run: createPlan })
  list.push({
    id: "tutorial",
    group: g.Plan,
    label: cmd.tutorial,
    run: () => startTutorial(),
  })
  list.push({
    id: "reference",
    group: g.Plan,
    label: cmd.reference,
    // A chord that works mid-typing: the reference is most needed in the editor.
    chord: { key: "/", mod: true },
    aliases: [{ key: "r" }],
    run: () => (referenceOpen.value = true),
  })
  if (showSource.value && !readonly.value) {
    list.push({
      id: "rename",
      group: g.Plan,
      label: cmd.rename,
      chord: { key: "F2" },
      run: startRename,
    })
  }
  if (plans.value.length > 1) {
    list.push(
      {
        id: "next",
        group: g.Plan,
        label: cmd.next,
        chord: { key: "]" },
        run: () => cyclePlan(1),
      },
      {
        id: "prev",
        group: g.Plan,
        label: cmd.prev,
        chord: { key: "[" },
        run: () => cyclePlan(-1),
      },
    )
  }
  if (!shared || shared.canArchive(activeId.value)) {
    list.push({
      id: "archive",
      group: g.Plan,
      label: cmd.archive(activeName.value),
      run: () => archive(activeId.value),
    })
  }
  if (shared) {
    for (const a of shared.archiveList.value) {
      list.push({
        id: `restore:${a.id}`,
        group: g.Plan,
        label: cmd.restore(a.name),
        run: () => shared.restore(a.id),
      })
    }
    if (shared.me.value) {
      list.push({
        id: "preferences",
        group: g.Plan,
        label: cmd.preferences,
        chord: { key: "," },
        run: openPrefs,
      })
      list.push({ id: "sign-out", group: g.Plan, label: cmd.signOut, run: () => shared.signOut() })
    }
  } else if (archived.value) {
    list.push({
      id: "restore",
      group: g.Plan,
      label: cmd.restoreArchive(archived.value.name),
      run: restoreArchived,
    })
  }

  if (plan.value && !busy.value) {
    if (canShare) {
      list.push({
        id: "share-png",
        group: g.Export,
        label: cmd.sharePng,
        run: sharePlanPng,
      })
    }
    list.push(
      {
        id: "copy-png",
        group: g.Export,
        label: cmd.copyPng,
        chord: { key: "c" },
        run: copyPlanPng,
      },
      {
        id: "download-png",
        group: g.Export,
        label: cmd.downloadPng,
        chord: { key: "d" },
        run: downloadPlanPng,
      },
    )
    if (filter.active.value) {
      list.push(
        {
          id: "copy-selection-png",
          group: g.Export,
          label: cmd.copySelection,
          run: copySelection,
        },
        {
          id: "download-selection-png",
          group: g.Export,
          label: cmd.downloadSelection,
          run: downloadSelection,
        },
      )
    }
    for (const { area } of plan.value.bands) {
      if (!area) continue
      list.push(
        {
          id: `copy-area-png:${area}`,
          group: g.Export,
          label: cmd.copyArea(area),
          run: () => copyArea(area),
        },
        {
          id: `download-area-png:${area}`,
          group: g.Export,
          label: cmd.downloadArea(area),
          run: () => downloadArea(area),
        },
      )
    }
  }
  list.push({
    id: "download-toml",
    group: g.Export,
    label: cmd.downloadToml,
    chord: { key: "s" },
    run: downloadToml,
  })
  if (!shared) {
    list.push({
      id: "copy-link",
      group: g.Export,
      label: canShare ? cmd.shareLink : cmd.copyLink,
      run: copyLink,
    })
  }

  for (const p of plans.value) {
    list.push({
      id: `open-${p.id}`,
      group: g["Switch plan"],
      label: p.name,
      current: p.id === activeId.value,
      run: () => selectPlan(p.id),
    })
  }
  return list
})

function onKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return
  // Their own dialogs handle their keys.
  if (paletteOpen.value || inspecting.value || referenceOpen.value || renaming.value != null) return
  if (showPrefs.value && !matches(e, PALETTE) && !matches(e, PALETTE_FALLBACK)) return
  if (matches(e, PALETTE) || matches(e, PALETTE_FALLBACK)) {
    e.preventDefault()
    paletteOpen.value = true
    return
  }
  // Escape leaves the editor, handing the keyboard to the bare-key shortcuts.
  // The completion popup claims Escape first (it calls preventDefault).
  if (e.key === "Escape" && e.target instanceof HTMLTextAreaElement) {
    e.target.blur()
    return
  }
  const typing = isTypingTarget(e.target)
  if (!typing && matches(e, { key: "?" })) {
    e.preventDefault()
    paletteOpen.value = true
    return
  }
  for (const c of commands.value) {
    for (const chord of c.chord ? [c.chord, ...(c.aliases ?? [])] : []) {
      // A function key types nothing, so it works mid-typing too.
      const bare = !chord.mod && !chord.alt && !/^F\d+$/.test(chord.key ?? "")
      if (bare && typing) continue
      if (matches(e, chord)) {
        e.preventDefault()
        c.run()
        return
      }
    }
  }
}

onMounted(() => {
  window.addEventListener("keydown", onKeydown)
  window.addEventListener("popstate", syncPrefsFromHash)
  if (!shared) {
    openLinkNow()
    // A link pasted into this tab changes only the fragment: no reload.
    window.addEventListener("hashchange", openLinkNow)
  }
  if (!shared) return
  shared.attachEditor(() => editor.value?.textarea)
})
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown)
  window.removeEventListener("popstate", syncPrefsFromHash)
  window.removeEventListener("hashchange", openLinkNow)
})

const paletteKeys = chordKeys(PALETTE)
const paletteAria = `${ariaChord(PALETTE)} ${ariaChord(PALETTE_FALLBACK)}`
</script>

<template>
  <div class="flex h-dvh flex-col bg-base-200 font-sans text-base-content">
    <header class="navbar min-h-0 gap-2 border-b border-base-300 bg-base-100 px-4 py-2">
      <img src="/favicon.svg" alt="" class="size-6 max-sm:hidden" />
      <div class="min-w-0 flex-1">
        <PlanSwitcher
          :plans="plans"
          :active-id="activeId"
          @select="selectPlan"
          @new="createPlan"
          @download="downloadToml"
          :archived="archived"
          :can-archive="shared?.canArchive"
          :shared="!!shared"
          @archive="archive"
          @restore="restoreArchived"
        />
      </div>
      <PresenceStack v-if="presencePeople?.length" :people="presencePeople" :max="narrow ? 2 : 4" />
      <div v-if="!showPrefs" class="join" role="group" :aria-label="t.app.panes">
        <button
          class="btn btn-sm join-item"
          :class="{ 'btn-active': mode === 'source' }"
          :aria-pressed="mode === 'source'"
          aria-keyshortcuts="1"
          :title="t.app.sourceOnlyTitle"
          @click="mode = 'source'"
        >
          {{ t.app.source }}
        </button>
        <button
          class="btn btn-sm join-item max-md:hidden"
          :class="{ 'btn-active': mode === 'split' }"
          :aria-pressed="mode === 'split'"
          aria-keyshortcuts="2"
          :title="t.app.splitTitle"
          @click="mode = 'split'"
        >
          {{ t.app.split }}
        </button>
        <button
          class="btn btn-sm join-item"
          :class="{ 'btn-active': mode === 'macroplan' }"
          :aria-pressed="mode === 'macroplan'"
          aria-keyshortcuts="3"
          :title="t.app.macroplanOnlyTitle"
          @click="mode = 'macroplan'"
        >
          {{ t.app.macroplan }}
        </button>
      </div>
      <div v-if="!narrow && !showPrefs" class="join" role="group" :aria-label="t.app.zoomGroup">
        <button
          class="btn btn-ghost btn-sm btn-square join-item"
          :aria-label="t.app.zoomOut"
          aria-keyshortcuts="-"
          :title="`${t.app.zoomOut} (-)`"
          :disabled="!canZoomOut"
          @click="zoomOut"
        >
          −
        </button>
        <button
          class="btn btn-ghost btn-sm join-item zoom-level"
          :aria-label="t.app.zoomReset"
          aria-keyshortcuts="0"
          :title="`${t.app.zoomReset} (0)`"
          @click="resetZoom"
        >
          {{ Math.round(zoom * 100) }}%
        </button>
        <button
          class="btn btn-ghost btn-sm btn-square join-item"
          :aria-label="t.app.zoomIn"
          aria-keyshortcuts="+ ="
          :title="`${t.app.zoomIn} (+)`"
          :disabled="!canZoomIn"
          @click="zoomIn"
        >
          +
        </button>
      </div>
      <button
        class="btn btn-ghost btn-sm btn-square"
        :aria-label="t.app.switchTheme(otherTheme)"
        aria-keyshortcuts="T"
        :title="t.app.switchTheme(otherTheme)"
        @click="toggleTheme"
      >
        <!-- The icon shows where the button goes: a moon on light, a sun on dark. -->
        <svg v-if="theme === 'light'" class="icon" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z"
          />
        </svg>
        <svg v-else class="icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" />
          <path
            d="M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7"
          />
        </svg>
      </button>
      <button
        class="btn btn-ghost btn-sm palette-trigger max-sm:btn-square"
        :aria-keyshortcuts="`${paletteAria} ?`"
        :title="t.app.commandsTitle"
        @click="paletteOpen = true"
      >
        <svg class="icon sm:hidden" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M7 9a2 2 0 1 1 2 -2v10a2 2 0 1 1 -2 -2h10a2 2 0 1 1 -2 2v-10a2 2 0 1 1 2 2h-10"
          />
        </svg>
        <span class="max-sm:sr-only">{{ t.app.commands }}</span>
        <span class="keys inline-flex max-sm:hidden" aria-hidden="true">
          <kbd v-for="k in paletteKeys" :key="k">{{ k }}</kbd>
        </span>
      </button>
      <button
        v-if="myFace"
        type="button"
        class="me"
        :class="{ 'has-face': myFace.picture, current: showPrefs }"
        :style="{ backgroundColor: myFace.color, color: myFace.ink }"
        :aria-label="t.prefs.openFor(myFace.name)"
        :aria-current="showPrefs ? 'page' : undefined"
        aria-keyshortcuts=","
        :title="t.prefs.openFor(myFace.name)"
        @click="showPrefs ? closePrefs() : openPrefs()"
      >
        <PersonFace :picture="myFace.picture" class="me-face">
          <span aria-hidden="true">{{ initials(myFace.name) }}</span>
        </PersonFace>
      </button>
    </header>

    <SharedChrome
      v-if="shared"
      :shared="shared"
      :synced="synced"
      :active-id="activeId"
      @toast="flash"
    />

    <PreferencesPage
      v-if="showPrefs && shared"
      :shared="shared"
      :theme-choice="themeChoice"
      @theme="chooseTheme"
      @close="closePrefs"
    />

    <main v-else ref="mainEl" class="flex min-h-0 flex-1 flex-col md:flex-row">
      <section
        v-if="showSource"
        id="source-pane"
        ref="sourcePane"
        class="flex min-h-0 flex-col border-base-300"
        :class="showMacroplan ? 'source-split max-md:h-2/5 max-md:border-b' : 'flex-1'"
        :style="showMacroplan ? split.style.value : undefined"
      >
        <div class="pane-bar">
          <span class="pane-label">{{ t.app.sourceLabel }}</span>
          <span class="flex-1"></span>
          <span class="line-count">{{ t.app.lines(lineCount) }}</span>
        </div>
        <PlanEditor
          ref="editor"
          v-model="source"
          :readonly="readonly"
          :history="synced ? 'custom' : 'native'"
          :error="error"
          :error-lines="errorLines"
          :hints="hints"
          :version-hint="versionHint"
          :carets="presenceCarets"
          class="min-h-0 flex-1"
          @undo="shared?.undo()"
          @redo="shared?.redo()"
        />
      </section>

      <div
        v-if="showSource && showMacroplan"
        class="splitter max-md:hidden"
        :class="{ dragging: split.dragging.value }"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        aria-controls="source-pane"
        :aria-label="t.app.resizeSource"
        :aria-valuenow="split.percent.value"
        aria-valuemin="0"
        aria-valuemax="100"
        :title="t.app.resizeTitle"
        @pointerdown="split.startDrag"
        @dblclick="split.reset"
        @keydown="split.onKey"
      ></div>

      <section v-if="showMacroplan" class="flex min-h-0 min-w-0 flex-1 flex-col">
        <div class="pane-bar">
          <span class="pane-label">{{ t.app.macroplan }}</span>
          <span v-if="plan && error" class="stale" role="status">
            <span aria-hidden="true">⚠</span> {{ t.app.stale }}
          </span>
          <span class="flex-1"></span>
          <template v-if="plan">
            <div v-if="hasNamedAreas" class="area-filter dropdown dropdown-end">
              <div
                tabindex="0"
                role="button"
                class="btn btn-ghost btn-sm"
                :class="{ 'btn-active': filter.active.value }"
                :title="t.app.areasTitle"
                :aria-label="filterLabel"
              >
                {{ filterLabel }}
              </div>
              <ul
                tabindex="-1"
                class="menu dropdown-content z-50 mt-1 w-56 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg"
              >
                <li v-for="key in bandKeys" :key="key ?? ''">
                  <label class="flex items-center gap-2">
                    <input
                      type="checkbox"
                      class="checkbox checkbox-sm"
                      :checked="filter.shows(key)"
                      :disabled="filter.visible.value.length === 1 && filter.shows(key)"
                      @change="filter.toggle(key)"
                    />
                    <span class="truncate" :class="{ italic: key === null }">{{
                      areaLabel(key)
                    }}</span>
                  </label>
                </li>
                <li>
                  <button
                    class="area-filter-all"
                    :disabled="!filter.active.value"
                    @click="filter.clear()"
                  >
                    {{ t.app.showAll }}
                  </button>
                </li>
              </ul>
            </div>
            <button
              v-if="parentNames.length"
              class="btn btn-ghost btn-sm"
              aria-keyshortcuts="F"
              :title="foldAllLabel"
              @click="toggleFoldAll"
            >
              <svg v-if="allUnfolded" class="size-4" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 20l5 -5l5 5" />
                <path d="M7 4l5 5l5 -5" />
              </svg>
              <svg v-else class="size-4" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 15l5 5l5 -5" />
                <path d="M7 9l5 -5l5 5" />
              </svg>
              <span class="max-sm:sr-only">{{
                allUnfolded ? t.app.foldAll : t.app.unfoldAll
              }}</span>
            </button>
            <div class="join">
              <button
                v-if="canShare"
                class="btn btn-ghost btn-sm join-item"
                :disabled="busy"
                :title="t.app.shareTitle"
                @click="sharePlanPng"
              >
                <span v-if="busy" class="loading loading-spinner loading-xs"></span>
                <svg v-else class="size-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M8 9h-1a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-8a2 2 0 0 0 -2 -2h-1"
                  />
                  <path d="M12 14v-11" />
                  <path d="M9 6l3 -3l3 3" />
                </svg>
                {{ t.app.share }}
              </button>
              <button
                v-else
                class="btn btn-ghost btn-sm join-item"
                :disabled="busy"
                :title="t.app.copyTitle"
                @click="copyPlanPng"
              >
                <span v-if="busy" class="loading loading-spinner loading-xs"></span>
                <svg v-else class="size-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z"
                  />
                  <path
                    d="M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1"
                  />
                </svg>
                {{ t.app.copyPng }}
              </button>
              <div v-if="areas.length" class="area-menu dropdown dropdown-end join-item">
                <div
                  tabindex="0"
                  role="button"
                  class="btn btn-ghost btn-sm btn-square"
                  :title="areaMenuLabel"
                  :aria-label="areaMenuLabel"
                >
                  <span aria-hidden="true">▾</span>
                </div>
                <ul
                  tabindex="-1"
                  class="menu dropdown-content z-50 mt-1 w-56 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg"
                >
                  <li class="menu-title">{{ areaMenuLabel }}</li>
                  <li v-if="filter.active.value">
                    <button @click="pickSelection">{{ t.app.currentSelection }}</button>
                  </li>
                  <li v-for="area in areas" :key="area">
                    <button :title="t.grid.areaExport(area)" @click="pickArea(area)">
                      <span class="truncate">{{ area }}</span>
                    </button>
                  </li>
                </ul>
              </div>
            </div>
            <button
              class="btn btn-ghost btn-sm"
              :disabled="busy"
              :title="t.app.downloadTitle"
              @click="downloadPlanPng"
            >
              <svg class="size-4" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2" />
                <path d="M7 11l5 5l5 -5" />
                <path d="M12 4l0 12" />
              </svg>
              <span class="max-sm:sr-only">{{ t.app.download }}</span>
            </button>
          </template>
        </div>

        <div class="min-h-0 flex-1 overflow-auto px-4 pb-4">
          <div v-if="plan" ref="exportRoot" class="export-root">
            <PlanHeader :plan="shown!" />
            <MacroplanGrid
              :key="activeId"
              :plan="shown!"
              :expanded="expanded"
              :presence="presenceByRow"
              :compact="narrow"
              :zoom="zoom"
              @toggle="toggleExpanded"
              @inspect="inspecting = $event"
            />
          </div>
          <div v-else class="empty" role="status">
            <p class="text-base font-semibold">{{ t.app.emptyTitle }}</p>
            <p class="text-sm text-ink-muted">{{ t.app.emptyBody }}</p>
            <pre v-if="!showSource && error" class="empty-error">{{ error }}</pre>
            <button v-if="!showSource" class="btn btn-sm btn-primary" @click="mode = editMode()">
              {{ t.app.showSource }}
            </button>
          </div>
        </div>
      </section>
    </main>

    <!-- The offscreen position stays on this wrapper: the renderer copies the
         captured root's computed style, so a root placed off screen draws blank. -->
    <div v-if="offscreen" class="area-host" aria-hidden="true" inert>
      <div ref="offscreenRoot" class="export-root">
        <PlanHeader :plan="offscreen" />
        <MacroplanGrid :plan="offscreen" :expanded="expanded" />
      </div>
    </div>

    <FeatureSheet :facts="inspected" @close="inspecting = null" />
    <FormatReference :open="referenceOpen" @close="referenceOpen = false" />
    <RenameDialog
      :target="renaming"
      :taken="takenName"
      @rename="finishRename"
      @close="renaming = null"
    />

    <CommandPalette :open="paletteOpen" :commands="commands" @close="paletteOpen = false" />

    <!-- The live region stays mounted so screen readers announce each toast. -->
    <div class="toast toast-end" role="status">
      <Transition name="toast">
        <div
          v-if="toast"
          class="alert"
          :class="toast.kind === 'ok' ? 'alert-success' : 'alert-error'"
          @pointerenter="holdToast"
          @pointerleave="releaseToast"
          @focusin="holdToast"
          @focusout="releaseToast"
        >
          <span>{{ toast.text }}</span>
        </div>
      </Transition>
      <Transition name="toast">
        <div
          v-if="undoToast"
          class="alert undo"
          @pointerenter="holdUndo"
          @pointerleave="releaseUndo"
          @focusin="holdUndo"
          @focusout="releaseUndo"
        >
          <div class="min-w-0 flex-1">
            <p class="truncate">{{ t.app.archived(undoToast.name) }}</p>
            <p v-if="undoToast.evicted" class="truncate text-xs text-ink-muted">
              {{ t.app.evicted(undoToast.evicted) }}
            </p>
          </div>
          <button class="btn btn-sm btn-primary" @click="restoreArchived">{{ t.app.undo }}</button>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
/* The signed-in Colleague, last in the navbar: opens their Preferences. A photo
   sits in a ring of their colour, as in the presence stack. */
.me {
  display: grid;
  place-items: center;
  flex: none;
  width: 2rem;
  height: 2rem;
  border-radius: 9999px;
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  transition: box-shadow var(--dur-fast) var(--ease-out);
}
.me.has-face {
  padding: 2px;
}
.me-face {
  width: 100%;
  height: 100%;
}
.me:hover,
.me.current {
  box-shadow:
    0 0 0 2px var(--color-base-100),
    0 0 0 4px var(--color-base-300);
}
.me:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}
.me:active {
  scale: 0.96;
}
/* A 44px target on touch, without growing the face. */
@media (pointer: coarse) {
  .me {
    position: relative;
  }
  .me::after {
    content: "";
    position: absolute;
    inset: -0.375rem;
  }
}
/* Fixed width so the header does not shift as the level goes 85% → 150%. */
.zoom-level {
  min-width: 3.25rem;
  padding-inline: 0.25rem;
  font-variant-numeric: tabular-nums;
}
/* Split view: wide enough for a commented TOML line (~88 columns of the
   0.8rem editor monospace) at desktop sizes, never crowding out the Macroplan.
   A width dragged on the splitter overrides the default through --source-w;
   min/max keep it in bounds as the window resizes. Values match useSplitPane. */
@media (min-width: 48rem) {
  .source-split {
    flex: none;
    width: var(--source-w, clamp(22rem, 45%, 46rem));
    min-width: min(20rem, 50%);
    max-width: max(20rem, calc(100% - 24rem));
  }
}
/* The visible rule is the pane border: 1px, widening to the accent on hover,
   focus or drag. The hit area is wider than it looks, and wider still for a
   finger. */
.splitter {
  position: relative;
  z-index: 1;
  flex: none;
  width: 1px;
  margin-inline: -0.375rem;
  padding-inline: 0.375rem;
  box-sizing: content-box;
  background: var(--color-base-300);
  background-clip: content-box;
  cursor: col-resize;
  touch-action: none;
  outline: none;
  transition: background-color var(--dur-fast) var(--ease-out);
}
@media (pointer: coarse) {
  .splitter {
    margin-inline: -0.75rem;
    padding-inline: 0.75rem;
  }
}
.splitter::after {
  content: "";
  position: absolute;
  inset-block: 0;
  left: 50%;
  width: 3px;
  translate: -50% 0;
  background: var(--color-primary);
  opacity: 0;
  transition: opacity var(--dur-fast) var(--ease-out);
}
.splitter:hover::after,
.splitter.dragging::after {
  opacity: 1;
}
.splitter:focus-visible::after {
  opacity: 1;
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}
.splitter.dragging {
  transition: none;
}
/* Both panes open on the same 2.5rem bar, so their content starts on one line. */
.pane-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0.25rem 1rem;
}
/* DaisyUI's `join` gives its focused child `z-index: 1`, which traps the open
   menu in a layer below the grid's sticky header (20) and corner (30). */
.area-menu,
.area-filter {
  z-index: 40;
}
.pane-label {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-ink-muted);
}
.line-count {
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-ink-muted);
}
.stale {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-ink-warning);
}
.icon,
.pane-bar svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.palette-trigger {
  gap: 0.5rem;
  font-weight: 500;
}
/* No `display` here: unlayered scoped CSS would beat the `max-sm:hidden`
   utility, which lives in a cascade layer. */
.keys {
  gap: 0.125rem;
}
.keys kbd {
  display: inline-grid;
  place-items: center;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.25rem;
  border: 1px solid var(--color-base-300);
  border-bottom-width: 2px;
  border-radius: 0.25rem;
  background: var(--color-base-200);
  font-size: 0.6875rem;
  color: var(--color-ink-muted);
}
/* Export acknowledgement: rises 8px from the corner it lives in, leaves the
   way it came, faster. Reduced motion keeps the fade. */
.toast {
  pointer-events: none;
}
.toast > .alert {
  pointer-events: auto;
  animation: none;
}
/* Archiving is not a success: the Undo toast stays neutral, its button the accent.
   Flex at a fixed width, not the alert's grid, so a long name truncates before
   the button instead of running under it. */
.undo {
  display: flex;
  width: min(24rem, calc(100vw - 2rem));
  border-color: var(--color-base-300);
  background: var(--color-base-100);
}
.undo > .btn {
  flex: none;
}
.toast-enter-active {
  transition:
    opacity var(--dur-base) var(--ease-out),
    translate var(--dur-base) var(--ease-out);
}
.toast-leave-active {
  transition:
    opacity var(--dur-exit-base) var(--ease-out),
    translate var(--dur-exit-base) var(--ease-out);
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  translate: 0 8px;
}
@media (prefers-reduced-motion: reduce) {
  .toast-enter-from,
  .toast-leave-to {
    translate: none;
  }
}
.empty {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
  max-width: 36rem;
  padding: 1.5rem;
  border: 1px dashed var(--color-base-300);
  border-radius: var(--radius-box);
  background: var(--color-base-100);
}
.empty-error {
  max-width: 100%;
  white-space: pre-wrap;
  font-size: 0.75rem;
  color: var(--color-ink-error);
}
/* While exporting, grow to the timeline's full width and un-clip the grid so the
   captured PNG shows every week column (not just the on-screen scroll window).
   The base-200 frame + padding give the snapshot a little breathing room. */
.export-root.exporting {
  width: max-content;
  padding: 1rem 1.25rem;
  background: var(--color-base-200);
}
.export-root.exporting :deep(.macroplan) {
  overflow: visible;
  /* An image has no scrollbar to spare: every name gets the width it asks for,
     not the one the reader's window left it. Beats the inline on-screen width. */
  --name-w: var(--name-fit) !important;
}
/* The image is as wide as its widest part: the legend, laid out on one line,
   would stretch the Status column into a blank strip. Sized out of that
   measure, it wraps to the grid's width instead. */
.export-root.exporting :deep(.legend) {
  width: 0;
  min-width: 100%;
}
/* Who is in the plan right now is live presence, not part of the Macroplan. */
.export-root.exporting :deep(.presence-chip) {
  display: none;
}
/* An Area's own Plan is drawn off screen, then cloned by the exporter. */
.area-host {
  position: fixed;
  top: 0;
  left: -100000px;
  width: max-content;
  pointer-events: none;
}
/* A PNG has no hover, so text that ellipses on screen (feature names, Learnings,
   Problems and Countermeasures) must wrap to its full length in the capture instead of being cut.
   The column width is unchanged, so the milestone band stays aligned. */
.export-root.exporting :deep(.namecell .truncate),
.export-root.exporting :deep(.learncell .celltext) {
  white-space: normal;
  overflow: visible;
}
</style>
