-- Lets the organizer turn wishlists on or off for a draw (Settings).
-- When off, existing wishlist items are kept in the database but are not
-- returned to anyone and cannot be added or removed. Turning it back on shows
-- them again as they were.

alter table public.draws add column wishlist_enabled boolean not null default true;

create or replace function public.get_draw(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', d.slug, 'name', d.name, 'budget', d.budget, 'event_date', d.event_date,
                            'drawn_at', d.drawn_at, 'wishlist_enabled', d.wishlist_enabled)
  from public.draws d where d.slug = p_slug
$$;

-- Participant view: wishlists are empty when the feature is off.
create or replace function private.participant_payload(p_participant_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'role', 'participant',
    'name', p.name,
    'recipient_name', r.name,
    'recipient_wishlist', case when d.wishlist_enabled then coalesce((
      select jsonb_agg(jsonb_build_object('text', w.item_text) order by w.created_at)
      from public.wishlist_items w where w.participant_id = r.id), '[]'::jsonb) else '[]'::jsonb end,
    'my_wishlist', case when d.wishlist_enabled then coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'text', w.item_text) order by w.created_at)
      from public.wishlist_items w where w.participant_id = p.id), '[]'::jsonb) else '[]'::jsonb end,
    'draw', jsonb_build_object('slug', d.slug, 'name', d.name, 'budget', d.budget, 'event_date', d.event_date,
                               'drawn_at', d.drawn_at, 'wishlist_enabled', d.wishlist_enabled)
  )
  from public.participants p
  join public.draws d on d.id = p.draw_id
  left join public.participants r on r.id = p.recipient_id
  where p.id = p_participant_id
$$;

-- Organizer view: adds wishlist_enabled; wish_count is null when off.
create or replace function private.admin_payload(d public.draws) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'draw', jsonb_build_object(
      'slug', d.slug, 'name', d.name, 'budget', d.budget, 'event_date', d.event_date,
      'drawn_at', d.drawn_at, 'admin_token', d.admin_token, 'wishlist_enabled', d.wishlist_enabled),
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'pin', private.dec_pin(p.pin_enc, d.admin_token),
        'phone', case when p.phone_enc is null then null else private.dec_pin(p.phone_enc, d.admin_token) end,
        'logged_in', p.first_login_at is not null,
        'recipient_name', r.name,
        'excluded_ids', coalesce((
          select jsonb_agg(e.excluded_id) from public.exclusions e where e.giver_id = p.id), '[]'::jsonb),
        'assignment_excluded', exists (
          select 1 from public.exclusions e where e.giver_id = p.id and e.excluded_id = p.recipient_id),
        'wish_count', case when d.wishlist_enabled
          then (select count(*) from public.wishlist_items w where w.participant_id = p.id) end
      ) order by p.created_at, p.name)
      from public.participants p
      left join public.participants r on r.id = p.recipient_id
      where p.draw_id = d.id), '[]'::jsonb)
  )
$$;

-- Adding or removing items is refused while wishlists are off.
create or replace function public.add_wish(p_slug text, p_pin text, p_text text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a record;
  v_text text := btrim(coalesce(p_text, ''));
  v_id uuid;
begin
  select * into a from private.authenticate(p_slug, p_pin);
  if a.o_kind is distinct from 'participant' then return jsonb_build_object('error', 'invalid_pin'); end if;
  if not (select d.wishlist_enabled from public.draws d where d.id = a.o_draw_id) then
    raise exception 'wishlist_disabled';
  end if;
  if char_length(v_text) < 1 or char_length(v_text) > 200 then raise exception 'invalid_text'; end if;
  if (select count(*) from public.wishlist_items w where w.participant_id = a.o_participant_id) >= 50 then
    raise exception 'too_many_items';
  end if;
  insert into public.wishlist_items (participant_id, item_text) values (a.o_participant_id, v_text)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'text', v_text);
end $$;

create or replace function public.remove_wish(p_slug text, p_pin text, p_item_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare a record;
begin
  select * into a from private.authenticate(p_slug, p_pin);
  if a.o_kind is distinct from 'participant' then return jsonb_build_object('error', 'invalid_pin'); end if;
  if not (select d.wishlist_enabled from public.draws d where d.id = a.o_draw_id) then
    raise exception 'wishlist_disabled';
  end if;
  delete from public.wishlist_items w where w.id = p_item_id and w.participant_id = a.o_participant_id;
  return jsonb_build_object('ok', true);
end $$;

-- Settings also take wishlist_enabled (null keeps the current value).
drop function public.admin_update_settings(text, uuid, text, date, text, text);
create function public.admin_update_settings(p_slug text, p_token uuid, p_budget text, p_event_date date,
                                             p_new_admin_pin text default null, p_name text default null,
                                             p_wishlist_enabled boolean default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.draws;
  v_budget text;
begin
  d := private.auth_admin(p_slug, p_token);
  v_budget := private.clean_budget(p_budget);
  if nullif(p_new_admin_pin, '') is not null then
    if p_new_admin_pin !~ '^[0-9]{4,8}$' then raise exception 'invalid_pin_format'; end if;
    if p_new_admin_pin = any(private.used_pins(d)) then raise exception 'pin_in_use'; end if;
    update public.draws set admin_pin_hash = private.hash_pin(p_new_admin_pin) where id = d.id;
  end if;
  if p_name is not null then
    update public.draws set name = private.clean_name(p_name) where id = d.id;
  end if;
  update public.draws
  set budget = v_budget, event_date = p_event_date,
      wishlist_enabled = coalesce(p_wishlist_enabled, wishlist_enabled)
  where id = d.id;
  select * into d from public.draws where id = d.id;
  return private.admin_payload(d);
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.admin_update_settings(text, uuid, text, date, text, text, boolean) from public;
grant execute on function public.admin_update_settings(text, uuid, text, date, text, text, boolean) to anon, authenticated;
