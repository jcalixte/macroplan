import ExcelJS from "exceljs"
const wb = new ExcelJS.Workbook()
await wb.xlsx.readFile(process.argv[2])
const [sheet, ...cells] = process.argv.slice(3)
const ws = wb.getWorksheet(sheet)
const show = (v) =>
  v instanceof Date
    ? v.toISOString().slice(0, 10)
    : v && typeof v === "object"
      ? v.result instanceof Date
        ? v.result.toISOString().slice(0, 10)
        : v.error
          ? "ERR:" + v.error
          : JSON.stringify(v.result ?? "")
      : v
for (const spec of cells) {
  const [a, b] = spec.split(":")
  if (!b) {
    console.log(a, show(ws.getCell(a).value))
    continue
  }
  const s = ws.getCell(a),
    e = ws.getCell(b)
  for (let r = s.row; r <= e.row; r++) {
    const out = []
    for (let c = s.col; c <= e.col; c++) out.push(show(ws.getCell(r, c).value))
    console.log(r, out.join(" | "))
  }
}
