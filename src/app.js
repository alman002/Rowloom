const { parseCSV, serializeCSV, profile, parseNumber, correlation, clean } = library()
const $ = (id) => document.getElementById(id)
const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const shorten = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + '…')
let ru = location.hash === '#ru' || (location.hash !== '#en' && navigator.language.startsWith('ru'))
const t = (a, b) => (ru ? b : a)
function num(n, d = 2) {
  if (n == null) return '—'
  let v = String(+n.toFixed(d))
  if (n !== 0 && +v === 0) v = n.toExponential(1)
  return ru ? v.replace('.', ',') : v
}
const icons = {
  open: 'M4 14v5q0 2 2 2h12q2 0 2-2v-5M12 15V3M7 8l5-5 5 5',
  save: 'M4 14v5q0 2 2 2h12q2 0 2-2v-5M12 3v12m-5-5 5 5 5-5',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  rows: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  clean: 'M10 3l2.4 6.6L19 12l-6.6 2.4L10 21l-2.4-6.6L1 12l6.6-2.4zM19 2v6m-3-3h6M19 17v4m-2-2h4',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 5 2.25Q12 12 12 14M12 17h.01',
  close: 'M5 5l14 14M19 5 5 19',
  next: 'm9 6 6 6-6 6',
  prev: 'm15 6-6 6 6 6',
  hist: 'M3 20h18M6 16v-5m6 5V3m6 13V7',
  points: 'M4 4v16h16M8 14h.2M10 9h.2M13 12h.2M16 7h.2M18 10h.2M20 4h.2',
  undo: 'M8 4 3 9l5 5M3 9h12a6 6 0 0 1 0 12h-3',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM16 16l6 6',
  missing: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12h8',
  invalid: 'M12 2 1 21h22L12 2ZM12 9v5m0 3h.01',
  outliers: 'M2 12h5l3-9 4 18 3-9h5',
  duplicates: 'M9 9h12v12H9zM5 15H3V3h12v2',
  date: 'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4',
  number: 'M10 3 6 21m12-18-4 18M4 8h18M2 16h18',
  text: 'M4 6V4h16v2M12 4v16M8 20h8',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  edit: 'M4 17 17 4l3 3L7 20H4zM14 7l3 3',
}
const svg = (key, size = 17) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${key === 'points' ? 2.7 : 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`
const btn = (id, label, icon, cls = '', attrs = '') =>
  `<button type="button" data-do="${id}" class="${cls}" ${attrs}>${icon ? svg(icon) : ''}${label}</button>`
const iconBtn = (id, label, icon = id, attrs = '') =>
  btn(id, '', icon, 'icon', `aria-label="${label}" title="${label}" ${attrs}`)
const issueLabels = () => ({
  missing: t('Missing cells', 'Пропуски'),
  duplicates: t('Duplicate rows', 'Дубликаты строк'),
  invalid: t('Type mismatches', 'Ошибки типа'),
  outliers: t('Outlier cells', 'Выбросы'),
})
const types = () => ({ number: t('Number', 'Число'), text: t('Text', 'Текст'), date: t('Date', 'Дата') })
const defaultSteps = () => ({ trim: true, duplicate: true })
const modal = $('dialog')
let query = '',
  rows,
  headers,
  analysis,
  delimiter,
  filename,
  sample,
  original,
  undoStack = [],
  view = 'grid',
  steps = defaultSteps(),
  preview,
  filtered = [],
  issue = '',
  page = 0,
  sort = -1,
  reverse = false,
  worker = null
const perPage = 50
function name(i) {
  const label = headers[i] || t('Untitled', 'Без названия')
  return !headers[i] || headers.indexOf(headers[i]) !== headers.lastIndexOf(headers[i])
    ? `${label} [${i + 1}]`
    : label
}
function notify(text, error = false) {
  clearTimeout(notify.timer)
  $('status').textContent = text
  $('status').className = error ? 'active error' : 'active'
  notify.timer = setTimeout(() => ($('status').className = ''), error ? 6500 : 2800)
}
function dialog(title, body) {
  modal.innerHTML = `<div class="bar"><h2 id="title">${title}</h2>${iconBtn('close', t('Close', 'Закрыть'))}</div>${body}`
  modal.showModal()
  modal.scrollTop = 0
}
modal.onclose = () => {
  if (!modal.open) modal.replaceChildren()
}
modal.onclick = (e) => {
  const r = modal.getBoundingClientRect()
  if (
    e.target === modal &&
    (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom)
  )
    modal.close()
}
const chartResize = new ResizeObserver(paintChart)
function render() {
  chartResize.disconnect()
  document.documentElement.lang = t('en', 'ru')
  document.title = t('Rowloom · CSV studio', 'Rowloom · Анализ CSV')
  $('nav').innerHTML = Object.entries({
    grid: t('Overview', 'Обзор'),
    rows: t('Rows', 'Строки'),
    clean: t('Clean up', 'Очистка'),
  })
    .map(([key, text]) => btn(key, text, key, '', `aria-pressed="${key === view}"`))
    .join('')
  $('tools').innerHTML =
    btn('lang', ru ? 'EN' : 'RU', null, 'subtle', `aria-label="${t('Русский язык', 'Switch to English')}"`) +
    iconBtn('help', t('Help', 'Справка')) +
    btn('open', t('Open CSV', 'Открыть CSV'), 'open', 'primary')
  const changed = original !== rows
  $('headline').innerHTML =
    `<div class="file"><div class="flex"><h1><bdi>${esc(filename)}</bdi></h1>${sample ? `<span class="badge">${t('Sample', 'Демо')}</span>` : ''}${!sample || changed ? iconBtn('reset', t('Return to demo', 'Вернуться к демо'), 'close') : ''}</div>
 <p>${rows.length} ${t('rows', 'строк')} <i>·</i> ${headers.length} ${t('columns', 'столбцов')} <i>·</i> UTF-8 ${changed ? `<i>·</i> <b>${t('Edited', 'Изменено')}</b>` : ''}</p></div>
 <div class="flex">${undoStack.length ? btn('undo', t('Undo', 'Отменить'), 'undo') : ''}${btn('export', t('Export', 'Экспорт'), 'save')}</div>`
  $('drop').textContent = t('Drop a CSV or TSV file here', 'Перетащи файл CSV или TSV сюда')
  $('footer').innerHTML =
    `<span class="flex">${svg('shield', 15)}${t('Files stay on your device', 'Файлы остаются на устройстве')}</span><a href="https://github.com/alman002/Rowloom" rel="noreferrer" target="_blank">GitHub ↗</a>`
  const root = $('view')
  if (view === 'grid') {
    root.innerHTML = `<div class="overview">${chartPanel()}${qualityPanel()}</div>` + columnPanel()
    paintChart()
    chartResize.observe($('plotArea'))
  } else if (view === 'rows') {
    root.innerHTML = rowsPanel()
    $('search').value = query
    renderRows()
  } else {
    root.innerHTML = cleanPanel()
    updatePreview()
  }
}
function switchView(next, flag = '') {
  query = ''
  issue = flag
  sort = -1
  reverse = false
  page = 0
  view = next
  render()
  window.scrollTo(0, 0)
}
function qualityPanel() {
  const s = analysis.summary,
    pass = s.rows - s.flagged,
    percent = (100 * pass) / s.rows
  return `<section class="card quality"><div class="bar"><h2>${t('Data quality', 'Качество данных')}</h2>${iconBtn('rules', t('How checks work', 'О проверках'), 'help')}</div>
 <div class="health"><div class="ring" style="--pct:${percent}%"><b>${num(percent, 1)}%</b></div><div><strong>${pass} ${t('of', 'из')} ${s.rows}</strong><p>${t('rows without flags', 'строк без замечаний')}</p></div></div>
 <div class="findings">${Object.entries(issueLabels())
   .map(([key, label]) =>
     btn(
       'issue',
       `<span class="${key}">${svg(key)}</span>${label}<b>${s[key]}</b>${svg('next', 14)}`,
       null,
       'finding',
       `data-key="${key}" ${s[key] ? '' : 'disabled'}`,
     ),
   )
   .join('')}</div>
 ${btn('flagged', `${t('Review flagged rows', 'Проверить строки')} <span>${s.flagged}</span>${svg('arrow', 16)}`, null, 'review', s.flagged ? '' : 'disabled')}</section>`
}
function columnPanel() {
  const labels = [
    t('Column', 'Столбец'),
    t('Type', 'Тип'),
    t('Distribution', 'Распределение'),
    t('Distinct', 'Уникальных'),
    t('Missing', 'Пропуски'),
    t('Issues', 'Замечания'),
  ]
  return `<section class="card profiles"><div class="bar"><h2>${t('Column profiles', 'Профили столбцов')} <small>${headers.length}</small></h2>${btn('rows', t('View rows', 'К строкам') + svg('arrow', 16), null, 'subtle')}</div>
 <div class="columns head">${labels.map((label) => `<span>${label}</span>`).join('')}</div>
 ${analysis.columns
   .map((c) =>
     btn(
       'column',
       `<span class="colname"><bdi>${esc(name(c.index))}</bdi></span>
 <span><span class="chip ${c.type}">${svg(c.type, 14)}${types()[c.type]}</span></span>${mini(c)}<span>${c.unique}</span>
 <span>${c.missing ? num((c.missing / rows.length) * 100, 1) + '%' : '0%'}</span><span class="counts">${
   ['missing', 'invalid', 'outliers']
     .filter((k) => c[k])
     .map((k) => `<span class="${k}" title="${issueLabels()[k]}">${svg(k, 14)}${c[k]}</span>`)
     .join('') || '—'
 }</span>${svg('next', 15)}`,
       null,
       'columns',
       `data-index="${c.index}"`,
     ),
   )
   .join('')}</section>`
}
function details(i) {
  const c = analysis.columns[i]
  const stats = {
    [t('Type', 'Тип')]: types()[c.type],
    [t('Distinct', 'Уникальных')]: c.unique,
    [t('Missing', 'Пропуски')]: c.missing,
    [t('Invalid', 'Ошибка типа')]: c.invalid,
    [t('Outliers', 'Выбросы')]: c.outliers,
  }
  if (c.type === 'number')
    Object.assign(stats, {
      Min: num(c.min),
      Q1: num(c.q1),
      [t('Median', 'Медиана')]: num(c.median),
      Q3: num(c.q3),
      Max: num(c.max),
      [t('Mean', 'Среднее')]: num(c.mean),
    })
  dialog(
    esc(name(i)),
    `<dl>${Object.entries(stats)
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
      .join('')}</dl><h3>${t('Most frequent values', 'Частые значения')}</h3>
 ${c.top.map(([value, count]) => `<div class="value"><bdi>${esc(shorten(value, 100))}</bdi><b>${count}</b></div>`).join('') || '—'}
 <div class="end">${btn('showDist', t('View distribution', 'Распределение'), 'hist', 'primary', `data-index="${i}"`)}</div>`,
  )
}
function flagged(row) {
  return row.duplicateOf !== null || row.missing.length || row.invalid.length || row.outliers.length
}
function rowsPanel() {
  return `<section class="card data"><div class="bar"><h2>${t('Rows', 'Строки')} <small id="matches" role="status"></small></h2>
 <div class="filters"><label>${svg('search', 16)}<input type="search" id="search" autocomplete="off" placeholder="${t('Search cells', 'Поиск по ячейкам')}" aria-label="${t('Search cells', 'Поиск по ячейкам')}"></label>
 <select id="issue" aria-label="${t('Filter rows', 'Фильтр строк')}">${Object.entries({
   '': t('All rows', 'Все строки'),
   flagged: t('All flagged', 'С замечаниями'),
   ...issueLabels(),
 })
   .map(([k, v]) => `<option value="${k}" ${issue === k ? 'selected' : ''}>${v}</option>`)
   .join('')}</select></div></div>
 <div class="scroll" tabindex="0" role="region" aria-label="${t('Data table', 'Таблица')}"><table><thead id="tableHead"></thead><tbody id="tableBody"></tbody></table></div><div id="paging" class="end"></div></section>`
}
function renderRows() {
  const q = $('search').value.toLowerCase().trim()
  filtered = []
  for (let i = 0; i < rows.length; i++) {
    const problem = analysis.issues[i]
    if (
      issue &&
      !(issue === 'flagged'
        ? flagged(problem)
        : issue === 'duplicates'
          ? problem.duplicateOf !== null
          : problem[issue].length)
    )
      continue
    if (!q || rows[i].some((v) => v.toLowerCase().includes(q))) filtered.push(i)
  }
  if (sort >= 0) {
    const numeric = analysis.columns[sort].type === 'number'
    filtered.sort((a, b) => {
      const va = rows[a][sort],
        vb = rows[b][sort]
      const cmp = numeric ? (parseNumber(va) ?? Infinity) - (parseNumber(vb) ?? Infinity) : va.localeCompare(vb)
      return reverse ? -cmp : cmp
    })
  }
  $('matches').textContent = `${filtered.length} / ${rows.length}`
  $('tableHead').innerHTML =
    '<tr><th>#</th>' +
    headers
      .map(
        (_, i) =>
          `<th>${btn('sort', esc(shorten(name(i), 50)) + (sort === i ? (reverse ? ' ↓' : ' ↑') : ''), null, 'subtle', `data-index="${i}"`)}</th>`,
      )
      .join('') +
    '</tr>'
  const start = page * perPage
  $('tableBody').innerHTML =
    filtered
      .slice(start, start + perPage)
      .map((i) => {
        const p = analysis.issues[i]
        return (
          `<tr data-do="edit" data-index="${i}"><th>${btn('edit', String(i + 1), p.duplicateOf !== null ? 'duplicates' : 'edit', p.duplicateOf !== null ? 'duplicates' : 'subtle', `data-index="${i}" aria-label="${t('Edit row', 'Изменить строку')} ${i + 1}"`)}</th>` +
          rows[i]
            .map((v, j) => {
              const type = ['invalid', 'outliers', 'missing'].find((k) => p[k].includes(j))
              return `<td class="${type || ''}" ${type ? `title="${issueLabels()[type]}"` : ''}>${type ? svg(type, 13) : ''}<bdi>${type === 'missing' ? '—' : esc(shorten(v, 90))}</bdi></td>`
            })
            .join('') +
          '</tr>'
        )
      })
      .join('') ||
    `<tr><td colspan="${headers.length + 1}">${t('No matching rows', 'Ничего не найдено')}</td></tr>`
  $('paging').innerHTML =
    `<span>${filtered.length ? start + 1 : 0}–${Math.min(start + perPage, filtered.length)} / ${filtered.length}</span>` +
    iconBtn('prev', t('Previous', 'Назад'), 'prev', page ? '' : 'disabled') +
    iconBtn('next', t('Next', 'Вперёд'), 'next', start + perPage < filtered.length ? '' : 'disabled')
}
function editRow(i) {
  const p = analysis.issues[i]
  dialog(
    `${t('Row', 'Строка')} ${i + 1}`,
    `<p>${p.duplicateOf !== null ? t('Duplicate of row ', 'Копия строки ') + (p.duplicateOf + 1) : t('Edit a working copy. The original file stays unchanged.', 'Правки затронут только рабочую копию.')}</p>
 <div id="cells">${rows[i]
   .map((_, j) => {
     const key = ['missing', 'outliers', 'invalid'].find((k) => p[k].includes(j))
     return `<label>${esc(name(j))} ${key ? `<span class="${key}">· ${issueLabels()[key]}</span>` : ''}<textarea rows="1" id="cell${j}"></textarea></label>`
   })
   .join(
     '',
   )}</div><p id="editError" role="alert"></p><div class="end">${btn('close', t('Cancel', 'Отмена'))}${btn('commitRow', t('Save changes', 'Сохранить'), 'edit', 'primary', `data-index="${i}"`)}</div>`,
  )
  rows[i].forEach((v, j) => ($('cell' + j).value = v))
}
function commitRow(i) {
  const nextRow = rows[i].map((v, j) => {
    const text = $('cell' + j).value
    return v.replace(/\r\n?/g, '\n') === text ? v : text
  })
  if (nextRow.some((v) => /[\0-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v))) {
    $('editError').textContent = t('Remove control characters.', 'Удали управляющие символы.')
    return
  }
  modal.close()
  if (nextRow.every((v, j) => v === rows[i][j])) return
  const next = rows.slice()
  next[i] = nextRow
  commit(next)
}
function cleanPanel() {
  const labels = {
    trim: [
      t('Trim whitespace', 'Убрать лишние пробелы'),
      t('Remove spaces and line breaks at the ends of cells.', 'Удалить пробелы и переносы по краям ячеек.'),
    ],
    median: [
      t('Fill numeric blanks', 'Заполнить числовые пропуски'),
      t('Use the original median of each numeric column.', 'Взять медиану столбца до изменений.'),
    ],
    invalid: [
      t('Drop type mismatches', 'Удалить строки с ошибками типа'),
      t(
        'Remove a whole row if a number or date is invalid.',
        'Удалить строку целиком, если число или дата некорректны.',
      ),
    ],
    missing: [
      t('Drop rows with blanks', 'Удалить неполные строки'),
      t('Only after filling any selected values.', 'После заполнения выбранных пропусков.'),
    ],
    duplicate: [
      t('Remove duplicates', 'Убрать дубликаты'),
      t(
        'Keep the first copy of each identical row after edits.',
        'Оставить первую из одинаковых строк после правок.',
      ),
    ],
  }
  return `<div class="overview cleanup"><section class="card"><h2>${t('Cleaning steps', 'Шаги очистки')}</h2>
 ${Object.entries(labels)
   .map(
     ([k, [a, b]]) =>
       `<label class="step"><input type="checkbox" data-step="${k}" ${steps[k] ? 'checked' : ''}><span><b>${a}</b><p>${b}</p></span></label>`,
   )
   .join('')}
 <p>${t('Outliers alone never trigger removal. For machine learning, fit medians on training data only.', 'Выбросы сами по себе не удаляются. Для машинного обучения рассчитывай медианы только на обучающей выборке.')}</p></section>
 <section class="card preview"><h2>${t('Preview', 'Предпросмотр')}</h2><div id="preview"></div></section></div>`
}
function updatePreview() {
  preview = clean(rows, analysis, steps)
  const { changes, removed, edited } = preview
  const reason = {
    duplicate: t('Duplicate', 'Дубликат'),
    missing: t('Blank', 'Пропуск'),
    invalid: t('Invalid type', 'Ошибка типа'),
  }
  $('preview').innerHTML =
    `<div class="before">${rows.length} ${svg('arrow', 20)} <b>${preview.rows.length}</b> ${t('rows', 'строк')}</div>
 <p>${t('Edited', 'Изменено')} · ${edited} &nbsp; ${t('Removed', 'Удалено')} · ${removed}</p>
 ${changes.length ? `<h3>${t('First changes', 'Первые изменения')}</h3>` : ''}
 ${changes.map((c) => `<div class="value"><b>#${c.index + 1}</b><span>${c.reason ? `${t('Remove', 'Удалить')} · ${reason[c.reason]}` : `${esc(name(c.col))} · ${esc(shorten(JSON.stringify(c.before), 24))} → ${esc(shorten(JSON.stringify(c.after), 24))}`}</span></div>`).join('')}
 <p>${!preview.rows.length ? t('No rows would remain. Change the steps.', 'Не останется ни одной строки. Измени настройки.') : !changes.length ? t('No matching changes.', 'Нет изменений.') : t('You can undo after applying.', 'После применения можно отменить.')}</p>
 ${btn('apply', t('Apply to copy', 'Применить к копии'), 'clean', 'primary', !preview.rows.length || !changes.length ? 'disabled' : '')}`
}
function commit(next) {
  if (worker) return
  undoStack.push(rows)
  if (undoStack.length > 5) undoStack.shift()
  rows = next
  recompute()
  notify(t('Working copy updated', 'Рабочая копия обновлена'))
}
function recompute() {
  analysis = profile(headers, rows)
  preview = null
  resetAxes()
  switchView('grid')
}
function showExport() {
  const subset = view === 'rows' && filtered.length < rows.length
  const empty = subset && !filtered.length
  dialog(
    t('Export data', 'Экспорт данных'),
    `<p>${t('Download a copy with the source delimiter. The original file stays unchanged.', 'Скачай копию с исходным разделителем. Оригинал останется без изменений.')}</p>
 ${empty ? `<p class="invalid">${t('No matching rows. Clear filters to export CSV.', 'Нет совпадений. Сбрось фильтры для экспорта CSV.')}</p>` : subset ? `<label class="step"><input type="checkbox" id="subset" checked><span>${t('Only matching rows', 'Только отфильтрованные строки')} (${filtered.length})</span></label>` : ''}
 <label class="step"><input id="safe" type="checkbox" checked><span><b>${t('Spreadsheet protection', 'Защита от формул')}</b><p>${t('Prefix formula-like cells with an apostrophe. Turn off only for trusted files when exact values matter.', 'Добавить апостроф перед потенциальными формулами. Отключай только для доверенных файлов, если нужны точные значения.')}</p></span></label>
 <p>${t('The JSON report has totals only, across all rows.', 'В отчёте JSON только общие показатели по всем строкам.')}</p><div class="end">${btn('report', t('JSON report', 'Отчёт JSON'))}${btn('download', delimiter === '\t' ? 'TSV' : 'CSV', 'save', 'primary', empty ? 'disabled' : '')}</div>`,
  )
}
function save(data, file, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  modal.close()
}
function guide() {
  dialog(
    t('How Rowloom works', 'Как пользоваться Rowloom'),
    t(
      `<p>Open a UTF-8 CSV or TSV with headers. Drag a file onto the page or use Open CSV. Limits are 10 MiB, 50,000 rows, 128 columns and 500,000 data cells.</p>
 <h3>Read the charts</h3><p>Choose two numeric columns for a scatter plot. Click a point to inspect its row. Pearson r uses all complete numeric pairs. At most 2,500 evenly spaced pairs are drawn. Distribution shows numeric bins or the six most frequent text or date values.</p>
 <h3>Review flags</h3><p>The percentage counts rows without flags. A row may have several. Blank cells include whitespace. Duplicates match all original cells exactly. Numbers and YYYY-MM-DD dates need 85% of nonblank values to match. Leading-zero codes stay text. Values outside 1.5 interquartile ranges from the nearest quartile are flagged when there are at least four numbers and a positive spread.</p>
 <h3>Keep the original</h3><p>Changes live only in this tab. Undo restores up to five steps. Export a copy before reloading. CSV exports contain the actual data. Only the JSON report excludes cell values and names.</p>`,
      `<p>Открой CSV или TSV в UTF-8 с заголовками. Файл можно перетащить сюда. Лимиты — 10 МиБ, 50 000 строк, 128 столбцов и 500 000 ячеек данных.</p>
 <h3>Графики</h3><p>Выбери два числовых столбца. Нажми точку, чтобы открыть строку. Корреляция Пирсона r учитывает все полные пары. На графике до 2 500 пар с равным шагом отбора. «Частоты» покажут распределение чисел или шесть самых частых текстовых значений и дат.</p>
 <h3>Замечания</h3><p>Процент показывает долю строк без замечаний. В одной строке их может быть несколько. Пробелы считаются пропусками. Дубликаты совпадают полностью. Для распознавания чисел и дат ГГГГ-ММ-ДД нужно 85% совпадений среди непустых ячеек. Значения с ведущими нулями считаются текстовыми. Выбросы определяются за границами Q1 − 1,5 × IQR и Q3 + 1,5 × IQR при четырёх и более числах и положительном межквартильном размахе.</p>
 <h3>Правки</h3><p>Изменения живут во вкладке. Можно отменить пять последних шагов. Перед обновлением страницы экспортируй копию. CSV содержит исходные значения с правками. В отчёте JSON только числа без заголовков и содержимого ячеек.</p>`,
    ) +
      `<label class="separator">${t('Delimiter for next import', 'Разделитель следующего файла')}<select id="delimiter">${['auto', 'comma', 'semicolon', 'tab', 'pipe'].map((v, i) => `<option value="${v}" ${v === separator ? 'selected' : ''}>${[t('Auto', 'Авто'), ',', ';', t('Tab', 'Табуляция'), '|'][i]}</option>`).join('')}</select></label>
 <div class="end">${btn('reset', t('Load sample', 'Демо'))}${btn('open', t('Open CSV', 'Открыть CSV'), 'open', 'primary')}</div>`,
  )
}
let separator = 'auto'
function load(data, file, isSample = false) {
  rows = original = data.rows
  headers = data.headers
  delimiter = data.delimiter
  filename = file
  sample = isSample
  undoStack = []
  steps = defaultSteps()
  preview = null
  analysis = data.analysis ?? profile(headers, rows)
  resetAxes()
  switchView('grid')
}
function demo() {
  load(parseCSV(JSON.parse($('example').textContent)), 'bike_trips.csv', true)
}
function readWorker() {
  const { parseCSV, profile } = library()
  self.onmessage = ({ data: { buffer, separator } }) => {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
      const data = parseCSV(text, separator)
      postMessage({ ...data, analysis: profile(data.headers, data.rows) })
    } catch (err) {
      postMessage({ error: err.code || 'INVALID_TEXT', record: err.row })
    }
  }
}
const workerUrl = URL.createObjectURL(
  new Blob([library.toString(), '\n(', readWorker.toString(), ')()'], { type: 'text/javascript' }),
)
function finish() {
  worker?.terminate()
  worker = null
  document.querySelector('main').inert = false
  document.querySelector('main').removeAttribute('aria-busy')
}
function replaceWith(action) {
  if (
    rows !== original &&
    !window.confirm(
      t(
        'Discard edits in this tab? Export first to keep them.',
        'Сбросить правки во вкладке? Чтобы сохранить их, сначала экспортируй файл.',
      ),
    )
  )
    return
  finish()
  action()
}
async function read(file) {
  if (file.size > 10 * 1024 * 1024)
    return notify(t('Maximum file size is 10 MiB.', 'Максимальный размер — 10 МиБ.'), true)
  const job = (worker = new Worker(workerUrl))
  document.querySelector('main').inert = true
  document.querySelector('main').setAttribute('aria-busy', 'true')
  notify(t('Reading locally…', 'Читаю локально…'))
  job.onmessage = ({ data }) => {
    if (worker !== job) return
    finish()
    if (data.error) {
      const errors = {
        ROW_LIMIT: t('Limit of 50,000 data rows', 'Лимит — 50 000 строк данных'),
        COLUMN_LIMIT: t('Limit of 128 columns', 'Лимит — 128 столбцов'),
        CELL_LIMIT: t('Limit of 500,000 data cells', 'Лимит — 500 000 ячеек данных'),
        QUOTE: t('Check double quotes', 'Проверь кавычки'),
        WIDTH: t('Unexpected column count', 'Неверное число столбцов'),
        EMPTY: t('Include headers and a data row', 'Нужны заголовки и строка данных'),
        INVALID_TEXT: t('Use UTF-8 text', 'Нужен текст UTF-8'),
      }
      notify(
        (errors[data.error] ??
          t('Check UTF-8 encoding and file limits', 'Проверь кодировку UTF-8 и лимиты файла')) +
          (data.record ? ' · ' + t('record ', 'запись ') + data.record : '') +
          '. ' +
          (['WIDTH', 'QUOTE'].includes(data.error)
            ? t('See Help for delimiter settings.', 'Выбор разделителя в справке.')
            : ''),
        true,
      )
      return
    }
    if (modal.open) modal.close()
    load(data, file.name)
    notify(t('File opened', 'Файл открыт'))
  }
  job.onerror = () => {
    if (worker === job) {
      finish()
      notify(t('File could not be read.', 'Не удалось прочитать файл.'), true)
    }
  }
  try {
    const buffer = await file.arrayBuffer()
    if (worker === job) job.postMessage({ buffer, separator }, [buffer])
  } catch {
    job.onerror()
  }
}
$('file').onchange = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (file) replaceWith(() => read(file))
}
document.ondragover = (e) => {
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault()
    if (!modal.open) $('drop').hidden = false
  }
}
document.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').hidden = true
}
document.ondrop = (e) => {
  e.preventDefault()
  $('drop').hidden = true
  if (modal.open) return
  if (e.dataTransfer.files.length !== 1) return notify(t('Choose one file at a time', 'Выбери один файл'), true)
  const file = e.dataTransfer.files[0]
  replaceWith(() => read(file))
}
document.onchange = (e) => {
  const el = e.target
  if (el.dataset.step) {
    steps[el.dataset.step] = el.checked
    updatePreview()
    return
  }
  switch (el.id) {
    case 'axisX':
      x = +el.value
      paintChart()
      break
    case 'axisY':
      y = +el.value
      paintChart()
      break
    case 'group':
      colorBy = +el.value
      paintChart()
      break
    case 'issue':
      issue = el.value
      page = 0
      renderRows()
      break
    case 'delimiter':
      separator = el.value
      break
  }
}
document.oninput = (e) => {
  if (e.target.id === 'search') {
    query = e.target.value
    page = 0
    renderRows()
  }
}
document.onclick = (e) => {
  const el = e.target.closest('[data-do]')
  if (!el) return
  const { do: action, index, key } = el.dataset
  const i = Number(index)
  switch (action) {
    case 'close':
      modal.close()
      break
    case 'lang':
      ru = !ru
      location.hash = t('en', 'ru')
      render()
      break
    case 'help':
    case 'rules':
      guide()
      break
    case 'open':
      modal.close()
      $('file').click()
      break
    case 'reset':
      modal.close()
      replaceWith(demo)
      break
    case 'export':
      showExport()
      break
    case 'report':
      save(JSON.stringify(analysis.summary, null, 2) + '\n', 'rowloom-summary.json', 'application/json')
      break
    case 'download': {
      if (view === 'rows' && !filtered.length) return
      const data = $('subset')?.checked ? filtered.map((i) => rows[i]) : rows
      save(
        '\uFEFF' + serializeCSV(headers, data, delimiter, $('safe').checked),
        'rowloom-export.' + (delimiter === '\t' ? 'tsv' : 'csv'),
        'text/csv;charset=utf-8',
      )
      break
    }
    case 'grid':
    case 'rows':
    case 'clean':
      if (view !== action) switchView(action)
      break
    case 'issue':
      switchView('rows', key)
      break
    case 'flagged':
      switchView('rows', 'flagged')
      break
    case 'column':
      details(i)
      break
    case 'showDist':
      modal.close()
      x = i
      mode = 'hist'
      render()
      window.scrollTo(0, 0)
      break
    case 'hist':
      mode = 'hist'
      render()
      break
    case 'scatter':
      resetAxes()
      render()
      break
    case 'sort':
      reverse = sort === i ? !reverse : false
      sort = i
      page = 0
      renderRows()
      $('tableHead').querySelectorAll('button')[i].focus({ preventScroll: true })
      break
    case 'prev':
    case 'next':
      page += action === 'prev' ? -1 : 1
      renderRows()
      document.querySelector('.scroll').scrollTop = 0
      break
    case 'edit':
      editRow(i)
      break
    case 'commitRow':
      commitRow(i)
      break
    case 'undo':
      rows = undoStack.pop()
      recompute()
      break
    case 'apply':
      if (preview?.rows.length) commit(preview.rows)
      break
  }
}
demo()
