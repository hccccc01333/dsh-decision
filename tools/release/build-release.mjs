#!/usr/bin/env node
/**
 * Build an installable DSH plugin release.
 *
 * Outputs (all under ./release):
 *   - dsh-decision-<version>.tgz  (pnpm pack when available, tar fallback)
 *   - release-manifest.json
 *   - SHA256SUMS.txt
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(scriptDir, '..', '..')
const releaseDir = join(repoRoot, 'release')
const packagePath = join(repoRoot, 'package.json')
const pkg = JSON.parse(readFileSync(packagePath, 'utf8'))

const REQUIRED_ENTRIES = [
  'package/package.json',
  'package/index.js',
  'package/client.js',
  'package/cordis.patch.yml',
]

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  })
}

function listTarEntries(tarball) {
  const result = run('tar', ['-tzf', tarball], { timeout: 120_000 })
  if (result.error) {
    throw new Error(`tar -tzf failed to start: ${result.error.message}`)
  }
  if (result.status !== 0) {
    throw new Error(`tar -tzf failed (exit ${result.status}): ${(result.stderr || '').trim()}`)
  }
  return result.stdout
    .split(/\r?\n/)
    .map(line => line.trim().replaceAll('\\', '/'))
    .filter(Boolean)
}

function missingRequired(entries) {
  const present = new Set(entries)
  return REQUIRED_ENTRIES.filter(entry => !present.has(entry))
}

function gitCommit() {
  const fromEnv = process.env.GIT_COMMIT || process.env.GITHUB_SHA
  if (fromEnv) return fromEnv
  const result = run('git', ['rev-parse', 'HEAD'], { timeout: 30_000 })
  if (result.status === 0 && result.stdout.trim()) return result.stdout.trim()
  return 'unknown'
}

function pnpmVersion() {
  const result = runPnpm(['--version'], { timeout: 30_000 })
  if (result.status === 0 && result.stdout.trim()) return result.stdout.trim()
  return null
}

function quoteForCmd(value) {
  return /[\s"&|<>^]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

function runPnpm(args, options = {}) {
  if (process.platform !== 'win32') {
    return run('pnpm', args, options)
  }
  const commandLine = ['pnpm', ...args.map(quoteForCmd)].join(' ')
  return run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], options)
}

function packWithPnpm(destinationDir) {
  const args = ['pack', '--pack-destination', destinationDir]
  return runPnpm(args, { timeout: 180_000 })
}

function copyPackageTree(source, destination) {
  const stat = statSync(source)
  if (stat.isDirectory()) {
    mkdirSync(destination, { recursive: true })
    for (const entry of readdirSync(source)) {
      if (entry === 'node_modules' || entry === '.git' || entry === '.DS_Store') continue
      copyPackageTree(join(source, entry), join(destination, entry))
    }
    return
  }
  mkdirSync(dirname(destination), { recursive: true })
  copyFileSync(source, destination)
}

function packWithTar(destinationFile) {
  const stageRoot = mkdtempSync(join(tmpdir(), 'dsh-decision-release-stage-'))
  const packageDir = join(stageRoot, 'package')
  try {
    mkdirSync(packageDir, { recursive: true })
    copyFileSync(packagePath, join(packageDir, 'package.json'))

    const files = Array.isArray(pkg.files) ? pkg.files : []
    for (const entry of files) {
      if (entry === 'package.json' || entry === '.' || entry === './') continue
      const source = join(repoRoot, entry)
      if (!existsSync(source)) {
        throw new Error(`package.json files entry does not exist: ${entry}`)
      }
      const destination = join(packageDir, entry)
      copyPackageTree(source, destination)
    }

    const result = run(
      'tar',
      ['-czf', destinationFile, '-C', stageRoot, 'package'],
      { timeout: 180_000 },
    )
    if (result.error) {
      throw new Error(`tar -czf failed to start: ${result.error.message}`)
    }
    if (result.status !== 0) {
      throw new Error(`tar -czf failed (exit ${result.status}): ${(result.stderr || '').trim()}`)
    }
  } finally {
    rmSync(stageRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

function build() {
  if (!pkg.name || !pkg.version) {
    throw new Error('package.json must contain name and version')
  }

  mkdirSync(releaseDir, { recursive: true })
  const tarballName = `dsh-decision-${pkg.version}.tgz`
  const tarballPath = join(releaseDir, tarballName)
  rmSync(tarballPath, { force: true })

  let buildMethod = null
  let packOutput = ''
  let packError = ''
  const forceTar = process.env.DSH_RELEASE_FORCE_TAR === '1'
  const packTemp = mkdtempSync(join(tmpdir(), 'dsh-decision-release-pack-'))
  try {
    if (forceTar) {
      packError = 'forced by DSH_RELEASE_FORCE_TAR=1'
    } else {
      const packed = packWithPnpm(packTemp)
      if (packed.error) {
        packError = packed.error.message
      } else if (packed.status !== 0) {
        packError = `exit ${packed.status}: ${(packed.stderr || packed.stdout || '').trim()}`
      } else {
        packOutput = (packed.stdout || '').trim()
        const produced = readdirSync(packTemp).filter(name => name.endsWith('.tgz'))
        if (produced.length === 1) {
          const candidate = join(packTemp, produced[0])
          const entries = listTarEntries(candidate)
          const missing = missingRequired(entries)
          if (missing.length === 0) {
            copyFileSync(candidate, tarballPath)
            buildMethod = 'pnpm-pack'
          } else {
            packError = `pnpm pack output is missing required entries: ${missing.join(', ')}`
          }
        } else {
          packError = `pnpm pack produced ${produced.length} tarballs instead of one`
        }
      }
    }
  } finally {
    rmSync(packTemp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }

  if (!buildMethod) {
    packWithTar(tarballPath)
    buildMethod = 'system-tar'
  }

  const entries = listTarEntries(tarballPath)
  const missing = missingRequired(entries)
  if (missing.length > 0) {
    throw new Error(`release tarball is missing required entries: ${missing.join(', ')}`)
  }

  const hash = sha256File(tarballPath)
  const sizeBytes = statSync(tarballPath).size
  const epoch = process.env.SOURCE_DATE_EPOCH
  const createdMs = epoch && Number.isFinite(Number(epoch)) ? Number(epoch) * 1000 : Date.now()
  const createdAt = new Date(createdMs).toISOString()

  const manifest = {
    schemaVersion: 1,
    name: pkg.name,
    version: pkg.version,
    commit: gitCommit(),
    dshVersionRange: pkg.engines?.dsh ?? 'unspecified',
    createdAt,
    tarball: tarballName,
    sha256: hash,
    sizeBytes,
    files: entries.sort(),
    build: {
      method: buildMethod,
      pnpm: buildMethod === 'pnpm-pack' ? pnpmVersion() : null,
      node: process.version,
    },
  }

  writeFileSync(
    join(releaseDir, 'release-manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  )
  writeFileSync(
    join(releaseDir, 'SHA256SUMS.txt'),
    `${hash}  ${tarballName}\n`,
    'utf8',
  )

  return {
    ok: true,
    tarball: relative(repoRoot, tarballPath).replaceAll(sep, '/'),
    sha256: hash,
    sizeBytes,
    version: pkg.version,
    commit: manifest.commit,
    dshVersionRange: manifest.dshVersionRange,
    buildMethod,
    pnpmOutput: packOutput,
    packFallbackReason: buildMethod === 'system-tar' ? packError : null,
  }
}

try {
  const result = build()
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: error.message }, null, 2))
  process.exitCode = 1
}
