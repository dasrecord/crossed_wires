create table public.room_states (
  code text primary key check (code ~ '^[A-Z2-9]{6}$'),
  version bigint not null,
  state jsonb not null,
  due_at timestamptz,
  updated_at timestamptz not null default now()
);
create index room_clocks on public.room_states (due_at) where due_at is not null;
create table public.room_members (
  code text not null references public.room_states(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (code, user_id)
);
create table public.room_updates (
  code text primary key references public.room_states(code) on delete cascade,
  snapshot jsonb not null
);
create table public.request_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  count integer not null,
  primary key (user_id, bucket)
);

alter table public.room_states enable row level security;
alter table public.room_members enable row level security;
alter table public.room_updates enable row level security;
alter table public.request_limits enable row level security;
revoke all on public.room_states, public.room_members, public.room_updates, public.request_limits from anon, authenticated;
grant select on public.room_members, public.room_updates to authenticated;
grant all on public.room_states, public.room_members, public.room_updates, public.request_limits to service_role;

create policy own_membership on public.room_members for select to authenticated
  using (user_id = (select auth.uid()));
create policy member_snapshot on public.room_updates for select to authenticated
  using (exists (select 1 from public.room_members members where members.code = room_updates.code and members.user_id = (select auth.uid())));

create function public.commit_room(p_code text, p_expected bigint, p_state jsonb, p_snapshot jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare changed integer;
begin
  if (p_state->>'code') is distinct from p_code or (p_snapshot->>'code') is distinct from p_code
    or (p_state->>'version')::bigint <> p_expected + 1
    or (p_snapshot->>'version')::bigint <> p_expected + 1 then
    raise exception 'Invalid state version';
  end if;
  if p_expected = -1 then
    insert into public.room_states(code, version, state, due_at)
    values (p_code, 0, p_state, null) on conflict do nothing;
    get diagnostics changed = row_count;
  else
    update public.room_states set state = p_state, version = p_expected + 1,
      due_at = case when p_state->'match'->>'deadline' is not null then to_timestamp((p_state->'match'->>'deadline')::double precision / 1000) else null end,
      updated_at = now()
    where code = p_code and version = p_expected;
    get diagnostics changed = row_count;
  end if;
  if changed = 0 then return false; end if;
  delete from public.room_members where code = p_code and user_id::text not in
    (select person->>'id' from jsonb_array_elements(p_state->'players') person);
  insert into public.room_members(code, user_id)
    select p_code, (person->>'id')::uuid from jsonb_array_elements(p_state->'players') person
    on conflict do nothing;
  insert into public.room_updates(code, snapshot) values(p_code, p_snapshot)
    on conflict(code) do update set snapshot = excluded.snapshot;
  return true;
end;
$$;
revoke all on function public.commit_room(text, bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.commit_room(text, bigint, jsonb, jsonb) to service_role;

create function public.take_request(p_user uuid, p_bucket text, p_limit integer, p_seconds integer)
returns boolean language plpgsql set search_path = '' as $$
declare tally integer;
begin
  insert into public.request_limits(user_id, bucket, window_start, count)
  values (p_user, p_bucket, now(), 1)
  on conflict (user_id, bucket) do update set
    count = case when request_limits.window_start < now() - make_interval(secs => p_seconds) then 1 else request_limits.count + 1 end,
    window_start = case when request_limits.window_start < now() - make_interval(secs => p_seconds) then now() else request_limits.window_start end
  returning count into tally;
  return tally <= p_limit;
end;
$$;
revoke all on function public.take_request(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_request(uuid, text, integer, integer) to service_role;

create function public.expire_room_clocks()
returns integer language plpgsql set search_path = '' as $$
declare
  entry record; game jsonb; next_state jsonb; next_snapshot jsonb;
  clock_ms bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  team text; opponent text; duration_ms bigint; total integer := 0;
begin
  for entry in select * from public.room_states where due_at <= to_timestamp(clock_ms::double precision / 1000) for update skip locked loop
    game := entry.state->'match'; team := game->>'team';
    opponent := case when team = 'red' then 'blue' else 'red' end;
    if game->>'phase' = 'finished' or (game->>'paused')::boolean then continue; end if;
    next_state := entry.state;
    if entry.state->'settings'->>'timer' = 'bank' then
      game := game || jsonb_build_object('phase', 'finished', 'winner', opponent, 'reason', 'Time bank empty', 'deadline', null, 'paused', false);
      next_state := jsonb_set(next_state, array['wins', opponent], to_jsonb((next_state->'wins'->>opponent)::integer + 1));
    else
      duration_ms := (case when entry.state->'settings'->>'timer' = 'turn' then entry.state->'settings'->>'turnSeconds' else entry.state->'settings'->>'clueSeconds' end)::bigint * 1000;
      game := game || jsonb_build_object('team', opponent, 'turn', (game->>'turn')::integer + 1, 'phase', 'clue', 'guessesLeft', 0, 'turnStarted', clock_ms, 'deadline', clock_ms + duration_ms);
    end if;
    next_state := jsonb_set(next_state, '{match}', game);
    next_state := jsonb_set(next_state, '{version}', to_jsonb(entry.version + 1));
    select snapshot into next_snapshot from public.room_updates where code = entry.code;
    next_snapshot := next_snapshot || jsonb_build_object('match', (game - 'cards') || jsonb_build_object('cards', case when game->>'phase' = 'finished' then game->'cards' else next_snapshot->'match'->'cards' end), 'wins', next_state->'wins', 'version', entry.version + 1, 'serverNow', clock_ms);
    perform public.commit_room(entry.code, entry.version, next_state, next_snapshot);
    total := total + 1;
  end loop;
  return total;
end;
$$;
revoke all on function public.expire_room_clocks() from public, anon, authenticated;
grant execute on function public.expire_room_clocks() to service_role;

do $$ begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.room_updates;
  end if;
end $$;