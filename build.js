import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const modules = ['csv', 'profile', 'clean']
  .map((name) => read(`src/${name}.js`).replace(/^export /gm, ''))
  .join('\n')
const core = `function library(){\n${modules}\nreturn {parseCSV,serializeCSV,parseNumber,correlation,profile,clean}\n}`
const script = [core, read('src/chart.js'), read('src/app.js')].join('\n')
const style = read('src/style.css')
const demo = JSON.stringify(read('fixtures/bike_trips.csv')).replaceAll('<', '\\u003c')
if (/<\/(script|style)/i.test(script + style)) throw Error('Unexpected closing tag')
const hash = createHash('sha256').update(script).digest('base64')
const html = read('src/index.html').replace(
  /{{(style|script|hash|demo)}}/g,
  (_, k) => ({ style, script, hash, demo })[k],
)
mkdirSync('docs', { recursive: true })
writeFileSync('docs/index.html', html)
console.log(`Built docs/index.html · ${Math.round(Buffer.byteLength(html) / 1024)} KiB`)
