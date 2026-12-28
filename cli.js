import { open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { parseArgs } from 'node:util'
import { parseCSV } from './src/csv.js'
import { profile } from './src/profile.js'

const help = `Usage: node cli.js file.csv [--strict] [--json] [--delimiter auto|comma|tab|semicolon|pipe]
Only aggregate counts are printed. --strict exits 1 for any flagged row. Input errors exit 2.`
async function run() {
  let args
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        strict: { type: 'boolean' },
        json: { type: 'boolean' },
        help: { type: 'boolean' },
        delimiter: { type: 'string', default: 'auto' },
      },
    })
  } catch {
    throw Error(help)
  }
  const { values, positionals } = args
  if (values.help) {
    console.log(help)
    return 0
  }
  if (positionals.length !== 1) throw Error(help)
  const max = 10 * 1024 * 1024
  let input
  try {
    const file = await open(positionals[0], constants.O_RDONLY | constants.O_NONBLOCK)
    try {
      const stat = await file.stat()
      if (!stat.isFile() || stat.size > max) throw Error()
      const { size } = stat
      const bytes = Buffer.alloc(size + 1)
      let loaded = 0
      while (loaded < bytes.length) {
        const { bytesRead } = await file.read(bytes, loaded, bytes.length - loaded, loaded)
        if (!bytesRead) break
        loaded += bytesRead
      }
      if (loaded !== size) throw Error()
      input = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size))
    } finally {
      await file.close()
    }
  } catch {
    throw Error('Expected a readable UTF-8 file up to 10 MiB.')
  }
  let summary
  try {
    const { headers, rows } = parseCSV(input, values.delimiter)
    summary = profile(headers, rows).summary
  } catch (err) {
    throw Error(
      `Invalid CSV${Number.isInteger(err.row) ? ' at record ' + err.row : ''}. Check encoding, delimiter, quoting and size limits.`,
    )
  }
  console.log(
    values.json
      ? JSON.stringify(summary)
      : Object.entries(summary)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n'),
  )
  return values.strict && summary.flagged ? 1 : 0
}
try {
  process.exitCode = await run()
} catch (err) {
  console.error(err.message)
  process.exitCode = 2
}
