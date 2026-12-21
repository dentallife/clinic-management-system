// Local Supabase container discovery + SQL runner for audit scripts.
// LOCAL ONLY: refuses to run without a local database container
// (label com.supabase.service=database via podman/docker).
import { execFileSync } from "node:child_process"

/** @returns {{ runtime: string, container: string }} */
export function findDatabaseContainer() {
  for (const runtime of ["podman", "docker"]) {
    try {
      const out = execFileSync(
        runtime,
        ["ps", "--filter", "label=com.supabase.service=database", "--format", "{{.Names}}"],
        { encoding: "utf8", timeout: 60_000 },
      ).trim()
      const names = out.split("\n").map((s) => s.trim()).filter(Boolean)
      if (names.length > 0) return { runtime, container: names[0] }
    } catch {
      // runtime unavailable; try the next one
    }
  }
  throw new Error(
    "No local Supabase database container found (podman/docker ps label=com.supabase.service=database). Start the local stack first.",
  )
}

/** Run SQL via psql inside the container; returns pipe-delimited rows as string[][]. */
export function runSql({ runtime, container }, sql) {
  const out = execFileSync(
    runtime,
    ["exec", "-i", container, "psql", "-XqAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-F", "|"],
    { input: sql, encoding: "utf8", timeout: 600_000, maxBuffer: 64 * 1024 * 1024 },
  )
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => l.split("|"))
}

/** Per-table sizes for public schema relations. */
export function queryTableSizes(db) {
  const rows = runSql(
    db,
    `select relname, pg_total_relation_size(c.oid), pg_relation_size(c.oid)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
     order by pg_total_relation_size(c.oid) desc limit 25;`,
  )
  return rows.map(([name, total, table]) => ({
    name,
    totalBytes: Number(total),
    tableBytes: Number(table),
    indexBytes: Number(total) - Number(table),
  }))
}

/** Storage object aggregates per bucket (metadata size; 0 when absent). */
export function queryStorage(db) {
  const rows = runSql(
    db,
    `select bucket_id, count(*), coalesce(sum((metadata->>'size')::numeric), 0)::bigint
     from storage.objects group by bucket_id order by 2 desc;`,
  )
  return rows.map(([bucket, objects, bytes]) => ({
    bucket,
    objects: Number(objects),
    bytes: Number(bytes),
  }))
}

export function queryDatabaseBytes(db) {
  const rows = runSql(db, "select pg_database_size(current_database());")
  return Number(rows[0][0])
}
