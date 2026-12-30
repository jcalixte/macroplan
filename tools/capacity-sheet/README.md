# Capacity sheet

Builds the Google Sheet that tech teams use to plan their own work: capacity per métier, one macroplan per binôme following this repo's rules, a Renforts tab, and a « Charge | Capacité » tab that flags capacity and load breaks.

The « Vue d’ensemble » tab, opened first, puts every binôme macroplan on one line each, sorted with the late and at-risk ones first. It reads hidden summary rows (69 to 72) that each binôme tab computes.

```sh
pnpm install
node build.mjs out.xlsx           # team data from team-data/local.mjs, else team-data/example.mjs
DATA=path/to.mjs node build.mjs   # another data file
TEST=1 node build.mjs test.xlsx   # adds a « Test » tab, renforts and pauses that trip every rule
```

Upload the xlsx to Google Drive and convert it to a Google Sheet.

## Team data

`team-data/local.mjs` holds the real names and capacities. It is git-ignored because this repo is public. `team-data/example.mjs` has the same shape with fictional data.

## Checking a formula change

Google Sheets computes the values, so compare its exports rather than the generated file:

1. Build `before.xlsx` and `after.xlsx` with `TEST=1`.
2. Upload both as Google Sheets, then export each one back as xlsx.
3. Run `node compare-exports.mjs before.export.xlsx after.export.xlsx`. It lists the cells whose values changed and any formula errors.

`node read-cells.mjs export.xlsx "Charge | Capacité" A1 H10:AK21` prints the values Google computed for some cells.
