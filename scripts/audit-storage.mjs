#!/usr/bin/env node
// Storage audit: database size, per-table sizes, storage objects.
// LOCAL ONLY (local Supabase container via podman/docker).
// Usage: npm run audit:storage [-- --out snapshot.json]
import fs from "node:fs"
import { findDatabaseContainer, queryDatabaseBytes, queryStorage, queryTableSizes } from "./lib/local-db.mjs"

const outFlag = process.argv.indexOf("--out")
const outPath = outFlag >= 0 ? process.argv[outFlag + 1] : null

const db = findDatabaseContainer()
const report = {
  generatedAt: new Date().toISOString(),
  source: `local-container:${db.container}`,
  databaseBytes: queryDatabaseBytes(db),
  tables: queryTableSizes(db),
  storage: queryStorage(db),
}

const json = JSON.stringify(report, null, 2)
if (outPath) {
  fs.writeFileSync(outPath, json + "\n")
  console.error(`wrote ${outPath}`)
}
console.log(json)
