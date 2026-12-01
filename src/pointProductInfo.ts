export type PointProduct={id:string;name:string;category:string;description:string;price:number;symbol:string}

export function pointProductInfo(product:PointProduct){
  const prepared=!!product.name.trim()&&!/^(작은\s*)?간식\s*교환권$/.test(product.name.trim())
  const amount=product.name.match(/([\d,]+)원/)?.[1]
  const benefit=amount?`${amount}원 ${product.name.includes('할인')?'할인':'이용 금액'}`:product.name
  return {
    prepared,benefit,
    place:'아직 사용처가 등록되지 않았어요.',
    expiry:'아직 유효기간이 등록되지 않았어요.',
    issue:'발급 확인 후 교환 내역에 표시해요. 발급 예정 시간은 아직 정해지지 않았어요.',
    terms:product.name.includes('할인')?'적용 서비스·중복 할인 조건은 발급 안내를 확인해 주세요.':'사용 가능한 매장·상품 조건은 발급 안내를 확인해 주세요.',
  }
}
