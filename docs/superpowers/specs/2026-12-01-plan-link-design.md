# Opening a plan from a link

## Intent

Share a Macroplan with anyone without a sign-in, a database or a server: the link is the plan. A spectator clicks it, gets their own copy in their private Library, and edits it freely. To send a version back or on, they copy a new link. Changing the plan changes the link.

## Goals

- A link carries the whole plan's `.toml` source, as short as the browser can make it with no extra dependency.
- Opening a link puts the plan in the opener's private Library and makes it active.
- "Copy link" builds the link from the open plan as it stands now.

## Non-goals

- Live links. The address bar never follows edits: the link is taken when copied.
- The shared Library. It keeps its `/<id>` addresses; it neither offers "Copy link" nor reads a link (opening one there would need a sign-in, which defeats the point).
- Shortening by dropping comments. The sender's comments reach the spectator.
- A length warning (a later concern; a typical plan is ~1 KB of link).

## Anti-goals

- The address bar changing while typing.
- A link silently overwriting or duplicating a plan already in the Library.
- A broken link touching the Library.

## Approaches

Encodings, measured on `docs/macroplan.example.toml` with comments stripped (2,096 bytes):

| Encoding                         | Characters | Dependency          |
| -------------------------------- | ---------- | ------------------- |
| `encodeURIComponent`             | 3,274      | none                |
| lz-string                        | 1,531      | ~5 KB               |
| **deflate-raw + base64url**      | **992**    | none (native)       |
| brotli + base64url               | 823        | large WASM encoder  |

Picked **deflate-raw + base64url**: native `CompressionStream("deflate-raw")`, ~17% behind brotli at no bundle cost. A preset dictionary of common TOML keys could save 20–30% more but needs `pako`; left for later.

Address sync, considered both ways:

- **Every plan keeps its address in sync**: the address bar is always the share link, but it changes on every keypress.
- **On demand (picked)**: a link exists only when copied. Keeps the address bar quiet and the rule simple: no address is ever live.

## Design

**Link format:** `https://<host>/#plan=1.<payload>`, where `<payload>` is the source's UTF-8 bytes through deflate-raw, base64url without padding. `1.` is the link format version, so the encoding can change later without breaking old links. The fragment never reaches the server.

**Copy link:** a palette command in the Export group, private Library only. It encodes the active plan's source and copies the link; on a phone (where files/links share), it opens the share sheet instead, as PNG export does. A toast confirms. English and French labels.

**Opening:** at startup, a private Library reads `#plan=`:

- decodes → if a plan with the identical source exists in the Library, switch to it; otherwise add it as a new plan and make it active;
- fails to decode (truncated, corrupt, unknown version) → error toast, Library untouched;
- in all cases, remove `#plan=…` from the address with `history.replaceState` (no history entry).

A plan whose TOML has errors still opens; the editor shows them as usual.

**Docs:** a "Plan links" section in `docs/format.md` defining the link so the public skill (macroplan.bluebin.app) can produce links too.

## Left to the builder

- Where the encode/decode helpers live (e.g. a `src/library/planLink.ts` next to the Library code) and how `useMacroplan` exposes "open this source".
- Whether the existing prefs hash (`#prefs`) needs guarding against `#plan=` (it is shared-mode only, so likely not).
