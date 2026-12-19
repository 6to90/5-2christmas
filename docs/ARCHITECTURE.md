# 구조

- Node 26.13.0에서 Next.js 16.5.1, React 19, React Three Fiber 9, Three.js 0.187을 사용했다. Node의 TypeScript 실행과 내장 SQLite가 필요하다. 패키지 하한은 Node 24이며 실제 검사는 26에서 진행했다.
- server.ts 한 프로세스가 127.0.0.1에서 Next HTTP, POST 및 GET /session, /live WebSocket을 처리한다. 앱 진입은 npm run dev 또는 npm start를 쓴다. next start만 실행하면 세션과 소켓이 없다. 여러 프로세스나 서버리스로 분산할 수 없다.
- app/page.tsx가 세션을 확인한다. 입장 후 src/Village.tsx가 연결, 재시도, HUD와 모달을 관리한다. WebGL 오류가 나도 이벤트 UI는 별도 트리에 남는다. 동적 import로 3D 모듈과 GLB 로딩을 입장 이후로 미룬다.
- src/world.ts에서 좌표, 고도, 충돌, 열차 궤적을 공유한다. 약 66ms 간격으로 이동 입력을 보내며 정지 중에는 주기를 늘린다. 서버는 입력이 450ms 동안 없으면 정지시키고 약 30Hz로 이동을 적분한다. 최대 시간 간격은 50ms다. 회전, 점프, 행동, 열차를 포함한 전체 좌표를 약 10Hz로 발행한다. src/Player.tsx는 프레임마다 보간하며 먼 이동은 즉시 반영한다.
- SQLite WAL 파일에는 people, memories, votes, letters가 있다. 사용자별 타임캡슐과 편지는 각 한 건, 투표는 부문별 한 건이다. 단일 INSERT의 원자성과 유일 키로 중복을 막는다. 저장 후 명단과 공개 기록, 집계와 본인의 투표 여부만 다시 보낸다. 기록은 접속 종료 후에도 남는다.
- 위치는 프로세스 메모리에 남고 사탕은 브라우저 메모리에만 남는다. 열차 탑승 중 접속이 끊기면 생성 지점에서 재개한다. 프로그램 재시작 시 모든 위치가 초기화된다.
