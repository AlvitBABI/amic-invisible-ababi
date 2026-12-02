-- Exclusions: the organizer can say "X must not gift to Y". They are one-way:
-- X -> Y does not stop Y from gifting X (add both directions for that).
-- The draw now searches for a single random cycle that avoids every exclusion.

create table public.exclusions (
  draw_id     uuid not null,
  giver_id    uuid not null,
  excluded_id uuid not null,
  primary key (giver_id, excluded_id),
  constraint exclusions_giver_fkey foreign key (draw_id, giver_id)
    references public.participants (draw_id, id) on delete cascade,
  constraint exclusions_excluded_fkey foreign key (draw_id, excluded_id)
    references public.participants (draw_id, id) on delete cascade,
  constraint exclusions_no_self check (giver_id <> excluded_id)
);
create index exclusions_draw_idx on public.exclusions (draw_id);
create index exclusions_excluded_idx on public.exclusions (excluded_id);

alter table public.exclusions enable row level security;
revoke all on table public.exclusions from public, anon, authenticated;

-- Admin payload, now with each participant's exclusions and whether their
-- current assignment breaks one (e.g. exclusions added after the draw).
create or replace function private.admin_payload(d public.draws) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'draw', jsonb_build_object(
      'slug', d.slug, 'budget', d.budget, 'event_date', d.event_date,
      'drawn_at', d.drawn_at, 'admin_token', d.admin_token),
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'pin', private.dec_pin(p.pin_enc, d.admin_token),
        'phone', case when p.phone_enc is null then null else private.dec_pin(p.phone_enc, d.admin_token) end,
        'recipient_name', r.name,
        'excluded_ids', coalesce((
          select jsonb_agg(e.excluded_id) from public.exclusions e where e.giver_id = p.id), '[]'::jsonb),
        'assignment_excluded', exists (
          select 1 from public.exclusions e where e.giver_id = p.id and e.excluded_id = p.recipient_id),
        'wish_count', (select count(*) from public.wishlist_items w where w.participant_id = p.id)
      ) order by p.created_at, p.name)
      from public.participants p
      left join public.participants r on r.id = p.recipient_id
      where p.draw_id = d.id), '[]'::jsonb)
  )
$$;

-- Replaces the list of people a participant must not gift to.
create function public.admin_set_exclusions(p_slug text, p_token uuid, p_participant_id uuid, p_excluded_ids uuid[])
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.draws;
  v_ids uuid[] := array(select distinct x from unnest(coalesce(p_excluded_ids, '{}')) x where x is not null);
begin
  d := private.auth_admin(p_slug, p_token);
  if not exists (select 1 from public.participants x where x.id = p_participant_id and x.draw_id = d.id) then
    raise exception 'not_found';
  end if;
  if p_participant_id = any(v_ids)
     or (select count(*) from public.participants x where x.draw_id = d.id and x.id = any(v_ids)) <> cardinality(v_ids) then
    raise exception 'not_found';
  end if;
  delete from public.exclusions where giver_id = p_participant_id;
  insert into public.exclusions (draw_id, giver_id, excluded_id)
  select d.id, p_participant_id, x from unnest(v_ids) x;
  return private.admin_payload(d);
end $$;

-- Random order of 1..n (Fisher-Yates).
create function private.shuffled(n int) returns int[]
language plpgsql volatile set search_path = '' as $$
declare
  a int[] := array(select generate_series(1, n));
  i int; j int; t int;
begin
  for i in reverse n..2 loop
    j := 1 + floor(random() * i)::int;
    t := a[i]; a[i] := a[j]; a[j] := t;
  end loop;
  return a;
end $$;

-- Finds a random cycle through all participants of a draw that avoids every
-- exclusion: randomized depth-first search with restarts. Returns the ids in
-- cycle order (each gives to the next, the last to the first), or null if
-- none was found.
create function private.find_cycle(p_draw_id uuid) returns uuid[]
language plpgsql volatile set search_path = '' as $$
declare
  ids uuid[];
  n int;
  allowed boolean[];   -- allowed[(i-1)*n + j]: i may gift to j
  path int[];
  used boolean[];
  orders int[];        -- candidate order for depth k at offset (k-1)*n
  ptr int[];
  k int; c int; i int; steps int; restart int;
begin
  ids := array(select x.id from public.participants x where x.draw_id = p_draw_id order by random());
  n := cardinality(ids);
  if n < 3 then return null; end if;

  allowed := array_fill(true, array[n * n]);
  for i in 1..n loop allowed[(i - 1) * n + i] := false; end loop;
  for i, c in
    select array_position(ids, e.giver_id), array_position(ids, e.excluded_id)
    from public.exclusions e where e.draw_id = p_draw_id
  loop
    allowed[(i - 1) * n + c] := false;
  end loop;

  -- Quick impossibility check: everyone needs someone to gift and a gifter.
  for i in 1..n loop
    if not exists (select 1 from generate_series(1, n) j where allowed[(i - 1) * n + j])
       or not exists (select 1 from generate_series(1, n) j where allowed[(j - 1) * n + i]) then
      return null;
    end if;
  end loop;

  for restart in 1..30 loop
    path := array_fill(0, array[n]);
    used := array_fill(false, array[n]);
    orders := array_fill(0, array[n * n]);
    ptr := array_fill(0, array[n]);
    path[1] := 1 + floor(random() * n)::int;
    used[path[1]] := true;
    orders[n + 1 : 2 * n] := private.shuffled(n);
    k := 1;
    steps := 0;

    loop
      steps := steps + 1;
      exit when steps > 20000;  -- stuck in a bad branch: restart

      if k = n then
        if allowed[(path[n] - 1) * n + path[1]] then
          return array(select ids[path[x]] from generate_series(1, n) x);
        end if;
        used[path[k]] := false;
        k := k - 1;
        continue;
      end if;

      ptr[k + 1] := ptr[k + 1] + 1;
      if ptr[k + 1] > n then
        exit when k = 1;  -- whole tree searched
        used[path[k]] := false;
        k := k - 1;
        continue;
      end if;

      c := orders[k * n + ptr[k + 1]];
      if not used[c] and allowed[(path[k] - 1) * n + c] then
        k := k + 1;
        path[k] := c;
        used[c] := true;
        if k < n then
          orders[k * n + 1 : (k + 1) * n] := private.shuffled(n);
          ptr[k + 1] := 0;
        end if;
      end if;
    end loop;

    exit when k = 1 and ptr[2] > n;  -- exhaustive search found nothing
  end loop;
  return null;
end $$;

-- Draw: a single random cycle (no self-gifts, no mutual pairs with 3+ people)
-- that respects the exclusions.
create or replace function public.admin_run_draw(p_slug text, p_token uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.draws;
  v_cycle uuid[];
  v_n int;
begin
  d := private.auth_admin(p_slug, p_token);
  select count(*) into v_n from public.participants x where x.draw_id = d.id;
  if v_n < 3 then raise exception 'min_3'; end if;

  v_cycle := private.find_cycle(d.id);
  if v_cycle is null then raise exception 'no_valid_draw'; end if;

  update public.participants p
  set recipient_id = v_cycle[(c.i % v_n)::int + 1]
  from unnest(v_cycle) with ordinality as c(id, i)
  where p.id = c.id;

  update public.draws set drawn_at = now() where id = d.id;
  select * into d from public.draws where id = d.id;
  return private.admin_payload(d);
end $$;

-- Removing someone after the draw: their gifter takes over their recipient,
-- unless that is excluded (or otherwise impossible), in which case the draw resets.
create or replace function public.admin_remove_participant(p_slug text, p_token uuid, p_participant_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.draws;
  p public.participants;
  v_giver uuid;
  v_reset boolean := false;
begin
  d := private.auth_admin(p_slug, p_token);
  select * into p from public.participants x where x.id = p_participant_id and x.draw_id = d.id;
  if not found then raise exception 'not_found'; end if;

  if d.drawn_at is not null then
    select x.id into v_giver from public.participants x where x.draw_id = d.id and x.recipient_id = p.id;
    if v_giver is null or p.recipient_id is null
       or (select count(*) from public.participants x where x.draw_id = d.id) - 1 < 3
       or (select x.recipient_id from public.participants x where x.id = p.recipient_id) = v_giver
       or exists (select 1 from public.exclusions e where e.giver_id = v_giver and e.excluded_id = p.recipient_id) then
      v_reset := true;
    else
      update public.participants set recipient_id = p.recipient_id where id = v_giver;
    end if;
  end if;

  delete from public.participants where id = p.id;

  if v_reset then
    update public.participants set recipient_id = null where draw_id = d.id;
    update public.draws set drawn_at = null where id = d.id;
  end if;
  return jsonb_build_object('draw_reset', v_reset);
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.admin_set_exclusions(text, uuid, uuid, uuid[]) from public;
grant execute on function public.admin_set_exclusions(text, uuid, uuid, uuid[]) to anon, authenticated;
