import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CSV_LIMITS, parseCSV, serializeCSV } from '../src/csv.js'

test('auto-detects comma, semicolon, tab and pipe across logical records', () => {
  for (const delimiter of [',', ';', '\t', '|']) {
    const row = (a, b) => [a, b].join(delimiter)
    const parsed = parseCSV(
      [`\uFEFF${row('id', 'note')}`, row('001', '"a,;\t|\n""b"""'), row('002', 'ok')].join('\r\n'),
    )
    assert.deepEqual(parsed, {
      headers: ['id', 'note'],
      rows: [
        ['001', 'a,;\t|\n"b"'],
        ['002', 'ok'],
      ],
      delimiter,
    })
  }
})

test('uses data widths to resolve delimiter ambiguity in the header', () => {
  const parsed = parseCSV('item,sku;note\na;gray,blue\nb;yellow')
  assert.equal(parsed.delimiter, ';')
  assert.deepEqual(parsed.headers, ['item,sku', 'note'])
})

test('uses a comma for single-column text and accepts explicit delimiter names', () => {
  const parsed = parseCSV('notes\r"has,semicolon;pipe|and\ttab"\rplain')
  assert.equal(parsed.delimiter, ',')
  assert.deepEqual(parsed.rows, [['has,semicolon;pipe|and\ttab'], ['plain']])
  const explicit = parseCSV('title\na;b\nc,d', 'pipe')
  assert.equal(explicit.delimiter, '|')
  assert.deepEqual(explicit.rows, [['a;b'], ['c,d']])
})

test('preserves whitespace, empty headers and quoted empty records', () => {
  assert.deepEqual(parseCSV('\n,,,repeat,repeat\r\n\n" spaced ","",,"a\rb\r\nc",\r'), {
    headers: ['', '', '', 'repeat', 'repeat'],
    rows: [[' spaced ', '', '', 'a\rb\r\nc', '']],
    delimiter: ',',
  })
  assert.deepEqual(parseCSV('\nname\n\n""\n \n').rows, [[''], [' ']])
})

test('reports logical record numbers for width and quote errors', () => {
  const examples = [
    ['a,b\n\n"multi\nline",x\nonly-one', 'WIDTH', 3],
    ['a;b\n1;2\n3;4;5', 'WIDTH', 3],
    ['a,b\n"private\nsecret', 'QUOTE', 2],
    ['a,b\n"x" ;b', 'QUOTE', 2],
    ['a,b\nabc"def,b', 'QUOTE', 2],
    ['a,b\n"""",', null, null],
  ]
  for (const [source, code, row] of examples) {
    if (!code) {
      assert.deepEqual(parseCSV(source).rows, [['"', '']])
      continue
    }
    assert.throws(
      () => parseCSV(source),
      (error) => {
        assert.equal(error.code, code)
        assert.equal(error.row, row)
        assert.doesNotMatch(error.message, /private|secret|only-one|abc/)
        return true
      },
    )
  }
})

test('rejects unsupported delimiters, binary control characters and files without data records', () => {
  assert.throws(() => parseCSV('a:b\n1:2', ':'), { code: 'DELIMITER' })
  assert.throws(() => serializeCSV(['a'], [['b']], ':'), { code: 'DELIMITER' })
  for (const source of ['', '\r\n\n\r', '\uFEFFa,b\n']) {
    assert.throws(() => parseCSV(source), { code: 'EMPTY' })
  }
  for (const control of ['\u0000', '\u001B', '\uD800']) {
    assert.throws(() => parseCSV('a,b\na,' + control), { code: 'INVALID_TEXT' })
  }
  assert.equal(parseCSV('a,b\na,👩‍💻').rows[0][1], '👩‍💻')
})

test('enforces the row, column and data-cell limits', () => {
  const totalRows = 'x\n' + 'y\n'.repeat(CSV_LIMITS.rows)
  assert.equal(parseCSV(totalRows, ',').rows.length, CSV_LIMITS.rows)
  assert.throws(() => parseCSV(totalRows + 'z\n', ','), { code: 'ROW_LIMIT', row: CSV_LIMITS.rows + 2 })

  const width = CSV_LIMITS.columns
  const row = Array(width).fill('x').join(';') + '\n'
  assert.throws(() => parseCSV(`x;${row}${row}`), { code: 'COLUMN_LIMIT', row: 1 })
  const dataRows = Math.floor(CSV_LIMITS.cells / width)
  assert.equal(parseCSV(row.repeat(dataRows + 1), ';').rows.length, dataRows)
  assert.throws(() => parseCSV(row.repeat(dataRows + 2), ';'), { code: 'CELL_LIMIT', row: dataRows + 2 })
})

test('exports RFC-style quoting without losing one-cell empty rows or embedded line breaks', () => {
  const source = {
    headers: ['key', 'value'],
    rows: [
      ['a;"', 'a\rb\r\nc'],
      ['0002', ''],
    ],
  }
  const exported = serializeCSV(source.headers, source.rows, ';', false)
  assert.equal(exported, 'key;value\r\n"a;""";"a\rb\r\nc"\r\n0002;""\r\n')
  assert.deepEqual(parseCSV(exported), { ...source, delimiter: ';' })
  assert.deepEqual(parseCSV(serializeCSV([''], [[''], ['x']])).rows, [[''], ['x']])
})

test('safe export protects formulas in headers and values while preserving negative numbers', () => {
  const formulas = ['=SUM(1,2)', '  +1+2', '\tplain', '\rrow', '\nline', '@NAME', '-1+1', '\u200B＝A1']
  const negativeNumbers = ['-15', '-0.4', '-.7E-3', '-0,1', ' -3.0e+7 ']
  const headers = ['=first', 'test']
  const rows = [...formulas, ...negativeNumbers].map((value) => [value, 'plain'])
  const safe = parseCSV(serializeCSV(headers, rows)).rows.map(([value]) => value)
  assert.deepEqual(safe, [...formulas.map((value) => "'" + value), ...negativeNumbers])
  assert.equal(parseCSV(serializeCSV(headers, rows)).headers[0], "'=first")
  assert.deepEqual(parseCSV(serializeCSV(headers, rows, ',', false)).rows, rows)
})
