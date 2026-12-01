import { ref } from "vue"
import { t } from "../i18n"

type Toast = { kind: "ok" | "err"; text: string } | null

/** Lowercase, dash-collapsed slug of a plan title — no extension, no fallback. */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

/** Whether this browser can share an image file, as phones do. */
export function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false
  return navigator.canShare({ files: [new File([], "x.png", { type: "image/png" })] })
}

/** Slugified, stable download name derived from the plan title. */
export function exportFilename(title: string): string {
  return `macroplan-${slugify(title) || "plan"}.png`
}

/** Slugified download name for one Area of a plan. */
export function areaExportFilename(title: string, area: string): string {
  return `macroplan-${slugify(title) || "plan"}-${slugify(area) || "area"}.png`
}

/** An element, or a function that mounts and resolves one on demand. */
export type ExportTarget = HTMLElement | (() => Promise<HTMLElement>)

/**
 * Client-side PNG export of a rendered Macroplan (C6 / F7). Captures the full
 * grid — not just the scrolled viewport — by rendering an offscreen clone
 * expanded to its content width, then copies to the clipboard
 * or downloads. html-to-image is dynamically imported so it stays out of the
 * initial bundle (like Shiki in the editor).
 */
export function usePngExport() {
  const busy = ref(false)
  const toast = ref<Toast>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  // Long enough to read, and held while the pointer or focus is on the toast.
  const TOAST_MS = 5000

  function dismissLater() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => (toast.value = null), TOAST_MS)
  }

  function flash(kind: "ok" | "err", text: string) {
    toast.value = { kind, text }
    dismissLater()
  }

  function holdToast() {
    if (timer) clearTimeout(timer)
  }

  function releaseToast() {
    if (toast.value) dismissLater()
  }

  async function render(target: ExportTarget): Promise<Blob> {
    const el = typeof target === "function" ? await target() : target
    const { toBlob } = await import("html-to-image")
    // `exporting` expands the wrapper to max-content and un-clips the grid so the
    // whole timeline is captured even when it scrolls horizontally on screen.
    // It goes on an offscreen clone: on the live element the plan visibly jumps
    // for the length of the render.
    const clone = el.cloneNode(true) as HTMLElement
    clone.classList.add("exporting")
    // Live presence is not part of the Macroplan, and its photos are
    // cross-origin images the renderer cannot embed: drop it, not just hide it.
    for (const live of clone.querySelectorAll(".presence-chip")) live.remove()
    // Rows a fold toggle revealed fade in on insertion (@starting-style), and
    // mounting the clone is an insertion: they would be captured at opacity 0.
    for (const row of clone.querySelectorAll(".unfolding")) row.classList.remove("unfolding")
    // The reader's grid zoom is theirs alone: a shared image is always 100%.
    for (const z of clone.querySelectorAll<HTMLElement>("[style*='zoom']")) {
      z.style.removeProperty("zoom")
    }
    const host = document.createElement("div")
    host.setAttribute("aria-hidden", "true")
    host.inert = true
    host.style.cssText = "position:fixed;top:0;left:-100000px;width:max-content;pointer-events:none"
    host.append(clone)
    document.body.append(host)
    try {
      // reading layout flushes the class's style changes before we measure
      const width = clone.scrollWidth
      const height = clone.scrollHeight
      const blob = await toBlob(clone, { width, height, pixelRatio: 2, cacheBust: true })
      if (!blob) throw new Error("renderer returned no image")
      return blob
    } finally {
      host.remove()
    }
  }

  async function copyPng(target?: ExportTarget | null) {
    if (!target || busy.value) return
    busy.value = true
    try {
      // ClipboardItem accepts a Promise<Blob>, so the async render stays inside
      // the user-gesture window — Safari rejects a write started after an await.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": render(target) })])
      flash("ok", t.value.app.toast.copied)
    } catch {
      flash("err", t.value.app.toast.copyFailed)
    } finally {
      busy.value = false
    }
  }

  async function downloadPng(target?: ExportTarget | null, filename = "macroplan.png") {
    if (!target || busy.value) return
    busy.value = true
    try {
      const blob = await render(target)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
      flash("ok", t.value.app.toast.downloaded)
    } catch {
      flash("err", t.value.app.toast.exportFailed)
    } finally {
      busy.value = false
    }
  }

  /** Hand the PNG to the system share sheet (Slack, Messages, Mail…) — on a
   *  phone that is where a plan goes, and the clipboard rarely takes images. */
  async function sharePng(
    target: ExportTarget | null | undefined,
    filename: string,
    title: string,
  ) {
    if (!target || busy.value) return
    busy.value = true
    try {
      const blob = await render(target)
      const file = new File([blob], filename, { type: "image/png" })
      await navigator.share({ files: [file], title })
    } catch (e) {
      // Dismissing the sheet is a choice, not a failure.
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        flash("err", t.value.app.toast.shareFailed)
      }
    } finally {
      busy.value = false
    }
  }

  return { busy, toast, flash, holdToast, releaseToast, copyPng, downloadPng, sharePng }
}
