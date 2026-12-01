begin;
select pg_advisory_xact_lock(73194628);
alter table public.gd_order_states add column if not exists meeting_required boolean not null default true;
alter table public.gd_order_states add column if not exists meeting_revision uuid not null default gen_random_uuid();
alter table public.gd_order_states add column if not exists meeting_votes jsonb not null default '{}'::jsonb;
-- Orders already past preparation keep their existing place and money.
update gd_order_states set meeting_required=false where phase not in ('menu','cancelled');

create or replace function public.gd_meeting_version() returns trigger
language plpgsql set search_path=public as $$
begin
 if tg_op='INSERT' and exists(select 1 from gd_posts where id=new.post_id and meeting='참가 후 함께 정하기') then
   new.meeting:='참가 후 함께 정하기';new.meeting_lat:=null;new.meeting_lng:=null;
 end if;
 if tg_op='UPDATE' and (new.meeting,new.meeting_lat,new.meeting_lng) is distinct from (old.meeting,old.meeting_lat,old.meeting_lng) then
   new.meeting_revision:=gen_random_uuid();new.meeting_votes:='{}'::jsonb;
 end if;
 return new;
end $$;
drop trigger if exists gd_meeting_version on public.gd_order_states;
create trigger gd_meeting_version before insert or update on gd_order_states for each row execute function gd_meeting_version();

create or replace function public.gd_meeting_roster_changed() returns trigger
language plpgsql set search_path=public as $$
begin
 if tg_op='INSERT' and not (new.status='accepted' and new.active) then return new; end if;
 if tg_op='UPDATE' and (new.status='accepted' and new.active)=(old.status='accepted' and old.active) then return new; end if;
 update gd_order_states set meeting_revision=gen_random_uuid(),meeting_votes='{}',updated_at=clock_timestamp()
 where post_id=new.post_id and phase='menu' and meeting_required;
 return new;
end $$;
drop trigger if exists gd_meeting_roster_changed on public.gd_participations;
create trigger gd_meeting_roster_changed after insert or update of status,active on gd_participations
 for each row execute function gd_meeting_roster_changed();

create or replace function public.gd_meeting_origin_changed() returns trigger
language plpgsql set search_path=public as $$
begin
 if (new.latitude,new.longitude) is distinct from (old.latitude,old.longitude) then
   update gd_order_states set meeting_revision=gen_random_uuid(),meeting_votes='{}',updated_at=clock_timestamp()
   where post_id=new.post_id and phase='menu' and meeting_required;
 end if;
 return new;
end $$;
drop trigger if exists gd_meeting_origin_changed on public.gd_order_people;
create trigger gd_meeting_origin_changed after update of latitude,longitude on gd_order_people
 for each row execute function gd_meeting_origin_changed();

create or replace function public.gd_require_selected_meeting() returns trigger
language plpgsql set search_path=public as $$
declare missing boolean;
begin
 if new.phase not in ('menu','cancelled') then
  missing:=btrim(new.meeting) in ('','참가 후 함께 정하기') or
    (new.meeting_required and exists(select 1 from gd_participations a where a.post_id=new.post_id and a.status='accepted' and a.active
      and coalesce(new.meeting_votes->>a.user_id::text,'')<>'accepted'));
  if missing then
   -- The legacy virtual driver must wait rather than abort every background poll.
   if tg_op='UPDATE' and old.phase='menu' and exists(select 1 from gd_posts p join gd_testers t on t.user_id=p.owner_id where p.id=new.post_id and t.is_virtual) then return old; end if;
   raise exception '모두 수령 장소에 수락한 뒤 결제로 넘어갈 수 있어요.';
  end if;
 end if;
 return new;
end $$;

create or replace function public.gd_defer_virtual_pickup() returns trigger
language plpgsql set search_path=public as $$
begin
 if exists(select 1 from gd_testers where user_id=new.owner_id and is_virtual) then
   new.meeting:='참가 후 함께 정하기';new.pickup_lat:=null;new.pickup_lng:=null;
 end if;
 return new;
end $$;
drop trigger if exists gd_defer_virtual_pickup on public.gd_posts;
create trigger gd_defer_virtual_pickup before insert on gd_posts for each row execute function gd_defer_virtual_pickup();
-- Clear preassigned places only in unused virtual rooms; joined rooms keep their place for approval.
update gd_posts p set meeting='참가 후 함께 정하기',pickup_lat=null,pickup_lng=null
where p.status='open' and exists(select 1 from gd_testers t where t.user_id=p.owner_id and t.is_virtual)
 and not exists(select 1 from gd_participations a join gd_testers t on t.user_id=a.user_id where a.post_id=p.id and not t.is_virtual);
update gd_order_states s set meeting=p.meeting,meeting_lat=null,meeting_lng=null
from gd_posts p where p.id=s.post_id and s.phase='menu' and p.meeting='참가 후 함께 정하기';

create or replace function public.gd_meeting_action(p_action text,p_post uuid,p_data jsonb default '{}') returns void
language plpgsql security definer set search_path=public as $$
declare s gd_order_states%rowtype; uid uuid:=auth.uid(); votes jsonb;
begin
 if not gd_is_tester() then raise exception '로그인이 필요해요.'; end if;
 perform pg_advisory_xact_lock(73194628);
 if not exists(select 1 from gd_participations where post_id=p_post and user_id=uid and status='accepted' and active) then raise exception '수락된 참가자만 장소를 정할 수 있어요.'; end if;
 select * into strict s from gd_order_states where post_id=p_post for update;
 if s.phase<>'menu' then raise exception '결제 전 장소 단계에서 변경할 수 있어요.'; end if;
 if (p_data->>'expected')::uuid is distinct from s.meeting_revision then raise exception '장소나 참가자가 바뀌었어요. 최신 추천을 확인해 주세요.'; end if;
 if p_action='choose' then
  if btrim(coalesce(p_data->>'meeting','')) in ('','참가 후 함께 정하기') then raise exception '장소를 선택해 주세요.'; end if;
  if p_data->>'lat' is not null and exists(
   select 1 from gd_order_people x join gd_participations a on a.post_id=x.post_id and a.user_id=x.user_id
   where x.post_id=p_post and a.status='accepted' and a.active and x.latitude is not null
   and gd_match_distance_m(x.latitude,x.longitude,(p_data->>'lat')::float8,(p_data->>'lng')::float8)>400)
   then raise exception '참가자 중 400m보다 멀리 이동해야 하는 사람이 있어요.'; end if;
  if (p_data->>'lat' is null) <> (p_data->>'lng' is null) or (p_data->>'lat' is not null and not ((p_data->>'lat')::float8 between -90 and 90 and (p_data->>'lng')::float8 between -180 and 180)) then raise exception '지도 위치를 확인해 주세요.'; end if;
  update gd_order_states set meeting_revision=gen_random_uuid(),meeting_votes='{}' where post_id=p_post;
  perform gd_order_action('meeting',p_post,p_data);
  select * into strict s from gd_order_states where post_id=p_post;
 elsif p_action not in ('accept','reject') then raise exception '지원하지 않는 장소 요청이에요.';
 end if;
 if p_action<>'reject' and btrim(s.meeting) in ('','참가 후 함께 정하기') then raise exception '먼저 추천 장소를 고르거나 채팅에서 합의한 장소를 저장해 주세요.'; end if;
 votes:=s.meeting_votes||jsonb_build_object(uid::text,case when p_action='reject' then 'rejected' else 'accepted' end);
 if p_action<>'reject' then
  select votes||coalesce(jsonb_object_agg(a.user_id::text,'accepted'::text),'{}') into votes
  from gd_participations a join gd_testers t on t.user_id=a.user_id
  where a.post_id=p_post and a.status='accepted' and a.active and t.is_virtual;
 end if;
 update gd_order_states set meeting_votes=votes,updated_at=clock_timestamp() where post_id=p_post;
end $$;
revoke all on function public.gd_meeting_version(),public.gd_meeting_roster_changed(),public.gd_meeting_origin_changed(),public.gd_defer_virtual_pickup() from public,anon,authenticated;
revoke all on function public.gd_meeting_action(text,uuid,jsonb) from public,anon;
grant execute on function public.gd_meeting_action(text,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
