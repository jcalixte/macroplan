---
status: accepted
---

# A Step names the Step it runs alongside with `with`

Steps chain in file order, and the only way out of the chain was a Step's own `start`. Two Steps that run side by side, such as iOS and Android development after a shared Spec, had to pin one of them to a date. When anything earlier slipped, every Step moved except that one, so the plan quietly stopped matching the work.

A leaf Step may now write `with = "<Step>"`, naming an earlier Step of its Feature. It starts the week that Step starts, in the planned chain (its Original Estimate) and in the real one (its Forecast), so a slip before that Step moves both, while that Step's own slips do not reach it. The Step after them waits for whichever ends later. It inherits the named Step's place in the chain: the same Cause pushes it, and it is out of order exactly where the named Step would be.

We preferred an explicit reference over marking a parent Step `parallel = true`. `with` reads at the Step that runs in parallel, needs no grouping Step, and leaves the chain's default untouched: a file without `with` is scheduled exactly as before, so the format stays at version 4. Making every parent Step parallel by default was rejected because it would re-date existing plans.

The planned chain now starts each leaf Step after the latest Original Estimate among the leaf Steps before it since the last `start`, as the real chain already did with Forecasts. Before, it followed the previous sibling only, which differed from the real chain only when an unlinked Step sat inside a Step with Steps and ended before its predecessor.
