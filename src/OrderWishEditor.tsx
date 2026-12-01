import {displayStoreName} from './storeNames'
import {useState} from 'react'
import {useMenuDiscovery,money,formatWindow,type MenuStore} from './MenuDiscoveryContext'
import {useSharedDelivery} from './SharedDelivery'
import {flexibilityChoices,type OrderWish} from './orderSuggestions'
import {LocationChoice} from './MenuDiscovery'
import {Modal} from './ui/Modal'
import StoreBrand from './StoreBrand'
import MenuPhoto from './MenuPhoto'
import {initialOrderWish,selectWishStore} from './discoverySelection'
import './discovery-selection.css'
export default function OrderWishEditor({close, choices}:{close:()=>void; choices?:MenuStore[]}){
 const d=useMenuDiscovery(),s=useSharedDelivery()
 // Search-provided choices stay narrowed to their matching stores and menu IDs.
 // A menu still needs an explicit choice in the photo-based picker.
 const stores = choices ?? d.catalog
 const [wish,setWish]=useState<OrderWish>(()=>initialOrderWish(stores,d.intent,!!choices))
 const [choosingStore,setChoosingStore]=useState(()=>!wish.store)
 const store=stores.find(c=>c.store_name===wish.store),item=store?.menus.find(m=>m.id===wish.menu)
 const reason=s.active?'진행 중인 주문을 먼저 확인해 주세요.':!store?'먹고 싶은 가게를 골라 주세요.':!item?'먹고 싶은 메뉴를 골라 주세요.':!Number.isInteger(wish.quantity)||wish.quantity<1||wish.quantity>10?'수량은 1~10개로 정해 주세요.':!d.matchLocation?'내 출발 위치를 정해 주세요.':''
 return <Modal title="먹고 싶은 메뉴로 배프 찾기" close={close} footer={<><button className="baef-button" disabled={d.saving||!!reason} onClick={()=>void d.saveOrderWish(wish).then(ok=>{if(ok)close()})}>{d.saving?'저장 중…':wish.ready?'지금 주문할 조합 찾기':'이 조건으로 조합 찾기'}</button>{reason&&<p className="baef-button-hint">{reason}</p>}</>}>
  <p className="baef-muted">원하는 메뉴는 먼저 정하고, 바뀌어도 괜찮은 범위만 선택해요.</p>
  {store&&!choosingStore&&<div className="baef-wish-store-summary"><StoreBrand name={store.store_name}/><b>{displayStoreName(store.store_name)}</b><button className="baef-text-action" onClick={()=>setChoosingStore(true)}>가게 바꾸기</button></div>}
  {choosingStore&&<fieldset className="baef-wish-store-list" disabled={d.saving}><legend>가장 먹고 싶은 가게</legend><div className="baef-wish-stores">{stores.map(c=><label className="baef-wish-store" data-selected={wish.store===c.store_name} key={c.store_name}><input type="radio" name="wish-store" value={c.store_name} checked={wish.store===c.store_name} onChange={()=>{setWish(w=>selectWishStore(w,c.store_name));setChoosingStore(false)}}/><StoreBrand name={c.store_name}/><b>{displayStoreName(c.store_name)}</b></label>)}</div>{!stores.length&&<p className="baef-muted">선택할 수 있는 가게가 없어요. 검색 조건을 바꿔 주세요.</p>}</fieldset>}
  {store&&<fieldset className="baef-wish-menu-list" disabled={d.saving}><legend>원하는 메뉴</legend><p className="baef-wish-selection-status" role="status">{item?`선택한 메뉴 · ${item.name}`:'사진을 보고 먹고 싶은 메뉴를 직접 골라 주세요.'}</p>{store.menus.map(m=><div className="baef-wish-menu" data-selected={wish.menu===m.id} key={m.id}><MenuPhoto storeName={store.store_name} name={m.name}/><label><input type="radio" name="wish-menu" value={m.id} checked={wish.menu===m.id} onChange={()=>setWish(w=>({...w,menu:m.id}))}/><span><b>{m.name}</b><small>{money(m.price)}</small></span></label></div>)}</fieldset>}
  <div className="baef-order-form"><label>수량<input type="number" min="1" max="10" inputMode="numeric" disabled={!item||d.saving} value={wish.quantity||''} onChange={e=>setWish(w=>({...w,quantity:Number(e.target.value)}))}/></label></div>
  <fieldset className="baef-flexibility"><legend>어디까지 바뀌어도 괜찮나요?</legend>{flexibilityChoices.map(([value,title,description])=><label key={value}><input type="radio" name="order-flexibility" value={value} checked={wish.flexibility===value} onChange={()=>setWish(w=>({...w,flexibility:value}))}/><span><b>{title}</b><small>{description}</small></span></label>)}</fieldset>
  <label className="baef-ready-choice"><input type="checkbox" checked={wish.ready} onChange={e=>setWish(w=>({...w,ready:e.target.checked}))}/><span><b>지금 주문할 수 있어요</b><small>조합을 10분 동안 찾아요. 이후 5분은 주문 준비 시간이에요. 시간이 끝나면 같은 조건으로 다시 찾을 수 있어요.</small></span></label>
  {!wish.ready&&<div className="baef-order-form"><label>주문 희망 날짜<select value={d.day} onChange={e=>d.setDay(Number(e.target.value))}><option value={0}>오늘</option><option value={1}>내일</option></select></label><label>주문 희망 시간<select value={d.hour} onChange={e=>d.setHour(Number(e.target.value))}>{Array.from({length:12},(_,i)=>i+11).map(h=><option key={h} value={h}>{h}:00–{h+1}:00</option>)}</select></label></div>}
  <LocationChoice/>{d.intent&&<div className="live-interest-current"><p>현재 저장된 조건 · {formatWindow(d.intent.starts_at,d.intent.ends_at)}</p><button className="baef-text-cancel" disabled={d.saving} onClick={()=>void d.cancel()}>메뉴 기다리기 취소</button></div>}{d.error&&<p className="baef-error" role="alert">{d.error}</p>}
 </Modal>
}
