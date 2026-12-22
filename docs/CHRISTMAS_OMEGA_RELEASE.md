# Christmas Omega · 2026-12-21 KST

18:46 시작. main 8fc8d1cefbbbe93110156fbdd79d31b914c06ccf, origin 6to90/5-2christmas, 추적 및 미추적 변경 없음. 목표 23:59. Node 26.13.0, npm ci 성공. Vercel 운영 별칭 https://5-2christmas.vercel.app 및 익명 /session 200 null. Railway 인증과 볼륨, 백업, 플랜은 BLOCKED. GAME_DB는 운영 필수, 개발 기본 .private/dev.sqlite. 운영 데이터는 테스트에 사용하지 않는다.

## Phase 0 · 시작 감사
- A–D, F–J, M–O, Q, U–V PARTIAL. 기존 뉴욕 월드, 캐릭터, 서버 이동, 3종 차량, 5개 경기와 팀전, 메시지 월, 고정 부문 투표, 시상식, 관리자 화면, SQLite, 부하 테스트가 있다. 행사와 경기 진행은 메모리 기반이었다.
- E, K, L PARTIAL. 자동 좌석과 편지 장식만 구현. 개인 편지 및 공개 전 본문 보호 MISSING.
- P, R, S MISSING 또는 PARTIAL. 통합 일정, 별도 관전, 제재 이력 없음. 기존 신고와 승인 흐름 유지.
- T BROKEN. 닉네임 기반 권한 경로 제거 필요. W UNVERIFIED. 이전 인수인계와 달리 닉네임 입장, 일회용 WSS 티켓 사용 중.
- 현재 작업은 열차, 공개 권한, 관리자, 행사 복구 통합. 다음 검증은 npm run typecheck, npm run build, npm test, npm run test:e2e.

## 19:30 검증 기록
- 수정: src/operations.ts 감사 로그 INSERT 인자 순서 오류(command/target 뒤바뀜) 수정. tests/express.spec.mjs 첫 이동 전 첫 포즈 프레임 대기 추가(연결 경합).
- 통과: npm run typecheck, npm test 26/26, npm run build, npm run test:e2e(avenue, city, game 통과, express 반복 2회 통과). Playwright chromium 로컬 설치.
- UNVERIFIED: 운영 배포(Vercel/Railway), 26인 실기기, 모바일 시각 QA, 성능 수치, 관리자 3D 관전 시각 확인, 리허설 전체. 아직 커밋/푸시 안 함.
- 다음: 변경 검토 후 커밋, 사용자 승인 하에 push 및 운영 확인.

## 최종 QA 매트릭스 (로컬, 2026-12-21, 커밋·푸시·배포 없음)
실행: `npm run typecheck`, `npm run build`, `npm test`, `npm run test:e2e` (최신 코드 기준 재실행)
- PASS typecheck · PASS build · PASS npm test 26/26 · PASS e2e 4/4 (avenue 26 Chromium, city, express, game)
- PASS(자동화 테스트로 확인): 26/40 접속 동기화, 열차 32좌석·26명 착석·중복 좌석 차단·연결 종료 해제·승하차, 차량 점유, 레이싱 체크포인트, 눈싸움 팀전/보물/퀴즈 서버 판정, 투표 마이그레이션·중복 방지, 편지 개인 격리·공개 잠금·신고 권한, 시상식·트로피 중복 방지, SQLite 재시작 복구, 잘못된 페이로드·속도 제한·일회용 WSS 티켓, 5번가/타임스스퀘어/역 이동, 좌석 착석 E키 전환
- NOT TESTED: 1인칭/3인칭 시점 실제 화면, 모바일 해상도·터치, 관리자 3D 자유카메라·킥·밴의 브라우저 검증, FPS/프레임타임/로딩/메모리/장시간 누수 측정, 서버 CPU 측정, 시각 QA 스크린샷 검토
- NOT TESTED: 운영 보안 점검(비밀키 노출 grep 등), 실제 학생 26명 기기
- BLOCKED: Railway 인증, 운영 배포 검증
- MISSING(신규 요청, 승인된 단계별 진행 예정): 보이스 채팅, 근거리/팀 채팅 채널, FPS 눈싸움, Frost Rush, Gift Heist, 맵 대확장. 기존 5종 미니게임은 유지하고 신규 3종을 추가하기로 결정됨.

## 브라우저 QA (2차)
- PASS 6개 해상도 렌더링·가로 오버플로우 없음(360/390/430/768/1280/1920), 모바일 조이스틱·점프 버튼 표시. 수치는 docs/CHRISTMAS_OMEGA_PERFORMANCE.md.
- FAIL→수정: 일반 플레이어 1인칭 시점 없음(V키는 손인사). V=1인칭 토글, 손인사는 B로 이동(src/input.ts, Player.tsx, Village.tsx, Game.tsx). 데스크톱 1280에서 화면 확인 PASS. 차량·모바일 버튼·착석 3인칭은 NOT TESTED/MISSING.
- NOT TESTED: 관리자 자유카메라·킥·밴 브라우저 확인, 기존 미니게임 5종 브라우저 플레이, 터치 실제 조작.

## 3차 (신규 기능, 로컬 검증)
수치·명령은 docs/CHRISTMAS_OMEGA_TEST_RESULTS.md, docs/CHRISTMAS_OMEGA_IMPLEMENTATION.md, docs/CHRISTMAS_OMEGA_PERFORMANCE.md.
- PASS 텍스트 채팅(전체/근처/팀/관리자/공지, 신고, 차단, 스팸) — 서버 필터 단위 테스트. 브라우저 UI 클릭 흐름 NOT TESTED
- PASS 보이스(2브라우저 실 WebRTC 오디오 바이트 확인). NOT TESTED: 8인 동시 발언, 음질, 모바일, RTT/jitter/손실. BLOCKED: TURN(외부 서비스)
- PASS 신규 미니게임 3종 서버 시뮬 8 테스트 + 8클라이언트 실 WebSocket 3 테스트 + 2브라우저 UI 3 테스트. NOT TESTED: 실제 FPS 조작감·재미, 모바일 터치 조작, 사운드(MISSING: 신규 효과음), 관전 UX
- MISSING: 맵 대확장(센트럴 파크, 크리스마스 카페, 윈터 아케이드 3D 포털, 전용 경기장 외 신규 지역), 신규 경기 환경음, 시상식에 신규 게임 우승 연동, 토너먼트/26인 순환 자동 편성(대기열만), 차량·착석 3인칭 카메라, 카메라 설정 메뉴
- FAIL 알려진 문제: 아레나 배경에 외곽 도시 건물이 가까이 보임

## 4차 요약 (로컬 검증 완료, 커밋·푸시·배포 없음)
- DONE(로컬 테스트 통과): 텍스트 채팅 채널, WebRTC 보이스(8인), 아레나 3종, 솔로 게임 10종(서버 재계산 검증), 통합 리더보드(18종 순위 포인트 평균), 월드 확장(센트럴 파크, 카페, 아케이드 18 포털), 의자 착석, 1/3인칭·설정, Bryant Park 스케이트장(서버 물리, 울타리, Skate Dash 기록·랭킹), 모바일/태블릿 조이스틱, 아레나 관전자·토너먼트(로직).
- PARTIAL: 토너먼트/관전자 브라우저 UI 미검증, 효과음·스케이트 소리·자국 청취/육안 미검증, 기차 좌석 3인칭·차량 1인칭 브라우저 미검증.
- BLOCKED: Firebase(프로젝트 없음: addFirebase 403, 약관 동의 필요), Railway(CLI 미설치), TURN(무료 계정 필요), 보안 규칙 에뮬레이터(Java 없음).
- NOT TESTED: 실기기(iOS/Android/iPad), 실제 GPU FPS, 다른 네트워크 음성, 장시간 메모리, 운영 환경.
- OPEN: "MNP"는 저장소·문서 어디에도 정의가 없어 구현하지 않음(사용자 확인 필요).
- 알려진 이슈: 아레나 배경에 외곽 도시 건물이 보임; Bryant rink 남쪽에 건물이 있어 남쪽 벽은 막혀 있고 입구는 서쪽·북쪽; 솔로 게임 서버 검증은 로그 일관성 검증이며 시드를 읽는 풀이기 사용은 막지 못함.
