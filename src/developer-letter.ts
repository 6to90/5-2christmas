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
  title: '은하수반에게',
  author: '최우경, 박현준, 김예성',
  paragraphs: [
    '안녕하세요. 이 웹을 함께 만든 최우경, 박현준, 김예성입니다.',
    '벌써 2026년이 끝나 가네요. 양재천 학습부터 100일·200일 파티, 운동회, 소체육대회와 해피쌤 데이까지, 돌이켜 보면 은하수반에서 함께한 기억이 정말 많습니다.',
    '그 추억들을 오래 간직하고 싶어서 이번 연말 이벤트를 준비했습니다. 친구들과 함께 게임도 하고, 사진도 찍고, 서로에게 전하고 싶었던 마음도 남기면서 즐겁게 한 해를 마무리했으면 좋겠습니다.',
    '시간이 지나 우리 각자 다른 곳에 있더라도, 문득 5학년 은하수반을 떠올렸을 때 웃음이 났으면 좋겠어요. 함께해 준 친구들과 박진영 선생님께 진심으로 감사합니다.',
    '모두 한 해 동안 정말 수고 많았고, 내년 6학년도 즐겁게 보내요. 메리 크리스마스!',
  ],
  closing: '함께한 2026년, 고마웠습니다.',
  afterword: '자브레자브레 쇽박',
} as const
