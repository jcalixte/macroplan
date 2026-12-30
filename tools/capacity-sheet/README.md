# Capacity sheet

Builds the Google Sheet that tech teams use to plan their own work: capacity per métier, one macroplan per binôme following this repo's rules, a Renforts tab, and a « Charge | Capacité » tab that flags capacity and load breaks.

The « Vue d’ensemble » tab, opened first, shows each binôme's macroplan on its own line, with the late and at-risk ones first. It reads the hidden summary rows that each binôme tab computes, found by their label so rows inserted in a tab don't break it.

```sh
pnpm install
node build.mjs out.xlsx           # team data from team-data/local.mjs, else team-data/example.mjs
DATA=path/to.mjs node build.mjs   # another data file
TEST=1 node build.mjs test.xlsx   # adds a « Test » tab, renforts and pauses that trip every rule
```

Upload the xlsx to Google Drive and convert it to a Google Sheet.

## Team data

`team-data/local.mjs` holds the real names and capacities. It is git-ignored because this repo is public. `team-data/example.mjs` has the same shape with fictional data.

## Moving to a new version of the generator

The teams type into the live Google Sheet, so read their entries back before rebuilding:

1. Export the live sheet as xlsx (File › Download › Microsoft Excel).
2. `node import-sheet.mjs export.xlsx > team-data/local.mjs`. It lists on stderr what it can't carry: milestones, renforts, pauses and a forced current week.
3. `node build.mjs`, then upload the new xlsx and convert it to a Google Sheet.

## Checking a formula change

Google Sheets computes the values, so compare its exports rather than the generated file:

1. Build `before.xlsx` and `after.xlsx` with `TEST=1`.
2. Upload both as Google Sheets, then export each one back as xlsx.
3. Run `node compare-exports.mjs before.export.xlsx after.export.xlsx`. It lists the cells whose values changed and any formula errors.

`node read-cells.mjs export.xlsx "Charge | Capacité" A1 H10:AK21` prints the values Google computed for some cells.
