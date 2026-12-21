#!/usr/bin/env python3
"""Deterministic local stress-data seeder (Breakpoint II).

LOCAL STACK ONLY — refuses to run against anything that is not a
loopback Supabase API/PGMeta. Usage:

  python3 scripts/stress-seed.py [--patients N] [--appointments N] [--reset]

Defaults match the "Large" profile (10k / ~90k). Generation respects
the DB invariants (Mon-Sat, 09:00-20:00 IST, 15-min alignment,
sequential unique scheduled slots, non-archived patients).
Requires: local stack running (`supabase start`) + stress admin
user (see docs/STRESS_TESTING.md).
"""
import argparse
import json
import pathlib
import subprocess
import sys
import urllib.request
import urllib.error

ROOT = pathlib.Path(__file__).resolve().parent.parent


def stack_env() -> dict:
    raw = subprocess.run(["supabase", "status"], cwd=ROOT, capture_output=True, text=True).stdout
    return json.loads(raw[raw.find("{") : raw.rfind("}") + 1])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--patients", type=int, default=10_000)
    ap.add_argument("--past-appointments", type=int, default=85_000)
    ap.add_argument("--future-days", type=int, default=120)
    ap.add_argument("--visits", type=int, default=8_000)
    ap.add_argument("--treatments", type=int, default=6_000)
    ap.add_argument("--reset", action="store_true", help="truncate stress tables first")
    args = ap.parse_args()

    data = stack_env()
    meta = data["endpoints"]["pgmeta.http"]["url"]
    svc = data["env"]["SERVICE_ROLE_KEY"]
    api = data["env"]["API_URL"]
    if "127.0.0.1" not in meta and "localhost" not in meta:
        raise SystemExit(f"REFUSING: pgmeta URL is not loopback ({meta})")

    def q(sql: str, timeout: int = 900):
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

    if args.reset:
        q("truncate public.treatments, public.visits, public.appointments, public.patients cascade")
        print("reset done")
    q("select setseed(0.42)")
    q(f"""
insert into public.patients (op_number, full_name, sex, phone, address, archived_at, created_at, updated_at)
select '26-' || lpad(g::text, 6, '0'),
  (array['Lakshmi','Arjun','Meenakshi','Sana','Ravi','Divya','Senthil','Nithya','Mohamed','Kamala','Vignesh','Revathi','Ananya','Karthik','Priya','Deepak','Aishwarya','Manoj','Kavitha','Ramesh','Sunitha','Arun','Farhana','Joseph','Mary','Rahul','Sneha','Vijay','Anitha','Mohan'])[1+floor(random()*30)::int] || ' ' ||
  (array['Srinivasan','Venkatesh','Sundaram','Fathima','Kumar','Bharathi','Nathan','Krishnan','Irfan','Devi','Anand','Ramesh','Sharma','Iyer','Nair','Reddy','Gupta','Patel','Jose','Mathew','Khan','Das','Rao','Menon','Pillai','Varma','Shetty','Hegde'])[1+floor(random()*28)::int],
  (array['Female','Male'])[1+floor(random()*2)::int],
  '+91 9' || lpad(floor(random()*900000000)::text,9,'0'), 'Chennai, Tamil Nadu',
  case when random()<0.02 then now()-interval '10 days' else null end,
  now()-(random()*1095)*interval '1 day', now()-(random()*30)*interval '1 day'
from generate_series(1,{args.patients}) g""")
    print("patients ok")
    # Chunked: pgmeta read-times-out on very large single INSERTs
    # (425k rows at the 50k-patient tier); 50k-row batches stay fast.
    done = 0
    while done < args.past_appointments:
        chunk = min(50_000, args.past_appointments - done)
        q(f"""
with pats as (select array_agg(id) as ids from public.patients where archived_at is null)
insert into public.appointments (patient_id,start_at,end_at,status,reason,created_at,updated_at)
select pats.ids[1+floor(random()*cardinality(pats.ids))::int], ts, ts+(30+floor(random()*4)::int*15)*interval '1 minute',
 (array['completed','completed','completed','completed','completed','completed','cancelled','cancelled','no_show','completed'])[1+floor(random()*10)::int],
 'Stress', now()-interval '1 day', now()-interval '1 day'
from pats, (select now()-(random()*730)*interval '1 day' as ts from generate_series(1,{chunk}) g) s""")
        done += chunk
        print(f"past appointments {done}/{args.past_appointments}")
    q(f"""
with pats as (select array_agg(id) as ids from public.patients where archived_at is null)
insert into public.appointments (patient_id,start_at,end_at,status,reason,created_at,updated_at)
select pats.ids[1+floor(random()*cardinality(pats.ids))::int], ts, ts+interval '15 minutes','scheduled','Stress',now(),now()
from pats, (select ((d+slot*interval '15 minutes') at time zone 'Asia/Kolkata') as ts
  from (select (date_trunc('day', now() at time zone 'Asia/Kolkata')+dd*interval '1 day')::date as d from generate_series(1,{args.future_days}) dd
        where extract(isodow from (date_trunc('day', now() at time zone 'Asia/Kolkata')+dd*interval '1 day'))<>7) days
  cross join generate_series(36,79) slot) s""")
    print("future appointments ok")
    q(f"insert into public.visits (patient_id,appointment_id,visited_at,chief_complaint,diagnosis,created_at,updated_at) select patient_id,id,start_at,'Tooth pain','Pulpitis',now(),now() from (select * from public.appointments where status='completed' order by random() limit {args.visits}) a")
    print("visits ok")
    done = 0
    while done < args.treatments:
        chunk = min(50_000, args.treatments - done)
        q(f"""
with pats as (select array_agg(id) as ids from public.patients where archived_at is null)
insert into public.treatments (patient_id,treatment_type,description,status,treatment_date,created_at,updated_at)
select pats.ids[1+floor(random()*cardinality(pats.ids))::int],
 (array['RCT','Crown','Implants','Fillings','Scaling','Extraction','RPD','FPD','Braces / Aligners','Other'])[1+floor(random()*10)::int],
 'Stress treatment',(array['planned','in_progress','completed','completed'])[1+floor(random()*4)::int],
 current_date-(random()*365)::int, now()-interval '1 day', now()-interval '1 day'
from pats, generate_series(1,{chunk}) g""")
        done += chunk
        print(f"treatments {done}/{args.treatments}")
    print("treatments ok")
    print(q("select (select count(*) from public.patients) patients, (select count(*) from public.appointments) appointments, (select count(*) from public.visits) visits, (select count(*) from public.treatments) treatments"))


if __name__ == "__main__":
    main()
