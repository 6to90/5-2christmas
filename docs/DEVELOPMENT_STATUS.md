# CHRISTMAS MULTIVERSE · 2026-12-19

**NOT READY** · 로컬에서 동작하는 초대 기반 멀티플레이 버전이다. 운영 배포와 실제 26명 리허설은 하지 않았다.

## 현황

- VERIFIED · 작업 시작 당시 기존 구현은 Next.js와 React Three Fiber 기반 단일 플레이어 맵이었다. 저장소와 지정 백업에는 별도 이벤트 페이지, 서버, 사용자 DB 및 개발자 인사말이 없었다. 기존 GLB 22개와 랜드마크를 보존했다. 사용자가 언급한 완성도 백분율은 적용하지 않았다.
- IMPLEMENTED · 초대와 세션, 서버 이동 계산, 원격 보간과 표시, 지도 이동, 효과음, 설정과 촬영 모드, SQLite 이벤트 및 실시간 반영을 추가했다. 역할과 데이터 흐름은 [구조 문서](ARCHITECTURE.md)에 있다.
- TESTED · 타입 검사, 빌드, 의존성 검사, Node 및 Chromium 검사를 진행했다. [검증 기록](QA_REPORT.md)과 [성능 표본](PERFORMANCE_REPORT.md)에 방법과 한계를 기록했다.
- BLOCKED · [출시 준비](RELEASE_CHECKLIST.md)의 운영 승인, 모델 권리 확인, 행사장 리허설이 필요하다. [미해결 사항](KNOWN_ISSUES.md)과 [보안 검토](SECURITY_REVIEW.md)를 먼저 확인한다.

## 지역

모든 목적지의 서버 이동과 충돌 없는 도착 위치를 검사했다. 아래 상태는 개별 활동을 기준으로 한다.

| 지역 | 상태 | 내용 |
|---|---|---|
| Christmas Plaza | TESTED | 대형 트리와 광장, 생성 지점, 편지 UI와 인사. 3D 오너먼트 직접 선택은 별도 검증 필요 |
| Snow Village | IMPLEMENTED | 기존 주택, 골목과 조명, 마을 종 알림 |
| Candy Forest | IMPLEMENTED | 사탕 지팡이, 분홍 사탕 5개 근접 수집 |
| Frozen Lake | TESTED | 얼음, 근거리 고화질 반사, 촬영 및 PNG 다운로드 |
| Santa Workshop | TESTED | 실내 이동과 선물 포장 버튼 표시. 수집부터 포장까지 전체 진행은 미검증 |
| Aurora Hill | IMPLEMENTED | 국소 지형 상승, 관측 데크, 오로라 셰이더와 촬영 모드 |
| Christmas Express Station | TESTED | 기존 역사, 순환 열차의 서버 탑승, 이동과 하차 |
| Christmas Market | IMPLEMENTED | 기존 상점과 음식, 쿠키 나눔 알림 |
| Awards Hall | TESTED | 세 부문 투표와 결과 집계. 3D 표지판 변경은 별도 검증 필요 |
| Memory Archive | TESTED | 타임캡슐 작성, 모음과 순위. 실내 전시 선택은 별도 검증 필요 |
| Letter House | TESTED | 오너먼트 편지 열람과 재접속. 실내 전시 선택은 별도 검증 필요 |

## 인수인계

- 브랜치는 feature/private-christmas이며 미커밋 상태다. 기존 코드 변경은 app, src, next.config.mjs, tsconfig.json, .gitignore, package.json 및 package-lock.json이다. server.ts, src/Village.tsx, src/Events.tsx, src/batches.ts, public/village.webp, tests, playwright.config.mjs 및 docs를 추가했다.
- npm run dev 후 로컬 테스트 코드 하나로 입장한다. 이동은 WASD, 달리기는 Shift, 점프는 Space, 지도는 M, 상호작용은 E, 인사는 V다. Esc로 마우스 고정을 해제한다. 터치는 왼쪽 조이스틱, 오른쪽 드래그와 점프 버튼을 쓴다.
- 다음 검사는 실제 GPU에서의 속도와 장시간 연결, 11개 지역 직접 도보 탐색, 기기별 조작, 입장 코드 분실 복구, 배포 전 백업과 복원이다. [구현 순서](IMPLEMENTATION_PLAN.md), [결정 기록](DECISION_LOG.md), [에셋 목록](ASSET_REGISTER.md)을 참고한다.
