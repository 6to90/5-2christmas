import { raceCourse, ROADS, type Pose } from './world.ts'
export const racePlace = 22
export const practiceGates = raceCourse.slice(0,-1)
export const practiceLaps = 2
export type Practice = { started:number; target:number; laps:number; finished:number }
export const freshPractice = ():Practice => ({started:0,target:0,laps:0,finished:0})
export const nearRaceTrack = (x:number,z:number) => ROADS.circuit.pts.some(([a,b])=>Math.hypot(x-a,z-b)<7)
// Local practice only. Official event scores are still calculated by the server.
export function advancePractice(state:Practice,p:Pick<Pose,'x'|'z'|'state'>,now:number):Practice {
  if(p.state!=='drive'||!nearRaceTrack(p.x,p.z))return freshPractice()
  const [x,z]=practiceGates[state.target]
  if(state.finished)return Math.hypot(p.x-practiceGates[0][0],p.z-practiceGates[0][1])>8 ? freshPractice() : state
  if(Math.hypot(p.x-x,p.z-z)>4.2)return state
  if(!state.started)return {started:now,target:1,laps:0,finished:0}
  const laps=state.laps+Number(state.target===0)
  if(laps===practiceLaps)return {...state,laps,finished:now}
  return {...state,laps,target:(state.target+1)%practiceGates.length}
}
