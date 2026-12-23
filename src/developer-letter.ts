// A read-only public letter from the map's developer. It contains no player records.
export const developerBoard = {
  x: 7, z: 19, yaw: -Math.PI / 2,
  width: 4.8, height: 2.4, depth: .32, range: 4.4,
} as const
export const developerLetterAction = '개발자의 편지 읽기'
export const developerLetterPanel = '개발자의 편지'
export const nearDeveloperBoard = (x: number, z: number) =>
  Math.hypot(x - developerBoard.x, z - developerBoard.z) <= developerBoard.range

export const developerLetter = {
  title: '은하수반, 올해도 레전드!',
  author: '김예성',
  paragraphs: [
    '안녕하세요! 은하수반 크리스마스 멀티버스를 준비한 개발자 김예성입니다.',
    '벌써 2026년의 마지막이라니, 진짜 시간이 너무 빠른 것 같아요. 양재천 학습부터 100일·200일 파티, 운동회, 소체육대회 그리고 해피쌤 데이까지! 함께 웃고 뛰어다녔던 순간들이 나중에도 우리 각자에게 소중한 추억으로 남았으면 좋겠습니다.',
    '그래서 올해 마지막 이벤트는 조금 특별하게 해 보고 싶었어요. 우리가 직접 뉴욕의 크리스마스 거리로 들어가서 기차도 타고, 친구들이 만든 게임도 하고, 추억을 나누고, 다 함께 축하할 수 있는 공간을 만들고 싶었습니다.',
    '개발하는 동안 연결이 끊기고 이상한 오류도 나고, 생각보다 쉽지 않은 순간도 있었지만 친구들이 즐겁게 플레이하는 모습을 상상하면서 여기까지 왔습니다. 함께 만들어 준 우경이와 게임을 만든 친구들, 그리고 이 축제를 즐겨 주는 은하수반 모두 정말 고마워요!',
    '오늘만큼은 마음껏 돌아다니고, 친구들과 사진도 찍고, 시상식에서는 서로에게 큰 박수를 보내 주세요. 이 웹도 언젠가 “우리 5학년 때 이런 것도 했었지!” 하고 웃을 수 있는 추억이 되면 좋겠습니다.',
    '우리 모두 2026년 한 해 정말 고생 많았어요. 2027년에는 6학년으로 더 멋지게, 더 재미있게, 우리만의 레전드를 만들어 봅시다. 은하수반 화이팅!',
  ],
  closing: 'MERRY CHRISTMAS, GALAXY CLASS!',
} as const
