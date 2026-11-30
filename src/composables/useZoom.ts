import { ref, computed } from "vue"

export const ZOOM_KEY = "macroplan:zoom"
export const ZOOM_LEVELS: readonly number[] = [0.85, 1, 1.15, 1.3, 1.5]

/** The stored grid zoom; anything off the list (missing, garbled, blocked) is 100%. */
export function readZoom(): number {
  try {
    const v = Number(localStorage.getItem(ZOOM_KEY))
    return ZOOM_LEVELS.includes(v) ? v : 1
  } catch {
    return 1
  }
}

export function useZoom() {
  const zoom = ref(readZoom())
  const index = computed(() => ZOOM_LEVELS.indexOf(zoom.value))
  const canZoomIn = computed(() => index.value < ZOOM_LEVELS.length - 1)
  const canZoomOut = computed(() => index.value > 0)

  function set(level: number) {
    zoom.value = level
    try {
      if (level === 1) localStorage.removeItem(ZOOM_KEY)
      else localStorage.setItem(ZOOM_KEY, String(level))
    } catch {
      /* storage blocked: the zoom still holds for this visit */
    }
  }

  const zoomIn = () => canZoomIn.value && set(ZOOM_LEVELS[index.value + 1])
  const zoomOut = () => canZoomOut.value && set(ZOOM_LEVELS[index.value - 1])
  const resetZoom = () => set(1)

  return { zoom, zoomIn, zoomOut, resetZoom, canZoomIn, canZoomOut }
}
