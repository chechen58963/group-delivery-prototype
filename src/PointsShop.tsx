import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { relativeDateTime } from './uiFeedback'
import {pointProductInfo,type PointProduct} from './pointProductInfo'
import './points-shop.css'

type Product=PointProduct
type Redemption={id:string;product_name:string;cost:number;status:'requested'|'fulfilled'|'cancelled';voucher_code:string|null;created_at:string}
const productPhotos:Record<string,{src:string;position?:string}>={
 coffee:{src:'/images/coffee.jpg',position:'50% 55%'},
 gift:{src:'/images/reward-convenience.jpg',position:'50% 70%'},
 icecream:{src:'/images/reward-icecream.jpg'},
 culture:{src:'/images/reward-culture.jpg'},
 ebike:{src:'/images/reward-ebike.jpg'},
 escooter:{src:'/images/reward-escooter.jpg',position:'55% 55%'}
}
function ProductPhoto({product,detail=false}:{product:Product;detail?:boolean}){
 const photo=productPhotos[product.symbol]??productPhotos.gift
 return <span className="baef-shop-product-art"><img src={photo.src} alt="" width="800" height="600" loading={detail?'eager':'lazy'} decoding="async" style={{objectPosition:photo.position}}/></span>
}
export function PointProductTerms({product}:{product:Product}){
 const info=pointProductInfo(product)
 return <section className="baef-product-terms" aria-label="교환 전 상품 안내"><h3>교환 전 확인해 주세요</h3><dl><dt>교환 상품</dt><dd>{info.benefit}</dd><dt>사용처</dt><dd>{info.place}</dd><dt>유효기간</dt><dd>{info.expiry}</dd><dt>발급</dt><dd>{info.issue}</dd><dt>사용 조건</dt><dd>{info.terms}</dd></dl>
  {info.prepared?<><ol aria-label="교환권 이용 순서"><li>교환 신청</li><li>발급 대기</li><li>발급 후 사용</li></ol><p><b>신청하면 {product.price.toLocaleString()}P가 먼저 차감돼요.</b><br/>발급 대기 중에는 교환 내역의 ‘신청 취소’로 포인트를 돌려받을 수 있어요.</p></>:<p role="status"><b>상품 안내 준비 중</b><br/>교환할 간식의 종류가 정해지면 신청할 수 있어요. 포인트는 차감되지 않아요.</p>}
 </section>
}
export default function PointsShop({close}:{close:()=>void}){
 const [products,setProducts]=useState<Product[]>([]),[orders,setOrders]=useState<Redemption[]>([]),[balance,setBalance]=useState<number|null>(null)
 const [tab,setTab]=useState('전체'),[view,setView]=useState<'shop'|'history'>('shop'),[selection,setSelection]=useState<{product:Product;request:string}|null>(null)
 const [busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
 const lock=useRef(false),alive=useRef(true),panel=useRef<HTMLDivElement>(null)
 const goal=balance==null?null:[...products].filter(p=>pointProductInfo(p).prepared&&p.price>balance).sort((a,b)=>a.price-b.price)[0]
 const affordable=balance==null?0:products.filter(p=>pointProductInfo(p).prepared&&p.price<=balance).length
 const load=async()=>{try{const [p,r,w]=await Promise.all([supabase.from('gd_point_products').select('*').order('sort_order'),supabase.from('gd_point_redemptions').select('*').order('created_at',{ascending:false}),supabase.rpc('gd_point_wallet')]);if(p.error||r.error||w.error)throw p.error??r.error??w.error;if(!alive.current)return;setProducts(p.data as Product[]);setOrders(r.data as Redemption[]);setBalance(Number(w.data?.[0]?.balance??0));setLoaded(true);setError('')}catch{if(alive.current){setLoaded(false);setError('상점 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')}}}
 useEffect(()=>{alive.current=true;void load();panel.current?.querySelector<HTMLButtonElement>('button')?.focus();return()=>{alive.current=false}},[])
 const transact=async(kind:'redeem'|'cancel',id?:string)=>{
  if(kind==='redeem'&&(!selection||!pointProductInfo(selection.product).prepared))return
  if(lock.current||!loaded)return;lock.current=true;setBusy(true);setError('');setMessage('')
  try{const r=kind==='redeem'&&selection?await supabase.rpc('gd_redeem_points',{p_product:selection.product.id,p_request:selection.request,p_expected:selection.product.price}):await supabase.rpc('gd_cancel_point_redemption',{p_id:id});if(r.error)throw r.error;if(!alive.current)return;setSelection(null);setLoaded(false);setBalance(null);setView('history');setMessage(kind==='redeem'?'교환을 신청했어요. 발급되면 교환 내역에서 교환권을 열 수 있어요.':'신청을 취소하고 포인트를 돌려드렸어요.');await load();window.dispatchEvent(new Event('walking-rewards-refresh'))}catch(e){await load();if(alive.current)setError((e as {message?:string}).message??'처리하지 못했어요. 다시 시도해 주세요.')}finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 return <div className="baef-points-shop" role="dialog" aria-modal="true" aria-labelledby="points-shop-title" ref={panel} onKeyDown={e=>{if(e.key==='Escape'&&!busy){if(selection)setSelection(null);else close()}}}>
  <header><button className="baef-back" onClick={close} disabled={busy}>‹ 뒤로</button><h1 id="points-shop-title">포인트 상점</h1></header>
  <div className="baef-shop-scroll"><section className="baef-shop-balance"><span>사용 가능한 포인트</span><strong>{balance==null?'—':balance.toLocaleString()}<small>P</small></strong><p>함께 주문하고, 이동하며 모은 나의 보상</p></section>
   {loaded&&balance!=null&&(affordable>0?<p className="baef-shop-goal" role="status">지금 교환할 수 있는 상품이 <b>{affordable}개</b> 있어요.</p>:goal&&<section className="baef-shop-goal"><p><b>{goal.name}</b>까지 {(goal.price-balance).toLocaleString()}P 남았어요.</p><progress max={goal.price} value={Math.max(0,balance)} aria-label={`${goal.name} 교환 목표`}/><small>{balance.toLocaleString()} / {goal.price.toLocaleString()}P</small></section>)}
   <div className="baef-tabs"><button className={view==='shop'?'active':''} onClick={()=>setView('shop')}>상품 둘러보기</button><button className={view==='history'?'active':''} onClick={()=>setView('history')}>교환 내역</button></div>
   {message&&<p className="baef-shop-message" role="status">{message}</p>}{error&&<div role="alert"><p className="baef-error">{error}</p>{!loaded&&<button className="baef-text-action" onClick={()=>void load()}>다시 불러오기</button>}</div>}
   {view==='shop'?<><div className="baef-shop-categories" role="group" aria-label="상품 종류">{['전체','음료','상품권','간식','이동'].map(c=><button key={c} aria-pressed={tab===c} onClick={()=>setTab(c)}>{c}</button>)}</div><div className="baef-shop-products">{products.filter(p=>tab==='전체'||p.category===tab).map(product=><button key={product.id} disabled={!loaded||busy} onClick={()=>{setMessage('');setError('');setSelection({product,request:crypto.randomUUID()})}}><ProductPhoto product={product}/><small>{product.category}{!pointProductInfo(product).prepared&&' · 상품 안내 준비 중'}</small><b>{product.name}</b><strong>{product.price.toLocaleString()} P</strong></button>)}</div>{!loaded&&!error&&<p role="status" className="baef-muted">상품을 불러오는 중이에요.</p>}</>:<section aria-label="포인트 교환 내역">{orders.map(order=><article className="baef-redemption" key={order.id}><div><b>{order.product_name}</b><span>{order.status==='requested'?'발급 대기':order.status==='fulfilled'?'발급 완료':'취소 완료'}</span></div><p>{order.cost.toLocaleString()} P · {relativeDateTime(order.created_at)}</p>{order.status==='requested'&&<p className="baef-muted">발급 확인을 기다리고 있어요. 발급 완료 후 아래에 교환권이 표시돼요. 아직 발급 예정 시간이 정해지지 않았어요.</p>}{order.status==='requested'&&<button className="baef-text-action" disabled={busy||!loaded} onClick={()=>{if(confirm('교환 신청을 취소하고 포인트를 돌려받을까요?'))void transact('cancel',order.id)}}>신청 취소</button>}{order.status==='fulfilled'&&order.voucher_code&&<details><summary>교환권 보기</summary><p className="baef-voucher-code">{order.voucher_code}</p></details>}</article>)}{loaded&&!orders.length&&<p className="baef-muted">아직 교환 내역이 없어요. 포인트를 모아 원하는 상품을 골라보세요.</p>}</section>}
  </div>
  {selection&&<div className="baef-shop-confirm" role="dialog" aria-modal="true" aria-labelledby="point-confirm-title"><section><button className="baef-icon-button" aria-label="상품 상세 닫기" disabled={busy} onClick={()=>setSelection(null)}>×</button><ProductPhoto product={selection.product} detail/><h2 id="point-confirm-title">{selection.product.name}</h2><p>{selection.product.description}</p><PointProductTerms product={selection.product}/><dl><dt>필요 포인트</dt><dd>{selection.product.price.toLocaleString()} P</dd><dt>교환 후 잔액</dt><dd>{!pointProductInfo(selection.product).prepared?'현재 잔액 유지':balance!=null&&balance>=selection.product.price?`${(balance-selection.product.price).toLocaleString()} P`:'포인트 부족'}</dd></dl>{error&&<p className="baef-error" role="alert">{error}</p>}<button className="baef-button" disabled={busy||!loaded||!pointProductInfo(selection.product).prepared||balance==null||balance<selection.product.price} onClick={()=>void transact('redeem')}>{busy?'신청 중…':!pointProductInfo(selection.product).prepared?'상품 안내 준비 중':`${selection.product.price.toLocaleString()} P로 교환 신청`}</button>{pointProductInfo(selection.product).prepared&&balance!=null&&balance<selection.product.price&&<p className="baef-muted">{(selection.product.price-balance).toLocaleString()} P 더 모으면 교환할 수 있어요.</p>}</section></div>}
 </div>
}
