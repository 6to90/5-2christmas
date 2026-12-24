# 행사 운영 체크리스트

판정은 NOT READY다. 배포 및 비용 지출은 승인 전까지 보류한다.

## 로컬 확인

Node 26.13.0 환경에서 저장소 루트에서 실행한다. 개발 서버는 http://localhost:3000 에서 연다. 처음 시작하면 .private/dev-invites.txt에 테스트용 일회용 코드 40개가 생성된다. 같은 브라우저에서 새로고침하면 세션이 유지된다. 다른 참가자를 확인하려면 별도 브라우저 프로필을 쓴다. 개발 파일은 행사에 재사용하지 않는다.

```sh
npm ci
npm run typecheck
npm run build
npm test
npm run test:e2e
npm audit
npm run dev
```

Playwright에 맞는 Chromium이 필요하다. 설치된 실행 파일을 사용할 때는 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH로 지정한다. 테스트 포트 3187–3194가 비어 있어야 한다.

## 승인 전 준비

- [ ] 기존 모델 라이선스, 공개 기록과 투표 방식, 보관 및 폐기 방침을 확인한다.
- [ ] HTTPS 도메인과 WebSocket Upgrade를 지원하는 단일 장기 실행 서버, 영속 디스크와 백업 장소를 정한다.
- [ ] 비밀 저장소에서 GAME_ORIGIN에 경로와 끝 슬래시 없는 HTTPS 원점을 지정한다. 입장은 별도 종료 시각 제한 없이 계속 가능하다. GAME_DB는 정적 파일 경로 밖의 쓰기 가능한 영속 파일 절대 경로로 정한다.
- [ ] GAME_CODES에는 참가자별로 독립 생성한 32바이트 난수의 base64url 문자열을 쉼표로 구분해 최대 40개 넣는다. 총관리자를 포함해 운영자는 최대 5명이며, 학생 26명과 운영자 5명이 입장하려면 31개가 필요하다. GAME_ADMIN_CODE에 총관리자에게 배정한 코드를 지정하고, 총관리자가 운영 패널에서 다른 참가자를 운영자로 승격한다. NEXT_PUBLIC_ 접두사는 금지한다. 초대와 쿠키는 로그에 남기지 않는다. 분실 재발급 절차를 실제 행사 전에 정한다.
- [ ] 빌드 후 npm start를 사용한다. PORT 기본값은 3000이다. 같은 호스트의 프록시에서 127.0.0.1로 요청을 넘기고 /live 연결, /session 쿠키 및 캐시 제외를 검사한다.
- [ ] 별도의 리허설 DB와 코드로 행사장 Wi-Fi, PC와 iOS 및 Android 26대에서 이동, 제출, 재접속, 세션 만료와 재시작을 점검한다.
- [ ] SQLite 온라인 백업 또는 서버를 정지한 일관된 스냅샷을 사용한다. WAL 사용 중 주 파일만 복사하지 않는다. 별도 위치로 복원한 후 integrity_check와 각 테이블 수를 대조한다.
- [ ] 프로세스 재시작, RSS, CPU, 디스크 여유, 5xx, 접속 수와 소켓 종료 빈도를 감시한다. /session 익명 GET은 200과 null을 반환한다. DB 정상 여부는 별도로 확인한다.
- [ ] 장애 시 입장을 중단하고 최신 DB와 WAL을 보존한다. 호환되는 직전 빌드를 별도 경로에서 검사한다. 이전 백업 복원은 신규 기록 손실 가능성을 확인하고 승인 후에만 수행한다.
- [ ] 운영 승인과 예산을 확인한다. 운영 서비스는 생성하지 않았으며 비용은 미산정이다.

## Vercel 주소에서 게임 서버 연결

Vercel 운영 환경의 `GAME_SERVER_ORIGIN`을 장기 실행 Node 서버의 HTTPS 원점으로 설정하고 다시 배포한다. `/session`은 Vercel이 서버로 프록시하고, 브라우저는 일회용 티켓을 받아 `GAME_SERVER_ORIGIN`의 `/live`에 WebSocket으로 직접 연결한다. 백엔드의 `GAME_ORIGIN`은 참가자가 여는 Vercel 운영 주소로 지정한다.

Node 서버에서 `npm run build` 후 `npm start`를 실행한다. 포트에 직접 연결하는 호스팅 서비스에서만 `GAME_HOST=0.0.0.0`으로 지정한다. `GAME_DB`에는 서비스의 영속 디스크 경로를 사용하고 초대 코드는 백엔드의 비밀 저장소에 넣는다.

Railway를 사용하는 경우 저장소의 `main`을 단일 서비스에 연결한다. 볼륨을 `/data`에 마운트하고 `GAME_DB=/data/christmas.sqlite`, `GAME_HOST=0.0.0.0`으로 지정한다. Railway가 제공하는 `PORT`를 사용한다. 빌드 명령은 `npm run build`, 시작 명령은 `npm start`, 헬스체크는 `/session`을 사용한다. Railway에서 발급한 HTTPS 주소를 Vercel의 `GAME_SERVER_ORIGIN`에 넣는다. [Railway 볼륨](https://docs.railway.com/volumes/reference) · [Railway 헬스체크](https://docs.railway.com/deployments/healthchecks)

Vercel 운영 주소의 `GET /session`이 접속 전에는 `200`과 `null`을 반환하는지 확인한다. 별도 테스트 초대로 로그인해 보안 쿠키 발급, 익명 WebSocket 거절, 인증된 `/live` 접속, 두 브라우저 사이의 이동 반영을 확인한다.


### 2026-12-24 반 공개 초기화
운영 원점 `https://5-2christmas.vercel.app`에서는 기존 `GAME_DB` 경로에
`.2026-12-24-class-launch.sqlite`를 붙인 영속 파일을 사용한다. 기존 테스트 DB와
저널을 수정하지 않으며, 새 파일에는 이전 계정이나 기록을 복사하지 않는다.
재배포·재시작 시 동일한 새 파일을 계속 사용하므로 실제 행사 기록을 다시 초기화하지 않는다.
관리 스크립트는 활성 파일의 정확한 경로를 `--db`로 지정한다.
외부 Firebase 데이터는 이 초기화 범위에 포함하지 않는다.
