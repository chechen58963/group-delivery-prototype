type PreparationInput = {
  owner: boolean
  platform: boolean
  virtualLeader: boolean
  recruitmentOpen: boolean
  ownMenuSaved: boolean
  memberCount: number
  menuCount: number
  amount: number
  goal: number
  meetingReady: boolean
  accountReady: boolean
  contactlessAgreed: boolean
  nearbyPending: boolean
  nearbyRequesterIsMe: boolean
  transferReviewPending: boolean
}
type PreparationGuide = {title:string;description:string;target?:string;action?:string}

// The guide and finalization button share one ordered list of unmet conditions.
export function orderPreparation(input: PreparationInput) {
  const {owner,platform,virtualLeader,recruitmentOpen,memberCount,menuCount,amount,goal,meetingReady,accountReady,contactlessAgreed,nearbyPending}=input
  const menusReady=memberCount>0&&menuCount===memberCount
  const pickupReady=meetingReady&&contactlessAgreed&&!nearbyPending
  const problems:PreparationGuide[]=[]
  if(!input.ownMenuSaved)problems.push({title:'내 메뉴를 골라 저장해 주세요',description:'먹고 싶은 메뉴와 수량을 확인하고 저장해 주세요.',target:'order-menus',action:'내 메뉴 고르기'})
  if(memberCount<2)problems.push({title:'함께 주문할 배프가 한 명 더 필요해요',description:owner?'신청자를 확인하고 함께할 배프를 수락해 주세요.':'리더가 다른 참가자를 수락하면 함께 주문할 수 있어요.'})
  if(!meetingReady)problems.push({title:'수령 장소를 정해 주세요',description:'각자의 출발점을 공유하고 중간 장소 추천을 확인해 주세요. 합의한 장소를 저장하면 다음 단계로 이어져요.',target:'order-meeting',action:'수령 장소 설정'})
  if(!contactlessAgreed)problems.push({title:'비대면 수령 안내에 동의해 주세요',description:'놓을 위치와 음식 구분 방법을 확인해 주세요. 모두 동의해야 주문할 수 있어요.',target:'order-pickup',action:'비대면 수령 안내 확인'})
  if(nearbyPending)problems.push({title:input.nearbyRequesterIsMe?'상대의 수령 제안 동의를 기다려요':'내 근처 수령 제안을 확인해 주세요',description:'장소와 배달비 분담에 동의하거나 제안을 취소해야 주문을 확정할 수 있어요.',target:'order-meeting',action:'수령 제안 확인'})
  if(input.transferReviewPending)problems.push({title:'취소한 참가자의 송금 여부를 먼저 확인해 주세요.',description:'확인 중인 송금이 있어요. 기존 송금 주문의 입금·환불 확인을 마친 뒤 주문을 확정해 주세요.'})
  if(!menusReady)problems.push({title:'모든 참가자가 메뉴를 저장해야 해요.',description:'다른 배프의 메뉴 선택을 기다리고 있어요. 채팅에서 함께 확인해 주세요.'})
  if(amount<goal)problems.push({title:`최소주문금액까지 ${(goal-amount).toLocaleString('ko-KR')}원 더 필요해요.`,description:'추가할 메뉴가 있는지 채팅에서 함께 확인해 주세요.',target:'order-menus',action:'메뉴 확인하기'})
  if(!accountReady)problems.push({title:'송금받을 리더 계좌를 저장해 주세요.',description:owner?'은행·계좌번호·예금주를 저장하면 참가자가 이 계좌로 송금해요.':'리더가 송금받을 계좌를 등록하면 다음 단계로 이어져요.',target:owner?'order-account':undefined,action:owner?'리더 계좌 설정':undefined})
  const guide:PreparationGuide=problems[0]??(owner?{
    title:recruitmentOpen?'준비를 마쳤어요. 모집을 마감해 주세요':'준비를 마쳤어요. 주문을 확정해 주세요',
    description:recruitmentOpen?'현재 인원으로 모집을 마감하면 주문 내용을 확정할 수 있어요.':platform?'아래 버튼을 누르면 각자 결제하는 단계로 이어져요.':'아래 버튼을 누르면 송금 단계로 이어져요.',target:'order-confirm',action:'다음 단계로 이동',
  }:{
    title:'내 준비를 마쳤어요. 리더의 주문 확정을 기다려 주세요',
    description:platform?'리더가 확정하면 내 금액을 결제해요. 전원이 결제하면 가게로 주문이 전달돼요.':virtualLeader?'가상 리더가 메뉴를 확인하면 주문 진행 버튼이 표시돼요.':'리더가 확정하면 내 송금액과 계좌가 보여요.',
  })
  return {guide,finalizeReason:problems[0]?.title??'',menusReady,pickupReady,meetingReady,accountReady}
}
