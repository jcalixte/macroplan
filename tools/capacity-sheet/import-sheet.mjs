// Reads the entries of a live sheet (exported from Google Sheets as xlsx) back into a team-data file,
// so a new version of the generator can rebuild the sheet without losing what the teams typed.
//   node import-sheet.mjs export.xlsx > team-data/local.mjs
// org and output come from the current data file (DATA, else team-data/local.mjs, else example.mjs).
// What the data file can't hold (milestones, renforts, pauses, edited parameters) is listed on stderr.
import ExcelJS from "exceljs"
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { pathToFileURL } from "node:url"

const file = process.argv[2]
if (!file) throw new Error("Usage: node import-sheet.mjs export.xlsx > team-data/local.mjs")

const base = new URL("./team-data/", import.meta.url)
const current = process.env.DATA
  ? pathToFileURL(process.env.DATA)
  : existsSync(new URL("local.mjs", base))
    ? new URL("local.mjs", base)
    : new URL("example.mjs", base)
const BASE = (await import(current)).default

const wb = new ExcelJS.Workbook()
await wb.xlsx.readFile(file)
const sheet = (name) => {
  const ws = wb.getWorksheet(name)
  if (!ws) throw new Error(`Tab not found: ${name}`)
  return ws
}
const val = (ws, ref) => {
  let v = ws.getCell(ref).value
  if (v && typeof v === "object" && !(v instanceof Date))
    v = v.richText ? v.richText.map((t) => t.text).join("") : (v.result ?? null)
  return v === "" ? null : v
}
const warn = (msg) => process.stderr.write(`⚠ ${msg}\n`)

// ExcelJS drops the text of the notes Google exports, so read them from the xlsx itself.
const unzip = (path) => execFileSync("unzip", ["-p", file, path], { encoding: "utf8" })
const xmlText = (s) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
const sheetFiles = Object.fromEntries(
  [...unzip("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].map(
    ([, name, rid]) => {
      const rels = unzip("xl/_rels/workbook.xml.rels")
      const target = rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`))?.[1]
        ?? rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`))?.[1]
      return [xmlText(name), target.replace(/^\/?(xl\/)?/, "xl/")]
    },
  ),
)
function notes(tab) {
  const path = sheetFiles[tab]
  const relsPath = path.replace(/worksheets\/(.*)$/, "worksheets/_rels/$1.rels")
  let rels
  try {
    rels = unzip(relsPath)
  } catch {
    return {}
  }
  const target = rels.match(/Target="([^"]*comments[^"]*)"/)?.[1]
  if (!target) return {}
  const xml = unzip(new URL(target, `file:///${path}`).pathname.slice(1))
  return Object.fromEntries(
    [...xml.matchAll(/<comment [^>]*ref="([A-Z]+\d+)"[^>]*>([\s\S]*?)<\/comment>/g)].map(
      ([, ref, body]) => [ref, xmlText(body).trim()],
    ),
  )
}

// Parameters
const params = sheet("Paramètres")
const capa = sheet("Capacité")
const axisStart = val(params, "B3")
const periodStart = val(capa, "B3")
const periodEnd = val(capa, "B4")
if (val(params, "B4")) warn("Paramètres B4 (semaine forcée) n'est pas repris.")
for (let r = 24; r <= 31; r++)
  if (val(params, `A${r}`) || val(params, `B${r}`)) warn(`Paramètres ligne ${r} (pause) n'est pas reprise.`)

// Capacity: one row per métier until « Toute la tech »
const capacity = []
for (let r = 9; ; r++) {
  const name = val(capa, `A${r}`)
  if (!name || name === "Toute la tech") break
  capacity.push([
    name,
    val(capa, `B${r}`) ?? "",
    val(capa, `C${r}`) ?? "",
    val(capa, `D${r}`) ?? "",
    ...["F", "G", "H", "I"].map((c) => Number(val(capa, `${c}${r}`) ?? 0)),
  ])
}

const renforts = sheet("Renforts")
for (let r = 6; r <= 55; r++)
  if (["A", "B", "C", "D"].some((c) => val(renforts, `${c}${r}`)))
    warn(`Renforts ligne ${r} n'est pas reprise.`)

// Binôme tabs, in the order of the list in the load tab
const load = wb.worksheets.find((ws) => /^(Charge|Consolidé)/.test(ws.name))
let head = 0
load.eachRow((row, r) => {
  if (val(load, `A${r}`) === "Onglet du binôme") head = r
})
if (!head) throw new Error("List « Onglet du binôme » not found")
const tabs = []
for (let r = head + 1; val(load, `A${r}`); r++) tabs.push(String(val(load, `A${r}`)))

const str = (v) => (v == null ? undefined : String(v).trim() || undefined)
const duos = tabs.map((tab) => {
  const ws = sheet(tab)
  const tabNotes = notes(tab)
  let msHead = 0
  ws.eachRow((row, r) => {
    if (val(ws, `A${r}`) === "Jalons business") msHead = r
  })
  if (!msHead) throw new Error(`${tab}: « Jalons business » not found`)
  for (let r = msHead + 2; r <= msHead + 11; r++)
    if (val(ws, `A${r}`) || val(ws, `B${r}`)) warn(`${tab} : jalon ligne ${r} n'est pas repris.`)
  const rows = []
  for (let r = 9; r < msHead - 2; r++) {
    if (!val(ws, `A${r}`) && !val(ws, `B${r}`)) continue
    const date = (c) => (val(ws, `${c}${r}`) instanceof Date ? val(ws, `${c}${r}`) : undefined)
    const num = (c) => (typeof val(ws, `${c}${r}`) === "number" ? val(ws, `${c}${r}`) : undefined)
    const load = ["L", "M", "N", "O"].map((c) => Number(val(ws, `${c}${r}`) ?? 0))
    rows.push({
      per: str(val(ws, `A${r}`)),
      step: str(val(ws, `B${r}`)),
      type: str(val(ws, `C${r}`)),
      weeks: num("D"),
      start: date("E"),
      with: str(val(ws, `F${r}`)),
      reest: str(val(ws, `G${r}`)),
      delivered: date("H"),
      scope: str(val(ws, `I${r}`)),
      status: str(val(ws, `J${r}`)),
      load: load.some(Boolean) ? load : undefined,
      issue: str(val(ws, `AU${r}`)),
      learning: str(val(ws, `AV${r}`)),
      note: tabNotes[`B${r}`] || undefined,
    })
  }
  return { tab, metier: str(val(ws, "D1")) ?? "", lead: str(val(ws, "H1")) ?? "", rows }
})

// Output, in the shape of team-data/example.mjs
const lit = (v) => {
  if (v instanceof Date) return `d(${v.getUTCFullYear()}, ${v.getUTCMonth() + 1}, ${v.getUTCDate()})`
  if (Array.isArray(v)) return `[${v.map(lit).join(", ")}]`
  return JSON.stringify(v)
}
const obj = (o) =>
  `{ ${Object.entries(o)
    .filter(([key, v]) => v !== undefined && !(key === "scope" && v === "Initial"))
    .map(([key, v]) => `${key}: ${lit(v)}`)
    .join(", ")} }`
const out = [
  "// Real team data. Git-ignored: never commit it (the repo is public).",
  `// Imported from ${file.split("/").pop()} by import-sheet.mjs.`,
  "const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day))",
  "",
  "export default {",
  `  org: ${lit(BASE.org)},`,
  `  output: ${lit(BASE.output)},`,
  `  axisStart: ${lit(axisStart)},`,
  `  periodStart: ${lit(periodStart)},`,
  `  periodEnd: ${lit(periodEnd)},`,
  "  // Métier, type, lead / direction, product expert, Backend, Frontend, iOS, Android",
  "  capacity: [",
  ...capacity.map((c) => `    ${lit(c)},`),
  "  ],",
  "  duos: [",
  ...duos.flatMap((duo) => [
    "    {",
    `      tab: ${lit(duo.tab)},`,
    `      metier: ${lit(duo.metier)},`,
    `      lead: ${lit(duo.lead)},`,
    "      rows: [",
    ...duo.rows.map((row) => `        ${obj(row)},`),
    "      ],",
    "    },",
  ]),
  "  ],",
  "}",
  "",
]
process.stdout.write(out.join("\n"))
