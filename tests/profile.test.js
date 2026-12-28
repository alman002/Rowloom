import assert from 'node:assert/strict'
import { test } from 'node:test'
import { correlation, parseNumber, profile } from '../src/profile.js'

test('parses finite decimal numbers while preserving padded IDs', () => {
  for (const [value, expected] of [
    ['-.5', -0.5],
    [' +2. ', 2],
    ['1e+4', 10000],
    ['0.03', 0.03],
  ]) {
    assert.equal(parseNumber(value), expected)
  }
  for (const value of ['', '   ', '001', '-01.9', '00e1', 'Infinity', '1e999', '0x4', '3,6', '12mg']) {
    assert.equal(parseNumber(value), null, value)
  }
})

test('infers types and attributes missing cells, invalid values and outliers to original rows', () => {
  const rows = [
    ['1', '2024-02-29', 'x'],
    ['2', '2000-02-29', 'x'],
    ['3', '1900-02-28', 'x'],
    ['4', '2025-03-01', 'x'],
    ['100', '2025-06-01', 'x'],
    ['5', '2025-12-31', 'x'],
    ['bad', '1900-02-29', ' x '],
    [' ', ' ', ''],
    ['1', '2024-02-29', 'x'],
  ]
  const { columns, issues, summary } = profile(['value', 'date', 'label'], rows)
  assert.deepEqual(
    columns.map((col) => col.type),
    ['number', 'date', 'text'],
  )
  assert.deepEqual(issues[4], { missing: [], invalid: [], outliers: [0], duplicateOf: null })
  assert.deepEqual(issues[6].invalid, [0, 1])
  assert.deepEqual(issues[7].missing, [0, 1, 2])
  assert.equal(issues[8].duplicateOf, 0)
  assert.deepEqual(summary, {
    rows: 9,
    columns: 3,
    missing: 3,
    invalid: 2,
    outliers: 1,
    duplicates: 1,
    flagged: 4,
  })
  assert.deepEqual(columns[2].top, [
    ['x', 7],
    [' x ', 1],
  ])
  assert.equal(columns[2].unique, 2)
  assert.equal(columns[1].q1, null)
  assert.equal(columns[0].q1, 1.5)
  assert.equal(columns[0].median, 3)
  assert.equal(columns[0].q3, 4.5)
  assert.equal(columns[0].max, 100)
})

test('uses an inclusive 85% threshold over nonempty cells and keeps top ties in input order', () => {
  const values = Array.from({ length: 17 }, (_, i) => String(i))
  const result = profile(
    ['id'],
    [...values, 'bad', 'bad', 'bad', ''].map((value) => [value]),
  )
  assert.equal(result.columns[0].type, 'number')
  assert.deepEqual(result.columns[0].top, [['bad', 3], ...values.slice(0, 5).map((value) => [value, 1])])
  assert.equal(
    profile(
      ['id'],
      [...values, 'x', 'y', 'z', 'w'].map((value) => [value]),
    ).columns[0].type,
    'text',
  )
  assert.equal(profile(['id'], [['001'], ['002'], ['003']]).columns[0].type, 'text')
  assert.equal(profile(['id'], [[' '], ['']]).columns[0].type, 'text')
})

test('applies strict calendar validation without Date rollover or non-ISO representations', () => {
  const good = ['2000-02-29', '2024-02-29', '2024-02-28', '2024-04-30', '2024-05-31', '2026-12-31']
  for (const value of [
    '1900-02-29',
    '2023-02-29',
    '2024-04-31',
    '2024-00-01',
    '2024-13-01',
    '2024-01-00',
    '2024-1-01',
    '2024-01-01T00:00:00Z',
  ]) {
    const { columns, issues } = profile(
      ['date'],
      [...good, value].map((date) => [date]),
    )
    assert.equal(columns[0].type, 'date')
    assert.deepEqual(issues.at(-1).invalid, [0], value)
  }
})

test('counts duplicate copies against the first exact row, independent of column breaks and whitespace', () => {
  const rows = [
    ['a|b', 'c'],
    ['a', 'b|c'],
    ['a|b', 'c '],
    ['a|b', 'c'],
    ['a|b', 'c'],
  ]
  const { summary, issues } = profile(['', ''], rows)
  assert.equal(summary.duplicates, 2)
  assert.deepEqual(
    issues.map((issue) => issue.duplicateOf),
    [null, null, null, 0, 0],
  )
})

test('skips IQR filtering for small samples and zero-width intervals', () => {
  for (const values of [
    [1, 2, 100],
    [1, 1, 1, 1, 100],
  ]) {
    const { columns } = profile(
      ['v'],
      values.map((value) => [String(value)]),
    )
    assert.equal(columns[0].outliers, 0)
  }
})

test('returns finite statistics and classifies an outlier even when an unscaled IQR fence would overflow', () => {
  const result = profile(
    ['v'],
    ['-1.79e308', '4e307', '1.7e308', '1.7e308', '1.7e308'].map((value) => [value]),
  )
  assert.equal(result.columns[0].outliers, 1)
  assert.deepEqual(result.issues[0].outliers, [0])
  const {
    columns: [v],
  } = profile(['v'], [['-1.7e308'], ['1.7e308']])
  assert.equal(v.median, 0)
  assert.equal(v.mean, 0)
  for (const key of ['min', 'max', 'mean', 'median', 'q1', 'q3']) assert.ok(Number.isFinite(v[key]))
})

test('computes pairwise correlation and rejects empty or constant pairs', () => {
  const negative = correlation(
    [
      ['1', '6'],
      ['2', '4'],
      ['3', '2'],
      ['', '7'],
      ['x', '4'],
    ],
    0,
    1,
  )
  assert.equal(negative.count, 3)
  assert.ok(Math.abs(negative.r + 1) < 1e-12)
  assert.deepEqual(
    correlation(
      [
        ['1', '2'],
        ['1', '3'],
      ],
      0,
      1,
    ),
    { r: null, count: 2 },
  )
  assert.deepEqual(
    correlation(
      [
        ['1', '2'],
        ['', '3'],
      ],
      0,
      1,
    ),
    { r: null, count: 1 },
  )
  assert.deepEqual(correlation([], 0, 1), { r: null, count: 0 })
})

test('avoids overflow and loss of variance for extreme and tightly spaced pairs', () => {
  for (const rows of [
    [
      ['-1e308', '2e307'],
      ['0', '0'],
      ['1e308', '-2e307'],
    ],
    [
      ['10000000000000000', '2'],
      ['10000000000000002', '0'],
      ['10000000000000004', '-2'],
    ],
  ]) {
    assert.ok(Math.abs(correlation(rows, 0, 1).r + 1) < 1e-12)
  }
})
