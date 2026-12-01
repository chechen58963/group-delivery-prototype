import type { OrderPhase } from './DeliveryLifecycle'
import type { Screen } from './navigationTypes'

export function orderNextStep({role,application,phase,count,virtualLeader=false,platform=false,paymentComplete=false,reviewsAvailable=true,deliveryManaged=false,pickupReady=true}:{role:'leader'|'participant';application:string;phase?:OrderPhase;count:number;virtualLeader?:boolean;platform?:boolean;paymentComplete?:boolean;reviewsAvailable?:boolean;deliveryManaged?:boolean;pickupReady?:boolean}):{title:string;description:string;action:string;route:Screen}{
  if(application==='pending')return {title:'리더의 수락을 기다리고 있어요',description:'수락되면 메뉴를 확인하고 채팅방에서 수령 장소를 정할 수 있어요.',action:'참가 신청 확인',route:'detail'}
  if(phase==='cancelled')return {title:'취소·환불 내역을 확인해 주세요',description:platform?'취소한 주문의 결제·환불 내역을 확인해 주세요.':'송금한 금액이 있다면 환불 진행 상황을 확인해 주세요.',action:'환불 현황 보기',route:'payment'}
  if(phase==='completed')return reviewsAvailable?{title:'함께한 배프에게 후기를 남겨 주세요',description:'모든 참가자가 음식 수령을 확인했어요.',action:'거래 마무리하기',route:'complete'}:{title:'모든 배프가 음식을 받았어요',description:'완료한 주문과 이번 모임의 포인트를 확인해 주세요.',action:'완료 내역 보기',route:'complete'}
  if(phase==='arrived'&&platform&&deliveryManaged&&!pickupReady)return role==='leader'?{title:'배달이 도착했어요. 수령 준비를 마쳐 주세요',description:'음식을 구분하거나 비대면 장소에 놓은 뒤 준비 완료를 알려 주세요.',action:'수령 준비하기',route:'receipt'}:{title:'배달이 도착했어요. 리더가 수령 준비 중이에요',description:'수령 준비가 끝나면 배프가 알려드려요.',action:'수령 준비 상태 보기',route:'receipt'}
  if(phase==='arrived')return {title:'음식을 받았다면 수령을 확인해 주세요',description:'음식이 준비됐다는 안내를 확인하고 장소에서 내 메뉴를 받아요.',action:'내 음식 수령 확인',route:'receipt'}
  if(phase==='ordered'||phase==='delivering')return {title:phase==='ordered'?'주문을 마쳤어요':'음식이 배달 중이에요',description:platform?'배프가 예상 도착 시간과 배달 상태를 안내해요. 도착하면 수령 준비 상태를 확인해 주세요.':role==='leader'?'배달 진행 상황을 확인하고 도착을 알려 주세요.':'채팅에서 수령 장소와 도착 예상 안내를 확인해 주세요.',action:'배달·수령 장소 확인',route:'delivery'}
  if(platform&&phase==='payment')return paymentComplete?{title:'내 결제를 마쳤어요',description:'다른 배프의 결제를 기다리고 있어요. 모두 결제하면 주문을 전달해요.',action:'결제 현황 보기',route:'payment'}:{title:'내 주문 금액을 결제해 주세요',description:'리더와 참가자가 모두 결제하면 배프가 가게에 주문을 전달해요.',action:'내 금액 결제하기',route:'payment'}
  if(virtualLeader&&phase==='payment')return {title:'메뉴 준비가 끝났어요',description:'가상 리더와 주문 진행을 이어가 주세요.',action:'주문 진행하기',route:'payment'}
  if(phase==='payment')return role==='leader'?{title:'입금을 확인하고 배달앱에서 주문해 주세요',description:'모든 참가자의 입금 확인 후 리더가 최종 주문을 진행해요.',action:'입금 현황 확인',route:'payment'}:{title:'내 주문 금액을 리더에게 송금해 주세요',description:'계좌와 금액을 확인해 송금하면 리더가 입금을 확인하고 주문해요.',action:'내 송금액·계좌 확인',route:'payment'}
  if(role==='leader'&&count<2)return {title:'함께 주문할 사람을 기다리고 있어요',description:'참가 신청을 수락하면 메뉴와 수령 장소를 정하고 주문을 준비해요.',action:'모집·신청자 확인',route:'applicants'}
  return {title:'메뉴와 수령 장소를 확인해 주세요',description:platform?'각자의 메뉴와 수령 장소를 확인해요. 주문이 확정되면 각자 결제할 수 있어요.':role==='leader'?'각자의 메뉴, 수령 장소, 송금받을 계좌를 정한 뒤 주문을 확정해요.':'내 메뉴를 저장하고 채팅에서 장소를 정해요. 리더가 확정하면 송금할 수 있어요.',action:role==='leader'?'메뉴 확인하고 주문 준비':'내 메뉴·수령 장소 확인',route:'menu'}
}
