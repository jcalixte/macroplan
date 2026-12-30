import fs from "node:fs"
import ExcelJS from "exceljs"

// Team data: DATA=path, else the git-ignored team-data/local.mjs, else the fictional team-data/example.mjs.
const dataUrl = process.env.DATA
  ? new URL(process.env.DATA, `file://${process.cwd()}/`)
  : [
      new URL("./team-data/local.mjs", import.meta.url),
      new URL("./team-data/example.mjs", import.meta.url),
    ].find((u) => fs.existsSync(u))
const DATA = (await import(dataUrl)).default
const OUT = process.argv[2] ?? DATA.output

// Design tokens: one typeface, an ink navy for structure, colour kept for state.
// Each text colour is measured against the fill it sits on (WCAG AA, 4.5:1 or more).
const FONT = "Barlow Semi Condensed"
const SYMBOLS = "Noto Sans Symbols 2"
const SIZE = { dense: 8, small: 9, body: 10, lead: 11, section: 12, heading: 14, title: 18 }
const INK = "FF1B2433"
const WHITE = "FFFFFFFF"
const NAVY = "FF1E3863"
const INPUT_FONT = "FF1F4E9A"
const INPUT_FILL = "FFF3F7FD"
const GREY_TXT = "FF566170"
const STRUCK = "FF6B7280"
const DANGER = "FFB42318"
const RED_TXT = "FF450000"
const ORANGE_TXT = "FF8A4B00"
const RULE = "FFE3E7ED"
const RULE_STRONG = "FF9AA4B2"
// State colours, as on an andon board: the plan is grey, and a colour always calls for a reading.
// Green = kept (OK), red = not kept (NOK), orange = waiting for a decision.
const GREEN = "FFB7E0CC"
const ORANGE = "FFFCD699"
const RED = "FFE06666"
const SLIP = "FFE06666"
const PLANNED = "FFD9D9D9"
const DOING = "FFAAB2BF"
// Current-week header: dark grey, since orange means a pending decision.
const NOW_HEAD = "FF595959"
const BREAK_FILL = "FFEDEDED"
// A milestone week: a band in a tint of the structure navy, from its label down the weeks.
// Sheets has no conditional border, so the band stands for the line a milestone would be.
const MILESTONE = "FFD3DDEE"

const EXPERTISES = ["Backend", "Frontend", "iOS", "Android"]
const WEEKS = 30
const AXIS_START = DATA.axisStart
const PERIOD_START = DATA.periodStart
const PERIOD_END = DATA.periodEnd

const CONSO_TAB = "Charge | Capacité"
const P = "'Paramètres'"
const C = "'Capacité'"
const AR = "'Renforts'"
const ARB_FIRST = 6
const ARB_LAST = 55
const ARB_STATUSES = ["À discuter", "Accepté", "Refusé"]
const CAP_FIRST = 9
const CAP_LAST = CAP_FIRST + DATA.capacity.length - 1
const BRK_FIRST = 24
const BRK_LAST = 31
const FER_FIRST = 35
const FER_LAST = 74

// Named ranges: everything a formula reads from the shared tabs, under a name that says what it is.
// Conditional formats and data validations keep plain references: Google Sheets drops them otherwise.
const arbCol = (c) => `${AR}!$${c}$${ARB_FIRST}:$${c}$${ARB_LAST}`
const NAMES = {
  Axe_debut: `${P}!$B$3`,
  Semaine_courante: `${P}!$B$5`,
  Compter_ajouts_a_valider: `${P}!$B$6`,
  Types_etape: `${P}!$A$9:$B$20`,
  Pauses_nom: `${P}!$A$${BRK_FIRST}:$A$${BRK_LAST}`,
  Pauses_du: `${P}!$E$${BRK_FIRST}:$E$${BRK_LAST}`,
  Pauses_au: `${P}!$F$${BRK_FIRST}:$F$${BRK_LAST}`,
  Feries_nom: `${P}!$A$${FER_FIRST}:$A$${FER_LAST}`,
  Feries_date: `${P}!$B$${FER_FIRST}:$B$${FER_LAST}`,
  Periode_debut: `${C}!$B$3`,
  Periode_fin: `${C}!$B$4`,
  Nb_semaines: `${C}!$B$5`,
  Seuil_charge: `${C}!$B$6`,
  Metiers: `${C}!$A$${CAP_FIRST}:$A$${CAP_LAST}`,
  Allocations: `${C}!$F$${CAP_FIRST}:$I$${CAP_LAST}`,
  Renforts_expertise: arbCol("C"),
  Renforts_equipe_qui_aide: arbCol("E"),
  Renforts_equipe_aidee: arbCol("F"),
  Renforts_statut: arbCol("I"),
  Renforts_jh_sem: arbCol("K"),
  Renforts_du: arbCol("M"),
  Renforts_au: arbCol("N"),
}

// Accepted renforts: j-h/week received minus j-h/week given by métier m, in expertise e, during week w.
const arbNet = (e, m, w) => {
  const part = (team) =>
    `SUMIFS(Renforts_jh_sem,Renforts_statut,"Accepté",Renforts_expertise,${e},${team},${m},Renforts_du,"<="&${w},Renforts_au,">="&${w})`
  return `${part("Renforts_equipe_aidee")}\n-${part("Renforts_equipe_qui_aide")}`
}

const STATUSES = ["On track", "Risque (avec mesure)", "Risque (sans mesure)"]
const SCOPES = ["Initial", "Ajout - à valider", "Ajout - validé", "Ajout - refusé"]

const CAPACITY = DATA.capacity
const CAP_TOTAL = CAP_LAST + 1

const STEP_TYPES = [
  ["Brief métier", 2],
  ["Ateliers métier", 2],
  ["Maquettes", 1],
  ["Specs & tickets", 1],
  ["Développement", 2],
  ["Tests", 1],
]

function col(n) {
  let s = ""
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}
const num = (letters) => letters.split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0)

const solid = (argb) => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
  bgColor: { argb },
})
const header = (cell, text, horizontal = "center") => {
  cell.value = text
  cell.font = { bold: true, color: { argb: WHITE }, size: SIZE.small }
  cell.fill = solid(NAVY)
  cell.alignment = { vertical: "middle", horizontal, wrapText: true }
}
const f = (formula) => ({ formula })
// One formula over ranges: Google Sheets imports it as ARRAYFORMULA and lets it spill over `ref`.
const fArray = (formula, ref) => ({ formula, shareType: "array", ref })
const mon = (ref) => `(${ref}-WEEKDAY(${ref},3))`
const DATE_FMT = "dd/mm/yy;;"
const LOAD_FMT = '0.0;-0.0;""'

const cf = (ws, ref, formula, style, priority) =>
  ws.addConditionalFormatting({
    ref,
    rules: [{ type: "expression", priority, formulae: [formula], style }],
  })
const fillStyle = (argb, extra = {}) => ({ fill: solid(argb), ...extra })

// Gridlines are off on every tab: a table draws its own hairlines. A border a cell already has is kept.
const line = (argb = RULE, style = "thin") => ({ style, color: { argb } })
const ruleRows = (ws, r1, r2, c1, c2) => {
  for (let r = r1; r <= r2; r++)
    for (let c = c1; c <= c2; c++) {
      const cell = ws.getCell(r, c)
      cell.border = { bottom: line(), ...cell.border }
    }
}
// Runs of a rich-text cell: a symbol in the grid's font, a colour swatch, plain and strong text.
const sym = (text, argb = INK) => ({ text, font: { name: SYMBOLS, size: 12, color: { argb } } })
const txt = (text, argb = GREY_TXT) => ({
  text,
  font: { name: FONT, size: SIZE.small, color: { argb } },
})
const strong = (text) => ({
  text,
  font: { name: FONT, size: SIZE.small, bold: true, color: { argb: INK } },
})
const swatch = (argb) => ({ text: "■ ", font: { name: FONT, size: 12, color: { argb } } })

// ---------------------------------------------------------------- workbook
const wb = new ExcelJS.Workbook()
wb.creator = "Macroplan"

const readme = wb.addWorksheet("Lisez-moi", { properties: { tabColor: { argb: NAVY } } })
const vue = wb.addWorksheet("Vue d’ensemble", { properties: { tabColor: { argb: NAVY } } })
const params = wb.addWorksheet("Paramètres")
const capa = wb.addWorksheet("Capacité")
// Tab colours only group the tabs (shared tabs in navy, binômes in blue): red and orange stay for states.
const conso = wb.addWorksheet(CONSO_TAB, { properties: { tabColor: { argb: NAVY } } })
const arb = wb.addWorksheet("Renforts", { properties: { tabColor: { argb: NAVY } } })
for (const [name, ref] of Object.entries(NAMES)) wb.definedNames.add(ref, name)

// ---------------------------------------------------------------- Paramètres
params.getColumn(1).width = 46
params.getColumn(2).width = 16
params.getColumn(3).width = 16
params.getColumn(4).width = 60
params.getCell("A1").value = "Paramètres"
params.getCell("A1").font = { bold: true, size: SIZE.title }
const paramRows = [
  [
    "Début de l'axe des semaines (lundi)",
    AXIS_START,
    `Première colonne de chaque macroplan et de l'onglet ${CONSO_TAB}.`,
  ],
  [
    "Forcer la semaine courante (sinon aujourd'hui)",
    null,
    "À remplir seulement pour rejouer une revue passée.",
  ],
  [
    "Semaine courante",
    f(`IF(B4<>"",${mon("B4")},${mon("TODAY()")})`),
    "Lundi de la semaine courante (▼). Une étape non livrée finit au plus tôt cette semaine.",
  ],
  [
    "Compter les ajouts « à valider » dans la charge",
    "Oui",
    "Oui / Non. Les ajouts refusés ne comptent jamais.",
  ],
]
paramRows.forEach(([a, b, c], i) => {
  const r = 3 + i
  params.getCell(`A${r}`).value = a
  params.getCell(`B${r}`).value = b
  params.getCell(`C${r}`).value = c
  params.mergeCells(`C${r}:D${r}`)
  params.getCell(`C${r}`).font = { color: { argb: GREY_TXT }, size: SIZE.small }
  if (r !== 5) {
    params.getCell(`B${r}`).font = { color: { argb: INPUT_FONT }, bold: true }
    params.getCell(`B${r}`).fill = solid(INPUT_FILL)
  }
})
for (const r of [3, 4, 5]) params.getCell(`B${r}`).numFmt = "dd/mm/yyyy"
params.getCell("B6").dataValidation = { type: "list", allowBlank: false, formulae: ['"Oui,Non"'] }

header(params.getCell("A8"), "Type d'étape", "left")
header(params.getCell("B8"), "Durée par défaut (sem.)")
for (let i = 0; i < 12; i++) {
  const r = 9 + i
  const t = STEP_TYPES[i]
  for (const c of ["A", "B"]) {
    params.getCell(`${c}${r}`).font = { color: { argb: INPUT_FONT } }
    params.getCell(`${c}${r}`).fill = solid(INPUT_FILL)
  }
  if (t) {
    params.getCell(`A${r}`).value = t[0]
    params.getCell(`B${r}`).value = t[1]
  }
}
header(params.getCell("A23"), "Pause (gel, vacances d'équipe…)", "left")
header(params.getCell("B23"), "Du")
header(params.getCell("C23"), "Au (inclus)")
params.getCell("D23").value = "Affichée en gris sur tous les macroplans, sans décaler les étapes."
params.getCell("D23").font = { color: { argb: GREY_TXT }, size: SIZE.small }
header(params.getCell("E23"), "Du (lundi)")
header(params.getCell("F23"), "Au (lundi)")
for (let r = BRK_FIRST; r <= BRK_LAST; r++) {
  for (const c of ["A", "B", "C"]) {
    params.getCell(`${c}${r}`).font = { color: { argb: INPUT_FONT } }
    params.getCell(`${c}${r}`).fill = solid(INPUT_FILL)
    if (c !== "A") params.getCell(`${c}${r}`).numFmt = "dd/mm/yyyy"
  }
  // Hidden: the Mondays a pause covers, 0 when the line is not a pause.
  params.getCell(`E${r}`).value = f(`IF(AND($A${r}<>"",ISNUMBER($B${r})),${mon(`$B${r}`)},0)`)
  params.getCell(`F${r}`).value = f(`IF($E${r}=0,0,IF(ISNUMBER($C${r}),${mon(`$C${r}`)},$E${r}))`)
  for (const c of ["E", "F"]) params.getCell(`${c}${r}`).numFmt = DATE_FMT
}
params.getColumn("E").hidden = true
params.getColumn("F").hidden = true

// French public holidays, three years from the start of the axis. Editable: add a bridge day, remove Whit Monday…
const easter = (y) => {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100,
    d = Math.floor(b / 4),
    e = b % 4
  const g = Math.floor((8 * b + 13) / 25),
    h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 19 * l) / 433)
  const month = Math.floor((h + l - 7 * m + 90) / 25)
  return new Date(Date.UTC(y, month - 1, (h + l - 7 * m + 33 * month + 19) % 32))
}
const plus = (date, days) => new Date(date.getTime() + days * 86400000)
const HOLIDAYS = []
for (let y = AXIS_START.getUTCFullYear(); y < AXIS_START.getUTCFullYear() + 3; y++) {
  const e = easter(y)
  const day = (m, d) => new Date(Date.UTC(y, m - 1, d))
  HOLIDAYS.push(
    ["Jour de l'an", day(1, 1)],
    ["Lundi de Pâques", plus(e, 1)],
    ["Fête du travail", day(5, 1)],
    ["Victoire 1945", day(5, 8)],
    ["Ascension", plus(e, 39)],
    ["Lundi de Pentecôte", plus(e, 50)],
    ["Fête nationale", day(7, 14)],
    ["Assomption", day(8, 15)],
    ["Toussaint", day(11, 1)],
    ["Armistice", day(11, 11)],
    ["Noël", day(12, 25)],
  )
}
HOLIDAYS.sort((a, b) => a[1] - b[1])
if (HOLIDAYS.length > FER_LAST - FER_FIRST + 1)
  throw new Error("FER_LAST too small for the holidays")
header(params.getCell(`A${FER_FIRST - 1}`), "Jour férié (France)", "left")
header(params.getCell(`B${FER_FIRST - 1}`), "Date")
params.getCell(`D${FER_FIRST - 1}`).value =
  `Affiché au-dessus de sa semaine dans les macroplans. Dans l'onglet ${CONSO_TAB}, la capacité d'une semaine suit ses jours ouvrés.`
params.getCell(`D${FER_FIRST - 1}`).font = { color: { argb: GREY_TXT }, size: SIZE.small }
for (let r = FER_FIRST; r <= FER_LAST; r++) {
  for (const c of ["A", "B"]) {
    params.getCell(`${c}${r}`).font = { color: { argb: INPUT_FONT } }
    params.getCell(`${c}${r}`).fill = solid(INPUT_FILL)
  }
  params.getCell(`B${r}`).numFmt = "dd/mm/yyyy"
  const h = HOLIDAYS[r - FER_FIRST]
  if (h) {
    params.getCell(`A${r}`).value = h[0]
    params.getCell(`B${r}`).value = h[1]
  }
}

ruleRows(params, 3, 6, 1, 4)
ruleRows(params, 9, 20, 1, 2)
ruleRows(params, BRK_FIRST, BRK_LAST, 1, 3)
ruleRows(params, FER_FIRST, FER_LAST, 1, 2)

// ---------------------------------------------------------------- Capacité
capa.getColumn(1).width = 30
capa.getColumn(2).width = 15
capa.getColumn(3).width = 20
capa.getColumn(4).width = 18
for (let c = 5; c <= 10; c++) capa.getColumn(c).width = 11
capa.getCell("A1").value = "Capacité de la tech, en jours-hommes"
capa.getCell("A1").font = { bold: true, size: SIZE.title }
const capParams = [
  ["Début de période", PERIOD_START, "dd/mm/yyyy"],
  ["Fin de période", PERIOD_END, "dd/mm/yyyy"],
  ["Nombre de semaines", f(`ROUND((${mon("B4")}-${mon("B3")})/7,0)+1`), "0"],
  ["Seuil de rupture de charge", 0.5, "0%"],
]
capParams.forEach(([a, b, fmt], i) => {
  const r = 3 + i
  capa.getCell(`A${r}`).value = a
  capa.getCell(`B${r}`).value = b
  capa.getCell(`B${r}`).numFmt = fmt
  if (r !== 5) {
    capa.getCell(`B${r}`).font = { color: { argb: INPUT_FONT }, bold: true }
    capa.getCell(`B${r}`).fill = solid(INPUT_FILL)
  }
})
capa.getCell("C6").value =
  "Une semaine est en rupture de charge quand la demande est sous ce % de la capacité."
capa.getCell("C6").font = { color: { argb: GREY_TXT }, size: SIZE.small }

const capHeaders = [
  "Métier / sujet",
  "Type",
  "Lead / direction",
  "Product expert",
  "Capacité",
  ...EXPERTISES,
  "Total",
]
capHeaders.forEach((h, i) => header(capa.getCell(8, i + 1), h, i < 4 ? "left" : "center"))
CAPACITY.forEach((row, i) => {
  const r = CAP_FIRST + i
  row.forEach((v, j) => {
    const cell = capa.getCell(r, j < 4 ? j + 1 : j + 2)
    cell.value = v
    cell.font = { color: { argb: INPUT_FONT } }
    cell.fill = solid(INPUT_FILL)
    if (j >= 4) cell.numFmt = '0;-0;"—"'
  })
  capa.getCell(`E${r}`).value = f(`IF($J$${CAP_TOTAL}=0,0,J${r}/$J$${CAP_TOTAL})`)
  capa.getCell(`E${r}`).numFmt = '0.0%;-0.0%;"—"'
  capa.getCell(`J${r}`).value = f(`SUM(F${r}:I${r})`)
  capa.getCell(`J${r}`).numFmt = '0;-0;"—"'
  capa.getCell(`J${r}`).font = { bold: true }
})
capa.getCell(`A${CAP_TOTAL}`).value = "Toute la tech"
capa.getCell(`E${CAP_TOTAL}`).value = f(`SUM(E${CAP_FIRST}:E${CAP_LAST})`)
capa.getCell(`E${CAP_TOTAL}`).numFmt = "0%"
for (const c of ["F", "G", "H", "I", "J"]) {
  capa.getCell(`${c}${CAP_TOTAL}`).value = f(`SUM(${c}${CAP_FIRST}:${c}${CAP_LAST})`)
}
for (let c = 1; c <= 10; c++) {
  const cell = capa.getCell(CAP_TOTAL, c)
  cell.font = { bold: true }
  cell.border = { top: line(INK, "medium") }
}
ruleRows(capa, 3, 6, 1, 2)
ruleRows(capa, CAP_FIRST, CAP_LAST, 1, 10)

capa.views = [{ state: "frozen", ySplit: 8 }]

// ---------------------------------------------------------------- Renforts
arb.getCell("A1").value = "Renforts entre équipes"
arb.getCell("A1").font = { bold: true, size: SIZE.title }
arb.getCell("A2").value =
  "Une équipe peut venir en renfort d'une autre, à condition d'en discuter et de l'écrire ici. Un renfort « Accepté » déplace ses jours de l'équipe qui aide vers l'équipe aidée, sur ses semaines."
arb.getCell("A3").value =
  `Tant qu'il n'est pas accepté, le dépassement reste orange (renfort à discuter) dans l'onglet ${CONSO_TAB} et sur le macroplan du binôme.`
for (const a of ["A2", "A3"])
  arb.getCell(a).font = { size: SIZE.small, color: { argb: GREY_TXT } }
const arbHeads = [
  ["A", "Du (semaine)", 11],
  ["B", "Au (semaine)", 11],
  ["C", "Expertise", 11],
  ["D", "j-h (total)", 9],
  ["E", "Équipe qui aide", 24],
  ["F", "Équipe aidée", 24],
  ["G", "Ce que l'équipe qui aide met de côté", 44],
  ["H", "Décidé par", 18],
  ["I", "Statut", 12],
  ["J", "Nb sem.", 7],
  ["K", "j-h / sem.", 8],
  ["L", "Contrôles", 36],
  ["M", "Du (lundi)", 10],
  ["N", "Au (lundi)", 10],
]
for (const [c, t, w] of arbHeads) {
  header(arb.getCell(`${c}5`), t, ["C", "E", "F", "G", "H", "I", "L"].includes(c) ? "left" : "center")
  arb.getColumn(c).width = w
}
arb.getColumn("M").hidden = true
arb.getColumn("N").hidden = true
arb.getRow(5).height = 30
const capNames = NAMES.Metiers
for (let r = ARB_FIRST; r <= ARB_LAST; r++) {
  for (const c of ["A", "B", "C", "D", "E", "F", "G", "H", "I"]) {
    arb.getCell(`${c}${r}`).font = { color: { argb: INPUT_FONT }, size: 10 }
    arb.getCell(`${c}${r}`).fill = solid(INPUT_FILL)
  }
  arb.getCell(`G${r}`).alignment = { wrapText: true, vertical: "middle" }
  for (const c of ["A", "B"]) {
    arb.getCell(`${c}${r}`).numFmt = "dd/mm/yy"
    arb.getCell(`${c}${r}`).dataValidation = {
      type: "date",
      operator: "greaterThan",
      allowBlank: true,
      formulae: [new Date(Date.UTC(2020, 0, 1))],
      showErrorMessage: true,
      error: "Saisir une date.",
    }
  }
  arb.getCell(`C${r}`).dataValidation = {
    type: "list",
    allowBlank: true,
    formulae: [`"${EXPERTISES.join(",")}"`],
  }
  arb.getCell(`D${r}`).dataValidation = {
    type: "decimal",
    operator: "greaterThan",
    allowBlank: true,
    formulae: [0],
    showErrorMessage: true,
    error: "Saisir un nombre de jours-hommes supérieur à 0.",
  }
  for (const c of ["E", "F"])
    arb.getCell(`${c}${r}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [capNames],
    }
  arb.getCell(`I${r}`).dataValidation = {
    type: "list",
    allowBlank: true,
    formulae: [`"${ARB_STATUSES.join(",")}"`],
  }
  arb.getCell(`M${r}`).value = f(`IF(ISNUMBER($A${r}),${mon(`$A${r}`)},0)`)
  arb.getCell(`N${r}`).value = f(`IF($M${r}=0,0,IF(ISNUMBER($B${r}),${mon(`$B${r}`)},$M${r}))`)
  arb.getCell(`J${r}`).value = f(`IF($M${r}=0,"",MAX(1,($N${r}-$M${r})/7+1))`)
  arb.getCell(`K${r}`).value = f(`IF($M${r}=0,0,N($D${r})/$J${r})`)
  arb.getCell(`K${r}`).numFmt = '0.0;-0.0;""'
  arb.getCell(`L${r}`).value = f(
    `IF(AND($A${r}="",$C${r}="",$E${r}="",$F${r}=""),"",TRIM(` +
      `IF(NOT(ISNUMBER($A${r})),"Semaine de début manquante. ","")` +
      `&IF(AND(ISNUMBER($A${r}),ISNUMBER($B${r}),$B${r}<$A${r}),"Fin avant le début. ","")` +
      `&IF($C${r}="","Expertise manquante. ","")` +
      `&IF(N($D${r})<=0,"j-h manquants. ","")` +
      `&IF(COUNTIF(Metiers,$E${r})=0,"Équipe qui aide inconnue. ","")` +
      `&IF(COUNTIF(Metiers,$F${r})=0,"Équipe aidée inconnue. ","")` +
      `&IF(AND($E${r}<>"",$E${r}=$F${r}),"Une équipe ne peut pas s'aider elle-même. ","")` +
      `&IF($M${r}=0,"",IFS(OR($N${r}<${mon("Periode_debut")},$M${r}>${mon("Periode_fin")}),"Hors de la période de capacité : sans effet sur les budgets. ",` +
      `OR($M${r}<${mon("Periode_debut")},$N${r}>${mon("Periode_fin")}),"Déborde de la période de capacité : seules les semaines de la période comptent. ",TRUE,""))` +
      `&IF($I${r}="","Statut manquant. ","")` +
      `&IF(AND($I${r}="Accepté",$G${r}=""),"Dire ce que l'équipe qui aide met de côté. ","")))`,
  )
  arb.getCell(`L${r}`).font = { size: SIZE.small, color: { argb: DANGER } }
}
const arbRows = `A${ARB_FIRST}:L${ARB_LAST}`
cf(arb, `I${ARB_FIRST}:I${ARB_LAST}`, `$I${ARB_FIRST}="Accepté"`, fillStyle(GREEN), 1)
cf(
  arb,
  `I${ARB_FIRST}:I${ARB_LAST}`,
  `$I${ARB_FIRST}="À discuter"`,
  fillStyle(ORANGE, { font: { bold: true, color: { argb: ORANGE_TXT } } }),
  2,
)
cf(
  arb,
  arbRows,
  `$I${ARB_FIRST}="Refusé"`,
  { font: { strike: true, color: { argb: STRUCK } } },
  3,
)
ruleRows(arb, ARB_FIRST, ARB_LAST, 1, 12)
arb.views = [{ state: "frozen", ySplit: 5 }]

// ---------------------------------------------------------------- Binôme tab
// Inputs A:O (K, a sliver, holds the period and current week for formulas), reading P, grid Q:AT, texts AU:AW, helpers AX:BV (hidden).
// C:O form a column group: folded, the tab shows only périmètre, étape, reading and the weeks.
const FIRST = 9
const LAST = 48
const G0 = num("Q")
const GN = G0 + WEEKS - 1
const GRID_FIRST = col(G0)
const GRID_LAST = col(GN)
const MS_FIRST = 53
const MS_LAST = 62
const ARB_ROW0 = 65
// Hidden rows read by the Vue d'ensemble: week state code, week symbol, milestone; C holds the line's counts and Pourquoi.
// The Vue d'ensemble finds them under SUM_MARK, wherever inserted rows have pushed them.
const SUM_ROW = 70
const SUM_MARK = "Calcul : synthèse pour la vue d'ensemble"

// Hidden helper columns, one per intermediate result: the visible formulas only combine them.
const HELPERS = [
  ["actif", "Actif"],
  ["premier", "Premier"],
  ["cle", "Clé"],
  ["dur", "Durée prévue"],
  ["durAct", "Durée actuelle"],
  ["ps", "Début initial"],
  ["po", "Fin initiale ◯"],
  ["pmax", "PMax"],
  ["rs", "Début actuel"],
  ["dw", "Livrée (lundi)"],
  ["re", "Fin actuelle"],
  ["rmax", "RMax"],
  ["le", "Dernière estimation"],
  ["nbw", "Nb sem. actuelles"],
  ["lBE", "BE/sem"],
  ["lFE", "FE/sem"],
  ["liOS", "iOS/sem"],
  ["lAnd", "Android/sem"],
  ["barEnd", "Fin de barre"],
  ["ancre", "Début propre"],
  ["compte", "Compte dans la charge"],
  ["mO", "Semaine du ◯"],
  ["mLiv", "Symbole livraison"],
  ["reList", "Ré-estimations (liste)"],
  ["mPrev", "Symbole prévision"],
  ["grav", "Gravité"],
  ["raison", "Raison (vue d'ensemble)"],
]
const H0 = num("AX")
const H = Object.fromEntries(HELPERS.map(([k], i) => [k, col(H0 + i)]))
const HN = H0 + HELPERS.length - 1
// Milestone rows reuse the first hidden columns.
const MS = {
  lundi: col(H0),
  requis: col(H0 + 1),
  nb: col(H0 + 2),
  livrees: col(H0 + 3),
  prevues: col(H0 + 4),
}
const LOAD_IN = ["L", "M", "N", "O"]
const LOAD_PW = [H.lBE, H.lFE, H.liOS, H.lAnd]
const rng = (c) => `$${c}$${FIRST}:$${c}$${LAST}`

function buildBinome(ws, { title, metier, lead, rows }) {
  ws.properties.defaultRowHeight = 18
  const widths = {
    A: 14,
    B: 34,
    C: 17,
    D: 7,
    E: 10,
    F: 12,
    G: 9,
    H: 10,
    I: 13,
    J: 17,
    K: 10,
    L: 6,
    M: 6,
    N: 6,
    O: 6,
    P: 20,
  }
  for (const [c, w] of Object.entries(widths)) ws.getColumn(c).width = w
  // K only holds the period and current week that formulas and colours read: a sliver whose values are not displayed.
  ws.getColumn("K").width = 1.2
  // ExcelJS writes a group as collapsed unless the sheet's outline level is above the group's.
  ws.properties.outlineLevelCol = 2
  for (let c = num("C"); c <= num("O"); c++) ws.getColumn(c).outlineLevel = 1
  for (let c = G0; c <= GN; c++) ws.getColumn(c).width = 4.8
  ws.getColumn("AU").width = 44
  ws.getColumn("AV").width = 36
  ws.getColumn("AW").width = 40
  for (let c = H0; c <= HN; c++) {
    ws.getColumn(c).width = 10
    ws.getColumn(c).hidden = true
  }

  // Row 1: identity (left) and the key of the chart, drawn above the weeks with the chart's own fills and symbols
  ws.getRow(1).height = 40
  ws.getCell("A1").value = "Binôme"
  ws.getCell("B1").value = title
  ws.getCell("B1").font = { bold: true, size: SIZE.title, color: { argb: INPUT_FONT } }
  ws.getCell("B1").fill = solid(INPUT_FILL)
  ws.getCell("C1").value = "Métier (Capacité)"
  ws.mergeCells("D1:F1")
  ws.getCell("D1").value = metier
  ws.getCell("D1").dataValidation = {
    type: "list",
    allowBlank: false,
    formulae: [`${C}!$A$${CAP_FIRST}:$A$${CAP_LAST}`],
  }
  ws.getCell("G1").value = "Lead et EP"
  ws.mergeCells("H1:K1")
  ws.getCell("H1").value = lead
  for (const a of ["D1", "H1"]) {
    ws.getCell(a).font = { bold: true, color: { argb: INPUT_FONT } }
    ws.getCell(a).fill = solid(INPUT_FILL)
  }
  for (const a of ["A1", "C1", "G1", "P1"]) {
    ws.getCell(a).font = { color: { argb: GREY_TXT }, size: SIZE.small }
    ws.getCell(a).alignment = { horizontal: "right", vertical: "middle" }
  }
  ws.getCell("P1").value = "Charge par semaine (j-h)"
  const KEY = [
    [
      11,
      {
        richText: [
          sym("◯"),
          txt(" estimation initiale   "),
          sym("⬤"),
          txt(" livré à l'heure   "),
          sym("▲", RED_TXT),
          txt(" livré en retard\n"),
          sym("△"),
          txt(" ré-estimation   "),
          sym("◌"),
          txt(" prévision plus tôt"),
        ],
      },
    ],
    [2, "prévu", PLANNED],
    [2, "en cours", DOING],
    [2, "livré", GREEN],
    [3, { richText: [txt("au-delà de ", INK), sym("◯")] }, SLIP],
    [
      10,
      {
        richText: [
          txt("à décider : glissement non jugé ", INK),
          sym("△", ORANGE_TXT),
          txt(", ajout à valider, budget dépassé", INK),
        ],
      },
      ORANGE,
    ],
  ]
  let keyCol = G0
  for (const [span, value, fill] of KEY) {
    const a = `${col(keyCol)}1`
    ws.mergeCells(`${a}:${col(keyCol + span - 1)}1`)
    const cell = ws.getCell(a)
    cell.value = value
    cell.font = { size: SIZE.small }
    cell.alignment = { horizontal: fill ? "center" : "left", vertical: "middle", wrapText: !fill }
    if (fill) {
      cell.fill = solid(fill)
      cell.border = { left: line(WHITE, "medium") }
    }
    keyCol += span
  }
  if (keyCol !== GN + 1) throw new Error("The key of the chart must span the weeks exactly")

  // Rows 2-5: context and reading rules (left), budget and load of each expertise (P, then the weeks)
  const notes = [
    f(
      `"Période de capacité du "&TEXT($K$2,"dd/mm/yy")&" au "&TEXT($K$3,"dd/mm/yy")&"."`,
    ),
    {
      richText: [
        strong("Statut  "),
        txt("On track (sans couleur)   "),
        swatch(ORANGE),
        txt("Risque (avec mesure) : contre-mesure obligatoire   "),
        swatch(RED),
        txt("Risque (sans mesure) : pas de contre-mesure"),
      ],
    },
    {
      richText: [
        strong("Charge  "),
        swatch(ORANGE),
        txt(
          "orange à partir de la semaine où le cumul dépasse le budget du métier sur la période. Un renfort est alors à discuter (onglet Renforts).",
        ),
      ],
    },
    {
      richText: [
        strong("Saisie  "),
        txt(
          "les cellules bleutées se remplissent. Pour lire le plan, replier les colonnes C à O avec le bouton placé au-dessus d'elles.",
        ),
      ],
    },
  ]
  notes.forEach((value, i) => {
    const r = 2 + i
    ws.mergeCells(`A${r}:I${r}`)
    ws.getCell(`A${r}`).value = value
    ws.getCell(`A${r}`).font = { size: SIZE.small, bold: i === 0, color: { argb: INK } }
  })
  const locals = [
    [f("Periode_debut"), "dd/mm/yy"],
    [f("Periode_fin"), "dd/mm/yy"],
    [f("Seuil_charge"), "0%"],
    [f("Semaine_courante"), "dd/mm/yy"],
  ]
  locals.forEach(([v], i) => {
    ws.getCell(`K${2 + i}`).value = v
    ws.getCell(`K${2 + i}`).numFmt = ";;;"
  })
  EXPERTISES.forEach((e, k) => {
    const r = 2 + k
    // The label is the number format: the cell stays the budget that the purple rule compares with.
    ws.getCell(`P${r}`).value = f(`IFERROR(INDEX(Allocations,MATCH($D$1,Metiers,0),${k + 1}),0)`)
    ws.getCell(`P${r}`).numFmt = `"${e}, budget "0" j-h";"${e}, budget "-0" j-h";"${e}, sans budget"`
    ws.getCell(`P${r}`).font = { size: SIZE.small, bold: true }
    ws.getCell(`P${r}`).alignment = { horizontal: "right", vertical: "middle" }
    for (let c = G0; c <= GN; c++) {
      const L = col(c)
      const w = `${L}$8`
      ws.getCell(`${L}${r}`).value = f(
        `SUMIFS(${rng(LOAD_PW[k])},${rng(H.rs)},"<="&${w},${rng(H.re)},">="&${w})`,
      )
      ws.getCell(`${L}${r}`).numFmt = LOAD_FMT
      ws.getCell(`${L}${r}`).font = { size: SIZE.dense }
      ws.getCell(`${L}${r}`).alignment = { horizontal: "center", vertical: "middle" }
      ws.getCell(`${L}${r}`).border = { left: line(), bottom: line() }
    }
  })
  // Hidden rows 64-67: accepted arbitrages for this métier, j-h/week per expertise.
  ws.getCell(`A${ARB_ROW0 - 1}`).value = "Calcul : renforts acceptés pour ce métier (j-h / sem.)"
  EXPERTISES.forEach((e, k) => {
    const r = ARB_ROW0 + k
    ws.getCell(`P${r}`).value = e
    for (let c = G0; c <= GN; c++) {
      const L = col(c)
      ws.getCell(`${L}${r}`).value = f(arbNet(`$P${r}`, "$D$1", `${L}$8`))
      ws.getCell(`${L}${r}`).numFmt = LOAD_FMT
    }
  })
  for (let r = ARB_ROW0 - 1; r <= ARB_ROW0 + 3; r++) ws.getRow(r).hidden = true
  const off = ARB_ROW0 - 2
  const loadRef = `${GRID_FIRST}2:${GRID_LAST}5`
  const inPeriod = `${GRID_FIRST}$8>=$K$2,${GRID_FIRST}$8<=$K$3`
  const inP = (from, to) => `($${GRID_FIRST}$8:${to}$8>=$K$2)*($${GRID_FIRST}$8:${to}$8<=$K$3)`
  const cumul = `SUMPRODUCT(${inP(GRID_FIRST, GRID_FIRST)}*$${GRID_FIRST}2:${GRID_FIRST}2)`
  const netArb = `SUMPRODUCT(${inP(GRID_FIRST, "$" + GRID_LAST)}*$${GRID_FIRST}${2 + off}:$${GRID_LAST}${2 + off})`
  cf(
    ws,
    loadRef,
    `AND(${inPeriod},${GRID_FIRST}2>0,${cumul}>$P2+${netArb}+0.0001)`,
    fillStyle(ORANGE, { font: { bold: true, color: { argb: ORANGE_TXT } } }),
    1,
  )

  // Row 6: months / now, row 7: milestones & breaks, row 8: headers
  for (let c = G0; c <= GN; c++) {
    const L = col(c)
    const prev = col(c - 1)
    ws.getCell(`${L}6`).value =
      c === G0
        ? f(`IF(${L}$8=Semaine_courante,"▼",TEXT(${L}$8,"mmm"))`)
        : f(
            `IF(${L}$8=Semaine_courante,"▼",IF(MONTH(${L}$8)<>MONTH(${prev}$8),TEXT(${L}$8,"mmm"),""))`,
          )
    ws.getCell(`${L}6`).font = { size: SIZE.small, bold: true }
    const w = `${L}$8`
    const msRange = (c) => `$${c}$${MS_FIRST}:$${c}$${MS_LAST}`
    const net = `${L}$${ARB_ROW0}:${L}$${ARB_ROW0 + 3}`
    const labels = [
      `IF(${msRange(MS.lundi)}=${w},"◆ "&${msRange("A")},"")`,
      `IF((Pauses_du<=${w})*(Pauses_au>=${w}),"⏸ "&Pauses_nom,"")`,
      `IF((Feries_date>=${w})*(Feries_date<=${w}+4),"Férié "&Feries_nom,"")`,
      `IF(ABS(${net})>0.001,"⇄ "&$P$${ARB_ROW0}:$P$${ARB_ROW0 + 3}&" "&IF(${net}>0,"+","")&ROUND(${net},1),"")`,
    ]
    // One label per line: in a rotated cell each line is a column of text, so two labels on a week stay whole.
    ws.getCell(`${L}7`).value = fArray(`TEXTJOIN(CHAR(10),TRUE,\n${labels.join(",\n")})`, `${L}7`)
    ws.getCell(`${L}7`).alignment = { textRotation: 90, vertical: "bottom", horizontal: "center" }
    ws.getCell(`${L}7`).font = { size: SIZE.dense }
    ws.getCell(`${L}8`).value = c === G0 ? f(mon("Axe_debut")) : f(`${prev}8+7`)
    header(ws.getCell(`${L}8`), ws.getCell(`${L}8`).value)
    ws.getCell(`${L}8`).numFmt = "dd"
  }
  ws.getRow(7).height = 84
  ws.getCell("P7").value = "Jalons ◆, pauses ⏸, fériés, renforts ⇄ (j-h/sem.)"
  ws.getCell("P7").font = { size: SIZE.small, color: { argb: GREY_TXT } }
  ws.getCell("P7").alignment = { vertical: "bottom", horizontal: "right", wrapText: true }
  const nowHdr = `${GRID_FIRST}6:${GRID_LAST}8`
  cf(
    ws,
    nowHdr,
    `${GRID_FIRST}$8=$K$5`,
    fillStyle(NOW_HEAD, { font: { bold: true, color: { argb: WHITE } } }),
    3,
  )
  cf(
    ws,
    `${GRID_FIRST}6:${GRID_LAST}7`,
    `ISNUMBER(SEARCH("◆",${GRID_FIRST}$7))`,
    fillStyle(MILESTONE, { font: { bold: true } }),
    4,
  )

  const heads = {
    A: "Périmètre",
    B: "Étape",
    C: "Type d'étape",
    D: "Sem.",
    E: "Début",
    F: "Démarre avec",
    G: "Ré-estim. (sem.)",
    H: "Livrée (sem.)",
    I: "Scope",
    J: "Statut",
    L: "BE j-h",
    M: "FE j-h",
    N: "iOS j-h",
    O: "Andr. j-h",
    P: "Lecture",
    AU: "Problème → contre-mesure",
    AV: "Apprentissage",
    AW: "Contrôles",
    ...Object.fromEntries(HELPERS.map(([k, label]) => [H[k], label])),
  }
  const textHeads = ["A", "B", "C", "F", "I", "J", "P", "AU", "AV", "AW"]
  for (const [c, t] of Object.entries(heads))
    header(ws.getCell(`${c}8`), t, textHeads.includes(c) ? "left" : "center")
  header(ws.getCell("K8"), "")
  ws.getRow(8).height = 32
  ws.getCell("D8").note =
    "Durée prévue en semaines. Si la cellule est vide, la durée est l'arrondi supérieur du plus grand j-h ÷ 5 (une personne à temps plein par expertise) ou, sans j-h, la durée par défaut du type d'étape. Au démarrage, figer la durée ici. Un retard s'écrit ensuite dans Ré-estim."
  ws.getCell("E8").note =
    "Obligatoire sur la 1re étape d'un périmètre, sauf si elle a un « Démarre avec ». Sur une étape suivante, une date ici la détache de la précédente."
  ws.getCell("F8").note =
    "L'étape démarre en même temps que celle nommée ici, à choisir parmi les étapes au-dessus, de n'importe quel périmètre."
  ws.getCell("G8").note =
    "Nouvelles durées en semaines, toujours plus longues, séparées par des virgules : « 3, 4 »."
  ws.getCell("H8").note = "N'importe quel jour de la semaine de livraison."
  ws.getCell("I8").note =
    "Un ajout forme son propre périmètre, ce qui lui donne sa propre estimation initiale."
  ws.getCell("AU8").note =
    "En risque : le problème, puis la contre-mesure après une flèche, « API pas prête → bouchon ». Sans contre-mesure, le statut est « Risque (sans mesure) »."
  ws.getCell("AV8").note = "Une fois l'étape livrée : ce que l'équipe en retient."
  ws.getCell("L8").note =
    "Jours-hommes de l'étape par expertise, répartis à parts égales sur ses semaines actuelles."

  for (let r = FIRST; r <= LAST; r++) {
    const set = (c, formula, fmt) => {
      const cell = ws.getCell(`${c}${r}`)
      cell.value = f(formula)
      if (fmt) cell.numFmt = fmt
    }
    const h = (k) => `$${H[k]}${r}`
    // The row above and the rows above, found from this row's own column A (an input, so no circular reference):
    // after a row is inserted or deleted, each step still reads the step just above it.
    const up = (c) => `OFFSET($A${r},-1,${num(c) - 1})`
    const above = (c) => `$${c}$8:${up(c)}`
    const prevMax = (k) => `N(${up(H[k])})`
    const key = `$A${r}&"›"&$F${r}`
    // Start of a step: its own date, the step named in « Démarre avec », or the week after the previous steps.
    // 0 when it can't be resolved (no Début on a 1st step, unknown « Démarre avec », or a step above it that is itself unresolved): the step then draws and counts nothing.
    const start = (own, max) =>
      `IFS(${h("actif")}=0,0,\nISNUMBER($E${r}),${mon(`$E${r}`)},\n$F${r}<>"",XLOOKUP(${key},${rng(H.cle)},${rng(H[own])},XLOOKUP($F${r},${above("B")},${above(H[own])},0)),\n${h("premier")}=1,0,\nTRUE,IF(${prevMax(max)}=0,0,${prevMax(max)}+7))`
    const runningMax = (max, end) =>
      `IFS(${h("actif")}=0,${prevMax(max)},${h("ancre")}=1,${h(end)},TRUE,MAX(${prevMax(max)},${h(end)}))`
    const lastWeek = `${h("rs")}+7*(${h("durAct")}-1)`

    set(H.actif, `IF(OR($A${r}="",$B${r}="",$I${r}="Ajout - refusé"),0,1)`)
    set(
      H.premier,
      `IF(AND(${h("actif")}=1,COUNTIFS(${above("A")},$A${r},${above(H.actif)},1)=0),1,0)`,
    )
    set(H.ancre, `IF(OR(${h("premier")}=1,$E${r}<>""),1,0)`)
    set(H.cle, `IF(${h("actif")}=0,"",$A${r}&"›"&$B${r})`)
    set(
      H.dur,
      `IFS(${h("actif")}=0,0,\n$D${r}<>"",$D${r},\nMAX($L${r}:$O${r})>0,ROUNDUP(MAX($L${r}:$O${r})/5,0),\nTRUE,IFERROR(VLOOKUP($C${r},Types_etape,2,FALSE),1))`,
    )
    set(
      H.durAct,
      `IF(OR(${h("actif")}=0,$G${r}=""),${h("dur")},VALUE(TRIM(REGEXEXTRACT($G${r}&"","[^,;]*$"))))`,
    )
    set(H.ps, start("ps", "pmax"), DATE_FMT)
    set(H.po, `IF(OR(${h("actif")}=0,${h("ps")}=0),0,${h("ps")}+7*(${h("dur")}-1))`, DATE_FMT)
    set(H.pmax, runningMax("pmax", "po"), DATE_FMT)
    set(H.rs, start("rs", "rmax"), DATE_FMT)
    set(H.dw, `IF(OR(${h("actif")}=0,$H${r}=""),0,${mon(`$H${r}`)})`, DATE_FMT)
    set(
      H.re,
      `IFS(${h("actif")}=0,0,${h("rs")}=0,0,$H${r}<>"",${h("dw")},TRUE,MAX(${lastWeek},Semaine_courante))`,
      DATE_FMT,
    )
    set(H.rmax, runningMax("rmax", "re"), DATE_FMT)
    set(H.le, `IFS(${h("actif")}=0,0,$G${r}="",${h("po")},TRUE,${lastWeek})`, DATE_FMT)
    set(H.nbw, `IF(${h("actif")}=0,1,MAX(1,(${h("re")}-${h("rs")})/7+1))`)
    set(
      H.compte,
      `IF(AND(${h("actif")}=1,${h("rs")}>0,OR($I${r}<>"Ajout - à valider",Compter_ajouts_a_valider="Oui")),1,0)`,
    )
    LOAD_PW.forEach((c, k) =>
      set(c, `IF(${h("compte")}=0,0,N($${LOAD_IN[k]}${r})/${h("nbw")})`, "0.00"),
    )
    set(
      H.barEnd,
      `IFS(${h("actif")}=0,0,$H${r}<>"",${h("dw")},TRUE,MAX(${h("po")},${h("le")},${h("re")}))`,
      DATE_FMT,
    )
    // What the grid draws, and in which week (the grid only compares each week with these).
    set(H.mO, `IF(OR(${h("dw")}=0,${h("dw")}>${h("po")}),${h("po")},0)`, DATE_FMT)
    set(H.mLiv, `IFS(${h("dw")}=0,"",${h("dw")}<=${h("po")},"⬤",TRUE,"▲")`)
    set(
      H.reList,
      `IF(OR(${h("actif")}=0,$G${r}=""),"",","&SUBSTITUTE(SUBSTITUTE($G${r}&""," ",""),";",",")&",")`,
    )
    set(
      H.mPrev,
      `IFS(OR(${h("actif")}=0,$H${r}<>"",${h("re")}=${h("le")}),"",${h("re")}>${h("le")},"△",TRUE,"◌")`,
    )

    set(
      H.grav,
      `IFS(OR(${h("actif")}=0,$H${r}<>""),0,\n` +
        `OR(${h("re")}>${h("po")},$J${r}="Risque (sans mesure)"),2,\n` +
        `OR(${h("re")}>${h("le")},$I${r}="Ajout - à valider",$J${r}="Risque (avec mesure)"),1,\n` +
        `TRUE,0)`,
    )
    // What the Vue d'ensemble says about this step: the team's own words, else what makes it red or orange.
    const weeks = (a, b) => `ROUND((${h(a)}-${h(b)})/7,0)&" sem."`
    set(
      H.raison,
      `IFS(${h("grav")}=0,"",\n` +
        `$AU${r}<>"",$AU${r},\n` +
        `${h("re")}>${h("po")},"dépasse ◯ de "&${weeks("re", "po")},\n` +
        `${h("re")}>${h("le")},"glisse de "&${weeks("re", "le")}&", à juger",\n` +
        `$I${r}="Ajout - à valider","ajout à valider",\n` +
        `TRUE,LOWER($J${r}))`,
    )

    set(
      "P",
      `IFS(${h("actif")}=0,"",\n` +
        `${h("rs")}=0,"Début à préciser",\n` +
        `$H${r}<>"",IF(${h("dw")}<=${h("po")},"Livré à l'heure","Livré en retard"),\n` +
        `$J${r}<>"",$J${r},\n` +
        `${h("re")}>${h("le")},"Glisse +"&ROUND((${h("re")}-${h("le")})/7,0)&" sem.",\n` +
        `${h("rs")}<=Semaine_courante,"En cours",\n` +
        `TRUE,"Prévu")`,
    )
    const checks = [
      `IF(AND(${h("premier")}=1,$E${r}="",$F${r}=""),"Début ou « Démarre avec » requis sur la 1re étape du périmètre. ","")`,
      `IF(AND($E${r}<>"",$F${r}<>""),"Début et « Démarre avec » s'excluent. ","")`,
      `IF(AND($F${r}<>"",COUNTIF(${above("B")},$F${r})=0),"« Démarre avec » doit nommer une étape au-dessus. ","")`,
      `IF(COUNTIF(${rng(H.cle)},${h("cle")})>1,"Étape en double dans le périmètre. ","")`,
      `IF(AND($A${r}<>${up("A")},COUNTIF(${above("A")},$A${r})>0),"Périmètre non contigu : regrouper ses étapes. ","")`,
      `IF(AND(LEFT($I${r},5)="Ajout",COUNTIF(${rng("A")},$A${r})>COUNTIFS(${rng("A")},$A${r},${rng("I")},"Ajout*")),"Un ajout doit être un périmètre à part. ","")`,
      `IF(AND($H${r}="",LEFT($J${r},6)="Risque",$AU${r}=""),"En risque : décrire le problème et sa contre-mesure. ","")`,
      `IF(AND($H${r}="",OR($J${r}="",$J${r}="On track"),$AU${r}<>""),"Problème → contre-mesure se remplit seulement en risque. ","")`,
      `IF(AND($D${r}="",MAX($L${r}:$O${r})>0,${h("rs")}>0,${h("rs")}<=Semaine_courante),"Démarrée : figer la durée dans Sem. (sinon modifier les j-h déplace l'estimation initiale). ","")`,
      `IF(AND($G${r}<>"",${h("durAct")}<=${h("dur")}),"Une ré-estimation allonge la durée. ","")`,
      `IF(AND($H${r}<>"",${h("dw")}<${h("rs")}),"Livrée avant son début : vérifier les dates. ","")`,
    ]
    set("AW", `IF(${h("actif")}=0,"",TRIM(\n${checks.join("\n&")}))`)
    ws.getCell(`AW${r}`).font = { size: SIZE.small, color: { argb: DANGER } }
    ws.getCell(`P${r}`).font = { size: SIZE.small }

    for (let c = G0; c <= GN; c++) {
      const L = col(c)
      const w = `${L}$8`
      const weekNo = `(${w}-${h("rs")})/7+1`
      const formula =
        `IF(${h("mO")}=${w},"◯","")\n` +
        `&IF(${h("dw")}=${w},${h("mLiv")},"")\n` +
        `&IF(AND(${w}>=${h("rs")},ISNUMBER(SEARCH(","&(${weekNo})&",",${h("reList")}))),"△","")\n` +
        `&IF(${h("re")}=${w},${h("mPrev")},"")`
      const cell = ws.getCell(`${L}${r}`)
      cell.value = f(formula)
      cell.alignment = { horizontal: "center", vertical: "middle" }
      cell.font = { name: SYMBOLS, size: 12, color: { argb: INK } }
      // Sheets drops its gridlines under a fill: these hairlines keep each week of a bar, and each row, apart.
      cell.border = { left: line(), bottom: line() }
    }

    const data = rows[r - FIRST]
    const inputCols = [
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "J",
      "L",
      "M",
      "N",
      "O",
      "AU",
      "AV",
    ]
    for (const c of inputCols) {
      const cell = ws.getCell(`${c}${r}`)
      cell.font = {
        color: { argb: INPUT_FONT },
        size: c === "B" || c === "A" ? SIZE.body : SIZE.small,
      }
      cell.fill = solid(INPUT_FILL)
      if (["AU", "AV", "B"].includes(c))
        cell.alignment = { wrapText: true, vertical: "middle" }
    }
    for (const c of ["E", "H"]) ws.getCell(`${c}${r}`).numFmt = "dd/mm/yy"
    for (const c of LOAD_IN) ws.getCell(`${c}${r}`).numFmt = '0;-0;""'
    ws.getCell(`C${r}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [`${P}!$A$9:$A$20`],
    } // plain reference: see NAMES
    ws.getCell(`I${r}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [`"${SCOPES.join(",")}"`],
    }
    ws.getCell(`J${r}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [`"${STATUSES.join(",")}"`],
    }
    // « Démarre avec » lists every step, so the list stays whole after a row is inserted. The Contrôles column checks that it names a step above.
    ws.getCell(`F${r}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [`$B$${FIRST}:$B$${LAST}`],
      showErrorMessage: true,
      error: "Choisir une étape du macroplan.",
    }
    ws.getCell(`D${r}`).dataValidation = {
      type: "whole",
      operator: "between",
      allowBlank: true,
      formulae: [1, 52],
      showErrorMessage: true,
      error: "Saisir un nombre entier de semaines, entre 1 et 52.",
    }
    ws.getCell(`E${r}`).dataValidation = {
      type: "custom",
      allowBlank: true,
      formulae: [`AND(ISNUMBER(E${r}),E${r}>DATE(2020,1,1),$F${r}="")`],
      showErrorMessage: true,
      error:
        "Saisir une date, et laisser « Démarre avec » vide : une étape démarre soit à sa date, soit avec une autre étape.",
    }
    ws.getCell(`H${r}`).dataValidation = {
      type: "date",
      operator: "greaterThan",
      allowBlank: true,
      formulae: [new Date(Date.UTC(2020, 0, 1))],
      showErrorMessage: true,
      error: "Saisir une date.",
    }
    for (const c of LOAD_IN)
      ws.getCell(`${c}${r}`).dataValidation = {
        type: "decimal",
        operator: "greaterThanOrEqual",
        allowBlank: true,
        formulae: [0],
        showErrorMessage: true,
        error: "Saisir un nombre de jours-hommes, 0 ou plus.",
      }

    if (data) {
      ws.getCell(`A${r}`).value = data.per
      ws.getCell(`B${r}`).value = data.step
      ws.getCell(`C${r}`).value = data.type
      if (data.weeks) ws.getCell(`D${r}`).value = data.weeks
      if (data.start) ws.getCell(`E${r}`).value = data.start
      if (data.with) ws.getCell(`F${r}`).value = data.with
      if (data.reest) ws.getCell(`G${r}`).value = data.reest
      if (data.delivered) ws.getCell(`H${r}`).value = data.delivered
      ws.getCell(`I${r}`).value = data.scope ?? "Initial"
      if (data.status) ws.getCell(`J${r}`).value = data.status
      if (data.issue) ws.getCell(`AU${r}`).value = data.issue
      if (data.learning) ws.getCell(`AV${r}`).value = data.learning
      if (data.note) ws.getCell(`B${r}`).note = data.note
      ;(data.load ?? []).forEach((v, k) => v && (ws.getCell(`${LOAD_IN[k]}${r}`).value = v))
    }
    ws.getRow(r).height = 24
  }
  ruleRows(ws, FIRST, LAST, 1, num("AW"))

  // Grid formatting (first matching rule wins in Google Sheets)
  const g = `${GRID_FIRST}${FIRST}:${GRID_LAST}${LAST}`
  const gc = `${GRID_FIRST}$8`
  const inBar = `$${H.actif}${FIRST}=1,$${H.rs}${FIRST}>0,${gc}>=$${H.rs}${FIRST},${gc}<=$${H.barEnd}${FIRST}`
  let prio = 10
  cf(ws, g, `AND(${inBar},$I${FIRST}="Ajout - à valider")`, fillStyle(ORANGE), prio++)
  cf(
    ws,
    g,
    `AND($${H.actif}${FIRST}=1,$H${FIRST}="",${gc}>$${H.le}${FIRST},${gc}<=$${H.re}${FIRST})`,
    fillStyle(ORANGE, { font: { color: { argb: ORANGE_TXT } } }),
    prio++,
  )
  cf(
    ws,
    g,
    `AND(${inBar},${gc}>$${H.po}${FIRST})`,
    fillStyle(SLIP, { font: { color: { argb: RED_TXT } } }),
    prio++,
  )
  cf(ws, g, `AND(${inBar},$H${FIRST}<>"")`, fillStyle(GREEN), prio++)
  cf(ws, g, `AND(${inBar},$${H.rs}${FIRST}<=$K$5)`, fillStyle(DOING), prio++)
  cf(ws, g, `AND(${inBar})`, fillStyle(PLANNED), prio++)
  cf(ws, g, `ISNUMBER(SEARCH("◆",${GRID_FIRST}$7))`, fillStyle(MILESTONE), prio++)
  cf(ws, g, `ISNUMBER(SEARCH("⏸",${GRID_FIRST}$7))`, fillStyle(BREAK_FILL), prio++)

  // A step starts on its own date or with a step above it, never both: red on Début and Démarre avec.
  const startConflict =
    `OR(AND($E${FIRST}<>"",$F${FIRST}<>""),` +
    `AND($F${FIRST}<>"",COUNTIF($B$${FIRST - 1}:$B${FIRST - 1},$F${FIRST})=0))`
  cf(ws, `E${FIRST}:F${LAST}`, startConflict, fillStyle(RED), prio++)
  const statusRef = `J${FIRST}:J${LAST}`
  // On track is the normal case: no colour.
  cf(ws, statusRef, `$J${FIRST}="Risque (avec mesure)"`, fillStyle(ORANGE), prio++)
  cf(ws, statusRef, `$J${FIRST}="Risque (sans mesure)"`, fillStyle(RED), prio++)
  const readRef = `P${FIRST}:P${LAST}`
  cf(ws, readRef, `$P${FIRST}="Livré à l'heure"`, fillStyle(GREEN), prio++)
  cf(ws, readRef, `OR($P${FIRST}="Livré en retard",$P${FIRST}="Risque (sans mesure)")`, fillStyle(RED), prio++)
  cf(
    ws,
    readRef,
    `LEFT($P${FIRST},6)="Glisse"`,
    fillStyle(ORANGE, { font: { bold: true } }),
    prio++,
  )
  cf(ws, readRef, `LEFT($P${FIRST},6)="Risque"`, fillStyle(ORANGE), prio++)
  cf(
    ws,
    `A${FIRST}:B${LAST}`,
    `$I${FIRST}="Ajout - à valider"`,
    fillStyle(ORANGE, { font: { bold: true, color: { argb: ORANGE_TXT } } }),
    prio++,
  )
  cf(
    ws,
    `A${FIRST}:P${LAST}`,
    `$I${FIRST}="Ajout - refusé"`,
    { font: { strike: true, color: { argb: STRUCK } } },
    prio++,
  )

  // The first step of a périmètre carries its name in bold, so a group of steps reads as a block.
  cf(
    ws,
    `A${FIRST}:A${LAST}`,
    `AND($A${FIRST}<>"",$A${FIRST}<>$A${FIRST - 1})`,
    { font: { bold: true } },
    prio++,
  )

  // Milestones
  ws.getCell(`A${MS_FIRST - 2}`).value = "Jalons business"
  ws.getCell(`A${MS_FIRST - 2}`).font = { bold: true, size: SIZE.section }
  header(ws.getCell(`A${MS_FIRST - 1}`), "Jalon", "left")
  header(ws.getCell(`B${MS_FIRST - 1}`), "Semaine")
  ws.mergeCells(`C${MS_FIRST - 1}:H${MS_FIRST - 1}`)
  header(ws.getCell(`C${MS_FIRST - 1}`), "Périmètres requis (séparés par des virgules)", "left")
  ws.mergeCells(`I${MS_FIRST - 1}:K${MS_FIRST - 1}`)
  header(ws.getCell(`I${MS_FIRST - 1}`), "État", "left")
  for (let r = MS_FIRST; r <= MS_LAST; r++) {
    ws.mergeCells(`C${r}:H${r}`)
    ws.mergeCells(`I${r}:K${r}`)
    for (const c of ["A", "B", "C"]) {
      ws.getCell(`${c}${r}`).font = { color: { argb: INPUT_FONT } }
      ws.getCell(`${c}${r}`).fill = solid(INPUT_FILL)
    }
    ws.getCell(`B${r}`).numFmt = "dd/mm/yy"
    // Hidden helpers: the milestone's Monday, its required périmètres, and how many of their steps are on time.
    const m = (k) => `$${MS[k]}${r}`
    const required = `(${rng(H.actif)}=1)*ISNUMBER(SEARCH(","&${rng("A")}&",",${m("requis")}))`
    ws.getCell(`${MS.lundi}${r}`).value = f(
      `IF(AND($A${r}<>"",ISNUMBER($B${r})),${mon(`$B${r}`)},0)`,
    )
    ws.getCell(`${MS.lundi}${r}`).numFmt = DATE_FMT
    ws.getCell(`${MS.requis}${r}`).value = f(
      `","&SUBSTITUTE(SUBSTITUTE($C${r},", ",",")," ,",",")&","`,
    )
    ws.getCell(`${MS.nb}${r}`).value = f(`SUMPRODUCT(${required})`)
    ws.getCell(`${MS.livrees}${r}`).value = f(
      `SUMPRODUCT(${required}*(${rng(H.dw)}>0)*(${rng(H.dw)}<=${m("lundi")}))`,
    )
    ws.getCell(`${MS.prevues}${r}`).value = f(
      `SUMPRODUCT(${required}*(${rng(H.re)}<=${m("lundi")}))`,
    )
    ws.getCell(`I${r}`).value = f(
      `IFS(${m("lundi")}=0,"",\n` +
        `${m("nb")}=0,"⚠ aucun périmètre requis trouvé",\n` +
        `${m("livrees")}=${m("nb")},"✔ tenu",\n` +
        `${m("lundi")}<Semaine_courante,"✖ manqué",\n` +
        `${m("prevues")}=${m("nb")},"En bonne voie",\n` +
        `TRUE,"⚠ prévision après le jalon")`,
    )
  }
  const msHeads = {
    lundi: "Semaine (lundi)",
    requis: "Périmètres requis (liste)",
    nb: "Étapes requises",
    livrees: "Livrées à temps",
    prevues: "Prévues à temps",
  }
  for (const [k, t] of Object.entries(msHeads)) header(ws.getCell(`${MS[k]}${MS_FIRST - 1}`), t)
  cf(ws, `I${MS_FIRST}:I${MS_LAST}`, `LEFT($I${MS_FIRST},1)="✔"`, fillStyle(GREEN), prio++)
  cf(
    ws,
    `I${MS_FIRST}:I${MS_LAST}`,
    `OR(LEFT($I${MS_FIRST},1)="✖",LEFT($I${MS_FIRST},1)="⚠")`,
    fillStyle(RED),
    prio++,
  )

  ruleRows(ws, MS_FIRST, MS_LAST, 1, num("K"))

  // Hidden summary of the whole plan, one line read by the Vue d'ensemble (same tests as the grid colours above).
  ws.getCell(`A${SUM_ROW - 1}`).value = SUM_MARK
  ws.getCell(`B${SUM_ROW}`).value = "En C, les rouges. Dans les semaines, leur état"
  ws.getCell(`B${SUM_ROW + 1}`).value = "En C, les oranges. Dans les semaines, leur symbole"
  ws.getCell(`B${SUM_ROW + 2}`).value = "En C, le pourquoi. Dans les semaines, les jalons"
  const R = (k) => rng(H[k])
  for (let c = G0; c <= GN; c++) {
    const L = col(c)
    const w = `${L}$8`
    const inBarA = `(${R("actif")}=1)*(${R("rs")}>0)*(${w}>=${R("rs")})*(${w}<=${R("barEnd")})`
    const orangeA =
      `((${inBarA}*(${rng("I")}="Ajout - à valider"))+` +
      `((${R("actif")}=1)*(${rng("H")}="")*(${w}>${R("le")})*(${w}<=${R("re")}))>0)`
    ws.getCell(`${L}${SUM_ROW}`).value = fArray(
      `MAX(IF(${orangeA},4,\nIF(${inBarA}*(${w}>${R("po")}),5,\nIF(${inBarA}*(${rng("H")}<>""),2,\nIF(${inBarA}*(${R("rs")}<=$K$5),3,\nIF(${inBarA},1,0))))))`,
      `${L}${SUM_ROW}`,
    )
    const has = (s) => `COUNTIF(${L}$${FIRST}:${L}$${LAST},"*${s}*")>0,"${s}"`
    ws.getCell(`${L}${SUM_ROW + 1}`).value = f(
      `IFS(${has("▲")},${has("△")},${has("◯")},${has("⬤")},TRUE,"")`,
    )
    ws.getCell(`${L}${SUM_ROW + 2}`).value = f(`IF(ISNUMBER(SEARCH("◆",${L}$7)),"◆","")`)
  }
  const msBad = `$I$${MS_FIRST}:$I$${MS_LAST}`
  ws.getCell(`C${SUM_ROW}`).value = f(
    `COUNTIF(${R("grav")},2)+COUNTIF(${msBad},"✖*")+COUNTIF(${msBad},"⚠*")`,
  )
  ws.getCell(`C${SUM_ROW + 1}`).value = f(`COUNTIF(${R("grav")},1)`)
  // Pourquoi: a red step, else a red milestone, else an orange step, so it always explains the worst colour of État.
  const badMs = `COUNTIF(${msBad},"✖*")+COUNTIF(${msBad},"⚠*")`
  const stepWhy = (g) =>
    `XLOOKUP(${g},${R("grav")},${rng("A")}&", "&${rng("B")}&CHAR(10)&${R("raison")})`
  ws.getCell(`C${SUM_ROW + 2}`).value = fArray(
    `IFS(MAX(${R("grav")})=2,${stepWhy(2)},\n` +
      `${badMs}>0,INDEX(FILTER("Jalon "&$A$${MS_FIRST}:$A$${MS_LAST}&CHAR(10)&${msBad},(LEFT(${msBad},1)="✖")+(LEFT(${msBad},1)="⚠")),1),\n` +
      `MAX(${R("grav")})=1,${stepWhy(1)},\n` +
      `TRUE,"")`,
    `C${SUM_ROW + 2}`,
  )
  for (let r = SUM_ROW - 1; r <= SUM_ROW + 2; r++) ws.getRow(r).hidden = true
  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 8, zoomScale: 90 }]
}

// Rows of the Consolidé tab: the week axis, the three sections, the list of tabs, then hidden calculations.
const W0 = num("H")
const WN = W0 + WEEKS - 1
const WF = col(W0)
const WL = col(WN)
const NM = CAPACITY.length
const BLOCK = NM + 2
const AXIS_MONTHS = 6
// Hidden: 1 when the week is inside the capacity period, then the Monday of each week.
const IN = 7
const DT = 8
const S1 = 10
const S2 = S1 + 4 * 3 + 3
const S3 = S2 + 4 * BLOCK + 2
const S3_FIRST = S3 + 1
const TAB_COUNT = 15
const S3_LAST = S3 + TAB_COUNT * 4
const TAB_HEAD = S3_LAST + 3
const TAB_FIRST = TAB_HEAD + 1
const TAB_LAST = TAB_FIRST + TAB_COUNT - 1
const S2B = TAB_LAST + 4
// Hidden: each period week's share of the period capacity, by working days (1 for a full week, 0 outside the period).
const WDAYS = S2B - 2
const OFF = S2B - S2

const modele = wb.addWorksheet("_Modèle", { properties: { tabColor: { argb: "FFBFBFBF" } } })
buildBinome(modele, { title: "Nom du binôme", metier: "", lead: "", rows: [] })
for (const duo of DATA.duos) {
  const ws = wb.addWorksheet(duo.tab, { properties: { tabColor: { argb: INPUT_FONT } } })
  buildBinome(ws, { title: duo.tab, metier: duo.metier, lead: duo.lead, rows: duo.rows })
}

const TEST = process.env.TEST === "1"
if (TEST)
  (await import("./fixture.mjs")).default({
    wb,
    buildBinome,
    params,
    arb,
    conso,
    metiers: CAPACITY.map((c) => c[0]),
    firstFreeTab: TAB_FIRST + DATA.duos.length,
  })

// ---------------------------------------------------------------- Consolidé
conso.getColumn("A").width = 16
conso.getColumn("B").width = 26
for (const c of ["C", "D", "E", "F", "G"]) conso.getColumn(c).width = 10
for (let c = W0; c <= WN; c++) conso.getColumn(c).width = 5.2
conso.getRow(1).height = 30
conso.getCell("A1").value = "Charge et capacité de la tech"
conso.getCell("A1").font = { bold: true, size: SIZE.title }
// Row 2: the key, each entry on the fill it explains.
const CONSO_KEY = [
  ["A", "B", "🔴 Rupture de capacité : toute la tech est à court.", RED],
  ["C", "G", "🟠 Rupture de charge : demande sous le seuil (rien de prêt).", ORANGE],
  [WF, col(W0 + 10), "🟠 Renfort à discuter : un métier dépasse son budget de la période (cumul).", ORANGE],
  [col(W0 + 11), col(W0 + 18), "🟢 Peut aider : budget pas encore planifié.", GREEN],
]
for (const [from, to, text, fill] of CONSO_KEY) {
  conso.mergeCells(`${from}2:${to}2`)
  conso.getCell(`${from}2`).value = text
  conso.getCell(`${from}2`).font = { size: SIZE.small }
  conso.getCell(`${from}2`).fill = solid(fill)
  conso.getCell(`${from}2`).border = { left: line(WHITE, "medium") }
}
conso.getRow(2).height = 22
conso.getCell("A3").value = "Seuil de charge"
conso.getCell("B3").value = f("Seuil_charge")
conso.getCell("B3").numFmt = "0%"
conso.getCell("C3").value = "Ajouts à valider comptés"
conso.getCell("F3").value = f("Compter_ajouts_a_valider")
conso.getCell("A4").value = "Semaine courante"
conso.getCell("B4").value = f("Semaine_courante")
conso.getCell("B4").numFmt = "dd/mm/yy"
for (const a of ["A3", "C3", "A4"])
  conso.getCell(a).font = { size: SIZE.small, color: { argb: GREY_TXT } }
for (const a of ["B3", "F3", "B4"]) {
  conso.getCell(a).font = { bold: true }
  conso.getCell(a).alignment = { horizontal: "left" }
}
// The list of tabs sits below the sections: its health is summed up here, next to the settings.
const tabStates = `$E$${TAB_FIRST}:$E$${TAB_LAST}`
conso.mergeCells("C4:G4")
conso.getCell("C4").value = f(
  `"Onglets lus : "&COUNTIF(${tabStates},"OK")&IF(COUNTIF(${tabStates},"⚠*")>0,", à corriger : "&COUNTIF(${tabStates},"⚠*")&" (section 4)","")`,
)
conso.getCell("C4").font = { size: SIZE.small, color: { argb: GREY_TXT } }
cf(
  conso,
  "C4:G4",
  `ISNUMBER(SEARCH("corriger",$C$4))`,
  fillStyle(RED, { font: { bold: true, color: { argb: RED_TXT } } }),
  1,
)

conso.getCell(`G${IN}`).value = "Dans la période"
conso.getCell(`G${DT}`).value = "Semaine (lundi)"
conso.getCell(`G${WDAYS}`).value = "Part de capacité (jours ouvrés)"
conso.getRow(WDAYS).hidden = true
for (let c = W0; c <= WN; c++) {
  const L = col(c)
  conso.getCell(`${L}${WDAYS}`).value = f(
    `IF(${L}$${IN}=0,0,NETWORKDAYS(${L}$${DT},${L}$${DT}+4,Feries_date)*Nb_semaines/NETWORKDAYS(${mon("Periode_debut")},${mon("Periode_fin")}+4,Feries_date))`,
  )
  conso.getCell(`${L}${WDAYS}`).numFmt = "0.00"
  conso.getCell(`${L}${IN}`).value = f(
    `IF(AND(${L}$${DT}>=${mon("Periode_debut")},${L}$${DT}<=${mon("Periode_fin")}),1,0)`,
  )
  conso.getCell(`${L}${DT}`).value = c === W0 ? f(mon("Axe_debut")) : f(`${col(c - 1)}${DT}+7`)
  conso.getCell(`${L}${DT}`).numFmt = "dd/mm"
  // Month names, and ▼ on the current week as on the binôme tabs.
  const month =
    c === W0
      ? `TEXT(${L}$${DT},"mmm")`
      : `IF(MONTH(${L}$${DT})<>MONTH(${col(c - 1)}$${DT}),TEXT(${L}$${DT},"mmm"),"")`
  conso.getCell(`${L}${AXIS_MONTHS}`).value = f(`IF(${L}$${DT}=Semaine_courante,"▼",${month})`)
  conso.getCell(`${L}${AXIS_MONTHS}`).font = { size: SIZE.small, bold: true }
}
conso.getRow(IN).hidden = true
conso.getRow(DT).hidden = true
let consoPrio = 2
const markCurrentWeek = (row) =>
  cf(
    conso,
    `${WF}${row}:${WL}${row}`,
    `${WF}$${DT}=$B$4`,
    fillStyle(NOW_HEAD, { font: { bold: true, color: { argb: WHITE } } }),
    consoPrio++,
  )
markCurrentWeek(AXIS_MONTHS)

// List of the binôme tabs (section 4)
conso.getCell(`A${TAB_HEAD - 1}`).value =
  "4. Onglets des binômes : écrire le nom exact de chaque onglet, puis vérifier que l'état affiche OK"
conso.getCell(`A${TAB_HEAD - 1}`).font = { bold: true, size: SIZE.section }
header(conso.getCell(`A${TAB_HEAD}`), "Onglet du binôme", "left")
header(conso.getCell(`B${TAB_HEAD}`), "Métier", "left")
conso.mergeCells(`B${TAB_HEAD}:D${TAB_HEAD}`)
header(conso.getCell(`E${TAB_HEAD}`), "État", "left")
conso.mergeCells(`E${TAB_HEAD}:G${TAB_HEAD}`)
conso.getRow(TAB_HEAD).height = 30
for (let r = TAB_FIRST; r <= TAB_LAST; r++) {
  conso.getCell(`A${r}`).font = { color: { argb: INPUT_FONT }, bold: true }
  conso.getCell(`A${r}`).fill = solid(INPUT_FILL)
  conso.mergeCells(`B${r}:D${r}`)
  conso.mergeCells(`E${r}:G${r}`)
  conso.getCell(`B${r}`).value = f(`IF($A${r}="","",IFERROR(INDIRECT("'"&$A${r}&"'!D1"),""))`)
  conso.getCell(`E${r}`).value = f(
    `IFS($A${r}="","",\nISERROR(INDIRECT("'"&$A${r}&"'!A1")),"⚠ onglet introuvable",\nCOUNTIF(Metiers,$B${r})=0,"⚠ métier inconnu",\nTRUE,"OK")`,
  )
}
DATA.duos.forEach((duo, i) => (conso.getCell(`A${TAB_FIRST + i}`).value = duo.tab))
cf(conso, `E${TAB_FIRST}:E${TAB_LAST}`, `LEFT($E${TAB_FIRST},1)="⚠"`, fillStyle(RED), consoPrio++)
ruleRows(conso, TAB_FIRST, TAB_LAST, 1, 7)

const sectionHeader = (row, labels, title, titleRow = row - 1, textCols = 2) => {
  conso.getCell(`A${titleRow}`).value = title
  conso.getCell(`A${titleRow}`).font = { bold: true, size: SIZE.section }
  labels.forEach((l, i) => header(conso.getCell(row, i + 1), l, i < textCols ? "left" : "center"))
  for (let c = W0; c <= WN; c++) {
    const L = col(c)
    conso.getCell(`${L}${row}`).value = f(`${L}$${DT}`)
    header(conso.getCell(`${L}${row}`), conso.getCell(`${L}${row}`).value)
    conso.getCell(`${L}${row}`).numFmt = "dd"
  }
  conso.getRow(row).height = 30
  markCurrentWeek(row)
}
// Hairlines of a section's rows, a border set afterwards (end of an expertise) replacing only its side.
const ruleSection = (r1, r2) => {
  ruleRows(conso, r1, r2, 1, WN)
  for (let r = r1; r <= r2; r++)
    for (let c = W0; c <= WN; c++) {
      const cell = conso.getCell(r, c)
      cell.border = { ...cell.border, left: line() }
    }
}
const underline = (row, border) => {
  for (let c = 1; c <= WN; c++) {
    const cell = conso.getCell(row, c)
    cell.border = { ...cell.border, bottom: border }
  }
}
const s3Weekly = (L) => `${L}$${S3_FIRST}:${L}$${S3_LAST}`
const periodSum = (r) => `SUMPRODUCT($${WF}$${IN}:$${WL}$${IN},${WF}${r}:${WL}${r})`
const weekCell = (cell, grey) => {
  cell.numFmt = LOAD_FMT
  cell.font = { size: SIZE.dense, color: { argb: grey ? GREY_TXT : INK } }
  cell.alignment = { horizontal: "center", vertical: "middle" }
}
const CAP_COLS = ["F", "G", "H", "I"]
const BOLD_RED = { bold: true, color: { argb: RED_TXT } }
const BOLD_ORANGE = { bold: true, color: { argb: ORANGE_TXT } }

// Section 1: pooled capacity, where the red capacity break is judged
sectionHeader(
  S1 - 1,
  ["Expertise", "Ligne", "Allocation", "", "Capa/sem.", "Planifié période", "% alloc."],
  "1. Toute la tech : ruptures de capacité et de charge",
  AXIS_MONTHS,
)
ruleSection(S1, S1 + 11)
EXPERTISES.forEach((e, k) => {
  const rd = S1 + k * 3
  const rc = rd + 1
  const rs = rd + 2
  for (const [r, l] of [
    [rd, "Demande"],
    [rc, "Capacité"],
    [rs, "Solde"],
  ]) {
    conso.getCell(`A${r}`).value = e
    conso.getCell(`B${r}`).value = l
    conso.getCell(`A${r}`).font = {
      bold: r === rd,
      color: r === rd ? undefined : { argb: WHITE },
    }
  }
  conso.getCell(`C${rd}`).value = f(`${C}!$${CAP_COLS[k]}$${CAP_TOTAL}`)
  conso.getCell(`E${rd}`).value = f(`IF(Nb_semaines>0,$C${rd}/Nb_semaines,0)`)
  conso.getCell(`E${rd}`).numFmt = "0.0"
  conso.getCell(`F${rd}`).value = f(periodSum(rd))
  conso.getCell(`F${rd}`).numFmt = "0.0"
  conso.getCell(`G${rd}`).value = f(`IF($C${rd}=0,"",$F${rd}/$C${rd})`)
  conso.getCell(`G${rd}`).numFmt = "0%"
  for (let c = W0; c <= WN; c++) {
    const L = col(c)
    conso.getCell(`${L}${rd}`).value = f(
      `SUMIFS(${s3Weekly(L)},$C$${S3_FIRST}:$C$${S3_LAST},$A${rd})`,
    )
    conso.getCell(`${L}${rc}`).value = f(`IF(${L}$${IN}=1,$E${rd}*${L}$${WDAYS},"")`)
    conso.getCell(`${L}${rs}`).value = f(`IF(${L}${rc}="","",${L}${rc}-${L}${rd})`)
    for (const r of [rd, rc, rs]) weekCell(conso.getCell(`${L}${r}`), r === rc)
  }
  underline(rs, line(RULE_STRONG))
})
const s1 = `${WF}${S1}:${WL}${S1 + 11}`
cf(
  conso,
  s1,
  `AND($B${S1}="Demande",ISNUMBER(${WF}${S1 + 1}),${WF}${S1}>${WF}${S1 + 1}+0.0001)`,
  fillStyle(RED, { font: BOLD_RED }),
  consoPrio++,
)
cf(
  conso,
  s1,
  `AND($B${S1}="Demande",ISNUMBER(${WF}${S1 + 1}),${WF}${S1 + 1}>0,${WF}${S1}<${WF}${S1 + 1}*$B$3)`,
  fillStyle(ORANGE),
  consoPrio++,
)
cf(
  conso,
  s1,
  `AND($B${S1}="Solde",ISNUMBER(${WF}${S1}),${WF}${S1}<-0.0001)`,
  fillStyle(RED, { font: BOLD_RED }),
  consoPrio++,
)
cf(conso, `G${S1}:G${S1 + 11}`, `AND(ISNUMBER($G${S1}),$G${S1}>1)`, fillStyle(RED), consoPrio++)

// Section 2: per expertise, each métier's budget for the period (after accepted arbitrages)
sectionHeader(
  S2 - 1,
  ["Expertise", "Métier", "Allocation", "Renforts", "Planifié période", "Reste", "% alloc."],
  "2. Par expertise et par métier : budget de la période (🟠 renfort à discuter, 🟢 peut aider)",
)
ruleSection(S2, S2 + 4 * BLOCK - 1)
conso.getCell(`D${S2 - 1}`).note =
  "Jours reçus en renfort moins jours donnés en renfort sur la période (renforts acceptés)."
conso.getCell(`F${S2 - 1}`).note =
  "Allocation + renforts − planifié. Négatif : le métier dépasse son budget et doit discuter d'un renfort. Positif : ce budget n'est pas encore planifié, donc ces personnes peuvent aider une autre équipe."
EXPERTISES.forEach((e, k) => {
  const first = S2 + k * BLOCK
  const last = first + NM - 1
  CAPACITY.forEach((_, i) => {
    const r = first + i
    const rb = r + OFF
    conso.getCell(`A${r}`).value = e
    conso.getCell(`A${r}`).font = {
      bold: i === 0,
      color: i === 0 ? undefined : { argb: WHITE },
    }
    conso.getCell(`B${r}`).value = f(`${C}!$A$${CAP_FIRST + i}`)
    conso.getCell(`C${r}`).value = f(`${C}!$${CAP_COLS[k]}$${CAP_FIRST + i}`)
    conso.getCell(`C${r}`).numFmt = '0;-0;"—"'
    conso.getCell(`D${r}`).value = f(`${periodSum(rb)}-$C${r}`)
    conso.getCell(`D${r}`).numFmt = '+0.0;-0.0;""'
    conso.getCell(`E${r}`).value = f(periodSum(r))
    conso.getCell(`E${r}`).numFmt = '0.0;-0.0;"—"'
    conso.getCell(`F${r}`).value = f(`$C${r}+$D${r}-$E${r}`)
    conso.getCell(`F${r}`).numFmt = '+0.0;-0.0;"—"'
    conso.getCell(`G${r}`).value = f(
      `IF($C${r}+$D${r}<=0,IF($E${r}>0,"hors alloc.",""),$E${r}/($C${r}+$D${r}))`,
    )
    conso.getCell(`G${r}`).numFmt = "0%"
    // hidden mirror row: weekly share after accepted renforts (summed over the period, it gives the Renforts column)
    conso.getCell(`A${rb}`).value = e
    conso.getCell(`B${rb}`).value = f(`$B${r}`)
    conso.getCell(`C${rb}`).value = f(`IF(COUNTIF($B$${TAB_FIRST}:$B$${TAB_LAST},$B${r})>0,1,0)`)
    conso.getCell(`D${rb}`).value = f(`IF(Nb_semaines>0,$C${r}/Nb_semaines,0)`)
    for (let c = W0; c <= WN; c++) {
      const L = col(c)
      conso.getCell(`${L}${r}`).value = f(
        `SUMIFS(${s3Weekly(L)},$B$${S3_FIRST}:$B$${S3_LAST},$B${r},$C$${S3_FIRST}:$C$${S3_LAST},$A${r})`,
      )
      weekCell(conso.getCell(`${L}${r}`))
      conso.getCell(`${L}${rb}`).value = f(
        `${L}$${WDAYS}*$D${rb}\n+${arbNet(`$A${rb}`, `$B${rb}`, `${L}$${DT}`)}`,
      )
      conso.getCell(`${L}${rb}`).numFmt = "0.00"
    }
  })
  const rn = last + 1
  const rv = last + 2
  conso.getCell(`B${rn}`).value = `${e} : renforts à discuter`
  conso.getCell(`B${rv}`).value = `${e} : peut aider (binômes saisis)`
  for (const r of [rn, rv]) conso.getCell(`B${r}`).font = { bold: true, size: SIZE.small }
  const blk = (c) => `$${c}$${first}:$${c}$${last}`
  const has = `$C$${first + OFF}:$C$${last + OFF}`
  conso.getCell(`F${rn}`).value = f(`-SUMPRODUCT((${blk("F")}<0)*(-${blk("F")}))`)
  conso.getCell(`F${rv}`).value = f(`SUMPRODUCT(${has}*(${blk("F")}>0)*${blk("F")})`)
  for (const r of [rn, rv]) conso.getCell(`F${r}`).numFmt = '+0.0;-0.0;"—"'
  underline(rv, line(RULE_STRONG, "medium"))
})
const s2Last = S2 + 4 * BLOCK - 1
const s2 = `${WF}${S2}:${WL}${s2Last}`
cf(
  conso,
  s2,
  `AND($A${S2}<>"",${WF}$${IN}=1,${WF}${S2}>0,SUMPRODUCT($${WF}$${IN}:${WF}$${IN},$${WF}${S2}:${WF}${S2})>$C${S2}+$D${S2}+0.0001)`,
  fillStyle(ORANGE, { font: BOLD_ORANGE }),
  consoPrio++,
)
const resteRef = `F${S2}:F${s2Last}`
cf(
  conso,
  resteRef,
  `AND(ISNUMBER($F${S2}),$F${S2}<-0.0001)`,
  fillStyle(ORANGE, { font: BOLD_ORANGE }),
  consoPrio++,
)
cf(
  conso,
  resteRef,
  `AND(ISNUMBER($F${S2}),$F${S2}>0.0001,OR($C${S2 + OFF}=1,ISNUMBER(SEARCH("peut aider",$B${S2}))))`,
  fillStyle(GREEN),
  consoPrio++,
)
cf(
  conso,
  `G${S2}:G${s2Last}`,
  `OR($G${S2}="hors alloc.",AND(ISNUMBER($G${S2}),$G${S2}>1))`,
  fillStyle(ORANGE, { font: BOLD_ORANGE }),
  consoPrio++,
)

// Section 3: per binôme (source)
sectionHeader(
  S3,
  ["Onglet", "Métier", "Expertise", "", "", "Planifié période", ""],
  "3. Charge par binôme (lue dans chaque onglet)",
  S3 - 1,
  3,
)
ruleSection(S3_FIRST, S3_LAST)
for (let t = 0; t < TAB_COUNT; t++) {
  EXPERTISES.forEach((e, k) => {
    const r = S3_FIRST + t * 4 + k
    conso.getCell(`A${r}`).value = f(`IF($A$${TAB_FIRST + t}="","",$A$${TAB_FIRST + t})`)
    conso.getCell(`B${r}`).value = f(`IF($A$${TAB_FIRST + t}="","",$B$${TAB_FIRST + t})`)
    conso.getCell(`C${r}`).value = f(`IF($A$${TAB_FIRST + t}="","","${e}")`)
    conso.getCell(`F${r}`).value = f(periodSum(r))
    conso.getCell(`F${r}`).numFmt = '0.0;-0.0;""'
    for (let c = W0; c <= WN; c++) weekCell(conso.getCell(`${col(c)}${r}`))
  })
  // One formula per binôme: its four load rows, read as a block from its tab.
  const r0 = S3_FIRST + t * 4
  conso.getCell(`${WF}${r0}`).value = fArray(
    `IF($A${r0}="",0,IFERROR(INDIRECT("'"&$A${r0}&"'!$${GRID_FIRST}$2:$${GRID_LAST}$5"),0))`,
    `${WF}${r0}:${WL}${r0 + 3}`,
  )
}
conso.getCell(`A${S2B - 1}`).value =
  "Calcul : capacité hebdomadaire par métier après renforts acceptés"
for (let r = S2B - 1; r < S2B + 4 * BLOCK; r++) conso.getRow(r).hidden = true
conso.views = [{ state: "frozen", xSplit: 7, ySplit: 4, zoomScale: 90 }]

// ---------------------------------------------------------------- Vue d'ensemble
// One line per binôme, worst first: a hidden source block reads each tab's summary rows (SUM_ROW),
// and one SORT formula fills the visible block. The week colours read the sorted codes on the same row.
const V_FIRST = 5
const V_LAST = V_FIRST + TAB_COUNT - 1
const V_SRC = V_LAST + 4
const V_SRC_LAST = V_SRC + TAB_COUNT - 1
const VW0 = num("E")
const VWN = VW0 + WEEKS - 1
const VWF = col(VW0)
const VWL = col(VWN)
const V_RED = col(VWN + 1)
const V_ORANGE = col(VWN + 2)
const V_NOW = col(VWN + 3)
const VC0 = VWN + 4
const VCF = col(VC0)
const VCL = col(VC0 + WEEKS - 1)
// Row of each tab's summary label, so rows inserted or deleted above it don't lose the tab.
const V_MARK = col(VC0 + WEEKS)
const CO = `'${CONSO_TAB}'`

vue.getColumn("A").width = 22
vue.getColumn("B").width = 16
vue.getColumn("C").width = 12
vue.getColumn("D").width = 46
for (let c = VW0; c <= VWN; c++) vue.getColumn(c).width = 4.8
for (let c = VWN + 1; c <= VC0 + WEEKS; c++) vue.getColumn(c).hidden = true
vue.getRow(1).height = 30
vue.getCell("A1").value = "Vue d'ensemble des macroplans"
vue.getCell("A1").font = { bold: true, size: SIZE.title }
// Row 2: the key, as on the binôme tabs.
const VUE_KEY = [
  ["A", "D", "Triée par nombre d'étapes en rouge, puis en orange. Le détail est dans l'onglet de chaque binôme.", null],
  [5, "au-delà de ◯", SLIP],
  [5, "à décider", ORANGE],
  [4, "en cours", DOING],
  [4, "livré", GREEN],
  [4, "prévu", PLANNED],
  [4, "◆ jalon", MILESTONE],
]
vue.mergeCells("A2:D2")
vue.getCell("A2").value = VUE_KEY[0][2]
vue.getCell("A2").font = { size: SIZE.small, color: { argb: GREY_TXT } }
let vk = VW0
for (const [span, text, fill] of VUE_KEY.slice(1)) {
  const a = `${col(vk)}2`
  vue.mergeCells(`${a}:${col(vk + span - 1)}2`)
  const cell = vue.getCell(a)
  cell.value = text
  cell.font = { size: SIZE.small, color: { argb: fill === SLIP ? RED_TXT : INK } }
  cell.alignment = { horizontal: "center", vertical: "middle" }
  cell.fill = solid(fill)
  cell.border = { left: line(WHITE, "medium") }
  vk += span
}
vue.getRow(2).height = 22
// Hidden: the current week, for the conditional formats (they cannot read a named range).
vue.getCell(`${V_NOW}1`).value = f("Semaine_courante")
vue.getCell(`${V_NOW}1`).numFmt = "dd/mm/yy"
for (let c = VW0; c <= VWN; c++) {
  const L = col(c)
  vue.getCell(`${L}4`).value = c === VW0 ? f(mon("Axe_debut")) : f(`${col(c - 1)}4+7`)
  header(vue.getCell(`${L}4`), vue.getCell(`${L}4`).value)
  vue.getCell(`${L}4`).numFmt = "dd"
  const month =
    c === VW0
      ? `TEXT(${L}$4,"mmm")`
      : `IF(MONTH(${L}$4)<>MONTH(${col(c - 1)}$4),TEXT(${L}$4,"mmm"),"")`
  vue.getCell(`${L}3`).value = f(`IF(${L}$4=Semaine_courante,"▼",${month})`)
  vue.getCell(`${L}3`).font = { size: SIZE.small, bold: true }
}
;["Binôme", "Métier", "État", "Problèmes"].forEach((t, i) =>
  header(vue.getCell(4, i + 1), t, "left"),
)
vue.getRow(4).height = 30

// Hidden source block, one row per slot of the Consolidé list (section 4).
vue.getCell(`A${V_SRC - 1}`).value = "Calcul : lecture des onglets des binômes, avant le tri"
for (let t = 0; t < TAB_COUNT; t++) {
  const r = V_SRC + t
  const slot = TAB_FIRST + t
  const mark = `$${V_MARK}${r}`
  const at = (c, k) => `INDIRECT("'"&$A${r}&"'!${c}"&(${mark}+${k}))`
  const broken = `OR($A${r}="",${CO}!$E$${slot}<>"OK",${mark}=0)`
  vue.getCell(`A${r}`).value = f(`IF(${CO}!$A$${slot}="","",${CO}!$A$${slot})`)
  vue.getCell(`${V_MARK}${r}`).value = f(
    `IF($A${r}="",0,IFERROR(MATCH("${SUM_MARK}",INDIRECT("'"&$A${r}&"'!A:A"),0),0))`,
  )
  vue.getCell(`B${r}`).value = f(`IF($A${r}="","",${CO}!$B$${slot})`)
  vue.getCell(`${V_RED}${r}`).value = f(`IF($A${r}="","",IF(${broken},999,N(${at("C", 1)})))`)
  vue.getCell(`${V_ORANGE}${r}`).value = f(
    `IF(OR($A${r}="",$${V_RED}${r}=999),0,N(${at("C", 2)}))`,
  )
  vue.getCell(`C${r}`).value = f(
    `IFS($A${r}="","",\n${CO}!$E$${slot}<>"OK",${CO}!$E$${slot},\n$${V_RED}${r}=999,"⚠ onglet à régénérer",\n` +
      `TRUE,TEXTJOIN(", ",TRUE,IF($${V_RED}${r}>0,"🔴 "&$${V_RED}${r},""),IF($${V_ORANGE}${r}>0,"🟠 "&$${V_ORANGE}${r},""),IF($${V_RED}${r}+$${V_ORANGE}${r}=0,"🟢","")))`,
  )
  vue.getCell(`D${r}`).value = f(`IF(OR($A${r}="",$${V_RED}${r}=999),"",${at("C", 3)})`)
  // An invalid address on an empty or broken slot: IFERROR then leaves the weeks blank.
  const tab = `IF(OR($A${r}="",$${V_RED}${r}=999),"#","'"&$A${r}&"'")`
  const row = (k) =>
    `INDIRECT(${tab}&"!${GRID_FIRST}"&(${mark}+${k})&":${GRID_LAST}"&(${mark}+${k}))`
  vue.getCell(`${VWF}${r}`).value = fArray(
    `IFERROR(${row(2)}&${row(3)},"")`,
    `${VWF}${r}:${VWL}${r}`,
  )
  vue.getCell(`${VCF}${r}`).value = fArray(`IFERROR(${row(1)},0)`, `${VCF}${r}:${VCL}${r}`)
}
for (let r = V_SRC - 1; r <= V_SRC_LAST; r++) vue.getRow(r).hidden = true

// Visible block: the source sorted by red count, then orange count, then name.
const src = `$A$${V_SRC}:$${VCL}$${V_SRC_LAST}`
vue.getCell(`A${V_FIRST}`).value = fArray(
  `IFERROR(SORT(FILTER(${src},$A$${V_SRC}:$A$${V_SRC_LAST}<>""),${VWN + 1},FALSE,${VWN + 2},FALSE,1,TRUE),"")`,
  `A${V_FIRST}:${VCL}${V_LAST}`,
)
for (let r = V_FIRST; r <= V_LAST; r++) {
  vue.getRow(r).height = 44
  vue.getCell(`A${r}`).font = { bold: true }
  vue.getCell(`C${r}`).font = { bold: true }
  vue.getCell(`D${r}`).font = { size: SIZE.small }
  vue.getCell(`D${r}`).alignment = { wrapText: true, vertical: "middle" }
  for (let c = VW0; c <= VWN; c++) {
    const cell = vue.getCell(r, c)
    cell.font = { name: SYMBOLS, size: 12, color: { argb: INK } }
    cell.alignment = { horizontal: "center", vertical: "middle" }
    cell.border = { left: line(), bottom: line() }
  }
}
ruleRows(vue, V_FIRST, V_LAST, 1, 4)

let vuePrio = 1
const vueWeeks = `${VWF}${V_FIRST}:${VWL}${V_LAST}`
const code = `${VCF}${V_FIRST}`
cf(vue, `${VWF}3:${VWL}4`, `${VWF}$4=$${V_NOW}$1`, fillStyle(NOW_HEAD, { font: { bold: true, color: { argb: WHITE } } }), vuePrio++)
cf(vue, vueWeeks, `${code}=5`, fillStyle(SLIP, { font: { color: { argb: RED_TXT } } }), vuePrio++)
cf(vue, vueWeeks, `${code}=4`, fillStyle(ORANGE, { font: { color: { argb: ORANGE_TXT } } }), vuePrio++)
cf(vue, vueWeeks, `${code}=3`, fillStyle(DOING), vuePrio++)
cf(vue, vueWeeks, `${code}=2`, fillStyle(GREEN), vuePrio++)
cf(vue, vueWeeks, `${code}=1`, fillStyle(PLANNED), vuePrio++)
cf(vue, vueWeeks, `ISNUMBER(SEARCH("◆",${VWF}${V_FIRST}))`, fillStyle(MILESTONE), vuePrio++)
const etat = `C${V_FIRST}:C${V_LAST}`
cf(vue, etat, `OR(ISNUMBER(SEARCH("🔴",$C${V_FIRST})),LEFT($C${V_FIRST},1)="⚠")`, fillStyle(RED, { font: BOLD_RED }), vuePrio++)
cf(vue, etat, `ISNUMBER(SEARCH("🟠",$C${V_FIRST}))`, fillStyle(ORANGE, { font: BOLD_ORANGE }), vuePrio++)
vue.views = [{ state: "frozen", xSplit: 4, ySplit: 4, zoomScale: 90 }]

// ---------------------------------------------------------------- Lisez-moi
readme.getColumn(1).width = 104
const HEADING = { bold: true, size: SIZE.heading }
const lines = [
  [`Macroplans de la tech ${DATA.org}`, { bold: true, size: 22 }],
  [
    `Chaque binôme tient son macroplan dans son onglet. L'onglet ${CONSO_TAB} compare la charge de tous les binômes à la capacité de la tech.`,
    { size: SIZE.lead, color: { argb: GREY_TXT } },
  ],
  [""],
  ["Les onglets", HEADING],
  [
    "• Capacité : allocation de la période en jours-hommes par métier et par expertise (Backend, Frontend, iOS, Android). Saisir la période et le seuil de rupture de charge.",
  ],
  [
    `• Un onglet par binôme (ex. « ${DATA.duos[0]?.tab ?? "Retail"} ») : son macroplan semaine par semaine, avec la charge de chaque étape par expertise.`,
  ],
  [
    "• Vue d'ensemble : le macroplan de chaque binôme sur une ligne, en commençant par les binômes en difficulté.",
  ],
  [`• ${CONSO_TAB} : la demande de tous les binômes, semaine par semaine, comparée à la capacité.`],
  [
    "• Paramètres : début de l'axe, semaine courante, types d'étape et leur durée par défaut, pauses, jours fériés.",
  ],
  [
    "• Renforts : les aides d'une équipe à une autre, avec les semaines, le nombre de jours et ce que l'équipe qui aide met de côté.",
  ],
  ["• _Modèle : l'onglet vierge à dupliquer pour un nouveau binôme."],
  [""],
  ["Ajouter un binôme", HEADING],
  ["1. Clic droit sur l'onglet « _Modèle », choisir Dupliquer, puis renommer la copie (ex. « Retail »)."],
  [
    "2. Dans la copie : saisir le nom en B1 et choisir le métier en D1 (liste de l'onglet Capacité).",
  ],
  [
    `3. Dans « ${CONSO_TAB} », section 4, écrire le nom exact de l'onglet dans la liste « Onglet du binôme » (colonne A). L'état doit afficher OK.`,
  ],
  [""],
  ["Remplir un macroplan (cellules bleutées)", HEADING],
  [
    "• Une ligne décrit une étape. Le Périmètre regroupe les étapes d'un même livrable (Cadrage, EPIC 1…). Ses étapes s'enchaînent et occupent des lignes qui se suivent.",
  ],
  [
    "• Insérer une étape entre deux autres : clic droit sur le numéro de la ligne du dessous, « Insérer 1 ligne au-dessus ». Copier la ligne du dessus entière (clic sur son numéro, Ctrl+C), la coller sur la nouvelle ligne (Ctrl+V), puis remplacer les cellules bleutées. Pour retirer une étape, supprimer sa ligne.",
  ],
  [
    "• L'unité est la semaine. Quand Sem. est vide, la durée vient des j-h (arrondi supérieur du plus grand j-h ÷ 5, soit une personne à temps plein par expertise) ou, sans j-h, du type d'étape. Au démarrage, recopier la durée dans Sem. pour la figer. La 1re étape d'un périmètre porte sa date de Début (ou démarre avec une étape au-dessus). Les suivantes s'enchaînent après elle.",
  ],
  [
    "• Expertises en parallèle : une sous-ligne par expertise (ex. « Dev EPIC 1 (back) » puis « Dev EPIC 1 (iOS) » avec Démarre avec = « Dev EPIC 1 (back) »). Chacune a sa durée et sa charge. L'étape suivante attend la fin de la plus longue.",
  ],
  [
    "• Une date dans « Début » détache une étape suivante de la précédente. « Démarre avec » (liste des étapes au-dessus) la fait démarrer en même temps qu'une autre étape, même d'un autre périmètre (ex. Dev EPIC 2 démarre avec Tests EPIC 1). Remplir l'un ou l'autre : quand les deux sont remplis, les deux cellules passent en rouge.",
  ],
  [
    "• L'estimation initiale (◯) découle des durées prévues et reste fixe. Un retard s'écrit dans « Ré-estim. » (nouvelle durée, ex. « 3, 4 »), ce qui garde la trace de chaque glissement (△).",
  ],
  [
    "• « Livrée » : la semaine où l'étape est terminée. Elle est à l'heure (⬤) ou en retard (▲) par rapport à l'estimation initiale, même après une ré-estimation.",
  ],
  [
    "• Couleurs : le plan est en gris (clair pour le prévu, foncé pour l'en-cours). Le vert confirme ce qui est tenu, le rouge signale ce qui ne l'est pas, et l'orange ce qui attend une décision.",
  ],
  [
    "• Couleurs des barres : tout ce qui dépasse l'estimation initiale ◯ est en rouge, que l'étape soit ré-estimée ou livrée en retard, car une ré-estimation reste une mauvaise nouvelle. L'orange signale un glissement que personne n'a encore jugé.",
  ],
  [
    "• Une étape non livrée dont la fin est passée est reportée à la semaine courante. Son glissement apparaît (△ sur fond orange) et pousse les étapes suivantes du périmètre.",
  ],
  [
    "• Statut : On track, Risque (avec mesure) ou Risque (sans mesure). En risque, on écrit le problème, suivi de « → contre-mesure » quand le statut est « avec mesure ». Une fois l'étape livrée, on écrit l'apprentissage.",
  ],
  [
    "• Scope : un ajout forme son propre périmètre. « À valider » s'affiche en orange, le temps que quelqu'un décide. « Refusé » est barré et sort du calcul.",
  ],
  [
    "• Charge : jours-hommes de l'étape par expertise. Ils sont répartis à parts égales sur ses semaines actuelles et suivent donc les glissements.",
  ],
  ["• La colonne Contrôles signale ce qui enfreint les règles."],
  [
    "• Pour lire le plan, replier les colonnes de saisie (C à O) avec le bouton placé au-dessus d'elles. Les semaines occupent alors l'écran, sous leur légende.",
  ],
  [""],
  ["Lire la vue d'ensemble", HEADING],
  [
    "• Chaque ligne résume le macroplan d'un binôme, sur le même axe de semaines. Les binômes qui ont des étapes en rouge viennent en premier, puis ceux qui attendent une décision (orange), puis les autres.",
  ],
  [
    "• Une semaine prend la couleur la plus grave de ses étapes, avec les mêmes couleurs que l'onglet du binôme. Elle affiche le symbole le plus fort (▲, △, ◯ puis ⬤) et ◆ pour un jalon.",
  ],
  [
    "• État compte ce qui pose problème aujourd'hui. En 🔴 : les étapes non livrées qui dépassent leur ◯, les risques sans mesure et les jalons manqués ou menacés. En 🟠 : les glissements à juger, les ajouts à valider et les risques avec mesure. Une étape déjà livrée en retard reste rouge dans les semaines mais ne compte plus.",
  ],
  [
    "• « Problèmes » nomme l'étape la plus grave et son périmètre. Dessous, la colonne reprend le problème et la contre-mesure écrits par le binôme, ou à défaut le retard (ex. « dépasse ◯ de 2 sem. »). Sans étape en rouge, un jalon manqué passe avant les étapes en orange.",
  ],
  [""],
  [`Lire l'onglet ${CONSO_TAB}`, HEADING],
  [
    "• Section 1 (toute la tech) : comme on peut changer qui travaille sur quoi, une rupture de capacité se juge sur l'ensemble de la tech. 🔴 Rupture de capacité : la demande dépasse la capacité de toute la tech (ex. deux équipes ont besoin d'iOS la même semaine). Il faut alors décaler ou renoncer. 🟠 Rupture de charge : la demande est sous le seuil, signe que rien n'est prêt à développer.",
  ],
  [
    "• Section 2 (par expertise et par métier) : chaque métier a un budget pour la période (son allocation, plus ou moins les renforts acceptés). Il le consomme au rythme qu'il veut, donc une semaine chargée ne demande pas de renfort tant que le cumul reste dans le budget. La section 1 vérifie que chaque semaine tient pour toute la tech.",
  ],
  [
    "• 🟠 Dès que le cumul planifié d'un métier dépasse son budget, les semaines suivantes passent en orange. Le métier a alors besoin d'un renfort, à discuter et à écrire dans l'onglet Renforts. La colonne Reste donne le dépassement (négatif) ou le nombre de jours que ces personnes peuvent passer à aider ailleurs (positif, 🟢).",
  ],
  [
    "• Chaque expertise se termine par deux totaux : renforts à discuter, et jours disponibles pour aider chez les métiers qui ont un binôme saisi.",
  ],
  ["• Section 3 (par binôme) : la charge lue dans chaque onglet, d'où viennent les sections 1 et 2."],
  [""],
  ["Demander un renfort", HEADING],
  [
    "1. Dans l'onglet Renforts, ajouter une ligne avec les semaines, l'expertise, les j-h (total), l'équipe qui aide, l'équipe aidée et le statut « À discuter ».",
  ],
  [
    "2. Les deux équipes et leurs directions en discutent, puis on écrit ce que l'équipe qui aide met de côté (obligatoire pour accepter) et qui a décidé.",
  ],
  [
    "3. Passer le statut à « Accepté » : les jours passent de l'équipe qui aide à l'équipe aidée sur ces semaines. L'orange disparaît quand le renfort couvre le dépassement. Au-dessus de ces semaines, le macroplan de chaque binôme concerné affiche ⇄ (ex. « ⇄ iOS -2 »).",
  ],
  [
    "4. « Refusé » : la ligne reste visible, barrée, et ne déplace aucun jour. La colonne Contrôles signale un renfort hors de la période de capacité, qui ne change aucun budget.",
  ],
]
lines.forEach(([t, font], i) => {
  const cell = readme.getCell(`A${i + 1}`)
  cell.value = t
  cell.font = font ?? { size: SIZE.lead }
  cell.alignment = { wrapText: true, vertical: "top" }
  if (font === HEADING) cell.border = { bottom: line(RULE_STRONG) }
})

// Every tab: the typeface, ink text and centred rows wherever a cell did not choose otherwise, and no gridlines.
for (const ws of wb.worksheets) {
  ws.views = (ws.views.length ? ws.views : [{}]).map((v) => ({ ...v, showGridLines: false }))
  ws.eachRow({ includeEmpty: true }, (row) =>
    row.eachCell({ includeEmpty: true }, (cell) => {
      const font = { name: FONT, size: SIZE.body, ...cell.font }
      cell.font = { ...font, color: font.color ?? { argb: INK } }
      cell.alignment = { vertical: "middle", ...cell.alignment }
    }),
  )
}

wb.views = [{ activeTab: 1 }]
await wb.xlsx.writeFile(OUT)
console.log("wrote", OUT)
