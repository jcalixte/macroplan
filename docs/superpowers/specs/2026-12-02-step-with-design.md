# Parallel Steps with `with`

## Why

Two Steps of a Feature often run side by side: iOS and Android development
after a shared Spec. Today a Step either follows its predecessor or authors its
own `start`, which pins it to a date: when an earlier Step slips, everything
moves but that one.

## Approaches

- **`with = "<Step>"` on the Step (chosen).** Explicit: the Step names the one
  it starts alongside and follows it when it moves.
- `parallel = true` on a parent Step: its children all start together. Shorter
  to write, but implicit, and only works inside a parent Step.
- Make every parent Step parallel by default: re-dates every existing plan.
  Rejected.

## Design

- `with` names an earlier Step of the same Feature (by name, like `parent`). The
  Step starts the week that Step starts, in both chains:
  - planned chain: the named Step's planned start fixes the Original Estimate;
  - real chain: the named Step's real start, so a slip before it moves both.
- A Step that names a Step with Steps starts when that Step's first leaf starts.
- The Step after a parallel pair waits for whichever ends later, in both chains
  (the real chain already does; the planned chain now does too, since the last
  unlink).
- The `with` Step inherits the named Step's context: it is pushed by the same
  Cause, and is out of order only if it would have been at that Step's place.
  Delivering it before the named Step is not out of order.
- Rejected, with a message naming the fix:
  - `with` names no Step of the Feature, or one whose first leaf does not come
    earlier in reading order;
  - `with` together with `start`;
  - `with` on the anchor (the first leaf Step);
  - `with` on a Step with Steps (only a leaf Step carries it, as with `start`).
- Format stays at version 4: `with` is optional, existing plans are unchanged.

## Touches

`parse.ts` (schema, validation), `types.ts`, `plan.ts` (both chains),
`nesting.test.ts` / `steps.test.ts`, completion (`with` suggests Step names),
Format reference (en, fr), `docs/format.md`, `CONTEXT.md`,
`public/macroplan.schema.json`, `docs/macroplan.example.toml`, ADR-0009.
