// Fails when client.js contains Chinese UI copy that is not routed through
// L('中文', 'English') and not part of the ZH dictionary.
import fs from 'node:fs';
import path from 'node:path';

const file = process.argv[2] ?? path.join(import.meta.dirname, '..', 'client.js');
const text = fs.readFileSync(file, 'utf8');
const lines = text.split('\n');
const zhStart = lines.findIndex(line => line.includes('const ZH = {'));
const enStart = lines.findIndex(line => line.includes('const EN = {'));
const helperAt = lines.findIndex(line => line.includes('const L = '));
if (zhStart < 0 || enStart < 0 || helperAt < 0) {
  console.log('I18N_CHECK: FAIL (dictionary or L helper not found)');
  process.exit(1);
}
const body = lines.slice(helperAt + 1).join('\n');
const stripped = body
  .replace(/L\('(?:[^'\\]|\\.)*',\s*'/g, "L('EN', '")
  .replace(/L\(`(?:[^`\\]|\\.)*`,\s*`/g, 'L(`EN`, `');
const left = [];
const literal = /(`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*')/g;
for (const [index, line] of stripped.split('\n').entries()) {
  if (!/[\u4e00-\u9fff]/.test(line)) continue;
  let match;
  literal.lastIndex = 0;
  while ((match = literal.exec(line)) !== null) {
    if (/[\u4e00-\u9fff]/.test(match[1])) left.push(`${index + 1}: ${match[1].slice(0, 70)}`);
  }
}
if (left.length > 0) {
  console.log(`I18N_CHECK: FAIL (${left.length} literal(s) bypass L)`);
  for (const row of left) console.log('  ' + row);
  process.exit(1);
}
console.log('I18N_CHECK: PASS');
