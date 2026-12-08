-- Security hardening.
--
-- 1. Encryption key in Supabase Vault.
--    pin_enc, phone_enc and pin_lookup used the draw's admin_token as their only
--    key, and admin_token sits in plain text in public.draws, so a copy of the
--    database was enough to decrypt every PIN and phone number. They are now
--    keyed with (vault secret || admin_token). The vault secret is generated
--    here inside the database (it never appears in this repo) and Vault stores
--    it encrypted with a key held outside the database, so a dump or backup of
--    the tables alone no longer reveals anything.
--
-- 2. Per-device lockout.
--    Login is PIN-only, so a failed guess can't be tied to a participant.
--    Instead: 5 failures from the same IP address in 15 minutes locks that
--    device out (across all draws), on top of the existing 10 failures per draw
--    in 15 minutes. The IP comes from Cloudflare's cf-connecting-ip header and is
--    stored only as an HMAC (keyed with the vault secret), never in plain text.
--
-- 3. Phone numbers are deleted when they're no longer needed:
--    - when the participant logs in for the first time (they've clearly got
--      their link/PIN), and
--    - the day after the draw's event_date, for anyone who never logged in
--      (daily pg_cron job, see 20261208010000).
--    participants.first_login_at records the first login so the organiser can
--    see who's in. Participants who already have wishlist items have clearly
--    logged in before, so they're marked and their phones removed now.

-- ---------------------------------------------------------------------------
-- 1. Vault key
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'amic_enc_key') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'amic_enc_key',
      'Encryption/HMAC key for participant PINs, phones and login IPs');
  end if;
end $$;

create or replace function private.enc_key() returns text
language sql stable set search_path = '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'amic_enc_key'
$$;

-- Re-encrypt existing data with the new key (old key = admin_token alone).
do $$
declare k text := private.enc_key();
begin
  if k is null then raise exception 'vault key missing'; end if;
  update public.participants p
  set pin_enc = extensions.pgp_sym_encrypt(
        extensions.pgp_sym_decrypt(p.pin_enc, d.admin_token::text),
        k || d.admin_token::text, 'cipher-algo=aes256'),
      phone_enc = case when p.phone_enc is null then null else extensions.pgp_sym_encrypt(
        extensions.pgp_sym_decrypt(p.phone_enc, d.admin_token::text),
        k || d.admin_token::text, 'cipher-algo=aes256') end,
      pin_lookup = extensions.hmac(
        extensions.pgp_sym_decrypt(p.pin_enc, d.admin_token::text),
        k || d.admin_token::text, 'sha256')
  from public.draws d
  where d.id = p.draw_id;
end $$;

create or replace function private.enc_pin(p_pin text, p_key uuid) returns bytea
language sql volatile set search_path = '' as $$
  select extensions.pgp_sym_encrypt(p_pin, private.enc_key() || p_key::text, 'cipher-algo=aes256')
$$;

create or replace function private.dec_pin(p_enc bytea, p_key uuid) returns text
language sql stable set search_path = '' as $$
  select extensions.pgp_sym_decrypt(p_enc, private.enc_key() || p_key::text)
$$;

create or replace function private.pin_lookup(p_pin text, p_key uuid) returns bytea
language sql stable set search_path = '' as $$
  select extensions.hmac(p_pin, private.enc_key() || p_key::text, 'sha256')
$$;

-- ---------------------------------------------------------------------------
-- 2. Per-device lockout
-- ---------------------------------------------------------------------------

alter table public.login_attempts add column if not exists ip_hash bytea;
create index if not exists login_attempts_ip_time_idx on public.login_attempts (ip_hash, attempted_at);
create index if not exists login_attempts_draw_time_idx on public.login_attempts (draw_id, attempted_at);

-- HMAC of the caller's IP, or null if it can't be determined (then only the
-- per-draw limit applies).
create or replace function private.client_ip_hash() returns bytea
language plpgsql stable set search_path = '' as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  ip text;
begin
  ip := nullif(btrim(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1))), '');
  if ip is null then return null; end if;
  return extensions.hmac(ip, private.enc_key(), 'sha256');
end $$;

-- ---------------------------------------------------------------------------
-- 3. Phone deletion
-- ---------------------------------------------------------------------------

alter table public.participants add column if not exists first_login_at timestamptz;

update public.participants p
set first_login_at = now(), phone_enc = null
where p.first_login_at is null
  and exists (select 1 from public.wishlist_items w where w.participant_id = p.id);

-- Checks a PIN: one indexed lookup for participants, at most one bcrypt.
-- Limits: 10 failures per draw and 5 failures per device (IP), each in 15 minutes.
-- A participant's first successful login deletes their phone number.
-- Returns o_kind = 'admin' | 'participant' | null (wrong PIN).
create or replace function private.authenticate(p_slug text, p_pin text, out o_kind text, out o_draw_id uuid, out o_participant_id uuid)
language plpgsql volatile set search_path = '' as $$
declare
  d public.draws;
  v_ip bytea := private.client_ip_hash();
  v_fails int;
  r record;
begin
  -- Lock the draw so the failure counts and the new failure are recorded atomically.
  select * into d from public.draws where slug = p_slug for update;
  if not found then raise exception 'not_found'; end if;
  o_draw_id := d.id;

  if v_ip is not null then
    select count(*) into v_fails from public.login_attempts a
    where a.ip_hash = v_ip and a.attempted_at > now() - interval '15 minutes';
    if v_fails >= 5 then raise exception 'rate_limited'; end if;
  end if;

  select count(*) into v_fails from public.login_attempts a
  where a.draw_id = d.id and a.attempted_at > now() - interval '15 minutes';
  if v_fails >= 10 then raise exception 'rate_limited'; end if;

  if coalesce(p_pin, '') ~ '^[0-9]{4,8}$' then
    select p.id, p.pin_hash, p.first_login_at into r from public.participants p
    where p.draw_id = d.id and p.pin_lookup = private.pin_lookup(p_pin, d.admin_token);
    if found then
      if extensions.crypt(p_pin, r.pin_hash) = r.pin_hash then
        o_kind := 'participant';
        o_participant_id := r.id;
        update public.participants
        set first_login_at = coalesce(first_login_at, now()), phone_enc = null
        where id = r.id and (first_login_at is null or phone_enc is not null);
        return;
      end if;
    elsif extensions.crypt(p_pin, d.admin_pin_hash) = d.admin_pin_hash then
      o_kind := 'admin';
      return;
    end if;
  end if;

  insert into public.login_attempts (draw_id, ip_hash) values (d.id, v_ip);
  delete from public.login_attempts a where a.attempted_at < now() - interval '1 day';
end $$;

-- Deletes phone numbers of draws whose event date has passed.
create or replace function private.purge_expired_phones() returns void
language sql volatile set search_path = '' as $$
  update public.participants p
  set phone_enc = null
  from public.draws d
  where d.id = p.draw_id and p.phone_enc is not null and d.event_date < current_date
$$;

select private.purge_expired_phones();

create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'purge-expired-phones';
select cron.schedule('purge-expired-phones', '17 * * * *', 'select private.purge_expired_phones()');

-- Organiser view: adds logged_in per participant.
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
        'logged_in', p.first_login_at is not null,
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

revoke all on all functions in schema private from public, anon, authenticated;
