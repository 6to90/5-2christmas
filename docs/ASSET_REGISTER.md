# 에셋 기록

| 구분 | 출처와 처리 | 상태 |
|---|---|---|
| public/models/*.glb 22개 | 기존 저장소. 중앙 트리, 장식, 주택, 마켓, 기차 등이다. 목록은 src/Instanced.tsx의 MODELS다. 원본 변경 없음 | VERIFIED 파일 존재, UNKNOWN 라이선스 증빙 |
| public/village.webp | 이번 작업에서 이미지 생성 도구로 만든 입장 배경을 WebP로 인코딩했다. 1672×941, 438434바이트 | VERIFIED 게임 플레이 캡처와 별개 |
| 캐릭터, 역사, 홀, 실내, 표지판 | 기존 도형 및 CanvasTexture 기반에 작업실, 아카이브, 편지의 집과 전시를 추가했다 | IMPLEMENTED 리깅된 캐릭터나 모션 캡처 없음 |
| 오로라, 눈, 디지털 트리 | 셰이더와 SVG로 구현했다 | IMPLEMENTED |
| 효과음 | Web Audio 발진기와 게인으로 합성한다. 설정에서 켜고 끈다 | IMPLEMENTED 외부 음원 없음 |

배포 전 기존 모델의 사용 및 배포 권리를 원 제작 자료와 대조해야 한다. GLB 생성기 메타데이터만으로 권리를 판단하지 않았다.
