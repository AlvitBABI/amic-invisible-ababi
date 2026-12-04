-- Fast PIN login.
--
-- Before: a login checked the PIN with bcrypt against the admin PIN and then
-- every participant of the draw in turn (~19 ms each), so a 100-person draw
-- needed up to ~2 s per login or wishlist change, close to the 3 s API timeout.
--
-- Now each participant also stores pin_lookup = HMAC-SHA256(pin, admin_token).
-- Login finds the participant directly by (draw_id, pin_lookup) and then does
-- a single bcrypt check, so any login costs one bcrypt whatever the draw size.
--
-- The HMAC key is the draw's admin_token, the same key that already encrypts
-- pin_enc, so someone with a copy of the database learns nothing they couldn't
-- already get by decrypting pin_enc.
--
-- authenticate() now also locks the draw row, so the "10 failures in 15
-- minutes" limit can't be bypassed by firing many guesses in parallel.

create function private.pin_lookup(p_pin text, p_key uuid) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.hmac(p_pin, p_key::text, 'sha256')
$$;

alter table public.participants add column pin_lookup bytea;

update public.participants p
set pin_lookup = private.pin_lookup(private.dec_pin(p.pin_enc, d.admin_token), d.admin_token)
from public.draws d
where d.id = p.draw_id;

alter table public.participants alter column pin_lookup set not null;
create unique index participants_draw_pin_lookup_key on public.participants (draw_id, pin_lookup);

-- Inserts a participant with a fresh PIN. Caller must hold the draw lock.
create or replace function private.insert_participant(d public.draws, p_name text, used text[], out o_id uuid, out o_name text, out o_pin text)
language plpgsql volatile set search_path = '' as $$
begin
  o_name := private.clean_name(p_name);
  if exists (select 1 from public.participants p where p.draw_id = d.id and lower(p.name) = lower(o_name)) then
    raise exception 'duplicate_name' using detail = o_name;
  end if;
  if (select count(*) from public.participants p where p.draw_id = d.id) >= 100 then
    raise exception 'too_many_participants';
  end if;
  o_pin := private.unique_pin(d, used);
  insert into public.participants (draw_id, name, pin_hash, pin_enc, pin_lookup)
  values (d.id, o_name, private.hash_pin(o_pin), private.enc_pin(o_pin, d.admin_token),
          private.pin_lookup(o_pin, d.admin_token))
  returning id into o_id;
end $$;

create or replace function public.admin_reset_pin(p_slug text, p_token uuid, p_participant_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.draws;
  v_pin text;
begin
  d := private.auth_admin(p_slug, p_token);
  if not exists (select 1 from public.participants x where x.id = p_participant_id and x.draw_id = d.id) then
    raise exception 'not_found';
  end if;
  v_pin := private.unique_pin(d, private.used_pins(d));
  update public.participants
  set pin_hash = private.hash_pin(v_pin),
      pin_enc = private.enc_pin(v_pin, d.admin_token),
      pin_lookup = private.pin_lookup(v_pin, d.admin_token)
  where id = p_participant_id;
  return jsonb_build_object('pin', v_pin);
end $$;

-- Checks a PIN: one indexed lookup for participants, at most one bcrypt.
-- Failed attempts are recorded; 10 failures per draw in 15 minutes locks login.
-- Returns o_kind = 'admin' | 'participant' | null (wrong PIN).
create or replace function private.authenticate(p_slug text, p_pin text, out o_kind text, out o_draw_id uuid, out o_participant_id uuid)
language plpgsql volatile set search_path = '' as $$
declare
  d public.draws;
  v_fails int;
  r record;
begin
  -- Lock the draw so the failure count and the new failure are recorded atomically.
  select * into d from public.draws where slug = p_slug for update;
  if not found then raise exception 'not_found'; end if;
  o_draw_id := d.id;

  select count(*) into v_fails from public.login_attempts a
  where a.draw_id = d.id and a.attempted_at > now() - interval '15 minutes';
  if v_fails >= 10 then raise exception 'rate_limited'; end if;

  if coalesce(p_pin, '') ~ '^[0-9]{4,8}$' then
    select p.id, p.pin_hash into r from public.participants p
    where p.draw_id = d.id and p.pin_lookup = private.pin_lookup(p_pin, d.admin_token);
    if found then
      if extensions.crypt(p_pin, r.pin_hash) = r.pin_hash then
        o_kind := 'participant';
        o_participant_id := r.id;
        return;
      end if;
    elsif extensions.crypt(p_pin, d.admin_pin_hash) = d.admin_pin_hash then
      o_kind := 'admin';
      return;
    end if;
  end if;

  insert into public.login_attempts (draw_id) values (d.id);
  delete from public.login_attempts a where a.attempted_at < now() - interval '1 day';
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
