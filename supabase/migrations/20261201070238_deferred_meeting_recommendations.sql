-- New rooms defer the public meeting until accepted members share their origins.
-- Existing rooms and all payment/reward records are preserved.
begin;
create or replace function public.gd_require_selected_meeting() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.phase not in ('menu','cancelled') and
     btrim(new.meeting) in ('','참가 후 함께 정하기') then
    raise exception '참가자와 수령 장소를 선택한 뒤 주문을 확정해 주세요.';
  end if;
  return new;
end $$;
drop trigger if exists gd_require_selected_meeting on public.gd_order_states;
create trigger gd_require_selected_meeting before insert or update of phase,meeting
on public.gd_order_states for each row execute function public.gd_require_selected_meeting();

-- Only virtual actors get generated coordinates, only in newly deferred rooms.
-- Real members must explicitly share their own starting point through the existing RPC.
create or replace function public.gd_virtual_meeting_origin() returns trigger
language plpgsql set search_path=public as $$
declare origin record; actor_virtual boolean;
begin
  if not exists(select 1 from gd_posts where id=new.post_id and meeting='참가 후 함께 정하기') then return new; end if;
  select is_virtual into actor_virtual from gd_testers where user_id=new.user_id;
  if actor_virtual and new.latitude is null then
    select x.latitude,x.longitude into origin from gd_order_people x
    join gd_testers t on t.user_id=x.user_id
    join gd_participations a on a.post_id=x.post_id and a.user_id=x.user_id and a.active and a.status='accepted'
    where x.post_id=new.post_id and not t.is_virtual and x.latitude is not null and x.longitude is not null
    order by x.user_id limit 1;
    if found then
      new.latitude:=origin.latitude+0.0004;
      new.longitude:=origin.longitude+0.0004;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists gd_virtual_meeting_origin on public.gd_order_people;
create trigger gd_virtual_meeting_origin before insert on public.gd_order_people
for each row execute function public.gd_virtual_meeting_origin();

create or replace function public.gd_fill_virtual_meeting_origins() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.latitude is null or new.longitude is null or
     not exists(select 1 from gd_testers where user_id=new.user_id and not is_virtual) or
     not exists(select 1 from gd_posts where id=new.post_id and meeting='참가 후 함께 정하기')
  then return new; end if;
  update gd_order_people x set latitude=new.latitude+0.0004,longitude=new.longitude+0.0004
    from gd_testers t,gd_participations a
    where x.post_id=new.post_id and x.user_id=t.user_id and t.is_virtual
      and a.post_id=x.post_id and a.user_id=x.user_id and a.status='accepted' and a.active
      and x.latitude is null and x.longitude is null;
  return new;
end $$;
drop trigger if exists gd_fill_virtual_meeting_origins on public.gd_order_people;
create trigger gd_fill_virtual_meeting_origins after insert or update of latitude,longitude
on public.gd_order_people for each row execute function public.gd_fill_virtual_meeting_origins();
revoke all on function public.gd_require_selected_meeting(),public.gd_virtual_meeting_origin(),
public.gd_fill_virtual_meeting_origins() from public,anon,authenticated;
commit;
