-- The budget becomes free text (up to 200 characters), so the organizer can
-- write things like "20-30 €, better something handmade".

alter table public.draws drop constraint if exists draws_budget_check;
alter table public.draws alter column budget type text using (
  case when budget is null then null
       else regexp_replace(budget::text, '\.00$', '') || ' €' end
);
alter table public.draws add constraint draws_budget_check
  check (budget is null or (char_length(budget) between 1 and 200 and budget = btrim(budget)));

-- Trims the text; empty means no budget.
create function private.clean_budget(p_budget text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := nullif(btrim(coalesce(p_budget, '')), '');
begin
  if char_length(v) > 200 then raise exception 'invalid_budget'; end if;
  return v;
end $$;

drop function public.create_draw(text, text, numeric, date);
create function public.create_draw(p_name text, p_admin_pin text, p_budget text default null, p_event_date date default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text;
  v_budget text;
  v_base text;
  v_slug text;
  d public.draws;
begin
  if coalesce(p_admin_pin, '') !~ '^[0-9]{4,8}$' then raise exception 'invalid_pin_format'; end if;
  v_budget := private.clean_budget(p_budget);
  v_name := private.clean_name(p_name);
  v_base := translate(lower(v_name), 'àáâäãèéêëìíîïòóôöõùúûüçñ·ŀ', 'aaaaaeeeeiiiiooooouuuucn-l');
  v_base := left(btrim(regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'), '-'), 40);
  v_base := btrim(v_base, '-');
  if v_base = '' then v_base := 'sorteig'; end if;

  loop
    v_slug := v_base || '-' || encode(extensions.gen_random_bytes(3), 'hex');
    begin
      insert into public.draws (slug, name, admin_pin_hash, budget, event_date)
      values (v_slug, v_name, private.hash_pin(p_admin_pin), v_budget, p_event_date)
      returning * into d;
      exit;
    exception when unique_violation then
      -- slug collision, try another suffix
    end;
  end loop;

  return jsonb_build_object('slug', d.slug, 'admin_token', d.admin_token);
end $$;

drop function public.admin_update_settings(text, uuid, numeric, date, text, text);
create function public.admin_update_settings(p_slug text, p_token uuid, p_budget text, p_event_date date,
                                             p_new_admin_pin text default null, p_name text default null)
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
  update public.draws set budget = v_budget, event_date = p_event_date where id = d.id;
  select * into d from public.draws where id = d.id;
  return private.admin_payload(d);
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function
  public.create_draw(text, text, text, date),
  public.admin_update_settings(text, uuid, text, date, text, text)
from public;
grant execute on function
  public.create_draw(text, text, text, date),
  public.admin_update_settings(text, uuid, text, date, text, text)
to anon, authenticated;
