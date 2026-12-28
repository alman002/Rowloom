import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { clean } from '../src/clean.js'
import { profile } from '../src/profile.js'
import { parseCSV, serializeCSV } from '../src/csv.js'

const sample = fileURLToPath(new URL('../fixtures/bike_trips.csv', import.meta.url))
test('single-column exports stay single-column with auto detection', () => {
  for (const char of [';', ',', '\t', '|']) {
    const rows = [['a' + char + 'b']]
    assert.deepEqual(parseCSV(serializeCSV(['note'], rows)).rows, rows)
  }
})
test('transformations precede deduplication and never mutate original cells', () => {
  const rows = [
    ['1', 'A'],
    ['', ' B '],
    ['2', 'B'],
    ['3', 'C'],
    ['4', 'D'],
    ['2', ''],
    ['2', 'B'],
  ]
  const before = structuredClone(rows)
  const result = clean(rows, profile(['n', 'key'], rows), {
    median: true,
    missing: true,
    duplicate: true,
    trim: true,
  })
  assert.deepEqual(result.rows, [
    ['1', 'A'],
    ['2', 'B'],
    ['3', 'C'],
    ['4', 'D'],
  ])
  assert.equal(result.removed, 3)
  assert.equal(result.edited, 1)
  assert.deepEqual(rows, before)
})
test('demo counts are reproducible and cleanup does not discard outliers alone', () => {
  const { rows, headers } = parseCSV(readFileSync(sample, 'utf8'))
  const report = profile(headers, rows)
  assert.deepEqual(report.summary, {
    rows: 420,
    columns: 8,
    missing: 24,
    invalid: 7,
    outliers: 26,
    duplicates: 12,
    flagged: 64,
  })
  const next = clean(rows, report, { trim: true, duplicate: true })
  assert.equal(next.rows.length, 408)
  assert.equal(profile(headers, next.rows).summary.duplicates, 0)
  const edited = clean(rows, report, { invalid: true })
  assert.equal(edited.removed, 7)
  assert.ok(edited.rows.some((r) => Number(r[5]) > 300))
})
test('CLI strict mode reports counts only and distinguishes malformed inputs', () => {
  const cli = fileURLToPath(new URL('../cli.js', import.meta.url))
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
  const result = run(sample, '--json', '--strict')
  assert.equal(result.status, 1)
  assert.equal(JSON.parse(result.stdout).flagged, 64)
  assert.doesNotMatch(result.stdout, /distance_km|bike_trips|Commute/)
  assert.equal(run(sample).status, 0)
  const bad = run('private-not-found.csv')
  assert.equal(bad.status, 2)
  assert.doesNotMatch(bad.stderr, /private-not-found/)
})
