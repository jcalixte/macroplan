// Did a formula change alter any result? Compares what Google Sheets computed in two xlsx exports of the sheet.
//   1. TEST=1 node build.mjs before.xlsx   (generator before the change; AJOUTS=Oui for the other variant)
//   2. TEST=1 node build.mjs after.xlsx    (generator after the change)
//   3. upload both to Drive as Google Sheets, export each back as xlsx
//   4. node compare-exports.mjs before.export.xlsx after.export.xlsx
// Hidden helper areas are skipped: they are free to change. A blank and a 0 count as equal.
import ExcelJS from "exceljs"

const colNum = (s) => s.split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
const SHARED_TABS = ["Lisez-moi", "Capacité", "Renforts"]
const isHelper = (sheet, c, r) => {
  if (sheet === "Paramètres") return c >= colNum("E") && r >= 23
  if (sheet === "Consolidé" || sheet === "Charge ∕ Capacité") return (r === 4 && c <= 2) || (r >= 160 && c === colNum("D"))
  return !SHARED_TABS.includes(sheet) && c >= colNum("AX")
}

async function values(file) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(file)
  const out = {}
  for (const ws of wb.worksheets)
    ws.eachRow((row) =>
      row.eachCell((cell) => {
        if (isHelper(ws.name, cell.col, cell.row)) return
        let v = cell.value
        if (v && typeof v === "object" && !(v instanceof Date))
          v = v.error ? `#${v.error}` : v.result?.error ? `#${v.result.error}` : (v.result ?? "")
        if (v instanceof Date) v = v.toISOString().slice(0, 10)
        if (typeof v === "number") v = Math.round(v * 1e4) / 1e4
        if (v !== null && v !== "" && v !== 0) out[`${ws.name}!${cell.address}`] = v
      }),
    )
  return out
}

const [before, after] = await Promise.all(process.argv.slice(2, 4).map(values))
const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
const diffs = keys.filter((k) => before[k] !== after[k])
const errors = Object.entries(after).filter(([, v]) => typeof v === "string" && v.startsWith("#"))
for (const k of diffs.slice(0, Number(process.env.MAX ?? 40)))
  console.log(`${k}: ${JSON.stringify(before[k])} -> ${JSON.stringify(after[k])}`)
for (const [k, v] of errors.slice(0, 20)) console.log(`error ${k}: ${v}`)
console.log(
  `${keys.length} cells compared, ${diffs.length} differences, ${errors.length} errors after`,
)
process.exit(diffs.length || errors.length ? 1 : 0)
