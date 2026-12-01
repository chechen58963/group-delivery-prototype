import {nearestOrderBranch} from './orderBranch'
import {readStoreQuote,type StoreQuote} from './storePricing'
export default function OrderBranchNotice({restaurant,point,preview=false,ordered=false,quote}:{restaurant:string;point:{lat:number;lng:number}|null;preview?:boolean;ordered?:boolean;quote?:StoreQuote|null}){
 const saved=!preview?readStoreQuote(quote):null
 const branch=saved?.branch_name?{name:saved.branch_name,distance:saved.distance_m??0}:nearestOrderBranch(restaurant,point)
 return <div className="order-branch-notice"><small>{preview?'이 장소로 주문하면':ordered?'주문 지점':'주문 예정 지점'}</small>{branch?<><b>{branch.name}</b><span>수령 장소에서 직선 약 {branch.distance.toLocaleString('ko-KR')}m</span><p>수령 장소에서 직선거리가 가장 가까운 지점으로 주문해요.</p></>:<p>{point?'가까운 주문 지점을 확인하고 있어요.':'수령 장소의 지도 위치가 정해지면 가까운 지점을 안내해요.'}</p>}</div>
}
