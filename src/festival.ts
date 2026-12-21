import { festival, raceCourse } from './world.ts'

export const games = {
  snow: '눈싸움 개인전',
  teams: '눈싸움 팀전',
  race: '크리스마스 레이싱',
  treasure: '보물찾기',
  quiz: '퀴즈 쇼',
  dance: '댄스 파티',
}

export type GameKind = keyof typeof games
export type Phase = 'lobby' | 'countdown' | 'running' | 'finished' | 'cancelled'
export const program = {
  explore: '자유 입장 및 도시 탐험', opening: '개막식', ...games, vote: '자유시간 및 최종 투표',
  close: '투표 마감', awards: 'GRAND AWARDS', unlock: '오너먼트 및 편지 공개',
  photo: '단체 사진 및 폐막식', break: '휴식',
}
export type Step = { kind: keyof typeof program; title: string; seconds: number }
export const itinerary: Step[] = (['explore', 'opening', 'snow', 'race', 'treasure', 'quiz', 'vote', 'close',
  'awards', 'unlock', 'dance', 'photo'] as const).map((kind, i) => ({
  kind, title: program[kind], seconds: [15, 5, 15, 15, 15, 15, 10, 5, 25, 15, 5, 5][i] * 60,
}))
export type Director = {
  phase: 'draft' | 'ready' | 'scheduled' | 'running' | 'paused' | 'completed' | 'cancelled'
  steps: Step[]
  revision: number
  starts: number
  started: number
  ends: number
  pausedAt: number
  index: number
  automatic: boolean
  rehearsal: boolean
  announcement: string
}
export type Category = { name: string; candidates: number[] }
export const arena = { x: festival.x + 8, z: festival.z + 12, r: 11 }
export const wallSpot = { x: festival.x - 14, z: festival.z - 3 }
export const danceFloor = { x: festival.x - 11, z: festival.z + 10, r: 5 }
export const treasures = [
  { x: 100, z: 77, hint: '페스티벌 입구의 동쪽' },
  { x: 117, z: 68, hint: '학교 쪽으로 가는 길목' },
  { x: 134, z: 86, hint: '순환로 동쪽 가장자리' },
  { x: 102, z: 109, hint: '무대와 댄스 플로어 사이' },
  { x: 129, z: 103, hint: '눈싸움장 남동쪽' },
]
export const raceLaps = 2
export const raceGates = raceCourse.slice(0, -1)
export const raceStartRadius = 13

export type Score = {
  id: number
  score: number
  team: number
  health: number
  lap: number
  checkpoint: number
  finish: number
  found: number[]
}
export type Ceremony = {
  phase: 'idle' | 'opening' | 'intro' | 'nominees' | 'countdown' | 'winner' | 'finale' | 'ended'
  category: number
  ends: number
  pausedAt: number
  effect: number
  lighting: boolean
  manual: boolean
  changedAt: number
  presentation: 'reveal' | 'entrance' | 'trophy'
  presented: number[]
  nominees: number[]
  winners: number[]
}
export type Question = { id: number; text: string; choices: string[] }
export type AdminQuestion = Question & { answer: number }
export type WallEntry = { id: number; author: string; text: string; pending?: boolean }
export type ChatChannel = 'all' | 'near' | 'team' | 'staff' | 'notice'
export const chatRange = 25
export type FestivalView = {
  now: number
  admin: boolean
  voting: 'closed' | 'open' | 'ended'
  ceremony: Ceremony
  director: Director & { notice: string; place: number }
  categories: Category[]
  unlocked: boolean
  unlockAt: number
  trophies: { id: number; category: number }[]
  badges: GameKind[]
  raceBest: number | null
  event: {
    kind: GameKind
    phase: Phase
    ends: number
    pausedAt: number
    previous?: { text: string; correct: string }
    scores: Score[]
    winners: number[]
    dispute?: string
    question?: Question
    answered?: boolean
    teamScore?: [number, number]
  } | null
  wall: WallEntry[]
  arcade: { id: number; wins: number }[]
  chat: { id: number; text: string; ch: ChatChannel; at: number }[]
  moderation?: { wall: (WallEntry & { reports: number })[]; letters: { id: number; author: number; text: string }[];
    reports: { target: number; count: number }[]; questions: AdminQuestion[]; errors: number }
}
export type FestivalEffect = { kind: 'throw'; x: number; y: number; z: number; toX: number; toY: number; toZ: number }
