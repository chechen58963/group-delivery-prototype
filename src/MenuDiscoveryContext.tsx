import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { useSharedDelivery } from './SharedDelivery'
import { CAMPUS_STORES } from './campus'
import { usePreferences } from './AppPreferences'
import { savedMatchLocation, storeMatchLocation, type MatchLocation } from './matchingLocation'
import type { MenuChoice, MenuQuantities, SavedMenuItem } from './menuSelection'
import {suggestionDraft,type OrderSuggestion,type OrderWish} from './orderSuggestions'
import {storeBaseFee} from './storePricing'

export const FOOD_CHOICES = [
  { id: 'coffee', name: '커피', subtitle: '한 잔만 필요할 때', photo: '1509042239860-f550ce710b93' },
  { id: 'burger', name: '햄버거', subtitle: '버거 하나도 가볍게', photo: '1568901346375-23c9450c58cd' },
  { id: 'sandwich', name: '샌드위치', subtitle: '간단하게 한 끼', photo: '1528735602780-2552fd46c7af' },
] as const
export const PICKUP_AREAS = [
  { id: 'cnu-main', name: '충남대 정문', detail: '정문 앞·궁동 로데오 주변' },
  { id: 'cnu-north', name: '충남대 후문', detail: '후문·농대입구 주변' },
  { id: 'gungdong', name: '궁동', detail: '궁동 공영주차장 주변' },
] as const
export type CatalogItem = { id: number; name: string; price: number }
export type MenuStore = { store_name: string; menu_key: string; goal_amount: number; delivery_base_fee?:number|null; menus: CatalogItem[] }
export type MenuIntent = { wish_store?:string|null;wish_menu_id?:number|null;wish_quantity?:number;flexibility?:'exact'|'brand'|'similar';ready_until?:string|null; user_id: string; menus: string[]; stores: string[]; starts_at: string; ends_at: string; area_id: string; active: boolean; latitude: number|null; longitude: number|null }
export type MenuMatch = { store_name: string; people_count: number }
export type MenuNotification = { id: string; kind: 'menu_match' | 'group_invite'; payload: { stores: string[]; area: string; max_walk_m?: number; post_id?: string; starts_at?: string; ends_at?: string }; created_at: string; expires_at: string; read_at: string | null }
export type Basket = { post_id: string; user_id: string; items: SavedMenuItem[]; total: number }
export type StoreDraft={quantities:MenuQuantities;goal:string;maxMembers:number;fee:string;meeting:string;note:string;deliveryDay:string;deliveryClock:string;deadline:string;publicPoint:MatchLocation|null;pickupConfirmation?:{name:string;lat:number;lng:number}}
export type RecruitmentProgress={post_id:string;food_total:number;selected_people:number}
type SavedDiscovery={menus?:string[];stores?:string[];selectionDate?:string;hour?:number;area?:string;search?:string;category?:string;view?:'list'|'map';tab?:'groups'|'stores';sort?:'recent'|'near';range?:'near'|'all';scroll?:number;drafts?:[string,StoreDraft][]}
const preferenceKey=(owner:string)=>`baef-discovery-v2:${owner}`
function readPreferences(owner:string):SavedDiscovery{
 try{const saved=JSON.parse(sessionStorage.getItem(preferenceKey(owner))??'null');return saved&&typeof saved==='object'?saved:{}}catch{return {}}
}
function stringList(value:unknown){return Array.isArray(value)?value.filter((v):v is string=>typeof v==='string').slice(0,50):[]}
function restoredDrafts(owner:string,value:unknown){
 if(!Array.isArray(value))return new Map<string,StoreDraft>()
 return new Map<string,StoreDraft>(value.filter((entry):entry is [string,StoreDraft]=>Array.isArray(entry)&&typeof entry[0]==='string'&&entry[0].startsWith(`${owner}:`)&&entry[1]&&typeof entry[1]==='object'&&typeof entry[1].deliveryDay==='string'&&typeof entry[1].deliveryClock==='string'&&typeof entry[1].meeting==='string'&&typeof entry[1].goal==='string'&&typeof entry[1].fee==='string'&&typeof entry[1].deadline==='string'&&typeof entry[1].note==='string'&&Number.isInteger(entry[1].maxMembers)&&entry[1].maxMembers>=2&&entry[1].maxMembers<=5&&entry[1].quantities&&typeof entry[1].quantities==='object'&&Object.values(entry[1].quantities).every(v=>Number.isInteger(v)&&Number(v)>=0&&Number(v)<=10)).slice(-30))
}
const fallbackCatalog: MenuStore[] = CAMPUS_STORES.filter(s => ['카페', '버거', '패스트푸드'].includes(s.category)).map(s => ({
  store_name: s.name, menu_key: s.category === '카페' ? 'coffee' : s.category === '버거' ? 'burger' : 'sandwich', goal_amount: s.demoMinOrder, delivery_base_fee:storeBaseFee({menu_key:s.category==='카페'?'coffee':s.category==='버거'?'burger':'sandwich'}), menus: s.menus,
}))
export const money = (n: number) => n.toLocaleString('ko-KR') + '원'
export const areaName = (id: string) => PICKUP_AREAS.find(a => a.id === id)?.name ?? '충남대 정문'
export function formatWindow(start: string, end: string) {
  const a=new Date(start), b=new Date(end)
  const date=a.toLocaleDateString('ko-KR',{month:'numeric',day:'numeric'})
  return `${date} ${a.getHours()}:${String(a.getMinutes()).padStart(2,'0')}–${b.getHours()}:${String(b.getMinutes()).padStart(2,'0')}`
}
function defaultSlot() { const h=new Date().getHours(); return h<18?18:h<22?h:18 }
function useDiscoveryState() {
  const shared=useSharedDelivery(), uid=shared.session?.user.id
  const {currentLocation}=usePreferences()
  const [manualLocation,setManualLocation]=useState<MatchLocation|null>(savedMatchLocation)
  const matchLocation=manualLocation??currentLocation.coordinates
  const setMatchLocation=(point:MatchLocation|null)=>{setManualLocation(point);storeMatchLocation(point)}
  const [catalog,setCatalog]=useState<MenuStore[]>(fallbackCatalog)
  const [menus,setMenus]=useState<string[]>([])
  const [stores,setStores]=useState<string[]>([])
  const [day,setDay]=useState(new Date().getHours()>=22?1:0)
  const [hour,setHour]=useState(defaultSlot)
  const [area,setArea]=useState('cnu-main')
  const [search,setSearch]=useState(''),[browseCategory,setBrowseCategory]=useState('all'),[browseView,setBrowseView]=useState<'list'|'map'>('list')
  const [browseTab,setBrowseTab]=useState<'groups'|'stores'>('groups'),[sort,setSort]=useState<'recent'|'near'>('recent')
  const [browseRange,setBrowseRange]=useState<'near'|'all'>('near')
  const listScroll=useRef(0)
  const storeDrafts=useRef(new Map<string,StoreDraft>())
  const owner=uid??'guest'
  const [preferenceOwner,setPreferenceOwner]=useState<string|null>(null)
  useEffect(()=>{
    if(shared.initializing)return
    const saved=readPreferences(owner),today=new Date(),tomorrow=new Date(today);tomorrow.setDate(today.getDate()+1)
    const savedDay=saved.selectionDate===today.toDateString()?0:saved.selectionDate===tomorrow.toDateString()?1:null
    setMenus(stringList(saved.menus));setStores(stringList(saved.stores));setArea(PICKUP_AREAS.some(a=>a.id===saved.area)?saved.area!:'cnu-main')
    setDay(savedDay??(today.getHours()>=22?1:0));setHour(savedDay!=null&&Number.isInteger(saved.hour)&&saved.hour!>=11&&saved.hour!<=22?saved.hour!:defaultSlot())
    setSearch(typeof saved.search==='string'?saved.search.slice(0,200):'');setBrowseCategory(['all',...FOOD_CHOICES.map(f=>f.id)].includes(saved.category??'')?saved.category!:'all')
    setBrowseView(saved.view==='map'?'map':'list');setBrowseTab(saved.tab==='stores'?'stores':'groups');setSort(saved.sort==='near'?'near':'recent');setBrowseRange(saved.range==='all'?'all':'near')
    listScroll.current=typeof saved.scroll==='number'&&Number.isFinite(saved.scroll)?Math.max(0,saved.scroll):0
    storeDrafts.current=restoredDrafts(owner,saved.drafts);setPreferenceOwner(owner)
  },[owner,shared.initializing])
  const persistPreferences=()=>{
    if(shared.initializing||preferenceOwner!==owner)return
    const date=new Date();date.setDate(date.getDate()+day)
    try{sessionStorage.setItem(preferenceKey(owner),JSON.stringify({menus,stores,selectionDate:date.toDateString(),hour,area,search,category:browseCategory,view:browseView,tab:browseTab,sort,range:browseRange,scroll:listScroll.current,drafts:[...storeDrafts.current]}))}catch{/* The current screen still works when browser storage is unavailable. */}
  }
  useEffect(persistPreferences,[owner,preferenceOwner,shared.initializing,menus,stores,day,hour,area,search,browseCategory,browseView,browseTab,sort,browseRange])
  const persistDraft=(key:string,value:StoreDraft|null)=>{if(!key.startsWith(`${owner}:`))return;if(value)storeDrafts.current.set(key,value);else storeDrafts.current.delete(key);persistPreferences()}
  const saveListScroll=(value:number)=>{if(shared.initializing||preferenceOwner!==owner)return;listScroll.current=value;persistPreferences()}
  const [intent,setIntent]=useState<MenuIntent|null>(null)
  const [matches,setMatches]=useState<MenuMatch[]>([])
  const [suggestions,setSuggestions]=useState<OrderSuggestion[]>([]),[suggestionsReady,setSuggestionsReady]=useState(false),[suggestionsError,setSuggestionsError]=useState('')
  const [alerts,setAlerts]=useState<MenuNotification[]>([])
  const deletedAlerts=useRef(new Map<string,Set<string>>())
  const [baskets,setBaskets]=useState<Basket[]>([])
  const [menuOptionsReady,setMenuOptionsReady]=useState(false)
  const [recruitmentProgress,setRecruitmentProgress]=useState<RecruitmentProgress[]>([])
  const [connected,setConnected]=useState(false)
  const [loading,setLoading]=useState(false)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [toast,setToast]=useState('')
  const [matchingStore,setMatchingStore]=useState<string|null>(null)
  useEffect(()=>{setMatchingStore(null)},[uid])
  const lock=useRef(false), epoch=useRef(0)
  const currentUid=useRef(uid);currentUid.current=uid
  const activeIntent=intent?.active && new Date(intent.ends_at).getTime()>Date.now()?intent:null
  const candidateStores=catalog.filter(c=>menus.includes(c.menu_key))
  const toggleMenu=(id:string)=>{
    const next=menus.includes(id)?menus.filter(m=>m!==id):[...menus,id]
    setMenus(next);setStores(previous=>catalog.filter(c=>next.includes(c.menu_key)&&(previous.includes(c.store_name)||!menus.includes(c.menu_key))).map(c=>c.store_name))
  }
  const toggleStore=(name:string)=>setStores(values=>values.includes(name)?values.filter(n=>n!==name):[...values,name])
  useEffect(()=>{
    let alive=true
    void supabase.from('gd_menu_catalog').select('*').then(r=>{if(alive&&r.data?.length)setCatalog(r.data as MenuStore[])})
    return ()=>{alive=false}
  },[])
  useEffect(()=>{
    const generation=++epoch.current
    setIntent(null);setMatches([]);setAlerts([]);setBaskets([]);setConnected(false);setError('');setSuggestions([]);setSuggestionsReady(false);setSuggestionsError('')
    setMenuOptionsReady(false);setRecruitmentProgress([])
    if(!uid||!shared.allowed)return
    let alive=true,running=false,hydrated=false
    const load=async()=>{
      if(running)return;running=true;setLoading(true)
      try{
        const [own,found,notes,orders,selectionInfo,offers]=await Promise.all([
          supabase.from('gd_intents').select('*').eq('user_id',uid).maybeSingle(),
          supabase.rpc('gd_find_menu_matches'),
          supabase.from('gd_menu_notifications').select('*').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(50),
          supabase.from('gd_baskets').select('*'),
          supabase.rpc('gd_menu_selection_info'),
          supabase.rpc('gd_order_suggestions'),
        ])
        for(const r of [own,found,notes,orders])if(r.error)throw r.error
        if(!alive||epoch.current!==generation)return
        const value=own.data as MenuIntent|null
        if(!offers.error)setSuggestionsReady(true);setSuggestions(!offers.error&&Array.isArray(offers.data)?offers.data:[]);setSuggestionsError(offers.error&&!['PGRST202','PGRST205'].includes(offers.error.code)?'주문 조합을 불러오지 못했어요. 다시 확인해 주세요.':'')
        setIntent(value);setMatches((found.data??[]) as MenuMatch[]);setBaskets((orders.data??[]) as Basket[])
        setMenuOptionsReady(!selectionInfo.error&&selectionInfo.data?.version===1)
        setRecruitmentProgress(!selectionInfo.error&&Array.isArray(selectionInfo.data?.progress)?selectionInfo.data.progress:[])
        const next=(notes.data??[]) as MenuNotification[]
        setAlerts(next.filter(n=>!deletedAlerts.current.get(uid)?.has(n.id)));setConnected(true);setError('')
        if(!hydrated&&value?.active&&new Date(value.ends_at).getTime()>Date.now()){
          setMenus(value.menus);setStores(value.stores);setArea(value.area_id)
          const d=new Date(value.starts_at);setHour(d.getHours());setDay(d.toDateString()===new Date().toDateString()?0:1)
        }
        hydrated=true
      }catch(e){
        if(alive&&epoch.current===generation){
          const code=(e as {code?:string}).code
          setConnected(false)
          setError(code==='PGRST205'||code==='PGRST202'?'메뉴 알림 연결을 준비하고 있어요. 잠시 후 다시 시도해 주세요.':'메뉴 선택을 불러오지 못했어요. 연결 상태를 확인해 주세요.')
        }
      }finally{running=false;if(alive)setLoading(false)}
    }
    void load();const timer=setInterval(()=>{if(!document.hidden)void load()},5000)
    window.addEventListener('menu-discovery-refresh',load);window.addEventListener('focus',load)
    return()=>{alive=false;clearInterval(timer);window.removeEventListener('menu-discovery-refresh',load);window.removeEventListener('focus',load)}
  },[uid,shared.allowed])
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),2000);return()=>clearTimeout(timer)},[toast])
  const refresh=()=>window.dispatchEvent(new Event('menu-discovery-refresh'))
  const run=async(fn:()=>PromiseLike<{error:unknown}>)=>{
    if(lock.current)return false
    if(!uid){shared.setLoginOpen(true);return false}
    if(!shared.allowed){setError('계정의 이용 권한을 확인해 주세요.');return false}
    lock.current=true;setSaving(true);setError('')
    try{const r=await fn();if(r.error)throw r.error;if(currentUid.current!==uid)return false;refresh();return true}
    catch(e){if(currentUid.current===uid)setError((e as {code?:string}).code==='PGRST202'?'새 매칭 설정을 준비하고 있어요. 진행자에게 알려 주세요.':(e as {message?:string}).message??'저장하지 못했어요. 다시 시도해 주세요.');return false}
    finally{lock.current=false;setSaving(false)}
  }
  const save=async()=>{
    if(!uid){shared.setLoginOpen(true);return false}
    if(!menus.length||!stores.length){setError('먹고 싶은 메뉴와 가능한 가게를 한 곳 이상 골라 주세요.');return false}
    const start=new Date();start.setDate(start.getDate()+day);start.setHours(hour,0,0,0)
    const end=new Date(start.getTime()+3600000)
    if(end.getTime()<=Date.now()){setError('아직 지나지 않은 시간대를 골라 주세요.');return false}
    if(!matchLocation){setError('상단의 위치 설정에서 현재 위치를 확인하거나 지도에 출발 위치를 지정해 주세요.');return false}
    const result=await run(()=>supabase.rpc('gd_save_intent',{p_menus:menus,p_stores:stores,p_start:start.toISOString(),p_end:end.toISOString(),p_area:area,p_lat:matchLocation.lat,p_lng:matchLocation.lng}))
    if(result)setToast('선택을 저장했어요. 메뉴와 시간이 맞는 사람이 생기면 알려드릴게요.')
    return result
  }
  const saveOrderWish=async(wish:OrderWish)=>{
    if(!matchLocation){setError('상단에서 내 출발 위치를 정해 주세요.');return false}
    const start=new Date();start.setDate(start.getDate()+day);start.setHours(hour,0,0,0)
    const end=new Date(start.getTime()+3600000)
    const ok=await run(()=>supabase.rpc('gd_save_order_preference',{p_store:wish.store,p_menu:wish.menu,p_quantity:wish.quantity,p_flex:wish.flexibility,p_ready:wish.ready,p_start:start.toISOString(),p_end:end.toISOString(),p_area:area,p_lat:matchLocation.lat,p_lng:matchLocation.lng}))
    if(ok){setToast(wish.ready?'15분 동안 지금 주문 가능한 배프를 우선 찾아요.':'메뉴와 타협 범위를 저장했어요. 함께 주문할 조합을 찾아요.');refresh()}
    return ok
  }
  const startSuggestedOrder=async(offer:OrderSuggestion)=>{
    if(lock.current)return false
    if(shared.active){shared.setNotice('진행 중인 주문을 먼저 확인해 주세요.');return false}
    lock.current=true;setSaving(true)
    try{
      const r=await supabase.rpc('gd_order_suggestions');if(r.error)throw r.error
      if(currentUid.current!==uid)return false
      const fresh=(r.data as OrderSuggestion[]).find(v=>v.id===offer.id),draft=fresh?suggestionDraft(fresh,catalog):null
      if(!fresh||!draft){setToast('상대의 조건이나 메뉴가 바뀌었어요. 최신 제안을 확인해 주세요.');refresh();return false}
      const key=`${uid}:${fresh.store}:new`;storeDrafts.current.set(key,draft);persistPreferences()
      setMatchingStore(fresh.store);return true
    }catch{setToast('조합을 다시 확인하지 못했어요. 잠시 후 다시 선택해 주세요.');return false}
    finally{lock.current=false;setSaving(false)}
  }
  const savedDate=new Date();savedDate.setDate(savedDate.getDate()+day);savedDate.setHours(hour,0,0,0)
  const sameSelection=!!activeIntent&&activeIntent.area_id===area&&new Date(activeIntent.starts_at).getTime()===savedDate.getTime()
    &&!!matchLocation&&activeIntent.latitude===matchLocation.lat&&activeIntent.longitude===matchLocation.lng
    &&[...activeIntent.menus].sort().join('|')===[...menus].sort().join('|')
    &&[...activeIntent.stores].sort().join('|')===[...stores].sort().join('|')
  const currentAlerts=alerts.filter(n=>n.kind!=='menu_match'||(activeIntent&&!shared.active&&n.payload.stores.some(store=>suggestionsReady?suggestions.some(v=>v.store===store):matches.some(m=>m.store_name===store&&Number(m.people_count)>0))))
  return {catalog,menus,stores,day,hour,area,setDay,setHour,setArea,toggleMenu,toggleStore,candidateStores,
    search,setSearch,browseCategory,setBrowseCategory,browseView,setBrowseView,browseTab,setBrowseTab,sort,setSort,browseRange,setBrowseRange,listScroll,storeDrafts,persistDraft,saveListScroll,preferencesReady:preferenceOwner===owner&&!shared.initializing,
    matchLocation,manualLocation,setMatchLocation,matchingStore,closeMatchingStore:()=>setMatchingStore(null),
    startMatchingRoom:(name:string)=>{if(shared.active){shared.setNotice('진행 중인 주문을 먼저 확인해 주세요.');return}if(!activeIntent||!matches.some(m=>m.store_name===name&&Number(m.people_count)>0)){setToast('매칭 조건이 바뀌었어요. 메뉴 알림을 다시 확인해 주세요.');return}const date=new Date(activeIntent.starts_at);setDay(date.toDateString()===new Date().toDateString()?0:1);setHour(date.getHours());setArea(activeIntent.area_id);setMatchingStore(name)},
    suggestions,suggestionsReady,suggestionsError,saveOrderWish,startSuggestedOrder,
    intent:activeIntent,matches,visibleMatches:sameSelection?matches:[],alerts:currentAlerts,baskets,menuOptionsReady,recruitmentProgress,connected,loading,saving,error,setError,toast,setToast,save,refresh,
    cancel:async()=>{if(await run(()=>supabase.rpc('gd_cancel_intent'))) {setIntent(null);setMatches([]);setSuggestions([]);setToast('메뉴 기다리기를 취소했어요.')}},
    deleteAlerts:async(ids:string[])=>{
      if(!uid)return false
      const owner=uid
      if(!await run(()=>supabase.rpc('gd_delete_menu_notifications',{p_ids:ids})))return false
      const deleted=deletedAlerts.current.get(owner)??new Set<string>();ids.forEach(id=>deleted.add(id));deletedAlerts.current.set(owner,deleted)
      setAlerts(values=>values.filter(n=>!deleted.has(n.id)));return true
    },
    readAlerts:async(ids:string[])=>{if(await run(()=>supabase.rpc('gd_mark_menu_notifications',{p_ids:ids})))setAlerts(values=>values.map(n=>ids.includes(n.id)?{...n,read_at:new Date().toISOString()}:n))},
    saveBasket:async(post:string,items:MenuChoice[])=>{
      if(!menuOptionsReady&&items.some(i=>i.temperature)){setError('메뉴 옵션 연결을 확인한 뒤 다시 저장해 주세요.');return false}
      return run(()=>supabase.rpc(menuOptionsReady?'gd_save_menu_basket':'gd_save_basket',{p_post:post,p_items:items}))
    },
    invite:async(post:string)=>run(()=>supabase.rpc('gd_invite_menu_matches',{p_post:post,p_lat:matchLocation?.lat??null,p_lng:matchLocation?.lng??null})),
  }
}
type Discovery=ReturnType<typeof useDiscoveryState>
const Context=createContext<Discovery|null>(null)
export function MenuDiscoveryProvider({children}:{children:ReactNode}){const value=useDiscoveryState();return <Context.Provider value={value}>{children}</Context.Provider>}
export function useMenuDiscovery(){const value=useContext(Context);if(!value)throw new Error('MenuDiscoveryProvider is required');return value}
