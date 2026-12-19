# 검증 기록 · 2026-12-19

## 자동 검사

| 판정 | 항목 | 증거 |
|---|---|---|
| VERIFIED | 기존 프로젝트와 맵 보호 | 시작 시 main과 origin/main이 0bb8213으로 같고 작업 트리가 깨끗했다. 별도 브랜치에서 진행했다. public/models 차이 없음. 지정 백업에 쓰지 않았다. |
| TESTED | 정적 검사와 빌드 | npm run typecheck, npm run build, git diff --check 통과. 임시 도구 경로에서 ESLint 9.39.5와 eslint-config-next 16.5.1 core-web-vitals로 app, src, server.ts, tests를 검사했다. |
| TESTED | 의존성 | npm audit 및 npm audit --omit=dev 결과 보고된 취약점 0건. 독립 보안 감사 범위는 제외했다. |
| TESTED | 월드 | tests/assets.test.mjs에서 22개 GLB의 원본과 배치 범위, 삼각형 구성 요소 수를 비교했다. tests/live.test.mjs에서 26개 생성점과 11개 도착점의 충돌 보정, 트리와 홀 벽, 출입구, 조이스틱 방향, 대각선 크기를 확인했다. |
| TESTED | 입장 및 권한 | 잘못된 코드, 재사용, 중복 이름, 초과 길이, 다른 Origin, 미인증 소켓, 위조 작성자, 잘못된 투표 후보, 잘못된 이동 입력을 거부했다. 세션 만료, 과대 메시지, HTTP와 WebSocket 빈도 제한 및 중복 창 교체를 검사했다. |
| TESTED | 실시간 동작 | 2, 5, 10, 26개 가상 연결을 단계적으로 유지했다. 이동, 점프, 손 흔들기, 위치 비교, 동시 타임캡슐과 편지 및 투표, 중복 요청, 퇴장, 재접속, 11개 목적지 이동을 검사했다. 자유 채팅 기능은 없다. |
| TESTED | 지속성 및 열차 | 임시 SQLite에 편지를 쓴 후 서버를 종료하고 같은 DB로 재시작해 세션과 편지를 확인했다. 가상 탑승자가 반대편 선로를 지나 플랫폼에서 하차했다. |
| TESTED | 브라우저 | tests/game.spec.mjs로 Chromium 두 컨텍스트에서 입장과 인원 표시, PC 걷기 및 터치 점프 상태 수신, 타임캡슐 저장 및 다른 창 조회, 3개 부문 투표, 별 오너먼트 편지 전시 및 다른 창 열람, 결과, 엔딩, 새로고침, 작업실 및 호수 이동, PNG 다운로드를 검사했다. 콘솔 오류와 HTTP 400 이상 응답이 감지되지 않은 실행을 확인했다. |
| TESTED | PC 및 모바일 UI | 높이 820, 폭 360, 390, 430, 768, 1024, 1280, 1440, 1920에서 입장 폼 가로 범위, HUD 명찰과 메뉴 사이 공간 및 활동 버튼의 가로 범위를 검사했다. 실제 휴대폰, 가상 키보드, 모든 대화상자 조합은 미검증이다. |
| TESTED | 카메라, 그래픽, 소리 | 카메라 거리 슬라이더 조작, 절전과 효과음 토글의 문구, 호수 사진 저장을 확인했다. 모든 각도의 관통 방지 및 실제 재생 음질은 UNKNOWN이다. |
| IMPLEMENTED | 오류 대응 | 재연결 대기, 중복 창 종료 표시, 그래픽 오류 경계와 재시도, 입력 오류 안내. 강제 메모리 부족과 DB 장애, 장시간 네트워크 단절은 UNKNOWN이다. |
| BLOCKED | 출시 준비 | RELEASE_CHECKLIST에 운영 승인과 실기기 리허설이 남아 있다. |

## 재현

프로덕션 빌드 후 npm test와 npm run test:e2e를 각각 실행한다. Node 테스트 5개와 Playwright 시나리오 1개다. 브라우저 검사는 이 환경에 설치된 chromium_headless_shell-1255를 사용했다.

```sh
npm run build
npm test
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell" npm run test:e2e
```

테스트 결과 폴더 test-results 아래에 입장 화면 8장, world-0.png, world-1.png, letter.png, workshop.png, lake.png가 생성된다. lake.png는 게임 내 다운로드 결과다. 테스트 재실행 시 이전 결과 폴더는 갱신된다.

## 회귀 수정

- 첫 캡처 실행은 두 번째 창의 스크린샷에서 실패했다. 해상도별 캡처를 3D 실행 전으로 분리했다.
- 소프트웨어 렌더러에서 두 화면을 계속 렌더링하던 테스트가 180초에 시간 초과됐다. 이벤트 창을 연 동안 3D 루프를 정지했다.
- 새로고침 시 removeChild 예외가 발생했다. 닉네임 DOM 오버레이를 장면의 스프라이트로 변경한 후 재검사했다.
- 첫 모델 병합 시 정규화된 정수 좌표가 범위를 넘어 중앙 트리가 축소됐다. 위치 채널을 Float32로 변환한 뒤 모든 모델의 범위 검사를 통과했다.

## 최종 화면 증거

[PC 광장](screenshots/world-0.png) · [모바일 광장](screenshots/world-1.png) · [편지 열람](screenshots/letter.png) · [작업실](screenshots/workshop.png) · [호수 사진](screenshots/lake.png)

마지막 브라우저 시나리오는 약 1.5분에 통과했다. 촬영 모드에서 내려받은 PNG를 열어 확인했다. 이미지에는 테스트용 이름만 표시된다. 배경 페이지 요청 전체의 성공을 보증하지는 않는다.

빌드와 Node 검사를 동시에 시작한 시도에서는 .next/BUILD_ID가 없는 동안 테스트 서버 3개가 기동에 실패했다. 프로덕션 빌드가 끝난 뒤 npm test를 실행해야 한다.

빌드 완료 후 재실행 결과는 97.48초, 5개 통과, 실패 및 건너뜀 0개였다. 마지막 로컬 개발 서버에서도 익명 세션 조회와 입장 화면을 확인했다.
