import { DatabaseSync, backup } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, copyFileSync, appendFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function digest(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function totals(db) {
  return db.prepare('SELECT count(*) AS entries, sum(paise) AS balance, max(minute) AS latest FROM ledger').get();
}

export async function drill(mode = 'normal') {
  if (!['normal', 'corrupt', 'stale', 'unbalanced'].includes(mode)) {
    throw Error('Choose normal, corrupt, stale or unbalanced');
  }
  const dir = mkdtempSync(resolve('run-'));
  const snapshot = join(dir, 'backup.db');
  const restored = join(dir, 'recovered.db');
  const live = new DatabaseSync(join(dir, 'primary.db'));
  const incidentMinute = 60;
  const checkpoint = mode === 'stale' ? 30 : 55;
  let expected;
  try {
    live.exec('CREATE TABLE ledger(id INTEGER PRIMARY KEY, minute INTEGER, paise INTEGER)');
    const add = live.prepare('INSERT INTO ledger(minute,paise) VALUES (?,?)');
    for (let minute = 1; minute <= incidentMinute; minute++) {
      live.exec('BEGIN');
      add.run(minute, 12500 * minute);
      if (mode !== 'unbalanced' || minute !== checkpoint) add.run(minute, -12500 * minute);
      live.exec('COMMIT');
      if (minute === checkpoint) {
        expected = totals(live);
        await backup(live, snapshot);
      }
    }
  } finally {
    live.close();
  }

  const sha256 = digest(snapshot);
  if (mode === 'corrupt') appendFileSync(snapshot, 'bad copy');
  const start = performance.now();
  copyFileSync(snapshot, restored);
  const failures = [];
  let actual = null;
  if (digest(restored) !== sha256) {
    failures.push('checksum mismatch');
  } else {
    const db = new DatabaseSync(restored, {readOnly: true});
    try {
      if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') failures.push('SQLite integrity');
      actual = totals(db);
      if (actual.entries !== expected.entries || actual.latest !== expected.latest) failures.push('checkpoint mismatch');
      if (actual.balance !== 0) failures.push('ledger imbalance');
    } finally {
      db.close();
    }
  }
  const restoreMs = Math.ceil(performance.now() - start);
  const lostMinutes = actual ? incidentMinute - actual.latest : null;
  if (lostMinutes > 10) failures.push('RPO exceeded');
  if (restoreMs > 5000) failures.push('RTO exceeded');
  return {dir, mode, sha256, expected, actual, lostMinutes, restoreMs, failures};
}

if (pathToFileURL(process.argv[1]).href === import.meta.url) {
  const report = await drill(process.argv[2]);
  console.log(JSON.stringify(report, null, 2));
  if (report.failures.length) process.exitCode = 1;
}
