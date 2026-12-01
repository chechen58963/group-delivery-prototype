-- Prototype merchant/courier timeline. No external ordering or payment API.
-- Delivery arrival and participant pickup readiness are separate events.
begin;
select pg_advisory_xact_lock(73194628);
alter table public.gd_order_states add column if not exists platform_delivery_managed boolean not null default false;
alter table public.gd_order_states add column if not exists platform_arrived_at timestamptz;
alter table public.gd_order_states add column if not exists pickup_ready_at timestamptz;

create or replace function public.gd_platform_delivery_state() returns trigger
language plpgsql set search_path=public as $$
declare virtual_leader boolean;
begin
 if new.checkout_mode<>'platform' then return new; end if;
 if new.phase='ordered' and (tg_op='INSERT' or old.phase is distinct from 'ordered') then
  new.platform_delivery_managed:=true;
  new.platform_arrived_at:=null;new.pickup_ready_at:=null;
  new.delivery_eta_start:=null;new.delivery_eta_end:=null;
 end if;
 if not new.platform_delivery_managed then return new; end if;
 if new.platform_accepted_at is not null and (new.delivery_eta_start is null or new.delivery_eta_end is null) then
  new.delivery_eta_start:=new.platform_accepted_at+interval '60 seconds';
  new.delivery_eta_end:=new.platform_accepted_at+interval '120 seconds';
 end if;
 if tg_op='UPDATE' then
  if old.phase='ordered' and new.phase='delivering' and (new.delivery_eta_start is null or clock_timestamp()<new.delivery_eta_start-interval '45 seconds') then return old; end if;
  if new.phase='arrived' and old.phase<>'arrived' then
   if old.phase<>'delivering' or new.delivery_eta_start is null or clock_timestamp()<new.delivery_eta_start+interval '30 seconds' then return old; end if;
   new.platform_arrived_at:=clock_timestamp();new.arrived_at:=new.platform_arrived_at;
  end if;
  if old.pickup_dropped_at is distinct from new.pickup_dropped_at and new.pickup_dropped_at is not null then
   select t.is_virtual into virtual_leader from gd_posts p join gd_testers t on t.user_id=p.owner_id where p.id=new.post_id;
   if new.phase<>'arrived' or new.platform_arrived_at is null then raise exception '배프의 배달 도착 안내 후 음식을 놓아 주세요.'; end if;
   if virtual_leader and clock_timestamp()<new.platform_arrived_at+interval '3 seconds' then return old; end if;
   new.pickup_ready_at:=new.pickup_dropped_at;
  end if;
 end if;
 return new;
end $$;
drop trigger if exists gd_platform_delivery_state on public.gd_order_states;
create trigger gd_platform_delivery_state before insert or update on public.gd_order_states
 for each row execute function public.gd_platform_delivery_state();
revoke all on function public.gd_platform_delivery_state() from public,anon,authenticated;

create or replace function public.gd_require_pickup_ready() returns trigger
language plpgsql set search_path=public as $$
declare s gd_order_states%rowtype; ready timestamptz;
begin
 if (new.received_at is not distinct from old.received_at or new.received_at is null)
   and (new.pickup_notice_seen_at is not distinct from old.pickup_notice_seen_at or new.pickup_notice_seen_at is null) then return new; end if;
 select * into s from gd_order_states where post_id=new.post_id;
 if not s.platform_delivery_managed or s.checkout_mode<>'platform' then return new; end if;
 ready:=case when s.pickup_mode='contactless' then s.pickup_dropped_at else s.pickup_ready_at end;
 if s.phase<>'arrived' or ready is null then
  -- Existing bots try to receive on arrival. Skip only those generated writes;
  -- real members receive an explicit error, including callers using an old UI.
  if exists(select 1 from gd_testers where user_id=new.user_id and is_virtual) then return old; end if;
  raise exception '리더의 수령 준비 완료 안내 후 확인할 수 있어요.';
 end if;
 return new;
end $$;
drop trigger if exists gd_require_pickup_ready on public.gd_order_people;
create trigger gd_require_pickup_ready before update of received_at,pickup_notice_seen_at on public.gd_order_people
 for each row execute function public.gd_require_pickup_ready();
revoke all on function public.gd_require_pickup_ready() from public,anon,authenticated;

create or replace function public.gd_advance_platform_delivery() returns void
language plpgsql security definer set search_path=public as $$
begin
 -- Internal helper: caller holds the shared lifecycle lock. Times are fixed
 -- instants so returning from a hidden tab catches up without resetting ETA.
 update gd_order_states s set phase='delivering',updated_at=clock_timestamp()
  from gd_posts p where p.id=s.post_id and s.checkout_mode='platform' and s.platform_delivery_managed
   and s.phase='ordered' and p.status not in ('cancelled','completed')
   and s.platform_accepted_at is not null and clock_timestamp()>=s.delivery_eta_start-interval '45 seconds';
 update gd_order_states s set phase='arrived',updated_at=clock_timestamp()
  from gd_posts p where p.id=s.post_id and s.checkout_mode='platform' and s.platform_delivery_managed
   and s.phase='delivering' and p.status not in ('cancelled','completed')
   and clock_timestamp()>=s.delivery_eta_start+interval '30 seconds';
 -- Only generated leaders prepare automatically; real leaders keep the
 -- physical food sorting / contactless-photo action.
 update gd_order_states s set pickup_ready_at=clock_timestamp(),
   pickup_dropped_at=case when s.pickup_mode='contactless' then clock_timestamp() else s.pickup_dropped_at end,
   updated_at=clock_timestamp()
  from gd_posts p join gd_testers t on t.user_id=p.owner_id
  where p.id=s.post_id and t.is_virtual and s.checkout_mode='platform' and s.platform_delivery_managed
   and s.phase='arrived' and s.pickup_ready_at is null and clock_timestamp()>=s.platform_arrived_at+interval '3 seconds';
end $$;
revoke all on function public.gd_advance_platform_delivery() from public,anon,authenticated;

do $$ begin
 if to_regprocedure('public.gd_tick_before_delivery_ready()') is null then alter function public.gd_virtual_tick() rename to gd_tick_before_delivery_ready; end if;
 if to_regprocedure('public.gd_order_before_delivery_ready(text,uuid,jsonb)') is null then alter function public.gd_order_action(text,uuid,jsonb) rename to gd_order_before_delivery_ready; end if;
end $$;
revoke all on function public.gd_tick_before_delivery_ready(),public.gd_order_before_delivery_ready(text,uuid,jsonb) from public,anon,authenticated;
create or replace function public.gd_virtual_tick() returns void
language plpgsql security definer set search_path=public as $$ begin
 if auth.uid() is null or not gd_is_tester() then raise exception '로그인이 필요해요.'; end if;
 perform pg_advisory_xact_lock(73194628);
 perform gd_advance_platform_delivery();
 perform gd_tick_before_delivery_ready();
 perform gd_advance_platform_delivery();
end $$;
revoke all on function public.gd_virtual_tick() from public,anon;
grant execute on function public.gd_virtual_tick() to authenticated;

create or replace function public.gd_order_action(p_action text,p_post uuid,p_data jsonb default '{}') returns void
language plpgsql security definer set search_path=public as $$
declare s gd_order_states%rowtype;
begin
 if not gd_is_tester() then raise exception '로그인이 필요해요.'; end if;
 perform pg_advisory_xact_lock(73194628);
 select * into s from gd_order_states where post_id=p_post;
 if s.checkout_mode='platform' and s.platform_delivery_managed then
  if p_action='receive' and s.phase='completed' and exists(select 1 from gd_order_people where post_id=p_post and user_id=auth.uid() and received_at is not null) then return; end if;
  if p_action in ('arrive','delivering','delivery-eta','receive','pickup-notice-seen','late-report') and not exists(select 1 from gd_participations where post_id=p_post and user_id=auth.uid() and status='accepted' and active) then raise exception '참여 중인 모임에서 이용해 주세요.'; end if;
  if p_action in ('arrive','delivering','delivery-eta') then raise exception '배달 진행과 예상 도착 시간은 배프가 안내해요.'; end if;
  if p_action in ('receive','pickup-notice-seen','late-report') and
   (s.phase<>'arrived' or case when s.pickup_mode='contactless' then s.pickup_dropped_at else s.pickup_ready_at end is null) then
   raise exception '리더의 수령 준비 완료 안내 후 확인할 수 있어요.';
  end if;
 end if;
 perform gd_order_before_delivery_ready(p_action,p_post,p_data);
end $$;
revoke all on function public.gd_order_action(text,uuid,jsonb) from public,anon;
grant execute on function public.gd_order_action(text,uuid,jsonb) to authenticated;

create or replace function public.gd_delivery_action(p_action text,p_post uuid,p_data jsonb default '{}') returns void
language plpgsql security definer set search_path=public as $$
declare s gd_order_states%rowtype;
begin
 if auth.uid() is null or not gd_is_tester() then raise exception '로그인이 필요해요.'; end if;
 perform pg_advisory_xact_lock(73194628);
 if not exists(select 1 from gd_posts p join gd_participations a on a.post_id=p.id
  where p.id=p_post and p.owner_id=auth.uid() and a.user_id=auth.uid() and a.status='accepted' and a.active)
  then raise exception '참여 중인 리더만 수령 준비를 완료할 수 있어요.'; end if;
 select * into strict s from gd_order_states where post_id=p_post for update;
 if p_action<>'ready' or s.checkout_mode<>'platform' or not s.platform_delivery_managed or s.phase<>'arrived' or s.platform_arrived_at is null then
  raise exception '배프의 배달 도착 안내 후 준비를 완료해 주세요.';
 end if;
 if s.pickup_mode='contactless' then raise exception '음식을 놓은 사진을 등록하고 준비를 완료해 주세요.'; end if;
 if s.pickup_ready_at is not null then return; end if;
 update gd_order_states set pickup_ready_at=clock_timestamp(),updated_at=clock_timestamp() where post_id=p_post;
end $$;
revoke all on function public.gd_delivery_action(text,uuid,jsonb) from public,anon;
grant execute on function public.gd_delivery_action(text,uuid,jsonb) to authenticated;

-- Adopt only active, placed platform orders; completed receipts, money and
-- historical timestamps remain intact. Reruns do not restart their schedule.
update gd_order_states set platform_delivery_managed=true,
 delivery_eta_start=case when platform_accepted_at is not null then clock_timestamp()+interval '60 seconds' else null end,
 delivery_eta_end=case when platform_accepted_at is not null then clock_timestamp()+interval '120 seconds' else null end,
 updated_at=clock_timestamp()
where checkout_mode='platform' and phase in ('ordered','delivering') and not platform_delivery_managed;
notify pgrst,'reload schema';
commit;
