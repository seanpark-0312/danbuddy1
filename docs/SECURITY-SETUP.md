# 보안 업데이트 적용 가이드 (Supabase / Upstash / Vercel)

이 PR은 코드만으로 끝나지 않습니다. 아래 순서대로 진행해야 배포 후 로비와 채팅이 끊기지 않습니다.

## 1. Supabase: 익명 로그인 켜기 (배포 전)
1. Supabase 대시보드 → 프로젝트 선택 → **Authentication → Sign In / Providers**
2. **Allow anonymous sign-ins** 를 켜고 저장
3. **Authentication → Rate Limits** 에서 *Anonymous users sign-ins per hour* 값을 확인합니다.
   기본값(IP당 시간당 30회)은 한 와이파이에서 여러 사람이 접속하는 심사·시연 현장에서 부족할 수 있으니 200~500 정도로 올려 두세요.
   (탭마다 익명 사용자가 하나씩 생기고, 같은 탭 새로고침은 기존 사용자를 재사용합니다.)

## 2. Supabase: SQL 마이그레이션 실행 (배포 전)
1. **SQL Editor → New query**
2. `supabase/migrations/20261215000000_private_realtime.sql` 내용을 붙여 넣고 **Run**
3. 확인: **Table Editor** 에 `rooms` 테이블이 보이고 RLS 가 *Enabled* 인지,
   **Authentication → Policies** 의 `realtime.messages` 에 정책 2개가 생겼는지 확인합니다.

## 3. Upstash Redis 연결 (레이트 리밋)
1. Vercel 프로젝트 → **Storage(또는 Marketplace) → Upstash for Redis → Create**, Free 플랜, 리전은 Vercel 함수와 가까운 곳(예: ap-northeast-1)
2. 프로젝트에 연결하면 `KV_REST_API_URL`, `KV_REST_API_TOKEN` 환경변수가 자동으로 들어갑니다.
   upstash.com 에서 직접 만들었다면 `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` 을 넣어도 됩니다.
3. 연결하지 않아도 앱은 동작하지만, 그때는 서버 인스턴스별 메모리 카운터로 대체되어 제한이 느슨합니다.

## 4. 배포 (PR 머지)
Vercel 환경변수 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` 는 기존 그대로 씁니다. 새로 필요한 서버 키는 없습니다(service_role 불필요).

## 5. Supabase: Realtime 공개 접근 끄기 (배포 후)
1. **Realtime → Settings**
2. **Allow public access** 를 끄고 저장
   이제 private 채널만 허용되어, 예전 방식(공개 채널)으로 접속하는 구버전 탭이나 외부 스크립트는 연결되지 않습니다.

## 6. (선택) TURN
- Cloudflare TURN 을 쓰면 자격증명이 1시간 TTL 로 발급됩니다.
- `METERED_TURN_USERNAME` / `METERED_TURN_CREDENTIAL` (고정 자격증명)은 만료가 없어서 TTL 을 걸 수 없습니다.
  가능하면 `METERED_DOMAIN` + `METERED_API_KEY` 방식이나 Cloudflare 로 바꾸세요. 지금은 로그인 사용자에게만, 분당 10회로 제한해 내보냅니다.

## 프로젝트 일시정지 여부 확인 (DatabaseTimeout 544 관련)
- 대시보드 프로젝트 홈에 **"Project is paused"** 배너와 **Restore project** 버튼이 보이면 일시정지 상태입니다. Free 플랜은 7일간 활동이 없으면 자동으로 멈춥니다.
- 터미널 확인: `curl -i https://<project-ref>.supabase.co/auth/v1/health -H "apikey: <publishable key>"`
  정상이면 200, 일시정지·복원 중이면 5xx(540/544 등)가 돌아옵니다.
- 장애 여부는 https://status.supabase.com 에서 확인합니다.
- 이번 변경부터 앱이 `rooms` 테이블과 익명 로그인을 쓰므로, **DB 가 멈추면 로그인·매칭도 같이 멈춥니다.** 시연 전에 반드시 활성 상태인지 확인하세요.

## 바뀐 동작 요약
| 항목 | 이전 | 이후 |
|---|---|---|
| 사용자 ID | 브라우저가 만든 UUID | Supabase 익명 로그인 `auth.uid()` (탭마다 1개) |
| 채널 | 모두 공개 | 모두 private + `realtime.messages` RLS |
| 초대 | 공개 lobby 에 roomId 포함 broadcast | `rooms` 행 생성 후 받는 사람 전용 `user:<uid>` 채널로 전송, 받는 쪽이 rooms 로 발신자 확인 |
| 채팅방 | roomId 만 알면 누구나 입장 | rooms 의 host/guest 두 사람만 입장 |
| 친구 요청·메시지 발신자 | 페이로드의 from 신뢰 | rooms 에 적힌 상대 ID 와 다르면 무시 |
| 신고 | body 의 reporter 신뢰 | 토큰에서 reporter, rooms 에서 신고 대상 확인 |
| API | 인증·검증 없음 | Bearer 토큰 필수(401), zod 검증(400), 사용자·IP 레이트 리밋(429) |
| TURN | 24시간 TTL, 누구나 발급 | 1시간 TTL, 로그인 사용자만 |
| 헤더 | 없음 | X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy |

## 남은 한계
- 로비 presence 에 올리는 프로필(닉네임 등)은 여전히 클라이언트가 정합니다. 다만 초대·입장·친구 요청은 인증된 ID 로 확인하므로 다른 사람의 대화를 엿보거나 가로챌 수는 없습니다.
- 익명 로그인은 봇이 계정을 대량 생성할 수 있습니다. 남용이 보이면 Authentication 설정에서 CAPTCHA(hCaptcha/Turnstile)를 켜는 것을 고려하세요.
