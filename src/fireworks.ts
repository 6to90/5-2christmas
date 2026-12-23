export const fireworksInterval=60_000
export const fireworksDuration=7_500
export const fireworksMessages=[
  '메리 크리스마스!', '은하수반, 함께해서 고마워!', '2026년의 소중한 추억', '6학년도 화이팅!', 'HAPPY NEW YEAR 2027',
] as const
export const fireworksColors=['#ff6e90','#ffd66e','#86e4f5','#b5a3ff','#9ef2ab'] as const
export const fireworksCue=(now:number)=>{
  const minute=Math.floor(now/fireworksInterval)
  const elapsed=now-minute*fireworksInterval
  return {minute,elapsed,active:elapsed>=0 && elapsed<fireworksDuration,message:fireworksMessages[((minute%fireworksMessages.length)+fireworksMessages.length)%fireworksMessages.length]}
}
