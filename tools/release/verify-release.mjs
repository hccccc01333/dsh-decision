#!/usr/bin/env node
/**
 * Verify a DSH Decision release tarball against release-manifest.json and
 * SHA256SUMS.txt, and check the required package entries.
 *
 * Usage: node tools/release/verify-release.mjs [path-to-tarball]
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(scriptDir, '..', '..')
const releaseDir = join(repoRoot, 'release')
const manifestPath = join(releaseDir, 'release-manifest.json')
const sumsPath = join(releaseDir, 'SHA256SUMS.txt')

const REQUIRED_ENTRIES = [
  'package/package.json',
  'package/index.js',
  'package/client.js',
  'package/cordis.patch.yml',
]

const errors = []
const checks = {}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function fail(message) {
  errors.push(message)
}

function check(condition, message, detail) {
  if (!condition) fail(message)
  return detail ?? Boolean(condition)
}

function listTarEntries(tarball) {
  const result = spawnSync('tar', ['-tzf', tarball], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
  })
  if (result.error) throw new Error(`tar -tzf failed to start: ${result.error.message}`)
  if (result.status !== 0) {
    throw new Error(`tar -tzf failed (exit ${result.status}): ${(result.stderr || '').trim()}`)
  }
  return result.stdout
    .split(/\r?\n/)
    .map(line => line.trim().replaceAll('\\', '/'))
    .filter(Boolean)
}

function parseSums(text) {
  const entries = new Map()
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const match = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/)
    if (!match) {
      fail(`SHA256SUMS.txt has an unparseable line: ${line}`)
      continue
    }
    entries.set(match[2].replaceAll('\\', '/'), match[1].toLowerCase())
  }
  return entries
}

try {
  if (!existsSync(manifestPath)) {
    throw new Error(`manifest not found: ${manifestPath}`)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  checks.manifestParsed = true

  for (const field of ['name', 'version', 'commit', 'dshVersionRange', 'createdAt', 'tarball', 'sha256', 'files']) {
    check(manifest[field] !== undefined && manifest[field] !== null && manifest[field] !== '', `manifest is missing field: ${field}`)
  }
  check(/^[0-9a-f]{64}$/.test(String(manifest.sha256 || '')), 'manifest.sha256 is not a lowercase 64-hex digest')
  check(!Number.isNaN(Date.parse(manifest.createdAt)), 'manifest.createdAt is not a valid timestamp')
  check(Array.isArray(manifest.files), 'manifest.files must be an array')

  const tarball = resolve(process.argv[2] || join(releaseDir, manifest.tarball || ''))
  const tarballName = manifest.tarball || tarball
  if (!existsSync(tarball)) {
    throw new Error(`tarball not found: ${tarball}`)
  }
  checks.tarballPath = tarball

  const actualHash = sha256File(tarball)
  checks.sha256 = actualHash
  check(actualHash === manifest.sha256, `tarball sha256 ${actualHash} does not match manifest ${manifest.sha256}`)
  const actualSize = statSync(tarball).size
  checks.sizeBytes = actualSize
  if (manifest.sizeBytes !== undefined) {
    check(actualSize === manifest.sizeBytes, `tarball size ${actualSize} does not match manifest ${manifest.sizeBytes}`)
  }

  if (!existsSync(sumsPath)) {
    fail(`SHA256SUMS.txt not found: ${sumsPath}`)
  } else {
    const sums = parseSums(readFileSync(sumsPath, 'utf8'))
    const sumHash = sums.get(tarballName) ?? sums.get(manifest.tarball) ?? sums.get(tarball)
    checks.sha256sums = sumHash ?? null
    check(Boolean(sumHash), `SHA256SUMS.txt has no entry for ${tarballName}`)
    if (sumHash) {
      check(sumHash === actualHash, `SHA256SUMS.txt hash ${sumHash} does not match tarball ${actualHash}`)
    }
  }

  const entries = listTarEntries(tarball)
  checks.entries = entries
  const present = new Set(entries)
  const missing = REQUIRED_ENTRIES.filter(entry => !present.has(entry))
  check(missing.length === 0, `tarball is missing required entries: ${missing.join(', ')}`)

  const unsafe = entries.filter(entry => entry.startsWith('/') || entry.split('/').includes('..'))
  check(unsafe.length === 0, `tarball contains unsafe paths: ${unsafe.join(', ')}`)

  if (Array.isArray(manifest.files)) {
    const manifestFiles = new Set(manifest.files)
    const notInTar = [...manifestFiles].filter(entry => !present.has(entry))
    const notInManifest = entries.filter(entry => !manifestFiles.has(entry))
    check(notInTar.length === 0, `manifest.files lists entries not in tarball: ${notInTar.join(', ')}`)
    check(notInManifest.length === 0, `tarball contains entries not listed in manifest.files: ${notInManifest.join(', ')}`)
  }

  checks.requiredEntries = REQUIRED_ENTRIES
  checks.ok = errors.length === 0
} catch (error) {
  errors.push(error.message)
  checks.ok = false
}

const report = {
  ok: errors.length === 0,
  manifest: manifestPath,
  checks,
  errors,
}
console.log(JSON.stringify(report, null, 2))
process.exitCode = report.ok ? 0 : 1
