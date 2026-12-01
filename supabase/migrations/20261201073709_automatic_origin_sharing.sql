begin;
select pg_advisory_xact_lock(73194628);
alter table public.gd_order_people add column if not exists location_auto_share boolean not null default true;
create or replace function public.gd_origin_action(p_action text,p_post uuid,p_data jsonb default '{}') returns void
language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); person gd_order_people%rowtype; phase text;
begin
 if not gd_is_tester() then raise exception '로그인이 필요해요.'; end if;
 perform pg_advisory_xact_lock(73194628);
 if not exists(select 1 from gd_participations where post_id=p_post and user_id=uid and status='accepted' and active) then raise exception '수락된 참가자만 출발점을 공유할 수 있어요.'; end if;
 select s.phase into phase from gd_order_states s where s.post_id=p_post;
 select * into strict person from gd_order_people where post_id=p_post and user_id=uid for update;
 if p_action='disable' then
   update gd_order_people set location_auto_share=false,latitude=null,longitude=null where post_id=p_post and user_id=uid;
   return;
 end if;
 if phase<>'menu' then raise exception '장소를 정하는 단계에서 출발점을 변경해 주세요.'; end if;
 if p_action='enable' then
   update gd_order_people set location_auto_share=true where post_id=p_post and user_id=uid;return;
 end if;
 if p_action not in ('record','replace') then raise exception '지원하지 않는 위치 요청이에요.'; end if;
 -- A late GPS response must not undo an opt-out or overwrite an already shared origin.
 if not person.location_auto_share or (p_action='record' and person.latitude is not null and person.longitude is not null) then return; end if;
 if p_data->>'lat' is null or p_data->>'lng' is null or not ((p_data->>'lat')::float8 between -90 and 90 and (p_data->>'lng')::float8 between -180 and 180) then raise exception '정상적인 출발 위치를 확인해 주세요.'; end if;
 perform gd_order_action('share-location',p_post,p_data);
end $$;
revoke all on function public.gd_origin_action(text,uuid,jsonb) from public,anon;
grant execute on function public.gd_origin_action(text,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
