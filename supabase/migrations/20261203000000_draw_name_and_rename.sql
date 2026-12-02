-- Stores the draw's name (until now it was only used to build the slug), shows
-- it to everyone, lets the organizer edit it, and lets the organizer rename
-- participants.

alter table public.draws add column name text
  check (name is null or (char_length(name) between 1 and 60 and name = btrim(name)));

-- Existing draws: rebuild a readable name from the slug ("familia-2026-ab12cd" -> "Familia 2026").
update public.draws
set name = initcap(replace(regexp_replace(slug, '-[0-9a-f]{6}$', ''), '-', ' '))
where name is null;

alter table public.draws alter column name set not null;

create or replace function public.get_draw(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', d.slug, 'name', d.name, 'budget', d.budget, 'event_date', d.event_date, 'drawn_at', d.drawn_at)
  from public.draws d where d.slug = p_slug
$$;

create or replace function public.create_draw(p_name text, p_admin_pin text, p_budget numeric default null, p_event_date date default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text;
  v_base text;
  v_slug text;
  d public.draws;
begin
  if coalesce(p_admin_pin, '') !~ '^[0-9]{4,8}$' then raise exception 'invalid_pin_format'; end if;
  if p_budget is not null and (p_budget < 0 or p_budget > 99999999) then raise exception 'invalid_budget'; end if;
  v_name := private.clean_name(p_name);
  v_base := translate(lower(v_name), 'àáâäãèéêëìíîïòóôöõùúûüçñ·ŀ', 'aaaaaeeeeiiiiooooouuuucn-l');
  v_base := left(btrim(regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'), '-'), 40);
  v_base := btrim(v_base, '-');
  if v_base = '' then v_base := 'sorteig'; end if;

  loop
    v_slug := v_base || '-' || encode(extensions.gen_random_bytes(3), 'hex');
    begin
      insert into public.draws (slug, name, admin_pin_hash, budget, event_date)
      values (v_slug, v_name, private.hash_pin(p_admin_pin), p_budget, p_event_date)
      returning * into d;
      exit;
    exception when unique_violation then
      -- slug collision, try another suffix
    end;
  end loop;

  return jsonb_build_object('slug', d.slug, 'admin_token', d.admin_token);
end $$;

create or replace function private.participant_payload(p_participant_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'role', 'participant',
    'name', p.name,
    'recipient_name', r.name,
    'recipient_wishlist', coalesce((
      select jsonb_agg(jsonb_build_object('text', w.item_text) order by w.created_at)
      from public.wishlist_items w where w.participant_id = r.id), '[]'::jsonb),
    'my_wishlist', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'text', w.item_text) order by w.created_at)
      from public.wishlist_items w where w.participant_id = p.id), '[]'::jsonb),
    'draw', jsonb_build_object('slug', d.slug, 'name', d.name, 'budget', d.budget, 'event_date', d.event_date, 'drawn_at', d.drawn_at)
  )
  from public.participants p
  join public.draws d on d.id = p.draw_id
  left join public.participants r on r.id = p.recipient_id
  where p.id = p_participant_id
$$;

create or replace function private.admin_payload(d public.draws) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'draw', jsonb_build_object(
      'slug', d.slug, 'name', d.name, 'budget', d.budget, 'event_date', d.event_date,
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

-- Settings now also take the draw name (null keeps the current one).
drop function public.admin_update_settings(text, uuid, numeric, date, text);
create function public.admin_update_settings(p_slug text, p_token uuid, p_budget numeric, p_event_date date,
                                             p_new_admin_pin text default null, p_name text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare d public.draws;
begin
  d := private.auth_admin(p_slug, p_token);
  if p_budget is not null and (p_budget < 0 or p_budget > 99999999) then raise exception 'invalid_budget'; end if;
  if nullif(p_new_admin_pin, '') is not null then
    if p_new_admin_pin !~ '^[0-9]{4,8}$' then raise exception 'invalid_pin_format'; end if;
    if p_new_admin_pin = any(private.used_pins(d)) then raise exception 'pin_in_use'; end if;
    update public.draws set admin_pin_hash = private.hash_pin(p_new_admin_pin) where id = d.id;
  end if;
  if p_name is not null then
    update public.draws set name = private.clean_name(p_name) where id = d.id;
  end if;
  update public.draws set budget = p_budget, event_date = p_event_date where id = d.id;
  select * into d from public.draws where id = d.id;
  return private.admin_payload(d);
end $$;

-- Renames a participant (allowed before and after the draw).
create function public.admin_rename_participant(p_slug text, p_token uuid, p_participant_id uuid, p_name text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.draws;
  v_name text;
begin
  d := private.auth_admin(p_slug, p_token);
  if not exists (select 1 from public.participants x where x.id = p_participant_id and x.draw_id = d.id) then
    raise exception 'not_found';
  end if;
  v_name := private.clean_name(p_name);
  if exists (select 1 from public.participants x
             where x.draw_id = d.id and x.id <> p_participant_id and lower(x.name) = lower(v_name)) then
    raise exception 'duplicate_name' using detail = v_name;
  end if;
  update public.participants set name = v_name where id = p_participant_id;
  return private.admin_payload(d);
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function
  public.admin_update_settings(text, uuid, numeric, date, text, text),
  public.admin_rename_participant(text, uuid, uuid, text)
from public;
grant execute on function
  public.admin_update_settings(text, uuid, numeric, date, text, text),
  public.admin_rename_participant(text, uuid, uuid, text)
to anon, authenticated;
