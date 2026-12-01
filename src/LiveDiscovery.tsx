import {readyAt} from './orderTiming'
import {platformCheckout,platformPaid} from './platformCheckout'
import {orderHistoryDate} from './discoveryClarity'
import './discovery-clarity.css'
import {displayStoreName} from './storeNames'
import OrderSuggestions from './OrderSuggestionsPanel'
import OrderWishEditor from './OrderWishEditor'
import {recruitmentPlan,timeLabel} from './orderTiming'
import {findWishStores, normalizeMenuSearch, type WishSearch} from './orderSuggestions'
import {recruitmentPickupLabel} from './userFlow'
import CancelOrderControl from './CancelOrderControl'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useSharedDelivery } from './SharedDelivery'
import { useMenuDiscovery, FOOD_CHOICES, money, formatWindow, type MenuStore } from './MenuDiscoveryContext'
import { distanceM, phaseLabel, orderDue, useDeliveryLifecycle } from './DeliveryLifecycle'
import { LocationChoice, StoreSheet } from './MenuDiscovery'
import StoreBrand from './StoreBrand'
import RecruitmentProgress from './RecruitmentProgress'
import type { Screen } from './navigationTypes'
import type { MapPin } from './LocationMap'
import { orderNextStep } from './orderGuidance'
import { compareKnownDistance, estimatedBill } from './discoveryHelpers'
import { readAccountHistory, saveAccountHistory } from './sharedHistory'
import Icon from './ui/Icon'
import OrderJourney from './OrderJourney'
import { Modal } from './ui/Modal'
import photos from './menuPhotos.json'
import variants from './menuPhotoVariants.json'

const LocationMap = lazy(() => import('./LocationMap'))
type Navigate = (screen: Screen) => void
const photoMap = photos as Record<string, Record<string, string>>
const variantMap = variants as Record<string, Record<string, Record<string, string>>>
export function liveStorePhoto(name: string, menu?: string) {
  const brand = Object.keys(photoMap).find(key => name.startsWith(key))
  if (!brand) return null
  const choices = photoMap[brand]
  const item = menu && choices[menu] ? menu : Object.keys(choices)[0]
  return variantMap[brand]?.[item]?.ICE ?? choices[item] ?? null
}
const categories = [
  { id: 'all', label: '전체', photo: '' },
  { id: 'coffee', label: '커피', photo: '/images/menus/ediya-1-ice.webp' },
  { id: 'burger', label: '버거', photo: '/images/menus/mom-1.webp' },
  { id: 'sandwich', label: '샌드위치', photo: '/images/menus/subway-1.webp' },
]
export function LiveCategories({ value, change }: { value: string; change: (value: string) => void }) {
  return <div className="bv-categories" role="group" aria-label="음식 종류">{categories.map(c => <button key={c.id} aria-pressed={value === c.id} onClick={() => change(c.id)}>{c.photo ? <img src={c.photo} alt="" /> : <Icon name="explore" size={20} />}{c.label}</button>)}</div>
}
function useSavedRooms() {
  const s = useSharedDelivery(), uid = s.session?.user.id
  const [state, setState] = useState<{ uid: string | undefined; ids: string[] }>({ uid: undefined, ids: [] })
  useEffect(() => {
    const raw = uid ? readAccountHistory<unknown>(uid, 'saved-rooms', []) : []
    setState({ uid, ids: Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [] })
  }, [uid])
  const ids = state.uid === uid ? state.ids : []
  return { ids, toggle(id: string) {
    if (!uid) { s.setLoginOpen(true); return }
    setState(previous => {
      const values = previous.uid === uid ? previous.ids : []
      const next = values.includes(id) ? values.filter(v => v !== id) : [...values, id]
      saveAccountHistory(uid, 'saved-rooms', next)
      return { uid, ids: next }
    })
  } }
}
export function LiveExplore({ push, compact = false }: { push: Navigate; compact?: boolean }) {
  const s = useSharedDelivery(), d = useMenuDiscovery(), o = useDeliveryLifecycle()
  const [store, setStore] = useState<MenuStore | null>(null), [preferences, setPreferences] = useState<WishSearch | null>(null), [savedOnly, setSavedOnly] = useState(false)
  const saved = useSavedRooms(), scroll = useRef<HTMLDivElement>(null), restored = useRef(false), previousUser = useRef(s.session?.user.id)
  useEffect(() => {
    const uid = s.session?.user.id
    if (previousUser.current && previousUser.current !== uid) { setStore(null); setPreferences(null); setSavedOnly(false); restored.current = false }
    previousUser.current = uid
  }, [s.session?.user.id])
  useEffect(() => {
    if (restored.current || !d.preferencesReady || s.initializing || (s.session && !s.ready)) return
    if (scroll.current) scroll.current.scrollTop = d.listScroll.current
    restored.current = true
  }, [d.preferencesReady, s.initializing, s.ready, !!s.session])
  const resetScroll = () => { d.saveListScroll(0) }
  const pointFor = (id?: string) => { const p = s.rawPosts.find(v => v.id === id); return p?.pickup_lat != null && p.pickup_lng != null ? { lat: p.pickup_lat, lng: p.pickup_lng } : null }
  const distanceFor = (id?: string) => { const p = pointFor(id); return p && d.matchLocation ? distanceM(p, d.matchLocation) : Infinity }
  const nearby = d.browseRange === 'near' && !!d.matchLocation
  const query = d.search.trim()
  const term = normalizeMenuSearch(query)
  const containsTerm = (value: string) => normalizeMenuSearch(value).includes(term)
  const openPreferences = (term = '') => setPreferences({ query: term, category: d.browseCategory })
  const wishStores = findWishStores(d.catalog, { query, category: d.browseCategory })
  const categoryStores = d.catalog.filter(c => d.browseCategory === 'all' || d.browseCategory === c.menu_key)
  const matchingStores = categoryStores.filter(c => {
    const brand = displayStoreName(c.store_name)
    return containsTerm(brand) || containsTerm(FOOD_CHOICES.find(f => f.id === c.menu_key)?.name ?? '')
      || c.menus.some(menu => containsTerm(brand + menu.name))
  })
  const groups = s.posts.filter(post => {
    const raw = s.rawPosts.find(r => r.id === post.sharedId)
    return raw && post.status === 'recruiting' && raw.member_count < post.maxMembers
      && categoryStores.some(c => c.store_name === post.restaurant)
      && (matchingStores.some(c => c.store_name === post.restaurant) || containsTerm(`${post.category} ${post.description}`))
      && (!nearby || !pointFor(post.sharedId) || distanceFor(post.sharedId) <= 400) && (!savedOnly || saved.ids.includes(raw.id))
  })
  if (d.sort === 'near' && d.matchLocation) groups.sort((a,b) => compareKnownDistance(distanceFor(a.sharedId),distanceFor(b.sharedId)))
  const pins: MapPin[] = groups.flatMap(p => { const point = pointFor(p.sharedId); return point ? [{ id: String(p.id), point: { x: 0, y: 0 }, coordinates: point, label: displayStoreName(p.restaurant), symbol: '모집', kind: 'post' as const }] : [] })
  if (d.matchLocation) pins.push({ id: 'me', point: { x: 0, y: 0 }, coordinates: d.matchLocation, label: '내 출발 위치', symbol: '나', kind: 'me' })
  const activeTx = s.activeTx, phase = o.states.find(v => v.post_id === activeTx?.post.sharedId)?.phase
  const next = activeTx ? orderNextStep({ role: activeTx.role, application: activeTx.application, phase, deliveryManaged:!!o.states.find(v=>v.post_id===activeTx.post.sharedId)?.platform_delivery_managed,pickupReady:!!readyAt(o.states.find(v=>v.post_id===activeTx.post.sharedId)), paymentComplete:!!o.people.find(p=>p.post_id===activeTx.post.sharedId&&p.user_id===s.session?.user.id&&platformPaid(p)), reviewsAvailable:s.members.some(m=>m.post_id===activeTx.post.sharedId&&m.status==='accepted'&&m.user_id!==s.session?.user.id&&!s.isVirtual?.(m.user_id)), platform:platformCheckout(o.states.find(v=>v.post_id===activeTx.post.sharedId),o.people.filter(v=>v.post_id===activeTx.post.sharedId)),count: activeTx.people.length, virtualLeader:s.isVirtual?.(s.rawPosts.find(p=>p.id===activeTx.post.sharedId)?.owner_id??'') }) : null
  const loading = s.initializing || !!s.session && !s.ready
  return <div ref={scroll} className="baef-scroll live-explore-scroll" onScroll={e => d.saveListScroll(e.currentTarget.scrollTop)}><div className={`bv-page bv-browse live-explore ${compact ? 'compact' : ''}`}>
    <div className="live-location"><LocationChoice /></div>
    {!compact ? <div className="bv-home-intro"><div><p className="bv-eyebrow">오늘도 가볍게, 함께</p><h1>한 잔만 주문해도,<br />함께라면 가볍게.</h1><p className="bv-home-sub">가까운 배프와 주문하고 배달비를 나눠요.</p></div><div className="bv-intro-art" aria-hidden="true"><div className="bv-art-circle" /><img src="/images/menus/ediya-1-ice.webp" alt="" /><img src="/images/menus/subway-1.webp" alt="" /><span>함께라서<br /><b>가벼운 한 끼</b></span></div></div> : <h1 className="bv-screen-heading">함께 주문할 배프 찾기</h1>}
    {s.active && activeTx && next && <button className="bv-active-strip" onClick={() => { s.selectPost(activeTx.post.id); push(next.route) }}><span className="bv-active-dot" /><span><b>{next.title}</b><small>{displayStoreName(activeTx.post.restaurant)} · {next.action}</small></span><Icon name="arrow" size={20} /></button>}
    {!compact&&<OrderSuggestions configure={()=>openPreferences()} push={push}/>}
    <OrderJourney/><div className="bv-search"><Icon name="search" size={21} /><input type="search" enterKeyHint="search" placeholder="가게나 먹고 싶은 메뉴 검색" aria-label="가게 또는 메뉴 검색" value={d.search} onChange={e => { d.setSearch(e.target.value); resetScroll() }} />{d.search && <button aria-label="검색어 지우기" onClick={() => { d.setSearch(''); resetScroll() }}><Icon name="close" size={18} /></button>}</div>
    <LiveCategories value={d.browseCategory} change={v => { d.setBrowseCategory(v); resetScroll() }} />
    <div className="bv-browse-layout"><section className="live-browse-results"><div className="bv-list-heading"><div><h2>지금 함께 주문할 배프{s.ready && s.session && <em>{groups.length}</em>}</h2><p>{nearby ? '정해진 수령점은 400m 이내예요. 장소 미정 모집은 참가 후 거리를 확인해요.' : '먹고 싶은 메뉴가 있는 모집을 찾아보세요.'}</p></div><div className="bv-list-options"><select aria-label="모집 정렬" value={d.sort === 'near' && !d.matchLocation ? 'recent' : d.sort} onChange={e => d.setSort(e.target.value as 'recent' | 'near')}><option value="recent">최근순</option><option value="near" disabled={!d.matchLocation}>가까운순</option></select><button onClick={() => d.setBrowseView(d.browseView === 'map' ? 'list' : 'map')} aria-pressed={d.browseView === 'map'}><Icon name={d.browseView === 'map' ? 'receipt' : 'map'} size={18} />{d.browseView === 'map' ? '목록' : '지도'}</button></div></div>
      {(!s.session || s.allowed) && <div className="live-range"><button aria-pressed={!nearby} onClick={() => d.setBrowseRange('all')}>전체 모집</button><button aria-pressed={nearby} disabled={!d.matchLocation} onClick={() => d.setBrowseRange('near')}>수령점 400m 이내</button><button aria-pressed={savedOnly} onClick={() => setSavedOnly(v => !v)}><Icon name="heart" size={15} />저장한 모집</button></div>}
      {loading ? <div className="bv-empty" role="status"><span className="bv-empty-icon"><Icon name="bag" size={30} /></span><h2>주변 주문을 불러오고 있어요</h2></div> : !s.session && !s.posts.length && !query ? <div className="live-guest-invite"><Icon name="users" size={30} /><h2>지금 열린 모집이 없어요</h2><p>아래에서 가게를 고르고 첫 모집을 시작해 보세요.</p><button className="bv-button" onClick={() => s.setLoginOpen(true)}>로그인하고 시작하기<Icon name="arrow" size={18} /></button></div> : s.session && !s.allowed ? <div className="bv-empty"><h2>계정 인증을 확인해 주세요</h2><p>이메일 인증을 마친 뒤 다시 로그인해 주세요.</p></div> : <>
        {d.browseView === 'map' && <><div className="baef-public-map live-public-map"><Suspense fallback={<p role="status">지도 불러오는 중…</p>}><LocationMap pins={pins} title="지도에서 모집글 찾기" center={d.matchLocation ?? undefined} onSelect={id => { if (id === 'me') return; s.selectPost(Number(id)); push('detail') }} /></Suspense></div><p className="baef-muted live-map-note">공개 수령점이 지정된 모집만 지도에 표시돼요.</p></>}
        <div className="bv-room-list">{groups.map(p => {
          const distance = distanceFor(p.sharedId), raw = s.rawPosts.find(v => v.id === p.sharedId)!, count = Math.min(p.currentMembers + 1, p.maxMembers), bill = estimatedBill(0, raw.delivery_fee, count), image = liveStorePhoto(p.restaurant), isSaved = saved.ids.includes(raw.id)
          const planned = recruitmentPlan(raw, o.states.find(state => state.post_id === raw.id)?.planned_order_at)
          const pickupId = `room-pickup-${raw.id}`
          return <article className="bv-room-card" key={raw.id}>
            <button className="bv-room-main" aria-label={`${displayStoreName(p.restaurant)} 모집 상세`} aria-describedby={pickupId} onClick={() => { s.selectPost(p.id); push('detail') }}>
              <div className="bv-room-photo">
                {image ? <img src={image} alt={`${displayStoreName(p.restaurant)} 메뉴`} /> : <StoreBrand name={p.restaurant} fallback={<Icon name="bag" size={36} />} />}
                <span className="bv-room-photo-tag">{p.deadline} 마감</span>
              </div>
              <div className="bv-room-content">
                <div className="bv-room-store"><StoreBrand name={p.restaurant} /><span>{p.category}</span></div>
                <h3>{displayStoreName(p.restaurant)}</h3>
                {planned && <p className="baef-room-plan">주문 예정 {timeLabel(planned)}</p>}
                {(raw.public_virtual_leader || s.isVirtual?.(raw.owner_id)) && <span className="baef-virtual-badge">가상 유저의 모집</span>}
                <p id={pickupId} className="live-room-pickup"><Icon name="pin" size={16} /><span>수령 · {recruitmentPickupLabel(raw)}</span></p>
                <div className="bv-room-route">
                  {Number.isFinite(distance) ? <><Icon name="walk" size={15} /><span>직선 약 {Math.ceil(distance)}m</span></> : <span>참가 후 중간 장소·거리 확인</span>}
                  <span className="live-room-count">{p.currentMembers} / {p.maxMembers}명</span>
                </div>
                <div className="bv-room-cost"><span>내 예상 배달비 <b>{money(bill.share)}</b></span></div>
                <span className="bv-saving">{money(bill.saving)} 절약 예상</span>
              </div>
            </button>
            <button className={`bv-save ${isSaved ? 'saved' : ''}`} aria-label={`${displayStoreName(p.restaurant)} 모집 저장${isSaved ? ' 해제' : ''}`} aria-pressed={isSaved} onClick={() => saved.toggle(raw.id)}><Icon name="heart" size={20} /></button>
          </article>
        })}</div>
        {!groups.length && <div className="live-no-groups">
          <Icon name={savedOnly ? 'heart' : 'users'} size={30} />
          <h3>{savedOnly ? '저장한 모집 중 열려 있는 주문이 없어요' : '조건에 맞는 모집이 아직 없어요'}</h3>
          {query ? <button className="bv-button live-search-match" onClick={() => openPreferences(wishStores.length ? d.search.trim() : '')}>
            {wishStores.length ? `${d.search.trim()} 같이 먹을 사람 찾기` : '다른 메뉴로 배프 찾기'}
          </button> : <p>먼저 메뉴를 골라 함께할 배프를 모아볼까요?</p>}
          {nearby && <button className="baef-text-action" onClick={() => d.setBrowseRange('all')}>모든 거리의 모집 보기 →</button>}
          {(query || d.browseCategory !== 'all') && <button className="baef-text-action" onClick={() => { d.setSearch(''); d.setBrowseCategory('all') }}>검색 조건 지우기</button>}
        </div>}
      </>}
      <button className="bv-create-prompt" onClick={() => push('create')}><span><b>찾는 가게가 없나요?</b><small>내가 먼저 함께 주문할 배프를 모아보세요</small></span><Icon name="plus" size={23} /></button>
    </section><aside className="bv-how-it-works"><span className="bv-eyebrow">배프와 주문하기</span><h2>커피 한 잔도<br />부담 없이.</h2><ol>{[
      ['먹고 싶은 메뉴 담기', '근처 모집에서 내 메뉴를 골라요'],
      ['배달비 나누기', '내 메뉴값과 나눈 배달비를 결제해요'],
      ['가까운 곳에서 받기', '약속한 장소에서 내 음식을 받아요'],
    ].map(([title, text], i) => <li key={title}><i>{i + 1}</i><span><b>{title}</b><small>{text}</small></span></li>)}</ol><p>조금 걷고, 함께 아끼는<br />우리 동네 주문 습관.</p></aside></div>
    <section className="live-store-preview"><div className="bv-section-title"><h2>가게부터 골라볼까요?</h2><button className="bv-text-button" onClick={() => push('category')}>모두 보기<Icon name="chevron" size={15} /></button></div><div className="live-brand-grid">{matchingStores.map(c => <button key={c.store_name} onClick={() => setStore(c)}><StoreBrand name={c.store_name} fallback={<Icon name="bag" size={30} />} /><b>{displayStoreName(c.store_name)}</b><small>메뉴 {c.menus.length}개</small></button>)}</div>{!matchingStores.length && <p className="baef-muted">검색 조건에 맞는 가게가 없어요.</p>}</section>
    <div className="bv-preferences-link"><button onClick={() => openPreferences()}><Icon name="bell" size={21} /><span><b>{d.suggestionsReady?'내 메뉴·타협 범위 설정':d.intent ? '관심 메뉴 알림을 기다리고 있어요' : '아직 뭘 먹을지 고민된다면?'}</b><small>먹고 싶은 메뉴가 겹치면 알려드려요</small></span><Icon name="chevron" size={17} /></button></div>
    {d.error && <p className="baef-error" role="alert">{d.error}</p>}
    {store && <StoreSheet store={store} close={() => setStore(null)} push={push} />}
    {preferences && !s.loginOpen && <LiveMenuPreferences search={preferences.query ? preferences : undefined} close={() => setPreferences(null)} />}
  </div></div>
}
export function LiveMenuPreferences({ close, search }: { close: () => void; search?: WishSearch }) {
  const d = useMenuDiscovery(), s = useSharedDelivery()
  if (s.session && d.suggestionsReady) return <OrderWishEditor close={close} choices={search ? findWishStores(d.catalog, search) : undefined} />
  if (!s.session) return <Modal title="먹고 싶은 메뉴 알림" close={close} footer={<button className="baef-button" onClick={() => { if (!search) close(); s.setLoginOpen(true) }}>로그인하고 메뉴 알림 설정</button>}><p className="baef-muted">{search ? `로그인하면 ‘${search.query}’로 함께 주문할 사람을 찾을 수 있어요.` : '로그인하면 먹고 싶은 메뉴와 시간이 맞는 배프를 알려드려요.'}</p></Modal>
  if (search && !d.connected && !d.error) return <Modal title="먹고 싶은 메뉴로 배프 찾기" close={close}><p role="status">메뉴를 불러오고 있어요.</p></Modal>
  const reason = s.active ? '진행 중인 주문을 먼저 확인해 주세요.' : !d.menus.length ? '먹고 싶은 메뉴를 하나 이상 골라 주세요.' : !d.stores.length ? '가능한 가게를 한 곳 이상 골라 주세요.' : !d.matchLocation ? '출발 위치를 먼저 설정해 주세요.' : ''
  return <Modal title="먹고 싶은 메뉴 알림" close={close} footer={<><button className="baef-button" disabled={d.saving || !!reason} onClick={() => void d.save().then(ok => { if (ok) close() })}>{d.saving ? '저장 중…' : d.intent ? '메뉴 알림 변경' : '이 메뉴로 알림 받기'}</button>{reason && <p className="baef-muted">{reason}</p>}</>}>
    <p className="baef-muted">메뉴와 시간이 맞는 배프가 생기면 알려드려요.</p><div className="live-interest-choices">{FOOD_CHOICES.map(f => <button key={f.id} aria-pressed={d.menus.includes(f.id)} onClick={() => d.toggleMenu(f.id)}>{f.name}{d.menus.includes(f.id) && <Icon name="check" size={16} />}</button>)}</div>
    <div className="baef-order-form"><label>희망 날짜<select value={d.day} onChange={e => d.setDay(Number(e.target.value))}><option value={0}>오늘</option><option value={1}>내일</option></select></label><label>희망 시간<select value={d.hour} onChange={e => d.setHour(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => i + 11).map(h => <option key={h} value={h} disabled={d.day === 0 && h + 1 <= new Date().getHours()}>{h}:00–{h + 1}:00</option>)}</select></label></div>
    <div className="live-interest-stores"><h3>주문해도 괜찮은 가게</h3>{d.candidateStores.map(c => <label key={c.store_name}><input type="checkbox" checked={d.stores.includes(c.store_name)} onChange={() => d.toggleStore(c.store_name)} /><StoreBrand name={c.store_name} /><span>{displayStoreName(c.store_name)}</span></label>)}</div><LocationChoice />
    {d.intent && <div className="live-interest-current"><p>{formatWindow(d.intent.starts_at, d.intent.ends_at)} 알림 신청 중</p><button className="baef-text-cancel" disabled={d.saving} onClick={() => void d.cancel()}>알림 신청 취소</button></div>}{d.error && <p role="alert" className="baef-error">{d.error}</p>}
  </Modal>
}
export function LiveStorePicker({ push, pop, browse=false }: { push: Navigate; pop: () => void; browse?:boolean }) {
  const d = useMenuDiscovery(), s = useSharedDelivery(), [store, setStore] = useState<MenuStore | null>(null), [query, setQuery] = useState(''), [category, setCategory] = useState('all')
  const found = d.catalog.filter(c => (category === 'all' || c.menu_key === category) && `${displayStoreName(c.store_name)} ${c.menus.map(m => m.name).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="baef-scroll"><div className="bv-page live-store-picker"><button className="baef-back" onClick={pop}><Icon name="back" size={18} />뒤로</button><span className="bv-eyebrow">{browse?'가게 둘러보기':'1 / 3 · 가게 선택'}</span><h1 className="bv-screen-heading">{browse?'모든 가게':'어디서 주문할까요?'}</h1><p className="baef-muted">{browse?'가게를 고르면 열린 모집에 참가하거나 새 모집을 시작할 수 있어요.':'가게를 고르고 내 메뉴를 담으면 모집을 시작할 수 있어요.'}</p>{s.active && <div className="bv-active-strip"><span>참여 중인 주문을 먼저 마쳐 주세요.</span><button onClick={() => push('orders')}>내 주문 보기 →</button></div>}<OrderJourney/><div className="bv-search"><Icon name="search" size={20} /><input type="search" aria-label="주문할 가게 검색" placeholder="가게 또는 메뉴 검색" value={query} onChange={e => setQuery(e.target.value)} /></div><LiveCategories value={category} change={setCategory} /><div className="live-store-grid">{found.map(c => <button key={c.store_name} disabled={!browse&&s.active} onClick={() => setStore(c)}><StoreBrand name={c.store_name} fallback={<Icon name="bag" size={32} />} /><span><small>{FOOD_CHOICES.find(f => f.id === c.menu_key)?.name}</small><h2>{displayStoreName(c.store_name)}</h2><p>메뉴 {c.menus.length}개 · 최소주문 {money(c.goal_amount)}</p></span><Icon name="chevron" size={19} /></button>)}</div>{!found.length && <div className="bv-empty"><h2>검색한 가게가 없어요</h2><button className="baef-text-action" onClick={() => { setQuery(''); setCategory('all') }}>검색 조건 지우기</button></div>}{store && <StoreSheet intent={browse?undefined:"create"} store={store} close={() => setStore(null)} push={push} />}</div></div>
}
export function LiveOrders({ push }: { push: Navigate }) {
  const s=useSharedDelivery(),o=useDeliveryLifecycle(),d=useMenuDiscovery()
  const rows=s.rawPosts.flatMap(p=>{
    const member=s.members.find(m=>m.post_id===p.id&&m.user_id===s.session?.user.id)
    if(!member)return []
    const state=o.states.find(v=>v.post_id===p.id)
    const active=member.active&&!['completed','cancelled'].includes(p.status)&&!['completed','cancelled'].includes(state?.phase??'')
    return [{p,member,state,active,date:orderHistoryDate(state,member,p.deadline)}]
  }).sort((a,b)=>Number(b.active)-Number(a.active)||(Date.parse(b.date.value??'')||0)-(Date.parse(a.date.value??'')||0))
  return <div className="baef-scroll"><div className="bv-page live-orders"><span className="bv-eyebrow">함께한 한 끼의 기록</span><h1 className="bv-screen-heading">내 주문</h1>{!s.session?<div className="bv-empty"><Icon name="bag" size={32}/><h2>로그인하고 내 주문을 확인해요</h2><button className="baef-button" onClick={()=>s.setLoginOpen(true)}>로그인</button></div>:<div className="live-order-history">{rows.map(({p,member,state,active,date},index)=>{
    const image=liveStorePhoto(p.restaurant),target=member.status==='withdrawn'||state?.phase==='cancelled'?'payment':member.status==='accepted'?'order':'detail'
    const basket=d.baskets.find(b=>b.post_id===p.id&&b.user_id===s.session?.user.id),mine=o.people.find(v=>v.post_id===p.id&&v.user_id===s.session?.user.id)
    const items=basket?.items??[],menu=items.slice(0,2).map(i=>`${i.name} ${i.quantity}개`).join(' · ')+(items.length>2?` 외 ${items.length-2}종`:'')
    const bill=mine&&state?.phase!=='menu'?`내 금액 ${money(orderDue(mine))}`:basket?`내 메뉴 ${money(basket.total)}`:''
    return <div key={p.id}>{(index===0||rows[index-1].active!==active)&&<h2 className="baef-section-title">{active?'진행 중':'지난 주문'}</h2>}<article className="baef-order-list-item"><button onClick={()=>{s.selectPost(s.numberFor(p.id));push(target)}}>{image&&<img src={image} alt=""/>}<span><small data-active={active}>{member.status==='pending'&&member.active?'수락 대기':member.status==='rejected'?'신청 거절':member.status==='withdrawn'?'참가 취소':state?phaseLabel[state.phase]:active?'모집 중':'참가 종료'}</small><h2>{displayStoreName(p.restaurant)}</h2><p>{p.member_count}명 · {state?.meeting||p.meeting}</p><p className="live-order-history-date">{date.label} · {date.value?timeLabel(date.value):'날짜 확인 중'}</p><p className="live-order-history-menu">{menu||'아직 담은 메뉴가 없어요'}{bill&&<><br/><b>{bill}</b></>}</p></span><Icon name="chevron" size={20}/></button><CancelOrderControl postId={p.id}/></article></div>
  })}{!rows.length&&<div className="bv-empty"><Icon name="bag" size={32}/><h2>아직 함께한 주문이 없어요</h2><p>먹고 싶은 메뉴가 있는 모집을 찾아보세요.</p><button className="baef-button" onClick={()=>push('main')}>모집 둘러보기</button></div>}</div>}</div></div>
}
