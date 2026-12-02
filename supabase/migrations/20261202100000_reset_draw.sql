-- Exclusions are set up before the draw. Once the draw is done they are locked:
-- the organizer resets the draw (clears every assignment), edits the
-- exclusions and runs it again.

create function public.admin_reset_draw(p_slug text, p_token uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare d public.draws;
begin
  d := private.auth_admin(p_slug, p_token);
  update public.participants set recipient_id = null where draw_id = d.id;
  update public.draws set drawn_at = null where id = d.id;
  select * into d from public.draws where id = d.id;
  return private.admin_payload(d);
end $$;

create or replace function public.admin_set_exclusions(p_slug text, p_token uuid, p_participant_id uuid, p_excluded_ids uuid[])
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.draws;
  v_ids uuid[] := array(select distinct x from unnest(coalesce(p_excluded_ids, '{}')) x where x is not null);
begin
  d := private.auth_admin(p_slug, p_token);
  if d.drawn_at is not null then raise exception 'reset_first'; end if;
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

revoke all on function public.admin_reset_draw(text, uuid) from public;
grant execute on function public.admin_reset_draw(text, uuid) to anon, authenticated;
