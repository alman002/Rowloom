const palette = ['#6357e6', '#0baba6', '#f48a41', '#d6639a', '#528ace', '#758193']
let x = 0,
  y = 1,
  colorBy = -1,
  mode = 'scatter',
  chartPoints = []
function resetAxes() {
  const cols = analysis.columns,
    nums = cols.filter((c) => c.type === 'number')
  x = nums[0]?.index ?? 0
  y = nums[1]?.index ?? x
  colorBy = cols.find((c) => c.type === 'text' && c.unique > 1 && c.unique <= 5)?.index ?? -1
  mode = nums.length < 2 ? 'hist' : 'scatter'
}
function ratio(value, min, max) {
  if (max === min) return 0.5
  const scale = Math.max(Math.abs(max), Math.abs(min))
  return Math.max(0, Math.min(1, (value / scale - min / scale) / (max / scale - min / scale)))
}
function between(min, max, k) {
  return min < 0 && max > 0 ? min * (1 - k) + max * k : min + (max - min) * k
}
function histogram(col, bins = 15) {
  if (col.type !== 'number') return col.top.map(([label, n]) => ({ label, n }))
  if (col.min === col.max) return [{ label: num(col.min), n: rows.length - col.missing - col.invalid }]
  const bars = Array.from({ length: bins }, (_, i) => ({
    label: `${num(between(col.min, col.max, i / bins))} – ${num(between(col.min, col.max, (i + 1) / bins))}`,
    n: 0,
  }))
  for (const row of rows) {
    const value = parseNumber(row[col.index])
    if (value !== null) bars[Math.min(bins - 1, Math.floor(ratio(value, col.min, col.max) * bins))].n++
  }
  return bars
}
function mini(col) {
  const bins = histogram(col),
    max = Math.max(1, ...bins.map((b) => b.n))
  return `<span aria-hidden="true" class="mini ${col.type}">${bins.map((b) => `<i style="height:${Math.max(3, (100 * b.n) / max)}%"></i>`).join('')}</span>`
}
function chartPanel() {
  const numbers = analysis.columns.filter((c) => c.type === 'number')
  const select = (id, val, cols, label, none = false) =>
    `<label class="axis">${label}<select id="${id}" aria-label="${label}">${none ? `<option value="-1">${t('None', 'Нет')}</option>` : ''}${cols.map((c) => `<option value="${c.index}" ${c.index === val ? 'selected' : ''}>${esc(name(c.index))}</option>`).join('')}</select></label>`
  const scatter = mode === 'scatter'
  return `<div class="card plot"><div class="bar"><h2>${t('Explore', 'График')}</h2>
  <div class="switch">${btn('scatter', t('Scatter', 'Точки'), 'points', '', `aria-pressed="${scatter}" ${numbers.length < 2 ? 'disabled' : ''}`)}
  ${btn('hist', t('Distribution', 'Частоты'), 'hist', '', `aria-pressed="${!scatter}"`)}</div></div>
  <div class="axes">${select('axisX', x, scatter ? numbers : analysis.columns, scatter ? 'X' : t('Column', 'Столбец'))}
  ${scatter ? select('axisY', y, numbers, 'Y') + select('group', colorBy, analysis.columns, t('Color', 'Цвет'), true) : ''}</div>
  <div id="plotArea"><svg id="plotSvg" role="img"></svg><div id="tip" hidden></div></div><div id="legend"></div></div>`
}
function paintChart() {
  if (!$('plotArea')) return
  const width = $('plotArea').clientWidth,
    height = $('plotArea').clientHeight
  const left = width < 450 ? 40 : 52,
    right = width - 16,
    bottom = height - 29,
    top = 13
  const W = right - left,
    H = bottom - top
  const col = analysis.columns[x],
    yc = analysis.columns[y]
  const scatter = mode === 'scatter'
  const bars = scatter ? [] : histogram(col, width < 460 ? 8 : 16)
  const limit = Math.max(1, ...bars.map((b) => b.n))
  const ticks = width < 460 ? 3 : 5
  const out = []
  const label = (v, xx, yy, anchor = 'middle') =>
    `<text x="${xx}" y="${yy}" text-anchor="${anchor}" fill="#616b80" font-family="system-ui,sans-serif" font-size="11">${esc(v)}</text>`
  const scaleLabel = (n) =>
    Math.abs(n) >= 1e5 || (n !== 0 && Math.abs(n) < 0.001) ? n.toExponential(1) : num(n, 1)
  const tickValue = (c, i, n) =>
    c.min === c.max ? (i === n / 2 ? num(c.min) : '') : scaleLabel(between(c.min, c.max, i / n))
  const divisions = scatter ? 4 : Math.min(4, limit)
  for (let i = 0; i <= divisions; i++) {
    const yy = bottom - (H * i) / divisions
    out.push(
      `<path d="M${left} ${yy}H${right}" stroke="#dfe3ed" stroke-dasharray="${i ? '3 4' : '0'}"/>`,
      label(scatter ? tickValue(yc, i, divisions) : num((limit * i) / divisions, 1), left - 10, yy + 4, 'end'),
    )
  }
  const numeric = col.type === 'number'
  const steps = col.max === col.min ? 2 : ticks
  if (numeric)
    for (let i = 0; i <= steps; i++) {
      const xx = left + (W * i) / steps
      if (scatter) out.push(`<path d="M${xx} ${top}V${bottom}" stroke="#eceef5"/>`)
      out.push(
        label(tickValue(col, i, steps), xx, height - 7, i === steps ? 'end' : i === 0 ? 'start' : 'middle'),
      )
    }
  chartPoints = []
  let legend = '',
    description = ''
  if (scatter) {
    const groups = colorBy < 0 ? [] : analysis.columns[colorBy].top.slice(0, 5).map((pair) => pair[0])
    const keys = new Set()
    const { r, count } = correlation(rows, x, y)
    // Bound the SVG size while computing correlation on every complete pair.
    const step = Math.max(1, Math.ceil(count / 2500))
    let seen = 0
    rows.forEach((row, i) => {
      const a = parseNumber(row[x]),
        b = parseNumber(row[y])
      if (a === null || b === null || seen++ % step) return
      const xx = left + ratio(a, col.min, col.max) * W,
        yy = bottom - ratio(b, yc.min, yc.max) * H
      const group = colorBy < 0 ? 0 : groups.indexOf(row[colorBy])
      const key = group < 0 ? 5 : group
      keys.add(key)
      chartPoints.push({ x: xx, y: yy, i })
      out.push(
        `<circle cx="${xx.toFixed(2)}" cy="${yy.toFixed(2)}" r="${count > 900 ? 2.7 : width < 450 ? 3.2 : 4.2}" fill="${palette[key]}" fill-opacity=".79" stroke="#fff" stroke-width=".6"/>`,
      )
    })
    if (colorBy >= 0)
      legend = [...keys]
        .sort()
        .map(
          (key) =>
            `<span><i style="background:${palette[key]}"></i><bdi>${esc(groups[key] ?? t('Other / blank', 'Остальные'))}</bdi></span>`,
        )
        .join('')
    const value = r === null ? '—' : num(r, 2)
    legend += `<strong title="${t('Pearson correlation', 'Корреляция Пирсона')}">r = ${value}</strong>`
    description = `${name(x)} × ${name(y)} · ${count} ${t('pairs', 'пар')} · r = ${value}`
    if (step > 1 || !count)
      legend += `<small>${chartPoints.length} / ${count} ${t('pairs shown', 'пар на графике')}</small>`
  } else {
    bars.forEach(({ label: txt, n }, i) => {
      const bw = W / bars.length,
        xx = left + i * bw + bw * 0.08,
        h = (n / limit) * H
      out.push(
        `<rect x="${xx}" y="${bottom - h}" width="${bw * 0.84}" height="${h}" rx="3" fill="#7066e6"><title>${esc(txt)} · ${n}</title></rect>`,
      )
      if (!numeric)
        out.push(label(shorten(txt, Math.max(3, Math.floor(bw / 7) - 1)), xx + bw * 0.42, height - 7))
    })
    description = `${name(x)} · ${numeric ? t('Numeric distribution', 'Распределение чисел') : t('Top values', 'Частые значения')}`
    legend = `<span>${esc(description)}</span><strong>n = ${rows.length - col.missing - col.invalid}</strong>`
  }
  const svg = $('plotSvg')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('aria-label', description)
  svg.innerHTML = out.join('')
  $('legend').innerHTML = legend
  svg.onpointermove = scatter ? (e) => pointAt(e, false) : null
  svg.onpointerleave = () => {
    $('tip').hidden = true
  }
  svg.onclick = scatter ? (e) => pointAt(e, true) : null
}
function pointAt(event, open) {
  const rect = $('plotSvg').getBoundingClientRect()
  let closest = null,
    dist = event.pointerType === 'touch' ? 22 : 11
  for (const p of chartPoints) {
    const d = Math.hypot(event.clientX - rect.left - p.x, event.clientY - rect.top - p.y)
    if (d < dist) {
      closest = p
      dist = d
    }
  }
  const tip = $('tip')
  tip.hidden = !closest
  $('plotSvg').style.cursor = closest ? 'pointer' : 'default'
  if (!closest) return
  if (open) {
    tip.hidden = true
    editRow(closest.i)
    return
  }
  tip.innerHTML =
    `<b>${t('Row', 'Строка')} ${closest.i + 1}</b>` +
    [...new Set([x, y, colorBy])]
      .filter((i) => i >= 0)
      .map((i) => `<div>${esc(shorten(name(i), 20))} · ${esc(shorten(rows[closest.i][i], 22))}</div>`)
      .join('')
  tip.style.left = Math.max(0, Math.min(closest.x + 12, rect.width - tip.offsetWidth)) + 'px'
  tip.style.top = Math.max(0, closest.y - tip.offsetHeight - 12) + 'px'
}
