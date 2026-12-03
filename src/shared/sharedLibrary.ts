import { computed, ref, shallowRef, triggerRef, watch } from "vue"
import type { ComputedRef, Ref, WatchStopHandle } from "vue"
import { Awareness } from "y-protocols/awareness"
import * as Y from "yjs"
import { SAMPLE_PLAN } from "../data/sample"
import { tutorialPlans } from "../data/tutorial"
import { useDerivedPlan } from "../library/derive"
import type { LibraryMode } from "../library/mode"
import type { Library, PlanEntry, SharedState } from "../library/types"
import { parseMacroplan } from "../model/parse"
import { chooseLocale, t, type LocaleChoice } from "../i18n"
import { isLocale } from "../i18n/locale"
import { createTextBinding } from "./binding"
import { colorFor, safePicture } from "../library/presenceView"
import { blockAt, caretState, throttle, usePresence } from "./presence"
import type { PresenceState } from "./presence"
import { forgetGoogleSession } from "./google"
import { backoffMs, connectPlan } from "./provider"
import type { PlanConnection, PlanStatus } from "./provider"

/** Present only in the lazy shared chunk; scripts/check-private-bundle.mjs
 *  fails the build if it reaches the private bundle. */
export const SHARED_CHUNK_MARKER = "macroplan-shared-chunk"

const LAST_KEY = "macroplan:shared:last"
const expandedKey = (id: string) => `macroplan:shared:expanded:${id}`
const TUTORIAL_PREFIX = "tutorial:"

const msg = () => t.value.shared

interface PlanSummary {
  id: string
  title: string
  creatorEmail: string
  mine: boolean
}

interface Me {
  email: string
  name: string
  /** Google profile photo; absent from a server older than this field. */
  picture?: string | null
  expiresAt: string
  /** The Colleague's language; absent from a server older than this field. */
  locale?: string | null
}

/** A tutorial lesson: a plain in-memory plan, gone on reload. */
interface Lesson {
  id: string
  source: Ref<string>
  name: ComputedRef<string>
  expanded: Ref<string[]>
}

/** The open shared plan: its doc, its textarea binding and its connection. */
interface Session {
  id: string
  doc: Y.Doc
  awareness: Awareness
  binding: ReturnType<typeof createTextBinding>
  connection: PlanConnection
  stop: WatchStopHandle
  /** A 4401 already sent this session back after /api/me said it was valid. */
  rechecked: boolean
}

const BLOCK_THROTTLE_MS = 250
// Fast enough to read as live, slow enough that a held arrow key stays cheap.
const CARET_THROTTLE_MS = 60

export interface SharedLibraryDeps {
  fetch?: typeof fetch
  connect?: typeof connectPlan
  location?: Location
  history?: History
  storage?: Storage
  confirm?: (message: string) => boolean
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function titleOf(source: string): string | null {
  try {
    return parseMacroplan(source).title
  } catch {
    return null
  }
}

/**
 * The shared Library: the Macroplans of everyone signed in from the allowed
 * domains, each a Yjs doc synced with the server. Never rejects: a server out
 * of reach resolves `offline` and boots again on reconnect.
 */
export async function createSharedLibrary(
  mode: Extract<LibraryMode, { kind: "shared" }>,
  deps: SharedLibraryDeps = {},
): Promise<Library> {
  const fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis)
  const connect = deps.connect ?? connectPlan
  const loc = deps.location ?? window.location
  const hist = deps.history ?? window.history
  const storage = deps.storage ?? window.localStorage
  const confirmLeave = deps.confirm ?? ((message: string) => window.confirm(message))

  const status = ref<PlanStatus>("connecting")
  const me = ref<Me | null>(null)
  const notice = ref<string | null>(null)
  const summaries = ref<PlanSummary[]>([])
  const archiveEntries = ref<PlanSummary[]>([])
  const lessons = shallowRef<Lesson[]>([])
  const activeId = ref("")
  const session = shallowRef<Session | null>(null)
  const expandedIds = ref<string[]>([])

  // Signed in, the language follows the Colleague from device to device.
  watch(me, (m) => {
    if (m && m.locale !== undefined) chooseLocale(isLocale(m.locale) ? m.locale : null)
  })

  async function setLocale(choice: LocaleChoice): Promise<void> {
    const before = me.value?.locale ?? null
    chooseLocale(choice)
    const res = await call("/api/preferences", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locale: choice }),
    }).catch((e: unknown) => {
      if (e instanceof HttpError && e.status === 401) signedOut()
      return null
    })
    if (!res?.ok) {
      chooseLocale(isLocale(before) ? before : null)
      throw new Error(t.value.prefs.saveFailed)
    }
    if (me.value) me.value = { ...me.value, locale: choice }
  }
  let textarea: () => HTMLTextAreaElement | undefined = () => undefined
  const presence = usePresence(() => session.value?.awareness ?? null)
  let lessonCount = 0
  // The plan this tab is archiving: the server closes its sockets with 4404
  // before answering, and that `gone` is ours, not news to show.
  let archiving: string | null = null
  let bootFailed = false
  let attempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  // ── Storage (best-effort, like the private Library's autosave) ──────────────
  function read(key: string): string | null {
    try {
      return storage.getItem(key)
    } catch {
      return null
    }
  }
  function write(key: string, value: string): void {
    try {
      storage.setItem(key, value)
    } catch {
      /* storage full or blocked */
    }
  }
  function readExpanded(id: string): string[] {
    try {
      const ids: unknown = JSON.parse(read(expandedKey(id)) ?? "[]")
      return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : []
    } catch {
      return []
    }
  }

  // ── The active plan ─────────────────────────────────────────────────────────
  const lesson = computed(() => lessons.value.find((l) => l.id === activeId.value) ?? null)

  const source = computed<string>({
    get: () => lesson.value?.source.value ?? session.value?.binding.source.value ?? "",
    set: (next) => {
      if (lesson.value) lesson.value.source.value = next
      else session.value?.binding.setLocal(next)
    },
  })
  const derived = useDerivedPlan(source)

  const isListed = (id: string) => summaries.value.some((p) => p.id === id)

  /** The last-opened plan if still listed, else the first. */
  function fallbackId(): string | null {
    const last = read(LAST_KEY)
    if (last && isListed(last)) return last
    return summaries.value[0]?.id ?? null
  }

  function teardown(): void {
    const s = session.value
    if (!s) return
    session.value = null
    s.stop()
    s.binding.destroy()
    s.connection.destroy()
    s.awareness.destroy()
    s.doc.destroy()
  }

  function open(id: string): void {
    teardown()
    activeId.value = id
    const doc = new Y.Doc()
    const awareness = new Awareness(doc)
    const binding = createTextBinding(doc.getText("source"), { textarea: () => textarea() })
    if (me.value) {
      const { name, email, picture } = me.value
      const user = { name, email, color: colorFor(email), picture: safePicture(picture) }
      awareness.setLocalState({ user, block: null } satisfies PresenceState)
    }
    const connection = connect(id, doc, awareness)
    const s: Session = {
      id,
      doc,
      awareness,
      binding,
      connection,
      stop: () => {},
      rechecked: false,
    }
    session.value = s
    s.stop = watch(connection.status, (st) => onStatus(s, st), { immediate: true, flush: "sync" })
    expandedIds.value = readExpanded(id)
    derived.resetLastGood()
    hist.replaceState(hist.state, "", `/${encodeURIComponent(id)}${loc.search}${loc.hash ?? ""}`)
    write(LAST_KEY, id)
  }

  /** A fresh socket for the open plan, on the same doc so no local edit is lost. */
  function reconnect(s: Session): void {
    s.stop()
    s.connection.destroy()
    s.connection = connect(s.id, s.doc, s.awareness)
    s.stop = watch(s.connection.status, (st) => onStatus(s, st), {
      immediate: true,
      flush: "sync",
    })
    triggerRef(session)
  }

  function onStatus(s: Session, st: PlanStatus): void {
    if (session.value !== s) return
    if (st === "gone" && s.id === archiving) return
    if (st === "live") s.rechecked = false
    if (st === "signed-out" && !s.rechecked) {
      void recheckSession(s)
      return
    }
    status.value = st
    if (st === "signed-out") me.value = null
    if (st === "gone") void leaveGone(s.id)
  }

  /** On 4401, ask /api/me first: another tab may have signed in again. */
  async function recheckSession(s: Session): Promise<void> {
    s.rechecked = true
    let fresh: Me | null = null
    try {
      const res = await fetchImpl("/api/me", { credentials: "same-origin" })
      if (res.ok) fresh = (await res.json()) as Me
    } catch {
      /* unreachable: ask to sign in */
    }
    if (session.value !== s) return
    if (fresh) {
      me.value = fresh
      reconnect(s)
    } else {
      onStatus(s, "signed-out")
    }
  }

  /** The open plan was archived by its Creator: open another. */
  async function leaveGone(id: string): Promise<void> {
    notice.value = msg().gone
    summaries.value = summaries.value.filter((p) => p.id !== id)
    try {
      await refreshPlans()
    } catch {
      /* keep the list we have */
    }
    if (activeId.value !== id) return
    const next = fallbackId()
    if (next) open(next)
  }

  // ── Server calls ────────────────────────────────────────────────────────────
  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetchImpl(path, { credentials: "same-origin", ...init })
    if (res.status === 401) throw new HttpError(401, "Sign in first")
    return res
  }
  async function getJson<T>(path: string): Promise<T> {
    const res = await call(path)
    if (!res.ok) throw new HttpError(res.status, `GET ${path} failed`)
    return (await res.json()) as T
  }
  async function postJson<T>(path: string, body: unknown): Promise<T> {
    const res = await call(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new HttpError(res.status, `POST ${path} failed`)
    return (await res.json()) as T
  }

  /** The Library always holds one Macroplan: an empty one gets the sample. */
  async function refreshPlans(): Promise<void> {
    let list = await getJson<PlanSummary[]>("/api/plans")
    if (list.length === 0)
      list = [await postJson<PlanSummary>("/api/plans", { source: SAMPLE_PLAN })]
    summaries.value = list
  }
  async function refreshArchive(): Promise<void> {
    archiveEntries.value = await getJson<PlanSummary[]>("/api/archive")
  }

  function signedOut(): void {
    teardown()
    me.value = null
    summaries.value = []
    archiveEntries.value = []
    lessons.value = []
    activeId.value = ""
    status.value = "signed-out"
  }

  function idFromPath(): string | null {
    const m = loc.pathname.match(/^\/([^/]+)\/?$/)
    if (!m) return null
    try {
      return decodeURIComponent(m[1])
    } catch {
      return m[1]
    }
  }

  async function boot(): Promise<void> {
    clearTimeout(retryTimer)
    try {
      const res = await fetchImpl("/api/me", { credentials: "same-origin" })
      if (res.status === 401) return signedOut()
      if (!res.ok) throw new HttpError(res.status, "GET /api/me failed")
      me.value = (await res.json()) as Me
      await refreshPlans()
      await refreshArchive()
      bootFailed = false
      attempt = 0
      const current = session.value
      if (current && isListed(current.id)) {
        // Signing in again keeps the open plan and any edits not yet sent.
        current.rechecked = false
        if (current.connection.status.value === "signed-out") reconnect(current)
        else status.value = current.connection.status.value
        return
      }
      const wanted = idFromPath()
      if (wanted && !isListed(wanted)) notice.value = msg().gone
      const id = wanted && isListed(wanted) ? wanted : fallbackId()
      if (id) open(id)
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) return signedOut()
      if (!bootFailed) notice.value = msg().offline
      bootFailed = true
      status.value = "offline"
      retryTimer = setTimeout(() => void boot(), backoffMs(attempt++))
    }
  }

  window.addEventListener("online", () => {
    if (bootFailed) void boot()
  })

  const pending = computed(() => session.value?.connection.pending.value ?? false)
  window.addEventListener("beforeunload", (event) => {
    if (!pending.value) return
    event.preventDefault()
    event.returnValue = ""
  })

  // ── Library operations ──────────────────────────────────────────────────────
  function selectPlan(id: string): void {
    if (lessons.value.some((l) => l.id === id)) {
      if (pending.value && !confirmLeave(msg().switchUnsynced)) return
      teardown()
      activeId.value = id
      derived.resetLastGood()
      return
    }
    if (!isListed(id) || session.value?.id === id) return
    if (pending.value && !confirmLeave(msg().switchUnsynced)) return
    open(id)
  }

  function newLesson(src: string): Lesson {
    const lessonSource = ref(src)
    return {
      id: `${TUTORIAL_PREFIX}${++lessonCount}`,
      source: lessonSource,
      name: computed(() => titleOf(lessonSource.value) ?? "Untitled"),
      expanded: ref<string[]>([]),
    }
  }

  async function archivePlan(id: string): Promise<string | null> {
    if (lessons.value.some((l) => l.id === id)) {
      lessons.value = lessons.value.filter((l) => l.id !== id)
      if (activeId.value === id) {
        const next = fallbackId()
        if (next) open(next)
      }
      return null
    }
    archiving = id
    try {
      const res = await call(`/api/plans/${encodeURIComponent(id)}/archive`, { method: "POST" })
      if (res.status === 403) throw new Error(msg().creatorOnlyArchive)
      if (!res.ok && res.status !== 404) throw new Error(msg().archiveUnreachable)
      await refreshPlans()
      await refreshArchive()
    } catch (e) {
      // Refused or unreachable: stay on the plan, unless its socket did close
      // with 4404 after all (the archive went through before the reply was lost).
      const s = session.value
      archiving = null
      if (s?.id === id && s.connection.status.value === "gone") onStatus(s, "gone")
      throw e
    }
    archiving = null
    if (activeId.value === id || (!lesson.value && !isListed(activeId.value))) {
      const next = fallbackId()
      if (next) open(next)
    }
    return null
  }

  async function restore(id: string): Promise<void> {
    try {
      const res = await call(`/api/plans/${encodeURIComponent(id)}/restore`, { method: "POST" })
      if (!res.ok) {
        notice.value = res.status === 403 ? msg().creatorOnlyRestore : msg().gone
        await refreshArchive()
        return
      }
      await refreshPlans()
      await refreshArchive()
      open(id)
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) signedOut()
      else notice.value = msg().archiveUnreachable
    }
  }

  const archiveList = computed(() => archiveEntries.value.map((p) => ({ id: p.id, name: p.title })))

  function setExpandedIds(ids: string[]): void {
    if (lesson.value) {
      lesson.value.expanded.value = ids
      return
    }
    expandedIds.value = ids
    if (activeId.value) write(expandedKey(activeId.value), JSON.stringify(ids))
  }
  const expanded = computed<ReadonlySet<string>>(
    () => new Set(lesson.value ? lesson.value.expanded.value : expandedIds.value),
  )

  const activeTitle = computed(() => (derived.error.value ? null : derived.plan.value?.title))
  const plans = computed<PlanEntry[]>(() => [
    ...summaries.value.map((p) => ({
      id: p.id,
      name: (p.id === activeId.value && activeTitle.value) || p.title,
    })),
    ...lessons.value.map((l) => ({ id: l.id, name: l.name.value, group: "Tutorial" as const })),
  ])

  const shared: SharedState = {
    status,
    pending,
    me,
    notice,
    clientId: mode.clientId,
    domains: mode.domains,
    canArchive: (id) =>
      lessons.value.some((l) => l.id === id) || !!summaries.value.find((p) => p.id === id)?.mine,
    archiveList,
    restore,
    async signIn(credential) {
      const res = await fetchImpl("/api/auth/google", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ credential }),
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        const refusal = body?.error ?? "Sign-in refused"
        throw new Error(msg().refusals[refusal] ?? refusal)
      }
      await boot()
    },
    async signOut() {
      try {
        await fetchImpl("/api/auth/signout", { method: "POST", credentials: "same-origin" })
      } catch {
        /* the cookie expires anyway */
      }
      forgetGoogleSession()
      signedOut()
    },
    undo: () => session.value?.binding.undo(),
    redo: () => session.value?.binding.redo(),
    attachEditor(get) {
      textarea = get
    },
    setLocale,
    presence,
  }

  // The Feature or Step under the caret, published through awareness. Listening
  // on the document finds the textarea whenever it is mounted.
  const publishBlock = throttle(() => {
    const el = textarea()
    const aw = session.value?.awareness
    if (!el || !aw || !aw.getLocalState()) return
    const line = el.value.slice(0, el.selectionStart).split("\n").length - 1
    aw.setLocalStateField("block", blockAt(el.value, line))
  }, BLOCK_THROTTLE_MS)
  // A lesson's text is not the shared doc's, so its caret means nothing to others.
  const publishCaret = throttle(() => {
    const el = textarea()
    const s = session.value
    if (!el || !s || !s.awareness.getLocalState()) return
    const caret = lesson.value ? null : caretState(s.doc.getText("source"), el)
    s.awareness.setLocalStateField("caret", caret)
  }, CARET_THROTTLE_MS)
  const onCaret = () => {
    const el = textarea()
    if (el && document.activeElement === el) {
      publishBlock.call()
      publishCaret.call()
    }
  }
  document.addEventListener("selectionchange", onCaret)
  document.addEventListener("keyup", onCaret)

  const library: Library = {
    source,
    plan: derived.plan,
    error: derived.error,
    errorLines: derived.errorLines,
    hints: derived.hints,
    versionHint: derived.versionHint,
    expanded,
    toggleExpanded(id) {
      const ids = new Set(expanded.value)
      if (ids.has(id)) ids.delete(id)
      else ids.add(id)
      setExpandedIds([...ids])
    },
    setExpanded: (ids) => setExpandedIds([...ids]),
    plans,
    activeId: computed(() => activeId.value),
    selectPlan,
    newPlan(source = "") {
      postJson<PlanSummary>("/api/plans", { source })
        .then((p) => {
          summaries.value = [...summaries.value, p]
          open(p.id)
        })
        .catch((e) => {
          if (e instanceof HttpError && e.status === 401) signedOut()
          else notice.value = msg().createFailed
        })
    },
    startTutorial(today = new Date()) {
      const added = tutorialPlans(today).map(newLesson)
      lessons.value = [...lessons.value, ...added]
      selectPlan(added[0].id)
    },
    archivePlan,
    archived: computed(() => archiveList.value[0] ?? null),
    restorePlan() {
      const newest = archiveList.value[0]
      if (newest) void restore(newest.id)
    },
    shared,
  }

  // Marks the page as running the shared Library (and keeps the marker in this chunk).
  document.documentElement.dataset.library = SHARED_CHUNK_MARKER
  await boot()
  return library
}
