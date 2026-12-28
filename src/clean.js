export function clean(rows, { columns, issues }, steps) {
  const seen = new Set(),
    result = [],
    changes = []
  let edited = 0
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]
    let next = row,
      reason = ''
    if (steps.invalid && issues[index].invalid.length) reason = 'invalid'
    if (!reason && (steps.trim || steps.median)) {
      for (let j = 0; j < row.length; j++) {
        let value = steps.trim ? row[j].trim() : row[j]
        if (steps.median && !value.trim() && columns[j].median != null) value = String(columns[j].median)
        if (value !== row[j]) {
          if (next === row) next = row.slice()
          next[j] = value
        }
      }
    }
    if (!reason && steps.missing && next.some((s) => !s.trim())) reason = 'missing'
    if (!reason && steps.duplicate) {
      const key = JSON.stringify(next)
      if (seen.has(key)) reason = 'duplicate'
      else seen.add(key)
    }
    if (!reason) {
      result.push(next)
      if (next !== row) edited++
    }
    if (changes.length < 8 && (reason || next !== row)) {
      const col = next.findIndex((v, j) => v !== row[j])
      changes.push({ index, reason, col, before: row[col], after: next[col] })
    }
  }
  return { rows: result, changes, edited, removed: rows.length - result.length }
}
