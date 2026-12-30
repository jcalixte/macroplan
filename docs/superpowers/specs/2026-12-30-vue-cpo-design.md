# Vue CPO: one line per binôme macroplan

## Intent

The CPO reads the capacity sheet to see the bad news first, then the overall plan. Today each plan lives in its own binôme tab, and Consolidé holds only j-h numbers. The new tab stacks every binôme's macroplan, one line each, on the shared week axis. The teams in trouble sit at the top.

- Goal: in a few seconds, which teams are in trouble, why, and what the whole tech plans week by week.
- Non-goals: capacity and load (Consolidé keeps those), editing (nothing is typed in this tab), detail per périmètre or step (the binôme tab has it).
- Anti-goal: colours that differ from the binôme tabs. A red week on the line must match a red cell on the tab.

## Approaches

- **A. A new tab, one row per binôme, sorted worst first (picked by the user).** Each binôme tab gets hidden summary rows, and the new tab sorts them.
- B. The same rows as a section at the top of Consolidé. It saves a tab, but the CPO would land among the j-h numbers.
- C. One line per périmètre, grouped by binôme. It merges less, but the view is three to five times longer, which hides the overall plan.

## Design

**Tab.** It is named « Vue d'ensemble », placed right after Lisez-moi and opened by default, with a navy tab colour. It reads the binôme list from Consolidé section 4, so a new binôme needs nothing more. *(My call: the name, its place, and opening on it.)*

**Hidden rows on each binôme tab** (after the renfort rows), one value per week:
- the week's state code, the worst across active steps, using the exact rules of the grid colours: 5 red (bar past ◯), 4 orange (unjudged slip, ajout à valider), 3 en cours, 2 livré, 1 prévu, 0 nothing;
- the week's symbol, the strongest across steps: ▲, then △, then ◯, then ⬤;
- the week's milestone (◆) when the tab has one.

Each tab also gets three summary cells: the red count, the orange count and the « Pourquoi ».

**The line's state (left columns).** It is about the plan now, not past weeks:
- 🔴: steps that are not delivered and end past their ◯, Risque (sans mesure), and milestones « manqué » or « prévision après le jalon ».
- 🟠: unjudged slips, ajouts à valider, Risque (avec mesure).
- 🟢 otherwise.

The cell shows the dot and the count, e.g. « 🔴 2 ». *(My call: a delivered-late step counts only in the week colours, not in the state, since it is past news. Risque sans mesure counts as red even though the grid draws no bar colour for it.)*

**Columns.** Binôme, Métier, État, Pourquoi, then the 30 weeks.
- Pourquoi is the worst step, as « Étape : problème → contre-mesure ». When there is no problem text, it falls back to the step's Lecture (e.g. « Glisse +2 sem. »).
- Each week cell carries its state colour and its symbol. A milestone week gets the navy band, and the current week has the dark header, as elsewhere.

**Sort.** The rows are sorted by red count, then orange count, then binôme name. A single SORT formula fills the visible block. A hidden block sorted the same way holds the week codes, and the colour rules read it with plain same-tab references, the only kind Google Sheets keeps on import.

**Lisez-moi** gets a short « Lire la vue d'ensemble » paragraph. The rest of the sheet's wording follows the existing rules (no middle dots or dashes as separators, human words).

## Left to the builder

- Exact row positions of the hidden rows.
- Column widths.
- Key wording, which follows the binôme tab key.
- Verification: the TEST=1 fixture, export comparison with zero unintended differences on existing tabs, and a PDF render of the new tab.
