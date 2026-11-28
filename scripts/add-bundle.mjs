import { readFileSync, writeFileSync } from 'node:fs'
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const b = pkg.dsh.profile.bundles
if (!b.includes('dsh-skillclaw')) b.push('dsh-skillclaw')
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n')
console.log('bundles:', JSON.stringify(b))
