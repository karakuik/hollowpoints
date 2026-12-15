create table if not exists public.first_blood_matches (
  match_id text primary key,
  match_data jsonb not null,
  participant_ids text[] not null default '{}',
  uploader_ids uuid[] not null default '{}',
  game_created_at bigint not null default 0,
  received_at timestamptz not null default now()
);

alter table public.first_blood_matches
  add column if not exists uploader_ids uuid[] not null default '{}';

create extension if not exists pgcrypto;

create table if not exists public.first_blood_uploaders (
  id uuid primary key default gen_random_uuid(),
  install_id uuid not null unique,
  label text not null check (char_length(label) between 1 and 80),
  token_hash text not null unique check (char_length(token_hash) = 64),
  enrolled_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);

create table if not exists public.first_blood_upload_receipts (
  match_id text not null references public.first_blood_matches(match_id) on delete cascade,
  uploader_id uuid not null references public.first_blood_uploaders(id) on delete cascade,
  payload_hash text not null check (char_length(payload_hash) = 64),
  received_at timestamptz not null default now(),
  primary key (match_id, uploader_id)
);

create table if not exists public.first_blood_rate_limits (
  bucket text primary key,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0
);

create or replace function public.first_blood_take_rate_limit(
  p_bucket text,
  p_maximum integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed boolean;
begin
  insert into public.first_blood_rate_limits as limits (bucket, window_started_at, request_count)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update set
    window_started_at = case
      when limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
      else limits.window_started_at
    end,
    request_count = case
      when limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
      else limits.request_count + 1
    end
  returning request_count <= p_maximum into allowed;
  return allowed;
end;
$$;

create index if not exists first_blood_matches_participants_idx
  on public.first_blood_matches using gin (participant_ids);
create index if not exists first_blood_matches_created_idx
  on public.first_blood_matches (game_created_at desc);

alter table public.first_blood_matches enable row level security;
alter table public.first_blood_uploaders enable row level security;
alter table public.first_blood_upload_receipts enable row level security;
alter table public.first_blood_rate_limits enable row level security;

revoke all on public.first_blood_matches, public.first_blood_uploaders,
  public.first_blood_upload_receipts, public.first_blood_rate_limits
  from anon, authenticated;
revoke execute on function public.first_blood_take_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.first_blood_take_rate_limit(text, integer, integer) to service_role;

-- Compact match projection for 2026 Wrapped (strips verbose item/spell tooltip metadata
-- inside Postgres so multi-thousand-match squad recaps stay fast under Netlify timeouts).
create or replace function public.first_blood_wrapped_matches(
  p_start_ms bigint,
  p_end_ms bigint,
  p_identity text default null,
  p_limit integer default 500,
  p_offset integer default 0
) returns table (
  match_id text,
  game_created_at bigint,
  first_blood jsonb,
  game_time numeric,
  win boolean,
  winning_team text,
  participants jsonb
)
language sql
security definer
set search_path = public
as $$
  select
    m.match_id,
    m.game_created_at,
    m.match_data->'firstBlood' as first_blood,
    case
      when (m.match_data->'liveData'->>'gameTime') ~ '^[0-9]+(\.[0-9]+)?$'
        then (m.match_data->'liveData'->>'gameTime')::numeric
      else null
    end as game_time,
    case
      when jsonb_typeof(m.match_data->'win') = 'boolean'
        then (m.match_data->>'win')::boolean
      else null
    end as win,
    m.match_data->>'winningTeam' as winning_team,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'name', p->'name',
            'hasRiotId', p->'hasRiotId',
            'champion', p->'champion',
            'team', p->'team',
            'won', p->'won',
            'gotFirstBlood', p->'gotFirstBlood',
            'wasFirstDeath', p->'wasFirstDeath',
            'kills', p->'kills',
            'pentakills', p->'pentakills',
            'scores', case
              when jsonb_typeof(p->'scores') = 'object' then jsonb_build_object(
                'kills', p->'scores'->'kills',
                'deaths', p->'scores'->'deaths',
                'assists', p->'scores'->'assists'
              )
              else null
            end,
            'augments', p->'augments',
            'items', case
              when jsonb_typeof(p->'items') = 'array' then coalesce(
                (
                  select jsonb_agg(
                    jsonb_build_object(
                      'itemID', it->'itemID',
                      'displayName', it->'displayName'
                    )
                  )
                  from jsonb_array_elements(p->'items') it
                ),
                '[]'::jsonb
              )
              else null
            end,
            'summonerSpells', case
              when jsonb_typeof(p->'summonerSpells') = 'object' then jsonb_build_object(
                'summonerSpellOne', jsonb_build_object('displayName', p->'summonerSpells'->'summonerSpellOne'->'displayName'),
                'summonerSpellTwo', jsonb_build_object('displayName', p->'summonerSpells'->'summonerSpellTwo'->'displayName')
              )
              else null
            end
          )
        )
        from jsonb_array_elements(coalesce(m.match_data->'participants', '[]'::jsonb)) p
      ),
      '[]'::jsonb
    ) as participants
  from public.first_blood_matches m
  where m.game_created_at >= p_start_ms
    and m.game_created_at <= p_end_ms
    and (p_identity is null or m.participant_ids @> array[p_identity])
  order by m.game_created_at desc
  limit least(greatest(coalesce(p_limit, 500), 1), 1000)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.first_blood_wrapped_matches(bigint, bigint, text, integer, integer) from public, anon, authenticated;
grant execute on function public.first_blood_wrapped_matches(bigint, bigint, text, integer, integer) to service_role;
