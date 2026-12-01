-- A closed room is retained for seven days, then its room, needs, contributions,
-- payment references, member list and messages are permanently removed.
alter table public.rooms add column if not exists closed_at timestamptz;

create or replace function public.close_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.rooms
  set status = 'closed', closed_at = now(), updated_at = now()
  where id = p_room_id and owner_id = (select auth.uid()) and status = 'active';
  if not found then raise exception 'Room not found or cannot be closed'; end if;
end;
$$;
revoke all on function public.close_room(uuid) from public;
grant execute on function public.close_room(uuid) to authenticated;

create or replace function public.purge_expired_closed_rooms()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare deleted_count integer;
begin
  -- Transactions have a foreign key to contributions, so remove them first.
  delete from public.transactions t
  using public.contributions c, public.rooms r
  where t.contribution_id = c.id and c.room_id = r.id
    and r.status = 'closed' and r.closed_at < now() - interval '7 days';

  delete from public.audit_logs a
  using public.rooms r
  where a.entity_id = r.id and r.status = 'closed'
    and r.closed_at < now() - interval '7 days';

  delete from public.rooms
  where status = 'closed' and closed_at < now() - interval '7 days';
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;
revoke all on function public.purge_expired_closed_rooms() from public;

create extension if not exists pg_cron;
select cron.schedule(
  'purge-closed-gifttogether-rooms',
  '15 3 * * *',
  $$select public.purge_expired_closed_rooms()$$
);
