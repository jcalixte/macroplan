import { openDatabase } from "./db.ts"
import { restoreFromSnapshot } from "./plans.ts"

const [id, day] = process.argv.slice(2)
if (!id || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
  console.error("usage: node server/restore.ts <plan-id> <yyyy-mm-dd>")
  process.exit(2)
}

const db = openDatabase(process.env.MACROPLAN_DB || "/data/macroplan.db")
const outcome = restoreFromSnapshot(db, id, day)
db.close()
if (outcome === "ok") {
  console.log("restored")
} else {
  console.log("no snapshot")
  process.exit(1)
}
