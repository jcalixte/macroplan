import type { ComputedRef, InjectionKey, Ref, WritableComputedRef } from "vue"
import type { Plan } from "../model/types"
import type { LongTextHint, VersionHint } from "../model/hints"
import type { LocaleChoice } from "../i18n/locale"
import type { PresenceView } from "./presenceView"

export interface PlanEntry {
  id: string
  name: string
  group?: "Tutorial"
}

/** What only a shared Library has: its connection, the signed-in Colleague
 *  and the Creator-only Archive. */
export interface SharedState {
  status: Ref<"connecting" | "live" | "offline" | "signed-out" | "gone" | "outdated">
  /** The open plan has local edits the server has not acknowledged yet. */
  pending: ComputedRef<boolean>
  me: Ref<{
    email: string
    name: string
    picture?: string | null
    expiresAt: string
    locale?: string | null
  } | null>
  /** A one-off message for the Colleague (shown as a toast); App clears it once shown. */
  notice: Ref<string | null>
  /** Google sign-in settings, from the stamped Library mode. */
  clientId: string
  domains: string[]
  canArchive: (id: string) => boolean
  archiveList: ComputedRef<{ id: string; name: string }[]>
  restore: (id: string) => Promise<void>
  signIn: (credential: string) => Promise<void>
  signOut: () => Promise<void>
  undo: () => void
  redo: () => void
  /** Save the Colleague's language on the server (null follows the browser).
   *  Applies at once; rejects, and reverts, if the server does not take it. */
  setLocale: (choice: LocaleChoice) => Promise<void>
  /** Hand the Library the editor's textarea, read lazily, so remote edits keep the caret. */
  attachEditor: (get: () => HTMLTextAreaElement | undefined) => void
  /** Who else is in the open plan and which block each is editing. */
  presence: PresenceView
}

/** The seam App talks to: a private Library (localStorage) or a shared one. */
export interface Library {
  source: WritableComputedRef<string>
  plan: ComputedRef<Plan | null>
  error: ComputedRef<string | null>
  /** The 1-based source lines the parse error points at. */
  errorLines: ComputedRef<number[]>
  hints: ComputedRef<LongTextHint[]>
  versionHint: ComputedRef<VersionHint | null>
  expanded: ComputedRef<ReadonlySet<string>>
  toggleExpanded(id: string): void
  setExpanded(ids: string[]): void
  plans: ComputedRef<PlanEntry[]>
  activeId: ComputedRef<string>
  selectPlan(id: string): void
  /** Add a plan opening on `source` (blank by default) and switch to it. */
  newPlan(source?: string): void
  startTutorial(today?: Date | string): void
  /** Open a Macroplan's source, from a plan link: switch to a plan with the
   *  same source, else add it as a new one. Only a private Library has it. */
  openSource?(source: string): void
  archivePlan(id: string): Promise<string | null>
  archived: ComputedRef<{ id: string; name: string } | null>
  restorePlan(): void
  shared?: SharedState
}

export const LIBRARY_KEY: InjectionKey<Library> = Symbol("macroplan-library")
