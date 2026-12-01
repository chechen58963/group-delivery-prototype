-- Store terms are local catalogue fixtures; no merchant or payment API is called.
-- New rooms use automatic terms. Existing rooms retain every original amount.
begin;
select pg_advisory_xact_lock(73194628);
alter table public.gd_menu_catalog add column if not exists delivery_base_fee integer;
update gd_menu_catalog set delivery_base_fee=case when menu_key='coffee' then 2500 else 3000 end where delivery_base_fee is null;
alter table public.gd_menu_catalog alter column delivery_base_fee set default 3000;
alter table public.gd_menu_catalog alter column delivery_base_fee set not null;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='gd_catalog_delivery_fee_check' and conrelid='public.gd_menu_catalog'::regclass) then
  alter table public.gd_menu_catalog add constraint gd_catalog_delivery_fee_check check(delivery_base_fee between 0 and 100000);
 end if;
end $$;
alter table public.gd_posts add column if not exists pricing_source text not null default 'manual';
alter table public.gd_order_states add column if not exists store_quote jsonb;

-- This directory matches src/orderBranch.ts. Distances are straight-line meters.
create or replace function public.gd_store_quote(p_store text,p_meeting text default null,p_lat double precision default null,p_lng double precision default null)
returns jsonb language plpgsql stable set search_path=pg_catalog,public,pg_temp as $$
declare c gd_menu_catalog%rowtype; brand text; branch_name text; branch_lat float8; branch_lng float8; distance integer; candidate_distance integer; extra integer:=0;
begin
 select * into c from gd_menu_catalog where store_name=p_store;
 if not found then return null; end if;
 brand:=case when p_store like '메가MGC커피%' then '메가MGC커피' when p_store like '컴포즈커피%' then '컴포즈커피'
  when p_store like '이디야커피%' then '이디야커피' when p_store like '써브웨이%' then '써브웨이'
  when p_store like '맘스터치%' then '맘스터치' when p_store like '빽다방%' then '빽다방'
  when p_store like '롯데리아%' then '롯데리아' when p_store like '더벤티%' then '더벤티' else p_store end;
 if p_lat is null or p_lng is null then
  select lat,lng into p_lat,p_lng from (values('충남대 정문',36.3621::float8,127.3444::float8),
   ('충남대 중앙도서관 앞',36.3665,127.3451),('충남대 후문',36.3708,127.3472)) known(name,lat,lng) where name=btrim(p_meeting);
 end if;
 if p_lat between -90 and 90 and p_lng between -180 and 180 and not(p_lat=0 and p_lng=0) then
  select brand||' '||names.suffix as name,places.lat,places.lng,ceil(gd_match_distance_m(p_lat,p_lng,places.lat,places.lng))::int as meters into branch_name,branch_lat,branch_lng,candidate_distance
  from (values
   ('메가MGC커피',1,'대전충남대정문점'),('메가MGC커피',2,'대전궁동점'),('메가MGC커피',3,'대전충남대후문점'),
   ('컴포즈커피',1,'대전충남대점'),('컴포즈커피',2,'대전궁동로데오점'),('컴포즈커피',3,'대전충남대후문점'),
   ('이디야커피',1,'충대정문점'),('이디야커피',2,'대전궁동점'),('이디야커피',3,'충남대후문점'),
   ('써브웨이',1,'대전충남대정문점'),('써브웨이',2,'대전궁동점'),('써브웨이',3,'대전충남대후문점'),
   ('맘스터치',1,'충남대점'),('맘스터치',2,'궁동로데오점'),('맘스터치',3,'충남대후문점'),
   ('빽다방',1,'대전충남대점'),('빽다방',2,'대전궁동점'),('빽다방',3,'대전충남대후문점'),
   ('롯데리아',1,'대전충남대점'),('롯데리아',2,'대전궁동점'),('롯데리아',3,'대전유성점'),
   ('더벤티',1,'충남대정문점'),('더벤티',2,'대전궁동점'),('더벤티',3,'충남대후문점')) names(brand_name,n,suffix)
  join (values(1,36.3617::float8,127.3454::float8),(2,36.3639,127.3501),(3,36.3705,127.3481)) places(n,lat,lng) using(n)
  where names.brand_name=brand order by meters,name limit 1;
  if candidate_distance<=5000 then
   distance:=candidate_distance;extra:=greatest(0,ceil((distance-1000)::numeric/1000)::int)*500;
  end if;
 end if;
 return jsonb_build_object('status',case when distance is null then 'estimated' else 'quoted' end,
  'branch_name',case when distance is not null then branch_name else null end,
  'branch_lat',case when distance is not null then branch_lat else null end,
  'branch_lng',case when distance is not null then branch_lng else null end,
  'distance_m',distance,'min_order',c.goal_amount,'delivery_fee',c.delivery_base_fee+extra,
  'base_fee',c.delivery_base_fee,'distance_fee',extra,'quoted_at',now(),'locked_at',null);
end $$;

-- Every create path, including virtual seed inserts, receives the same terms.
create or replace function public.gd_store_post_terms() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare q jsonb;
begin
 if tg_op='INSERT' then
  q:=gd_store_quote(new.restaurant);new.pricing_source:=case when q is null then 'manual' else 'store' end;
 elsif old.pricing_source='store' then
  new.pricing_source:='store';
  if new.restaurant is distinct from old.restaurant then raise exception '가게를 바꾸려면 새 모집을 시작해 주세요.'; end if;
  select store_quote into q from gd_order_states where post_id=new.id;
  if q is null then q:=gd_store_quote(new.restaurant); end if;
 else
  -- Existing manual rooms are not silently converted, even by a legacy update.
  new.pricing_source:=old.pricing_source;return new;
 end if;
 if q is not null then new.min_order:=(q->>'min_order')::int;new.delivery_fee:=(q->>'delivery_fee')::int;end if;
 return new;
end $$;
drop trigger if exists gd_store_post_terms on public.gd_posts;
create trigger gd_store_post_terms before insert or update on public.gd_posts for each row execute function gd_store_post_terms();

-- Choose/rechoose calculates once; checkout only locks that displayed quote.
-- This runs after the preexisting meeting guards (Postgres orders by name).
create or replace function public.gd_store_state_terms() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare p gd_posts%rowtype; q jsonb; virtual_leader boolean;
begin
 select * into p from gd_posts where id=new.post_id;
 if p.pricing_source<>'store' then return new; end if;
 select coalesce(is_virtual,false) into virtual_leader from gd_testers where user_id=p.owner_id;
 if tg_op='INSERT' then
  new.store_quote:=gd_store_quote(p.restaurant,new.meeting,new.meeting_lat,new.meeting_lng);
 elsif new.phase='menu' then
  if old.phase<>'menu' or old.store_quote is null or
   (new.meeting,new.meeting_lat,new.meeting_lng) is distinct from (old.meeting,old.meeting_lat,old.meeting_lng) then
   new.store_quote:=gd_store_quote(p.restaurant,new.meeting,new.meeting_lat,new.meeting_lng);
  else new.store_quote:=old.store_quote;end if;
 elsif old.phase='menu' and new.phase<>'cancelled' then
  q:=old.store_quote;
  if (new.meeting,new.meeting_lat,new.meeting_lng) is distinct from (old.meeting,old.meeting_lat,old.meeting_lng)
   or q is null or q->>'status'='estimated' or q->>'branch_name' is null then
   if virtual_leader then return old;end if;
   raise exception '지도에서 수령 장소의 위치를 선택한 뒤 최종 금액을 확인해 주세요.';
  end if;
  if (q->>'min_order')::int<>p.min_order or (q->>'delivery_fee')::int<>p.delivery_fee then
   if virtual_leader then return old;end if;
   raise exception '가게 금액이 바뀌었어요. 장소와 최종 금액을 다시 확인해 주세요.';
  end if;
  new.store_quote:=q||jsonb_build_object('status','locked','locked_at',clock_timestamp());
 else new.store_quote:=old.store_quote;
 end if;
 return new;
end $$;
drop trigger if exists zz_gd_store_state_terms on public.gd_order_states;
create trigger zz_gd_store_state_terms before insert or update on public.gd_order_states for each row execute function gd_store_state_terms();

create or replace function public.gd_sync_store_post_terms() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
 if new.store_quote is not null then
  update gd_posts set min_order=(new.store_quote->>'min_order')::int,delivery_fee=(new.store_quote->>'delivery_fee')::int
  where id=new.post_id and pricing_source='store' and
   (min_order,delivery_fee) is distinct from ((new.store_quote->>'min_order')::int,(new.store_quote->>'delivery_fee')::int);
 end if;
 return new;
end $$;
drop trigger if exists gd_sync_store_post_terms on public.gd_order_states;
create trigger gd_sync_store_post_terms after insert or update on public.gd_order_states for each row execute function gd_sync_store_post_terms();

-- Normalize before older RPC validators read the caller's amount fields.
do $$ begin
 if to_regprocedure('public.gd_action_before_store_terms(text,uuid,jsonb)') is null then
  alter function public.gd_action(text,uuid,jsonb) rename to gd_action_before_store_terms;
 end if;
end $$;
create or replace function public.gd_action(p_action text,p_post uuid default null,p_data jsonb default '{}') returns uuid
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare q jsonb;
begin
 if not gd_is_tester() then raise exception '로그인이 필요해요.';end if;
 perform pg_advisory_xact_lock(73194628);
 if p_action='create' then
  q:=gd_store_quote(p_data->>'restaurant');
  if q is null then raise exception '가게 목록에서 주문할 가게를 선택해 주세요.';end if;
  p_data:=p_data||jsonb_build_object('min_order',(q->>'min_order')::int,'delivery_fee',(q->>'delivery_fee')::int);
 end if;
 return gd_action_before_store_terms(p_action,p_post,p_data);
end $$;

create or replace function public.gd_order_suggestions() returns jsonb
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select coalesce(jsonb_agg(result order by ready_count desc,compromises,walk,food_total desc),'[]'::jsonb) from (
 select ready_count,compromises,walk,food_total,jsonb_build_object(
 'id',md5(me.user_id::text||other.user_id::text||c.store_name||me.updated_at::text||other.updated_at::text),
 'store',c.store_name,'menu_key',c.menu_key,'goal',c.goal_amount,'my_item',mine.item,'other_item',theirs.item,
 'my_quantity',me.wish_quantity,'other_quantity',other.wish_quantity,'other_name',t.nickname,'other_virtual',t.is_virtual,
 'food_total',food_total,'shortfall',greatest(0,c.goal_amount-food_total),'delivery_fee',(quote.q->>'delivery_fee')::int,
 'my_fee',ceil((quote.q->>'delivery_fee')::numeric/2)::int,
 'my_total',(mine.item->>'price')::int*me.wish_quantity+ceil((quote.q->>'delivery_fee')::numeric/2)::int,
 'ready_count',ready_count,'compromises',compromises,
 'meeting',place.name,'meeting_lat',place.lat,'meeting_lng',place.lng,'walk_m',ceil(walk),
 'starts_at',greatest(me.starts_at,other.starts_at,date_trunc('minute',now())+interval '5 minutes'),
 'expires_at',least(me.ends_at,other.ends_at)) result
 from gd_intents me
 join gd_intents other on other.user_id<>me.user_id and other.active and other.ends_at>now()+interval '5 minutes'
  and greatest(me.starts_at,other.starts_at)<least(me.ends_at,other.ends_at)
 join gd_testers t on t.user_id=other.user_id and t.active and (t.suspended_until is null or t.suspended_until<=now())
 join gd_menu_catalog c on c.store_name=any(me.stores) and c.store_name=any(other.stores) and c.menu_key=any(me.menus) and c.menu_key=any(other.menus)
 cross join lateral (select gd_recommended_item(c.store_name,me.wish_store,me.wish_menu_id,me.flexibility) item) mine
 cross join lateral (select gd_recommended_item(c.store_name,other.wish_store,other.wish_menu_id,other.flexibility) item) theirs
 cross join lateral (select name,lat,lng,greatest(gd_match_distance_m(me.latitude,me.longitude,lat,lng),gd_match_distance_m(other.latitude,other.longitude,lat,lng)) walk
  from (values('충남대 정문',36.3621::float8,127.3444::float8),('충남대 중앙도서관 앞',36.3665,127.3451),('충남대 후문',36.3708,127.3472)) p(name,lat,lng)
  where gd_match_distance_m(me.latitude,me.longitude,lat,lng)<=400 and gd_match_distance_m(other.latitude,other.longitude,lat,lng)<=400
  order by walk,name limit 1) place
 cross join lateral (select gd_store_quote(c.store_name,place.name,place.lat,place.lng) q) quote
 cross join lateral (select (mine.item->>'price')::int*me.wish_quantity+(theirs.item->>'price')::int*other.wish_quantity food_total,
  (case when me.ready_until>now() then 1 else 0 end)+(case when other.ready_until>now() then 1 else 0 end) ready_count,
  (case when me.wish_store=c.store_name and me.wish_menu_id=(mine.item->>'id')::int then 0 else 1 end)+
  (case when other.wish_store=c.store_name and other.wish_menu_id=(theirs.item->>'id')::int then 0 else 1 end) compromises) scores
 where gd_is_tester() and me.user_id=auth.uid() and me.active and me.ends_at>now()+interval '5 minutes'
  and mine.item is not null and theirs.item is not null and quote.q->>'status'='quoted'
  and not exists(select 1 from gd_testers x where x.user_id=me.user_id and x.suspended_until>now())
  and not exists(select 1 from gd_participations a where a.active and a.user_id in(me.user_id,other.user_id))
 order by ready_count desc,compromises,place.walk,food_total desc,c.store_name,other.user_id limit 6
 ) offers
$$;

-- Public summaries add only the origin of their public price, no private state.
drop function if exists public.gd_public_rooms();
create function public.gd_public_rooms()
returns table(id uuid,restaurant text,category text,max_members integer,member_count integer,deadline timestamptz,delivery_fee integer,min_order integer,meeting text,status text,pickup_lat double precision,pickup_lng double precision,public_virtual_leader boolean,pricing_source text)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select p.id,p.restaurant,p.category,p.max_members,p.member_count,p.deadline,p.delivery_fee,p.min_order,
  case when p.pickup_lat is not null and p.pickup_lng is not null then '지도에 표시된 공개 수령점' else '참가 후 장소 조율' end,
  p.status,p.pickup_lat,p.pickup_lng,t.is_virtual,p.pricing_source
 from gd_posts p join gd_testers t on t.user_id=p.owner_id
 where p.status='open' and p.deadline>now() and p.member_count<p.max_members and t.active
 order by p.created_at desc limit 100
$$;
revoke all on function public.gd_store_quote(text,text,double precision,double precision),public.gd_store_post_terms(),
 public.gd_store_state_terms(),public.gd_sync_store_post_terms(),public.gd_action_before_store_terms(text,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.gd_action(text,uuid,jsonb),public.gd_order_suggestions() from public,anon;
grant execute on function public.gd_action(text,uuid,jsonb),public.gd_order_suggestions() to authenticated;
revoke all on function public.gd_public_rooms() from public;
grant execute on function public.gd_public_rooms() to anon,authenticated;
notify pgrst,'reload schema';
commit;
