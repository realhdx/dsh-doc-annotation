// Mirrors prefersChinese() from client.js: Chinese only for a zh UI or zh system.
function prefersChinese({ htmlLang = '', languages = [] }) {
  const html = String(htmlLang ?? '').toLowerCase()
  if (html !== '') return html.startsWith('zh')
  const langs = languages.length > 0 ? languages : ['']
  return String(langs[0] ?? '').toLowerCase().startsWith('zh')
}

const cases = [
  ['html zh-CN', { htmlLang: 'zh-CN', languages: ['en-US'] }, true],
  ['html en', { htmlLang: 'en', languages: ['zh-CN'] }, false],
  ['html ja', { htmlLang: 'ja', languages: ['zh-CN'] }, false],
  ['no html, zh system', { htmlLang: '', languages: ['zh-CN', 'en'] }, true],
  ['no html, en system', { htmlLang: '', languages: ['en-US', 'zh-CN'] }, false],
  ['no html, empty', { htmlLang: '', languages: [] }, false],
]

let failed = 0
for (const [name, input, expected] of cases) {
  const actual = prefersChinese(input)
  const ok = actual === expected
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: got ${actual}, expected ${expected}`)
}
console.log(failed === 0 ? 'LANGUAGE_CHECK: PASS' : `LANGUAGE_CHECK: FAIL (${failed})`)
process.exit(failed === 0 ? 0 : 1)

