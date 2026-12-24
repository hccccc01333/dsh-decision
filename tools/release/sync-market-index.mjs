#!/usr/bin/env node
/**
 * Sync market/index.json to the npm-published version in package.json.
 * Verifies the npm tarball SHA-256 matches release/release-manifest.json before
 * writing; refuses to pin an unpublished or mismatched version.
 *
 * Usage: node tools/release/sync-market-index.mjs [--check] [--commit]
 */
import fs from 'node:fs'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'

const checkOnly = process.argv.includes('--check')
const commit = process.argv.includes('--commit')
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const version = pkg.version
const manifest = JSON.parse(fs.readFileSync('release/release-manifest.json', 'utf8'))
const registry = await (await fetch(`https://registry.npmjs.org/@rainfun%2Fdsh-decision?t=${Date.now()}`, { cache: 'no-store' })).json()
const v = registry.versions?.[version]
if (!v) {
  console.error(`npm registry does not list ${version} yet (latest=${registry['dist-tags']?.latest})`)
  process.exit(1)
}
const buf = Buffer.from(await (await fetch(v.dist.tarball, { cache: 'no-store' })).arrayBuffer())
const sha = crypto.createHash('sha256').update(buf).digest('hex')
if (sha !== manifest.sha256) {
  console.error(`npm tarball SHA mismatch: npm=${sha} manifest=${manifest.sha256}`)
  process.exit(1)
}
const path = 'market/index.json'
const idx = JSON.parse(fs.readFileSync(path, 'utf8'))
const plugin = idx.plugins[0]
const ts = Math.floor(new Date(registry.time[version]).getTime() / 1000)
const current = plugin.versions?.[0] || {}
if (current.version === version && current.publishTimestamp === ts && current.source?.type === 'npm') {
  console.log(`market index already synced to ${version} (${sha})`)
  process.exit(0)
}
if (checkOnly) {
  console.log(`would update market index ${current.version} -> ${version} (timestamp ${ts}, sha ${sha})`)
  process.exit(0)
}
plugin.versions = [{ version, publishTimestamp: ts, source: { type: 'npm' }, engines: { dsh: '^0.3.0-rc.2' } }]
fs.writeFileSync(path, JSON.stringify(idx, null, 2) + '\n')
console.log(`updated market index to ${version} (${sha})`)
if (commit) {
  execFileSync('git', ['add', path, 'README.md', 'README.zh.md'], { stdio: 'inherit' })
  execFileSync('git', ['commit', '-m', `Update market index to npm-published ${version}`], { stdio: 'inherit' })
  execFileSync('git', ['push', 'origin', 'main'], { stdio: 'inherit' })
}
