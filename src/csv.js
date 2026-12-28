export const CSV_LIMITS = Object.freeze({ rows: 50_000, columns: 128, cells: 500_000 })

const delimiters = new Map([
  ['comma', ','],
  ['semicolon', ';'],
  ['tab', '\t'],
  ['pipe', '|'],
])
const messages = {
  DELIMITER: 'Unsupported field delimiter.',
  INVALID_TEXT: 'Expected valid UTF-8 text without binary control characters.',
  EMPTY: 'Expected a header and at least one data record.',
  QUOTE: 'Incorrectly quoted field.',
  WIDTH: 'Record width differs from the header.',
  ROW_LIMIT: 'Too many data records.',
  COLUMN_LIMIT: 'Too many columns.',
  CELL_LIMIT: 'Too many data cells.',
}

function fail(code, row) {
  const error = new Error(messages[code])
  error.code = code
  if (row !== undefined) error.row = row
  throw error
}

function separator(value) {
  const delimiter = delimiters.get(value) ?? value
  for (const supported of delimiters.values()) if (delimiter === supported) return delimiter
  fail('DELIMITER')
}

function* records(text, delimiter) {
  let cursor = 0
  let record = 0
  while (cursor < text.length) {
    if (text[cursor] === '\r' || text[cursor] === '\n') {
      cursor += text[cursor] === '\r' && text[cursor + 1] === '\n' ? 2 : 1
      continue
    }
    record++
    const fields = []
    while (true) {
      if (fields.length >= CSV_LIMITS.columns) fail('COLUMN_LIMIT', record)
      let value
      if (text[cursor] === '"') {
        const parts = []
        while (true) {
          const end = text.indexOf('"', cursor + 1)
          if (end === -1) fail('QUOTE', record)
          parts.push(text.slice(cursor + 1, end))
          cursor = end + 1
          if (text[cursor] !== '"') break
          parts.push('"')
        }
        value = parts.join('')
        if (cursor < text.length && ![delimiter, '\r', '\n'].includes(text[cursor])) fail('QUOTE', record)
      } else {
        const start = cursor
        while (
          cursor < text.length &&
          text[cursor] !== delimiter &&
          text[cursor] !== '\r' &&
          text[cursor] !== '\n'
        ) {
          if (text[cursor] === '"') fail('QUOTE', record)
          cursor++
        }
        value = text.slice(start, cursor)
      }
      fields.push(value)
      if (text[cursor] !== delimiter) break
      cursor++
    }
    yield fields
  }
}

function detectDelimiter(text) {
  let best = ','
  let bestScore = -1
  for (const delimiter of delimiters.values()) {
    const frequency = new Map()
    let sampleCount = 0
    let wide = false
    let complete = true
    try {
      for (const fields of records(text, delimiter)) {
        if (fields.length > 1) frequency.set(fields.length, (frequency.get(fields.length) ?? 0) + 1)
        if (++sampleCount === 24) break
      }
    } catch (error) {
      if (error.code !== 'QUOTE' && error.code !== 'COLUMN_LIMIT') throw error
      wide = error.code === 'COLUMN_LIMIT'
      complete = false
    }
    for (const [width, count] of frequency) {
      // Prefer consistent multi-column samples before considering frequency and width.
      const score = (count === sampleCount && complete ? 10_000 : 0) + count * 200 + width
      if (score > bestScore) {
        bestScore = score
        best = delimiter
      }
    }
    if (wide && bestScore < 0) {
      bestScore = 0
      best = delimiter
    }
  }
  return best
}

export function parseCSV(text, delimiter = 'auto') {
  if (typeof text !== 'string' || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uD800-\uDFFF]/u.test(text)) {
    fail('INVALID_TEXT')
  }
  if (text.startsWith('\uFEFF')) text = text.slice(1)
  delimiter = delimiter === 'auto' ? detectDelimiter(text) : separator(delimiter)
  const parsed = records(text, delimiter)
  const { value: headers } = parsed.next()
  if (!headers) fail('EMPTY')
  const rows = []
  for (const fields of parsed) {
    const record = rows.length + 2
    if (fields.length !== headers.length) fail('WIDTH', record)
    if (rows.length >= CSV_LIMITS.rows) fail('ROW_LIMIT', record)
    if ((rows.length + 1) * headers.length > CSV_LIMITS.cells) fail('CELL_LIMIT', record)
    rows.push(fields)
  }
  if (!rows.length) fail('EMPTY')
  return { headers, rows, delimiter }
}

function safeCell(value) {
  const trimmed = value.replace(/^[\s\u200B-\u200F\u202A-\u202E\u2060-\u206F]+/u, '')
  const negativeNumber = /^-(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(value.trim())
  if (/^[\t\r\n]/.test(value) || (!negativeNumber && /^[=+@\-＝＋＠－]/u.test(trimmed))) return "'" + value
  return value
}

export function serializeCSV(headers, rows, delimiter = ',', safe = true) {
  delimiter = separator(delimiter)
  function encode(fields) {
    return fields
      .map((field) => {
        const value = safe ? safeCell(field) : field
        if (value === '' || /[,;|\t"\r\n]/.test(value)) {
          return '"' + value.replaceAll('"', '""') + '"'
        }
        return value
      })
      .join(delimiter)
  }
  return [encode(headers), ...rows.map(encode)].join('\r\n') + '\r\n'
}
