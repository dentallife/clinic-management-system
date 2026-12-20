#!/usr/bin/env python3
"""Directory/palette boundary + timing benchmark (local stack only).

Verifies the Breakpoint II acceptance counts against independent
reference queries and prints EXPLAIN timings for the hot paths.
Run after `npm run seed:stress` against a running local stack.
"""
import json
import pathlib
import subprocess
import sys
import time
import urllib.request
import urllib.error

ROOT = pathlib.Path(__file__).resolve().parent.parent


def main() -> None:
    raw = subprocess.run(["supabase", "status"], cwd=ROOT, capture_output=True, text=True).stdout
    data = json.loads(raw[raw.find("{") : raw.rfind("}") + 1])
    meta = data["endpoints"]["pgmeta.http"]["url"]
    svc = data["env"]["SERVICE_ROLE_KEY"]
    if "127.0.0.1" not in meta and "localhost" not in meta:
        raise SystemExit(f"REFUSING: pgmeta URL is not loopback ({meta})")

    def q(sql: str, timeout: int = 600):
        req = urllib.request.Request(
            meta + "/query",
            method="POST",
            headers={"apikey": svc, "Authorization": f"Bearer {svc}", "Content-Type": "application/json"},
            data=json.dumps({"query": sql}).encode(),
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            print("ERR", e.read().decode()[:400], file=sys.stderr)
            raise SystemExit(1)

    def timed(label: str, sql: str) -> float:
        t0 = time.time()
        r = q(sql)
        ms = (time.time() - t0) * 1000
        print(f"{label}: {ms:.0f}ms -> {str(r)[:120]}")
        return ms

    counts = q(
        "select (select count(*) from public.patients) patients, "
        "(select count(*) from public.appointments) appointments"
    )[0]
    print("dataset:", counts)

    pairs = [
        ("total", "select total_count from public.patient_directory() limit 1",
         "select count(*) from public.patients where archived_at is null"),
        ("upcoming", "select total_count from public.patient_directory(p_quick_filter=>'upcoming') limit 1",
         "select count(distinct patient_id) from public.appointments where status='scheduled' and start_at>=now()"),
        ("active", "select total_count from public.patient_directory(p_quick_filter=>'active') limit 1",
         "select count(distinct patient_id) from public.treatments where status<>'completed'"),
        ("pastdue", "select total_count from public.patient_directory(p_past_due_only=>true) limit 1",
         "select count(distinct patient_id) from public.appointments where status='scheduled' and start_at<now()"),
        ("novisits", "select total_count from public.patient_directory(p_no_visits_only=>true) limit 1",
         "select count(*) from public.patients p where archived_at is null and not exists (select 1 from public.visits v where v.patient_id=p.id)"),
        ("search", "select total_count from public.patient_directory(p_query=>'srinivasan') limit 1",
         "select count(*) from public.patients where archived_at is null and full_name ilike '%srinivasan%'"),
    ]
    failures = 0
    for label, got_sql, ref_sql in pairs:
        got = q(got_sql)[0]["total_count"]
        ref = q(ref_sql)[0]["count"]
        ok = got == ref
        failures += 0 if ok else 1
        print(f"{'PASS' if ok else 'FAIL'} {label}: rpc={got} ref={ref}")

    for label, sqlq in [
        ("dir-first-page", "select * from public.patient_directory(p_limit=>25)"),
        ("dir-upcoming-page", "select * from public.patient_directory(p_quick_filter=>'upcoming', p_limit=>25)"),
        ("dir-search", "select * from public.patient_directory(p_query=>'srinivasan', p_limit=>25)"),
        ("palette-search", "select * from public.patient_palette_search('srinivasan')"),
        ("palette-progress", "select * from (select (select count(*) from public.patient_directory(p_limit=>100, p_offset=>9900)) x) s"),
    ]:
        timed(label, sqlq)

    # Pagination completeness at page size 1000 for 'upcoming'
    seen: set[str] = set()
    off = 0
    while True:
        rows = q(f"select id from public.patient_directory(p_quick_filter=>'upcoming', p_limit=>1000, p_offset=>{off})")
        ids = [r["id"] for r in rows if r["id"]]
        assert len(set(ids)) == len(ids), "duplicate within page"
        assert not seen.intersection(ids), "overlap across pages"
        seen.update(ids)
        off += 1000
        if len(rows) < 1000:
            break
    refset = {r["patient_id"] for r in q("select patient_id from public.appointments where status='scheduled' and start_at>=now() group by 1")}
    print(f"pagination upcoming: walked={len(seen)} ref={len(refset)} missing={len(refset-seen)} extra={len(seen-refset)}")
    failures += 0 if seen == refset else 1

    print("RESULT:", "PASS" if failures == 0 else f"FAIL ({failures})")
    raise SystemExit(1 if failures else 0)


if __name__ == "__main__":
    main()
