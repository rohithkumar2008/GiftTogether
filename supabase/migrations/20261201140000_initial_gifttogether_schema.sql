-- GiftTogether launch schema. Monetary values are integer paise; no bank details or UPI PINs are stored.
create extension if not exists pgcrypto;

create type public.room_visibility as enum ('public', 'unlisted', 'private');
create type public.room_status as enum ('active', 'closed', 'expired', 'flagged');
create type public.contribution_status as enum ('pending', 'confirmed', 'rejected');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, phone text, phone_verified_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.rooms (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id), slug text not null unique check (slug ~ '^[a-z0-9-]{4,80}$'),
  title text not null check (char_length(title) between 3 and 120), event_type text not null, description text, cover_url text,
  upi_id text not null check (char_length(upi_id) between 3 and 255), visibility public.room_visibility not null default 'unlisted', status public.room_status not null default 'active',
  allow_overfunding boolean not null default false, expires_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.needs (
  id uuid primary key default gen_random_uuid(), room_id uuid not null references public.rooms(id) on delete cascade, position integer not null default 0,
  name text not null check (char_length(name) between 2 and 100), description text, category text, image_url text,
  target_paise integer not null check (target_paise > 0), collected_paise integer not null default 0 check (collected_paise >= 0), status text not null default 'active' check (status in ('active','funded','archived')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.contributions (
  id uuid primary key default gen_random_uuid(), need_id uuid not null references public.needs(id), room_id uuid not null references public.rooms(id),
  reference_code text not null unique, contributor_name text, hidden_name boolean not null default false, message text, amount_paise integer not null check (amount_paise > 0),
  utr text, status public.contribution_status not null default 'pending', confirmed_at timestamptz, created_at timestamptz not null default now()
);
create table public.payments (id uuid primary key default gen_random_uuid(), contribution_id uuid not null unique references public.contributions(id) on delete cascade, provider text not null, provider_payment_id text unique, created_at timestamptz not null default now());
create table public.transactions (id uuid primary key default gen_random_uuid(), contribution_id uuid references public.contributions(id), event text not null, payload jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create table public.room_members (room_id uuid references public.rooms(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, role text not null check(role in ('owner','viewer')), primary key(room_id,user_id));
create table public.contribution_messages (id uuid primary key default gen_random_uuid(), contribution_id uuid not null references public.contributions(id) on delete cascade, body text not null, created_at timestamptz not null default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), kind text not null, payload jsonb not null default '{}'::jsonb, read_at timestamptz, created_at timestamptz not null default now());
create table public.admin_users (user_id uuid primary key references public.profiles(id) on delete cascade, created_at timestamptz not null default now());
create table public.audit_logs (id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id), action text not null, entity_type text not null, entity_id uuid, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());

create index needs_room_id_idx on public.needs(room_id); create index contributions_need_status_idx on public.contributions(need_id,status); create index rooms_owner_id_idx on public.rooms(owner_id);
alter table public.profiles enable row level security; alter table public.rooms enable row level security; alter table public.needs enable row level security; alter table public.contributions enable row level security; alter table public.payments enable row level security; alter table public.transactions enable row level security; alter table public.room_members enable row level security; alter table public.contribution_messages enable row level security; alter table public.notifications enable row level security; alter table public.admin_users enable row level security; alter table public.audit_logs enable row level security;
create policy "profile owner" on public.profiles for all to authenticated using ((select auth.uid())=id) with check ((select auth.uid())=id);
create policy "room owner" on public.rooms for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
create policy "need owner" on public.needs for all to authenticated using (exists(select 1 from public.rooms r where r.id=room_id and r.owner_id=(select auth.uid()))) with check (exists(select 1 from public.rooms r where r.id=room_id and r.owner_id=(select auth.uid())));
create policy "contribution owner reads" on public.contributions for select to authenticated using (exists(select 1 from public.rooms r where r.id=room_id and r.owner_id=(select auth.uid())));

-- Only a trusted server/Edge Function should call this; it locks a need before confirming a contribution.
create or replace function public.confirm_contribution(p_contribution_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare c public.contributions; n public.needs;
begin
  select * into c from contributions where id=p_contribution_id and status='pending' for update;
  if not found then raise exception 'Contribution not pending'; end if;
  select * into n from needs where id=c.need_id for update;
  if n.collected_paise+c.amount_paise>n.target_paise and not exists(select 1 from rooms where id=n.room_id and allow_overfunding) then raise exception 'Need is fully funded'; end if;
  update needs set collected_paise=collected_paise+c.amount_paise, status=case when collected_paise+c.amount_paise>=target_paise then 'funded' else status end, updated_at=now() where id=n.id;
  update contributions set status='confirmed', confirmed_at=now() where id=c.id;
end; $$;
revoke all on function public.confirm_contribution(uuid) from public;
