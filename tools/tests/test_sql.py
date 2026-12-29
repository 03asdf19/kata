"""supabase/schema.sql 을 진짜 Postgres에 올려서 검사한다 (이 PC에 설치된 Postgres를 임시로 띄운다).
사용: python3 tools/tests/test_sql.py   (root로 돌리면 postgres 사용자로 서버를 띄운다)
Supabase에 있는 것(auth.users, auth.uid(), anon/authenticated 역할)은 최소한으로 흉내 낸다."""
import glob, json, os, pathlib, shutil, subprocess, sys, uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCHEMA = ROOT / "supabase" / "schema.sql"
BIN = next(iter(sorted(glob.glob("/usr/lib/postgresql/*/bin"))), None)
if not BIN:
    print("SKIP: Postgres가 없어요"); sys.exit(0)
DIR, PORT = "/tmp/kata-pgtest", "54330"
results = []

def ok(name, cond=True, extra=""):
    results.append((name, bool(cond), extra)); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(extra)[:300] if extra and not cond else ""), flush=True)

def sh(cmd, check=True):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if check and r.returncode: raise RuntimeError(cmd + "\n" + r.stderr)
    return r

def as_pg(cmd):
    return f"su postgres -c {json.dumps(cmd)}" if os.geteuid() == 0 else cmd

def start():
    shutil.rmtree(DIR, ignore_errors=True); os.makedirs(DIR)
    if os.geteuid() == 0: shutil.chown(DIR, "postgres", "postgres")
    sh(as_pg(f"{BIN}/initdb -D {DIR}/data -A trust >{DIR}/init.log 2>&1"))
    sh(as_pg(f"{BIN}/pg_ctl -D {DIR}/data -o '-p {PORT} -k {DIR}' -l {DIR}/log -w start >/dev/null"))

def stop():
    sh(as_pg(f"{BIN}/pg_ctl -D {DIR}/data -m immediate stop >/dev/null 2>&1"), check=False)

def psql(db, sql=None, file=None, role=None, sub=None, extra=""):
    """role/sub 가 있으면 그 역할·사용자로 실행(트랜잭션 하나). 돌려주는 값: (성공 여부, 출력, 오류)"""
    if file:
        pre = f"set role {role}; " if role else ""
        args = ["-v", "ON_ERROR_STOP=1", "-c", pre.strip() or "select 1", "-f", str(file)]
    else:
        body = sql
        if role:
            claim = f"select set_config('request.jwt.claim.sub', '{sub}', true); " if sub else ""
            body = f"begin; set local role {role}; {claim}{sql}; commit;"
        args = ["-v", "ON_ERROR_STOP=1", "-c", body]
    r = subprocess.run(["psql", "-q", "-h", DIR, "-p", PORT, "-U", "postgres", "-d", db, "-At", *args], capture_output=True, text=True)
    return r.returncode == 0, r.stdout.strip(), r.stderr.strip()

BOOT = """
do $r$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
  if not exists (select from pg_roles where rolname = 'app_owner') then create role app_owner nologin createrole; end if;   -- Supabase의 postgres 역할 흉내: 슈퍼유저는 아니고, 만든 것의 주인
end $r$;
grant all on schema public to app_owner; grant usage on schema public to anon, authenticated;
create schema auth authorization app_owner; grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key); alter table auth.users owner to app_owner;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
%s
"""
OLD_DEFAULTS = """alter default privileges for role app_owner in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role app_owner in schema public grant execute on functions to anon, authenticated, service_role;"""

def setup(db, old_defaults):
    sh(f"psql -h {DIR} -p {PORT} -U postgres -c 'create database {db}' >/dev/null")
    psql(db, BOOT % (OLD_DEFAULTS if old_defaults else ""))[0] or sys.exit("boot failed")

def apply_schema(db):
    # app_owner 로 실행: psql 한 세션에서 set role 후 파일 실행
    r = subprocess.run(["psql", "-q", "-h", DIR, "-p", PORT, "-U", "postgres", "-d", db, "-At", "-v", "ON_ERROR_STOP=1", "-c", "set role app_owner", "-f", str(SCHEMA)], capture_output=True, text=True)
    return r.returncode == 0, r.stderr.strip()

def run_suite(db, label):
    A, B, C = (str(uuid.uuid4()) for _ in range(3))
    for u in (A, B, C): psql(db, f"insert into auth.users values ('{u}')")
    def call(sub, sql, role="authenticated"): return psql(db, sql, role=role, sub=sub)
    def lit(x): return "'" + str(x).replace("'", "''") + "'"
    def submit(sub, name, items): return call(sub, f"select public.submit_scores({lit(name)}, {lit(json.dumps(items))}::jsonb)")
    def unthrottle(): psql(db, "update public.profiles set last_submit = 'epoch'")
    def board(sub, game): 
        okk, out, err = call(sub, f"select public.board('{game}')"); return (json.loads(out.splitlines()[-1]) if okk and out else None), err

    ok(f"[{label}] schema applies", *apply_schema(db)[:1])
    ok(f"[{label}] schema is idempotent (applies twice)", *apply_schema(db)[:1])

    # --- 직접 접근 차단 ---
    for role in ("anon", "authenticated"):
        for tbl in ("scores", "profiles", "game_rules"):
            okk, _, err = psql(db, f"select * from public.{tbl}", role=role, sub=A)
            ok(f"[{label}] {role} cannot select {tbl} directly", not okk and "permission denied" in err, err)
        okk, _, err = psql(db, f"insert into public.scores values ('{A}', 'aim', 1, now())", role=role, sub=A)
        ok(f"[{label}] {role} cannot insert scores directly", not okk, err)
        okk, _, err = psql(db, f"update public.game_rules set max_score = 1e9", role=role, sub=A)
        ok(f"[{label}] {role} cannot change game rules", not okk, err)
    okk, _, err = psql(db, "select public.board('aim')", role="anon")
    ok(f"[{label}] anon cannot call board()", not okk and "permission denied" in err, err)
    okk, _, err = psql(db, "select public.submit_scores('Anon', '[{\"game\":\"aim\",\"score\":500}]'::jsonb)", role="anon")
    ok(f"[{label}] anon cannot call submit_scores()", not okk and "permission denied" in err, err)
    okk, _, err = psql(db, "select public.delete_my_data()", role="anon")
    ok(f"[{label}] anon cannot call delete_my_data()", not okk and "permission denied" in err, err)
    okk, _, err = call(None, "select public.board('aim')")
    ok(f"[{label}] signed-out (no sub) call is refused", not okk and "not_signed_in" in err, err)
    okk, _, err = call(None, "select public.submit_scores('Nobody', '[{\"game\":\"aim\",\"score\":500}]'::jsonb)")
    ok(f"[{label}] signed-out submit is refused", not okk and "not_signed_in" in err, err)

    # --- 제출 ---
    okk, out, err = submit(A, "Alice", [{"game": "aim", "score": 500}, {"game": "order", "score": 30.1234}, {"game": "tracking", "score": 61.26}])
    res = json.loads(out.splitlines()[-1]) if okk else {}
    ok(f"[{label}] first submit saves three games", okk and sorted(res.get("saved", [])) == ["aim", "order", "tracking"] and res.get("skipped") == 0, (out, err))
    okk, out, _ = psql(db, "select game_id, score from public.scores where user_id = '%s' order by 1" % A)
    ok(f"[{label}] scores are rounded to the game's decimals", out.splitlines() == ["aim|500", "order|30.12", "tracking|61.3"], out)
    okk, out, err = submit(A, "Alice", [{"game": "aim", "score": 400}])
    ok(f"[{label}] second submit right away is rate limited", not okk and "rate_limited" in err, err)
    unthrottle()
    okk, out, _ = submit(A, "Alice", [{"game": "aim", "score": 600}, {"game": "order", "score": 31}, {"game": "tracking", "score": 50}])
    ok(f"[{label}] worse scores never replace a better one", okk and json.loads(out.splitlines()[-1])["saved"] == [], out)
    unthrottle()
    okk, out, _ = submit(A, "Alice", [{"game": "aim", "score": 450}, {"game": "tracking", "score": 70}])
    ok(f"[{label}] better scores replace (low=better and high=better)", okk and sorted(json.loads(out.splitlines()[-1])["saved"]) == ["aim", "tracking"], out)
    okk, out, _ = psql(db, "select game_id, score from public.scores where user_id = '%s' order by 1" % A)
    ok(f"[{label}] stored values after improving", out.splitlines() == ["aim|450", "order|30.12", "tracking|70"], out)
    unthrottle()
    bad = [{"game": "aim", "score": 50}, {"game": "aim", "score": 99999}, {"game": "nope", "score": 5}, {"game": "aim", "score": "400"},
           {"game": "aim", "score": None}, {"game": "aim"}, {"score": 400}, 5, None, "x", {"game": "aim", "score": -3}, {"game": 7, "score": 400}]
    okk, out, err = submit(A, "Alice", bad)
    res = json.loads(out.splitlines()[-1]) if okk else {}
    ok(f"[{label}] impossible or malformed items are skipped, not saved", okk and res.get("saved") == [] and res.get("skipped") == len(bad), (out, err))
    unthrottle()
    okk, out, err = psql(db, "select public.submit_scores('Alice', '[{\"game\":\"aim\",\"score\":1e999}]'::jsonb)", role="authenticated", sub=A)
    ok(f"[{label}] absurdly large number does not crash (skipped)", okk and json.loads(out.splitlines()[-1])["skipped"] == 1, (out, err))
    unthrottle()
    okk, out, _ = psql(db, "select score from public.scores where user_id = '%s' and game_id = 'aim'" % A)
    ok(f"[{label}] bad items left the stored score alone", out == "450", out)

    # 형식 오류
    for name, items in [("not an array", {"game": "aim", "score": 500}), ("empty list", []), ("31 items", [{"game": "aim", "score": 500}] * 31)]:
        okk, _, err = submit(A, "Alice", items) if not isinstance(items, dict) else call(A, "select public.submit_scores('Alice', '{\"game\":\"aim\"}'::jsonb)")
        ok(f"[{label}] items that are {name} are refused", not okk and "bad_items" in err, err); unthrottle()
    for nm in ("", "A", "\u200b\u200b\u200b", "\t\n"):
        okk, _, err = submit(B, nm, [{"game": "aim", "score": 500}])
        ok(f"[{label}] nickname {nm!r} is refused", not okk and "bad_name" in err, err); unthrottle()
    okk, out, _ = submit(B, "  Bo\u200bb\u0007by  Long Name Here  ", [{"game": "aim", "score": 700}]); unthrottle()
    okk2, nm, _ = psql(db, "select name from public.profiles where user_id = '%s'" % B)
    ok(f"[{label}] nickname is cleaned and cut to 12", okk and nm == "Bobby Long N", nm)

    # --- 순위표 ---
    submit(C, "Cara", [{"game": "aim", "score": 450}, {"game": "tracking", "score": 70}, {"game": "order", "score": 25}]); unthrottle()
    b, err = board(A, "aim")
    ok(f"[{label}] board(aim): lower is better, ties share a rank", b and [x["name"] for x in b["top"]] == ["Alice", "Cara", "Bobby Long N"] and b["me"] == {"score": 450, "rank": 1, "total": 3}, (b, err))
    ok(f"[{label}] board flags my own row", b and [x["me"] for x in b["top"]] == [True, False, False], b)
    b, _ = board(C, "aim")
    ok(f"[{label}] a tied player also gets rank 1", b and b["me"]["rank"] == 1 and b["me"]["total"] == 3, b)
    b, _ = board(B, "aim")
    ok(f"[{label}] last place rank 3 of 3", b and b["me"] == {"score": 700, "rank": 3, "total": 3}, b)
    b, _ = board(A, "tracking")
    ok(f"[{label}] board(tracking): higher is better", b and b["top"][0]["score"] == 70 and len(b["top"]) == 2 and b["me"]["rank"] == 1, b)
    b, _ = board(B, "tracking")
    ok(f"[{label}] me is null when I have no score; top still shows", b and b["me"] is None and len(b["top"]) == 2, b)
    b, _ = board(A, "combo")
    ok(f"[{label}] empty board", b and b["top"] == [] and b["me"] is None, b)
    okk, _, err = call(A, "select public.board('nope')")
    ok(f"[{label}] unknown game is refused", not okk and "unknown_game" in err, err)
    # 12명 → 10명만
    ids = [str(uuid.uuid4()) for _ in range(12)]
    for i, u in enumerate(ids):
        psql(db, f"insert into auth.users values ('{u}')"); submit(u, f"Player{i:02d}", [{"game": "reaction", "score": 200 + i}]); unthrottle()
    b, _ = board(ids[11], "reaction")
    ok(f"[{label}] top list is cut to 10 and ordered", b and len(b["top"]) == 10 and [x["score"] for x in b["top"]] == [200 + i for i in range(10)] and b["me"] == {"score": 211, "rank": 12, "total": 12}, b)

    # --- 삭제 ---
    okk, out, err = call(A, "select public.delete_my_data()")
    ok(f"[{label}] delete_my_data works", okk, err)
    okk, out, _ = psql(db, "select (select count(*) from public.profiles where user_id = '%s') || '/' || (select count(*) from public.scores where user_id = '%s') || '/' || (select count(*) from auth.users where id = '%s')" % (A, A, A))
    ok(f"[{label}] profile, scores and the account are gone", out == "0/0/0", out)
    b, _ = board(C, "aim")
    ok(f"[{label}] deleted player disappears from the board", b and [x["name"] for x in b["top"]] == ["Cara", "Bobby Long N"], b)

    # 다른 사람의 기록을 건드릴 수 없다: 이름·점수는 항상 내 id로만 저장
    okk, out, _ = psql(db, "select count(*) from public.profiles")
    ok(f"[{label}] row counts stay sane", okk and int(out) == 14, out)

def main():
    start()
    try:
        for label, old in (("new Supabase defaults", False), ("old auto-grant defaults", True)):
            db = "kata_" + ("old" if old else "new")
            setup(db, old); run_suite(db, label)
    finally:
        stop()
    bad = [r[0] for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)}/{len(results)} passed"); print("FAILED:", bad)
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
