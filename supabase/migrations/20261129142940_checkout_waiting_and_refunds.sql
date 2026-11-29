-- Prototype-only checkout waiting and merchant progress. No external payment or order API.
-- Apply after APPLY-PLATFORM-CHECKOUT.sql; existing money, receipts and legacy orders remain intact.
begin;
select pg_advisory_xact_lock(73194628);

create table if not exists public.gd_checkout_reminders (
  post_id uuid not null references public.gd_posts(id) on delete cascade,
  user_id uuid not null references public.gd_testers(user_id) on delete cascade,
  paid_at timestamptz not null,
  reminded_at timestamptz not null default clock_timestamp(),
  primary key(post_id,user_id,paid_at)
);
alter table public.gd_checkout_reminders enable row level security;
create index if not exists gd_checkout_reminders_user on public.gd_checkout_reminders(user_id,post_id,paid_at);
drop policy if exists gd_checkout_reminder_owner on public.gd_checkout_reminders;
create policy gd_checkout_reminder_owner on public.gd_checkout_reminders for select to authenticated
  using (user_id=(select auth.uid()) and (select public.gd_is_tester()));
revoke all on public.gd_checkout_reminders from public,anon,authenticated;
grant select on public.gd_checkout_reminders to authenticated;

create or replace function public.gd_platform_remind(p_post uuid) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare
  caller uuid:=auth.uid(); order_state public.gd_order_states%rowtype;
  payer public.gd_order_people%rowtype; reminder_time timestamptz;
begin
  if caller is null or not public.gd_is_tester() then raise exception '로그인이 필요해요.'; end if;
  perform pg_advisory_xact_lock(73194628);
  select * into order_state from public.gd_order_states where post_id=p_post;
  if not found or order_state.checkout_mode<>'platform' or order_state.phase<>'payment' then
    raise exception '결제 대기 중인 모임에서 요청할 수 있어요.';
  end if;
  if not exists(select 1 from public.gd_participations where post_id=p_post and user_id=caller and status='accepted' and active)
    or exists(select 1 from public.gd_testers where user_id=caller and is_virtual) then
    raise exception '참여 중인 배프만 결제 확인을 요청할 수 있어요.';
  end if;
  select * into payer from public.gd_order_people where post_id=p_post and user_id=caller;
  if not found or payer.platform_paid_at is null
    or payer.confirmed_amount-payer.refunded_amount<payer.food_total+payer.fee-payer.coupon_discount then
    raise exception '내 결제를 마친 뒤 요청할 수 있어요.';
  end if;
  if clock_timestamp()<payer.platform_paid_at+interval '60 seconds' then
    raise exception '내 결제 후 1분이 지나면 확인을 요청할 수 있어요.';
  end if;
  if not exists(select 1 from public.gd_participations a left join public.gd_order_people x
    on x.post_id=a.post_id and x.user_id=a.user_id where a.post_id=p_post and a.status='accepted' and a.active
      and (x.platform_paid_at is null or x.confirmed_amount-x.refunded_amount<x.food_total+x.fee-x.coupon_discount)) then
    raise exception '모두 결제를 마쳤어요. 주문 진행을 확인해 주세요.';
  end if;
  insert into public.gd_checkout_reminders(post_id,user_id,paid_at)
    values(p_post,caller,payer.platform_paid_at) on conflict do nothing returning reminded_at into reminder_time;
  if reminder_time is null then
    select reminded_at into reminder_time from public.gd_checkout_reminders
      where post_id=p_post and user_id=caller and paid_at=payer.platform_paid_at;
    return reminder_time;
  end if;
  insert into public.gd_messages(post_id,sender_id,body)
    values(p_post,caller,'결제 확인 부탁드려요. 모두 결제하면 가게로 주문이 전달돼요.');
  return reminder_time;
end $$;
revoke all on function public.gd_platform_remind(uuid) from public,anon;
grant execute on function public.gd_platform_remind(uuid) to authenticated;

-- Keep only the most recent refund delta for the explanatory bill comparison.
-- Do not fabricate a previous payment amount for historical rows.
alter table public.gd_order_people add column if not exists platform_refund_amount integer not null default 0 check(platform_refund_amount>=0);
create or replace function public.gd_record_platform_refund_amount() returns trigger
language plpgsql set search_path='' as $$ begin
  if new.refunded_amount>old.refunded_amount and (new.platform_refunded_at is not null
    or exists(select 1 from public.gd_order_states s where s.post_id=new.post_id and s.checkout_mode='platform')) then
    new.platform_refund_amount:=new.refunded_amount-old.refunded_amount;
  end if;
  return new;
end $$;
drop trigger if exists gd_platform_refund_amount on public.gd_order_people;
create trigger gd_platform_refund_amount before update on public.gd_order_people
  for each row execute function public.gd_record_platform_refund_amount();
revoke all on function public.gd_record_platform_refund_amount() from public,anon,authenticated;

-- The existing bot tick continues handling virtual leaders, and never pays for a real member.
-- For real-leader platform rooms, merchant dispatch is automatic; physical arrival stays manual.
do $$ begin
  if to_regprocedure('public.gd_virtual_checkout_ux_internal()') is null then
    alter function public.gd_virtual_tick() rename to gd_virtual_checkout_ux_internal;
  end if;
end $$;
revoke all on function public.gd_virtual_checkout_ux_internal() from public,anon,authenticated;
create or replace function public.gd_virtual_tick() returns void
language plpgsql security definer set search_path='' as $$ begin
  if auth.uid() is null or not public.gd_is_tester() then raise exception '로그인이 필요해요.'; end if;
  perform pg_advisory_xact_lock(73194628);
  perform public.gd_virtual_checkout_ux_internal();
  update public.gd_order_states s set phase='delivering',updated_at=clock_timestamp()
    from public.gd_posts p join public.gd_testers t on t.user_id=p.owner_id
    where s.post_id=p.id and s.checkout_mode='platform' and s.phase='ordered' and not t.is_virtual
      and p.status not in('cancelled','completed') and s.platform_accepted_at is not null
      and s.platform_accepted_at<=clock_timestamp()-interval '15 seconds';
end $$;
revoke all on function public.gd_virtual_tick() from public,anon;
grant execute on function public.gd_virtual_tick() to authenticated;
notify pgrst,'reload schema';
commit;
