import { existsSync } from "node:fs"
import { openDatabase } from "./db.ts"
import { restoreFromSnapshot } from "./plans.ts"

const [id, day] = process.argv.slice(2)
if (!id || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
  console.error("usage: node server/restore.ts <plan-id> <yyyy-mm-dd>")
  process.exit(2)
}

const path = process.env.MACROPLAN_DB || "/data/macroplan.db"
if (!existsSync(path)) {
  console.error(`no database at ${path}`)
  process.exit(2)
}
const db = openDatabase(path)
const outcome = restoreFromSnapshot(db, id, day)
db.close()
if (outcome !== "no-snapshot") {
  console.log(`restored as ${outcome.id}`)
} else {
  console.log("no snapshot")
  process.exit(1)
}
