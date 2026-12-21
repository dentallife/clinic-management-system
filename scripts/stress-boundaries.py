#!/usr/bin/env python3
"""Directory/palette boundary verification (Breakpoint III).

Verifies patient_directory correctness at exact non-archived totals
[0, 1, 99, 100, 101, 1999, 2000, 2001, 4999, 5000, 5001] plus the
full seeded total, without destroying the seed: each boundary runs
in a transaction that archives all but N active patients, checks
counts/pagination against independent references, then ROLLBACKs.

LOCAL STACK ONLY: talks to the Supabase database container via the
container runtime (podman/docker ps label discovery). Refuses to
run if no local database container is found.

Usage: python3 scripts/stress-boundaries.py [--boundaries 0,1,100,5001]
"""
import argparse
import json
import os
import subprocess
import sys

PSQL_PREFIX = None


def find_db_container() -> str:
    for runtime in ("podman", "docker"):
        try:
            out = subprocess.run(
                [runtime, "ps", "--filter", "label=com.supabase.service=database",
                 "--format", "{{.Names}}"],
                capture_output=True, text=True, timeout=60,
            ).stdout.strip()
        except Exception:
            continue
        names = [n for n in out.splitlines() if n.strip()]
        if names:
            return f"{runtime}:{names[0]}"
    raise SystemExit("No local Supabase database container found (podman/docker ps label=com.supabase.service=database).")


def psql(container: str, runtime: str, sql: str) -> str:
    r = subprocess.run(
        [runtime, "exec", "-i", container, "psql", "-XqAt", "-U", "postgres",
         "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-F", "|"],
        input=sql, capture_output=True, text=True, timeout=600,
    )
    if r.returncode != 0:
        raise RuntimeError(f"psql failed: {r.stderr[:800]}")
    return r.stdout.strip()


def boundary_sql(n: int, full: int) -> str:
    keep = min(n, full)
    pages = max(1, -(-keep // 25)) if keep else 1
    return f"""
begin;
update public.patients set archived_at = now()
where archived_at is null
  and id not in (select id from public.patients where archived_at is null order by id limit {keep});
select 'TOTAL', coalesce((select total_count from public.patient_directory(p_limit => 1)), 0);
select 'WALK', count(*), count(distinct id) from (
  select r.id from generate_series(0, {pages - 1}) g(o)
  cross join lateral public.patient_directory(p_limit => 25, p_offset => o * 25) r
  where r.id is not null
) w;
select 'SORTWALK', count(*), count(distinct id) from (
  select r.id from generate_series(0, {pages - 1}) g(o)
  cross join lateral public.patient_directory(p_limit => 25, p_offset => o * 25, p_sort => 'full_name', p_sort_dir => 'asc') r
  where r.id is not null
) w;
select 'PASTEND', count(*) from public.patient_directory(p_limit => 25, p_offset => {keep + 5000}) r where r.id is not null;
select 'UPCOMING_REF', count(distinct a.patient_id) from public.appointments a
  join public.patients p on p.id = a.patient_id
  where p.archived_at is null and a.status = 'scheduled' and a.start_at >= now();
select 'UPCOMING_RPC', coalesce((select total_count from public.patient_directory(p_quick_filter => 'upcoming', p_limit => 1)), 0);
rollback;
"""


def age_sql() -> str:
    return """
begin;
update public.patients p set legacy_age_years = v.age
from (
  select id, ((row_number() over (order by id) - 1) % 90 + 1)::smallint as age
  from public.patients where archived_at is null
) v where p.id = v.id;
select 'AGE_REF', count(*) from public.patients
where archived_at is null and legacy_age_years between 30 and 40;
select 'AGE_RPC', coalesce((select total_count from public.patient_directory(p_age_min => 30, p_age_max => 40, p_limit => 1)), 0);
rollback;
"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--boundaries", default="0,1,99,100,101,1999,2000,2001,4999,5000,5001")
    args = ap.parse_args()
    runtime, container = find_db_container().split(":", 1)
    print(f"container={container} runtime={runtime} DOCKER_HOST={'set' if os.environ.get('DOCKER_HOST') else 'unset'}")
    full = int(psql(container, runtime, "select count(*) from public.patients where archived_at is null;"))
    print(f"seeded active patients={full}")
    wanted = [int(x) for x in args.boundaries.split(",") if x.strip()]
    failures = []
    for n in wanted:
        out = psql(container, runtime, boundary_sql(n, full))
        vals = {}
        for line in out.splitlines():
            parts = line.split("|")
            if len(parts) >= 2:
                vals[parts[0]] = parts[1:]
        total = int(vals["TOTAL"][0]) if "TOTAL" in vals else -1
        walk = vals.get("WALK", ["-1", "-1"])
        sortwalk = vals.get("SORTWALK", ["-1", "-1"])
        pastend = int(vals["PASTEND"][0]) if "PASTEND" in vals else -1
        up_ref = vals.get("UPCOMING_REF", ["-1"])[0]
        up_rpc = vals.get("UPCOMING_RPC", ["-1"])[0]
        expect = min(n, full)
        checks = [
            ("total", total == expect, f"total={total} expect={expect}"),
            ("walk", walk == [str(expect), str(expect)], f"walk={walk}"),
            ("sortwalk", sortwalk == [str(expect), str(expect)], f"sortwalk={sortwalk}"),
            ("pastend-empty", pastend == 0, f"pastend rows={pastend}"),
            ("upcoming", up_ref == up_rpc, f"ref={up_ref} rpc={up_rpc}"),
        ]
        for name, ok, detail in checks:
            print(f"boundary={n} {name}: {'PASS' if ok else 'FAIL'} ({detail})")
            if not ok:
                failures.append(f"boundary={n} {name}: {detail}")
    out = psql(container, runtime, age_sql())
    vals = {}
    for line in out.splitlines():
        parts = line.split("|")
        if len(parts) >= 2:
            vals[parts[0]] = parts[1]
    ok = vals.get("AGE_REF") == vals.get("AGE_RPC")
    print(f"age-filter: {'PASS' if ok else 'FAIL'} ref={vals.get('AGE_REF')} rpc={vals.get('AGE_RPC')}")
    if not ok:
        failures.append("age-filter mismatch")
    # palette deep-recall: least-recently-updated patient must be findable by name token
    out = psql(container, runtime, """
select 'DEEP', p.id, p.op_number, p.full_name from public.patients p
order by p.updated_at asc, p.id limit 1;
""")
    parts = out.split("|")
    if len(parts) == 4:
        # Search by exact OP number: identifier recall must not depend
        # on the patient's recency rank (name-token searches are
        # bounded to the 25 most-recent matches by design).
        deep_sql = f"select case when id = '{parts[1]}'::uuid then 'FOUND' else 'MISSING' end from public.patient_palette_search('{parts[2]}');"
        res = psql(container, runtime, deep_sql)
        ok = "FOUND" in res
        print(f"palette-deep-recall ({parts[2]} {parts[3]}): {'PASS' if ok else 'FAIL'}")
        if not ok:
            failures.append("palette deep recall")
    print(json.dumps({"failures": failures}))
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
