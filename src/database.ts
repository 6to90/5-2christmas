import type { DatabaseSync } from 'node:sqlite'
import { CAPACITY } from './world.ts'

const people = (limit: number) =>
  `CREATE TABLE people(id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND ${limit}), name TEXT UNIQUE COLLATE NOCASE, invite TEXT UNIQUE, session TEXT UNIQUE, expires INTEGER)`

export function initialize(db: DatabaseSync) {
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON')
  const existing = db.prepare("SELECT sql FROM sqlite_schema WHERE name='people'").get()
  if (!existing) db.exec(people(CAPACITY))
  else if (existing.sql === people(26)) {
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE tbl_name='people' AND type!='table' AND sql IS NOT NULL").get())
      throw Error('Custom people schema needs manual review')
    db.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE')
    try {
      db.exec(`${people(CAPACITY).replace('TABLE people', 'TABLE people_new')};
        INSERT INTO people_new SELECT * FROM people;
        DROP TABLE people;
        ALTER TABLE people_new RENAME TO people;`)
      if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Invalid event reference')
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    } finally {
      db.exec('PRAGMA foreign_keys=ON')
    }
  } else if (String(existing.sql).replace('"people"', 'people') !== people(CAPACITY))
    throw Error('Unknown people schema')
  db.exec(`CREATE TABLE IF NOT EXISTS memories(id INTEGER PRIMARY KEY REFERENCES people, title TEXT, story TEXT);
    CREATE TABLE IF NOT EXISTS letters(id INTEGER PRIMARY KEY REFERENCES people, icon INTEGER, message TEXT);
    CREATE TABLE IF NOT EXISTS votes(id INTEGER REFERENCES people, category INTEGER CHECK(category BETWEEN 0 AND 7), candidate INTEGER REFERENCES people, PRIMARY KEY(id,category));
    CREATE TABLE IF NOT EXISTS festival_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS trophies(category INTEGER, id INTEGER REFERENCES people, PRIMARY KEY(category,id));
    CREATE TABLE IF NOT EXISTS wall(id INTEGER PRIMARY KEY AUTOINCREMENT, author INTEGER NOT NULL REFERENCES people, text TEXT NOT NULL, anonymous INTEGER NOT NULL, approved INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS wall_reports(id INTEGER REFERENCES wall ON DELETE CASCADE, reporter INTEGER REFERENCES people, PRIMARY KEY(id,reporter));
    CREATE TABLE IF NOT EXISTS player_reports(target INTEGER REFERENCES people, reporter INTEGER REFERENCES people, PRIMARY KEY(target,reporter));
    CREATE TABLE IF NOT EXISTS quiz(id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, choices TEXT NOT NULL, answer INTEGER NOT NULL CHECK(answer BETWEEN 0 AND 3));
    CREATE TABLE IF NOT EXISTS festival_badges(kind TEXT, id INTEGER REFERENCES people, PRIMARY KEY(kind,id));
    CREATE TABLE IF NOT EXISTS arena_results(match INTEGER, kind TEXT NOT NULL, at INTEGER NOT NULL, id INTEGER REFERENCES people, rank INTEGER NOT NULL, score INTEGER NOT NULL, winner INTEGER NOT NULL, PRIMARY KEY(match,id));
    CREATE TABLE IF NOT EXISTS solo_results(id INTEGER PRIMARY KEY AUTOINCREMENT, player INTEGER NOT NULL REFERENCES people, game TEXT NOT NULL, at INTEGER NOT NULL, score INTEGER NOT NULL, level INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS solo_best ON solo_results(game, score DESC);
    CREATE TABLE IF NOT EXISTS skate_records(id INTEGER PRIMARY KEY AUTOINCREMENT, player INTEGER NOT NULL REFERENCES people, ms INTEGER NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS race_records(id INTEGER REFERENCES people, elapsed INTEGER NOT NULL, finished INTEGER NOT NULL, PRIMARY KEY(id,finished));`)
  const votes = db.prepare("SELECT sql FROM sqlite_schema WHERE name='votes'").get()
  if (String(votes?.sql).includes('CHECK(category BETWEEN 0 AND 2)')) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(`CREATE TABLE votes_new(id INTEGER REFERENCES people, category INTEGER CHECK(category BETWEEN 0 AND 7), candidate INTEGER REFERENCES people, PRIMARY KEY(id,category));
        INSERT INTO votes_new SELECT id,category,candidate FROM votes;
        DROP TABLE votes;
        ALTER TABLE votes_new RENAME TO votes;
        COMMIT;`)
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
}
