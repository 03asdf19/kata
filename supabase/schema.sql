-- 카타(Kata) 서버 스키마 v1: 전체 순위
--
-- 쓰는 법: Supabase 대시보드 → SQL Editor → New query 에 이 파일을 통째로 붙여넣고 Run.
-- 여러 번 실행해도 안전하다(이미 있는 것은 그대로 두고, 게임 규칙만 새 값으로 고친다).
--
-- 보안 방식
--  · 테이블 3개는 RLS를 켜고 정책을 하나도 만들지 않는다 = 브라우저(공개 키)가 테이블을 직접 읽고 쓸 수 없다.
--  · 읽기·쓰기는 아래 함수 3개로만 한다. 함수는 로그인한 사람(익명 로그인 포함)만 부를 수 있다.
--  · 최신 Supabase 프로젝트는 새 테이블을 API에 자동으로 열지 않는다. 필요한 권한은 아래에 직접 적었다.
--
-- 새 솔로 게임을 추가하면 아래 game_rules 에 그 게임 한 줄을 더하고 다시 Run.
-- (python3 tools/check.py 가 빠진 게임을 알려 준다)

-- ---------- 테이블 ----------

-- 게임별 규칙: 점수 방향과, 사람이 낼 수 있는 범위. 범위 밖 점수는 서버가 받지 않는다.
create table if not exists public.game_rules (
  game_id   text primary key,
  better    text not null check (better in ('high', 'low')),
  min_score double precision not null,
  max_score double precision not null,
  decimals  integer not null default 0 check (decimals between 0 and 3),
  check (min_score < max_score)
);

-- 플레이어: 닉네임(순위표에 보이는 이름)과 마지막 제출 시각(너무 잦은 제출을 막는 데 쓴다)
create table if not exists public.profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 12),
  last_submit timestamptz not null default 'epoch',
  created_at  timestamptz not null default now()
);

-- 게임별 최고 기록 (한 사람, 한 게임에 한 줄)
create table if not exists public.scores (
  user_id    uuid not null references public.profiles (user_id) on delete cascade,
  game_id    text not null references public.game_rules (game_id) on delete cascade,
  score      double precision not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index if not exists scores_game_score_idx on public.scores (game_id, score);

alter table public.game_rules enable row level security;
alter table public.profiles   enable row level security;
alter table public.scores     enable row level security;

-- 직접 접근은 전부 막는다 (정책이 없으니 RLS도 막는다. 이중으로)
revoke all on table public.game_rules, public.profiles, public.scores from anon, authenticated;

-- ---------- 함수 ----------

-- 기록 올리기. p_items = [{"game":"aim","score":512}, ...] (한 번에 30개까지)
-- 더 좋은 기록일 때만 바뀐다. 돌려주는 값: {"saved":[바뀐 게임 id들], "skipped": 받지 않은 개수}
create or replace function public.submit_scores(p_name text, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid     uuid := auth.uid();
  nm      text;
  prev    timestamptz;
  it      jsonb;
  gid     text;
  sn      numeric;
  r       public.game_rules%rowtype;
  saved   text[] := '{}';
  skipped integer := 0;
  n       integer;
begin
  if uid is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;

  -- 닉네임: 제어 문자와 보이지 않는 글자를 빼고, 연속 공백은 하나로, 12자까지. 2자 미만이면 거절
  nm := regexp_replace(coalesce(p_name, ''), '[[:cntrl:]\u200b-\u200f\u2028-\u202f\u2060\ufeff]', '', 'g');
  nm := btrim(left(btrim(regexp_replace(nm, '\s+', ' ', 'g')), 12));
  if char_length(nm) < 2 then
    raise exception 'bad_name' using errcode = '22023';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'bad_items' using errcode = '22023';
  end if;

  -- 너무 잦은 제출 막기 (같은 사람의 요청은 이 줄에서 한 줄씩 줄 선다)
  select last_submit into prev from public.profiles where user_id = uid for update;
  if found and now() - prev < interval '2 seconds' then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.profiles (user_id, name, last_submit)
  values (uid, nm, now())
  on conflict (user_id) do update set name = excluded.name, last_submit = excluded.last_submit;

  for it in select * from jsonb_array_elements(p_items) loop
    gid := case when jsonb_typeof(it) = 'object' then it ->> 'game' end;
    select * into r from public.game_rules where game_id = gid;
    if gid is null or not found
       or jsonb_typeof(it -> 'score') is distinct from 'number' then
      skipped := skipped + 1;
      continue;
    end if;
    sn := (it ->> 'score')::numeric;
    if sn < r.min_score::numeric or sn > r.max_score::numeric then
      skipped := skipped + 1;
      continue;
    end if;
    sn := round(sn, r.decimals);

    insert into public.scores as s (user_id, game_id, score, updated_at)
    values (uid, gid, sn::double precision, now())
    on conflict (user_id, game_id) do update
      set score = excluded.score, updated_at = now()
      where (r.better = 'high' and excluded.score > s.score)
         or (r.better = 'low'  and excluded.score < s.score);
    get diagnostics n = row_count;
    if n > 0 then
      saved := saved || gid;
    end if;
  end loop;

  return jsonb_build_object('saved', to_jsonb(saved), 'skipped', skipped);
end;
$$;

-- 한 게임의 순위표: {"top":[{"name","score","me"}...10명], "me":{"score","rank","total"} 또는 null}
create or replace function public.board(p_game text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  r   public.game_rules%rowtype;
  top jsonb;
  me  jsonb;
  my  double precision;
  rk  integer;
  tot integer;
begin
  if uid is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  select * into r from public.game_rules where game_id = p_game;
  if not found then
    raise exception 'unknown_game' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'score', x.score, 'me', x.mine) order by x.ord), '[]'::jsonb)
    into top
    from (
      select p.name, s.score, (s.user_id = uid) as mine,
             row_number() over (order by case when r.better = 'high' then -s.score else s.score end, s.updated_at, s.user_id) as ord
        from public.scores s
        join public.profiles p on p.user_id = s.user_id
       where s.game_id = p_game
       order by ord
       limit 10
    ) x;

  select score into my from public.scores where user_id = uid and game_id = p_game;
  if found then
    select count(*) + 1 into rk from public.scores
     where game_id = p_game
       and ((r.better = 'high' and score > my) or (r.better = 'low' and score < my));
    select count(*) into tot from public.scores where game_id = p_game;
    me := jsonb_build_object('score', my, 'rank', rk, 'total', tot);
  end if;

  return jsonb_build_object('top', top, 'me', me);
end;
$$;

-- 내 서버 기록 지우기: 순위표 참여를 끝낸다. 프로필과 기록을 지우고, 가능하면 익명 계정도 지운다.
create or replace function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  delete from public.profiles where user_id = uid;       -- 기록(scores)도 같이 지워진다
  begin
    delete from auth.users where id = uid;
  exception when others then
    null;                                                  -- 계정 삭제 권한이 없어도 기록은 이미 지워졌다
  end;
end;
$$;

-- ---------- 권한: 로그인한 사람(익명 로그인 포함)만 함수를 부를 수 있다 ----------
revoke all on function public.submit_scores(text, jsonb) from public, anon, authenticated;
revoke all on function public.board(text)                from public, anon, authenticated;
revoke all on function public.delete_my_data()           from public, anon, authenticated;
grant execute on function public.submit_scores(text, jsonb) to authenticated;
grant execute on function public.board(text)                to authenticated;
grant execute on function public.delete_my_data()           to authenticated;

-- ---------- 게임 규칙 (범위는 "사람이 낼 수 없는 값"만 걸러 내는 넉넉한 값) ----------
-- better: high = 높을수록 좋음, low = 낮을수록 좋음
insert into public.game_rules (game_id, better, min_score, max_score, decimals) values
  ('aim',           'low',  120,  5000, 0),   -- 표적 한 개당 평균 ms
  ('reaction',      'low',   80,  5000, 0),   -- 평균 반응속도 ms
  ('number',        'high',   0,    20, 0),   -- 기억한 자릿수 (게임이 20에서 끝남)
  ('sequence',      'high',   0,    25, 0),   -- 따라한 칸 수 (25에서 끝남)
  ('chimp',         'high',   0,    20, 0),   -- 숫자 개수 (20에서 끝남)
  ('order',         'low',    5,   600, 2),   -- 25칸을 누른 시간(초)
  ('timer_hidden',  'low',    0,    60, 2),   -- 목표와의 차이(초)
  ('timer_visible', 'low',    0,    60, 2),
  ('tracking',      'high',   0,   100, 1),   -- 표적 위에 있던 비율(%)
  ('combo',         'low',    5,   300, 2),   -- 초
  ('stroop',        'low',    5,   300, 2),
  ('corridor',      'low',    1,   300, 2),
  ('typing',        'low',    4,   300, 2),
  ('math_quick',    'low',    4,   300, 2)
on conflict (game_id) do update
  set better = excluded.better, min_score = excluded.min_score, max_score = excluded.max_score, decimals = excluded.decimals;
