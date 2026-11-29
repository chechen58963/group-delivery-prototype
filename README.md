# 배프

충남대학교 주변에서 가게와 메뉴를 고르고, 같이 주문할 사람을 찾아 배달비를 나누는 공동배달 프로토타입입니다. 새 주문은 리더와 참가자가 각자 결제 화면에서 자기 금액을 확인하는 방식이며, 결제·가게 주문 전달은 시연으로 동작합니다.

## 로컬 실행

Node.js 22.12 이상과 pnpm 10을 사용합니다. `.env.example`의 항목을 `.env.local`에 채우면 지정한 Supabase 프로젝트에 연결됩니다. 값을 비우면 앱의 기본 공개 프로젝트 설정을 사용합니다.

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

기본 개발 주소는 `http://localhost:8443/`입니다. Figma Make에서는 미리보기 패널에서 열 수 있습니다. 배포에서는 예전 `/v2/` 주소가 홈으로 이동합니다.

PowerShell에서 실행 정책 오류가 나면 `pnpm.cmd`와 `npm.cmd`를 사용합니다.

## 검사

```powershell
pnpm exec tsc --noEmit
node --test tests/*.test.mjs
pnpm build
```

SQL 변경은 PGlite로 로컬에서 확인할 수 있습니다. 아래 검사는 실제 Supabase에 접속하지 않습니다.

```powershell
npm install --prefix .tmp-db-check @electric-sql/pglite@0.3.14 --no-package-lock --no-audit --no-fund
node tests/order-suggestions-db.mjs
node tests/platform-checkout-db.mjs
node tests/virtual-gps-db.mjs
node tests/checkout-ux-db.mjs
```

## 주요 파일

- `src/App.tsx`와 `src/BaefShell.tsx`에서 데이터 제공자와 공통 화면을 구성합니다.
- `src/LiveDiscovery.tsx`, `src/MenuDiscovery.tsx`, `src/OrderWishEditor.tsx`에서 검색, 모집, 메뉴 조합, 알림을 처리합니다.
- `src/OrderScreens.tsx`와 `src/PlatformPayment.tsx`에서 주문 준비, 개별 결제, 수령, 환불, 후기를 다룹니다.
- `src/SharedDelivery.tsx`와 `src/DeliveryLifecycle.tsx`에서 Supabase 연결과 주문 상태를 관리합니다.

## Supabase 변경 사항

SQL은 앱을 빌드할 때 자동 적용되지 않습니다. 기존 프로젝트에 모집·주문 시간 기준을 반영할 경우 [`supabase/ORDER-TIMING.md`](supabase/ORDER-TIMING.md)의 적용 조건과 실행 순서를 확인합니다. 개별 결제와 알림 삭제는 `supabase/APPLY-PLATFORM-CHECKOUT.sql`에서 정의합니다. 이 SQL은 주문 조합 제안과 리더 보상 업데이트가 적용된 스키마를 기준으로 검사합니다.

결제 대기·확인 요청과 최근 환불액 안내는 [`supabase/CHECKOUT-UX.md`](supabase/CHECKOUT-UX.md)에 적용 순서와 검사 범위를 정리했습니다.

회원·주문·후기·포인트는 기존 Supabase 프로젝트를 사용합니다. 모집 마감과 주문 예정 시각을 동기화하려면 주문 시간 업데이트 이후 `supabase/APPLY-RECRUITMENT-SCHEDULE.sql`을 한 번 적용합니다.
