const numberPattern = /^[+-]?(?:(?:0|[1-9]\d*)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/

export function parseNumber(value) {
  const text = value.trim()
  if (!numberPattern.test(text)) return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

function isDate(value) {
  const match = datePattern.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return day >= 1 && day <= days[month - 1]
}

function quantile(samples, p) {
  const index = (samples.length - 1) * p
  const lower = samples[Math.floor(index)][0]
  const upper = samples[Math.ceil(index)][0]
  const weight = index % 1
  return lower < 0 && upper > 0 ? lower * (1 - weight) + upper * weight : lower + (upper - lower) * weight
}

function mean(samples, min, max) {
  const scale = Math.max(Math.abs(min), Math.abs(max))
  if (scale === 0) return 0
  let sum = 0
  let correction = 0
  for (const [value] of samples) {
    const part = value / scale
    const next = sum + part
    correction += Math.abs(sum) >= Math.abs(part) ? sum - next + part : part - next + sum
    sum = next
  }
  return Math.max(min, Math.min(max, ((sum + correction) / samples.length) * scale))
}

function numericStats(samples, markOutlier) {
  samples.sort(([a], [b]) => a - b)
  const min = samples[0][0]
  const max = samples.at(-1)[0]
  const q1 = quantile(samples, 0.25)
  const q3 = quantile(samples, 0.75)
  let outliers = 0
  if (samples.length >= 4 && q1 < q3) {
    // Halving only when necessary avoids overflow without losing subnormal IQRs.
    const factor = Number.isFinite(1.5 * (q3 - q1)) ? 1 : 2
    const fence = 1.5 * (q3 / factor - q1 / factor)
    const lower = q1 / factor - fence
    const upper = q3 / factor + fence
    for (const [value, row] of samples) {
      if (value / factor < lower || value / factor > upper) {
        markOutlier(row)
        outliers++
      }
    }
  }
  return { min, max, mean: mean(samples, min, max), median: quantile(samples, 0.5), q1, q3, outliers }
}

export function profile(headers, rows) {
  const issues = rows.map(() => ({ missing: [], invalid: [], outliers: [], duplicateOf: null }))
  const summary = {
    rows: rows.length,
    columns: headers.length,
    missing: 0,
    invalid: 0,
    outliers: 0,
    duplicates: 0,
    flagged: 0,
  }
  const seen = new Map()
  for (const [index, row] of rows.entries()) {
    const key = JSON.stringify(row)
    if (seen.has(key)) {
      issues[index].duplicateOf = seen.get(key)
      summary.duplicates++
    } else {
      seen.set(key, index)
    }
  }

  const columns = headers.map((name, index) => {
    const frequencies = new Map()
    const numbers = []
    const dateRows = new Set()
    let missing = 0
    for (const [rowIndex, row] of rows.entries()) {
      const value = row[index]
      const text = value.trim()
      if (!text) {
        missing++
        issues[rowIndex].missing.push(index)
        continue
      }
      frequencies.set(value, (frequencies.get(value) ?? 0) + 1)
      const number = parseNumber(text)
      if (number !== null) numbers.push([number, rowIndex])
      else if (isDate(text)) dateRows.add(rowIndex)
    }

    const nonempty = rows.length - missing
    let type = 'text'
    if (nonempty && numbers.length * 100 >= nonempty * 85) type = 'number'
    else if (nonempty && dateRows.size * 100 >= nonempty * 85) type = 'date'

    let invalid = 0
    if (type !== 'text') {
      const validRows = type === 'number' ? new Set(numbers.map(([, rowIndex]) => rowIndex)) : dateRows
      for (const [rowIndex, row] of rows.entries()) {
        if (row[index].trim() && !validRows.has(rowIndex)) {
          issues[rowIndex].invalid.push(index)
          invalid++
        }
      }
    }
    const stats =
      type === 'number'
        ? numericStats(numbers, (rowIndex) => issues[rowIndex].outliers.push(index))
        : { min: null, max: null, mean: null, median: null, q1: null, q3: null, outliers: 0 }
    summary.missing += missing
    summary.invalid += invalid
    summary.outliers += stats.outliers
    return {
      index,
      name,
      type,
      missing,
      unique: frequencies.size,
      invalid,
      ...stats,
      top: [...frequencies].sort((a, b) => b[1] - a[1]).slice(0, 6),
    }
  })
  summary.flagged = issues.filter(
    (row) => row.missing.length || row.invalid.length || row.outliers.length || row.duplicateOf !== null,
  ).length
  return { columns, issues, summary }
}

export function correlation(rows, xIndex, yIndex) {
  const pairs = []
  let xScale = 0
  let yScale = 0
  for (const row of rows) {
    const x = parseNumber(row[xIndex] ?? '')
    const y = parseNumber(row[yIndex] ?? '')
    if (x === null || y === null) continue
    pairs.push([x, y])
    xScale = Math.max(xScale, Math.abs(x))
    yScale = Math.max(yScale, Math.abs(y))
  }
  const count = pairs.length
  if (count < 2 || !xScale || !yScale) return { r: null, count }

  const [x0, y0] = pairs[0]
  let xMean = 0
  let yMean = 0
  let xx = 0
  let yy = 0
  let xy = 0
  for (const [i, [x, y]] of pairs.entries()) {
    const xDiff = x - x0
    const yDiff = y - y0
    const sx = Number.isFinite(xDiff) ? xDiff / xScale : x / xScale - x0 / xScale
    const sy = Number.isFinite(yDiff) ? yDiff / yScale : y / yScale - y0 / yScale
    const dx = sx - xMean
    const dy = sy - yMean
    xMean += dx / (i + 1)
    yMean += dy / (i + 1)
    xx += dx * (sx - xMean)
    yy += dy * (sy - yMean)
    xy += dx * (sy - yMean)
  }
  if (xx <= 0 || yy <= 0) return { r: null, count }
  return { r: Math.max(-1, Math.min(1, xy / (Math.sqrt(xx) * Math.sqrt(yy)))), count }
}
