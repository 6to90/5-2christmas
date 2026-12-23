// One intentional, permanent generation for the class launch on 2026-12-24.
// The old SQLite file (with its journal) remains untouched on the same volume.
// This is NOT a startup wipe: every subsequent deployment reuses the same new file.
export const classLaunchGeneration = '2026-12-24-class-launch'
export const classLaunchOrigin = 'https://5-2christmas.vercel.app'

export function isClassLaunchDatabase(origin: string, dev: boolean, configuredPath: string) {
  return !dev && origin === classLaunchOrigin && !!configuredPath && configuredPath !== ':memory:'
}
export function worldDatabasePath(configuredPath: string, origin: string, dev: boolean) {
  return isClassLaunchDatabase(origin, dev, configuredPath)
    ? configuredPath + '.' + classLaunchGeneration + '.sqlite'
    : configuredPath
}
