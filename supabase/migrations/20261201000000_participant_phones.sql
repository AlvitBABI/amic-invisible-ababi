-- Optional phone number per participant, so the organizer can send each person
-- their personal link through WhatsApp. Like the PIN, the phone is stored
-- encrypted with the draw's admin_token, so only the organizer can read it.

alter table public.participants add column phone_enc bytea;

-- Same as before, plus 'phone' (E.164, e.g. +34600111222, or null).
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
        'wish_count', (select count(*) from public.wishlist_items w where w.participant_id = p.id)
      ) order by p.created_at, p.name)
      from public.participants p
      left join public.participants r on r.id = p.recipient_id
      where p.draw_id = d.id), '[]'::jsonb)
  )
$$;

-- Sets (or clears, with null/empty) a participant's phone. The client sends it
-- normalized to E.164: '+' followed by 7 to 15 digits.
create function public.admin_set_phone(p_slug text, p_token uuid, p_participant_id uuid, p_phone text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.draws;
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  d := private.auth_admin(p_slug, p_token);
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'invalid_phone';
  end if;
  update public.participants
  set phone_enc = case when v_phone is null then null else private.enc_pin(v_phone, d.admin_token) end
  where id = p_participant_id and draw_id = d.id;
  if not found then raise exception 'not_found'; end if;
  return private.admin_payload(d);
end $$;

revoke all on function public.admin_set_phone(text, uuid, uuid, text) from public;
grant execute on function public.admin_set_phone(text, uuid, uuid, text) to anon, authenticated;
