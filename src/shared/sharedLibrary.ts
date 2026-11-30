import type { Library } from "../library/types"
import type { LibraryMode } from "../library/mode"

/** Present only in the lazy shared chunk; scripts/check-private-bundle.mjs
 *  fails the build if it reaches the private bundle. */
export const SHARED_CHUNK_MARKER = "macroplan-shared-chunk"

export async function createSharedLibrary(
  _mode: Extract<LibraryMode, { kind: "shared" }>,
): Promise<Library> {
  throw new Error(`${SHARED_CHUNK_MARKER}: shared Library not built yet`)
}
