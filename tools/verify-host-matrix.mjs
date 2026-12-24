#!/usr/bin/env node
/**
 * Verify the host contracts DSH Decision relies on across published DSH
 * 0.3.0-rc.* packages. Downloads package tarballs from npm into a temp dir and
 * searches their shipped type/implementation files for required API markers.
 *
 * Usage: node tools/verify-host-matrix.mjs [--json] [--versions rc.2,rc.3,rc.4,rc.5]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const PACKAGES = ['dsh-agent', 'dsh-tools', 'dsh-llm', 'dsh-session']
const MARKERS = {
  'dsh-agent': [
    ['pre-step waterfall', /agent\/pre-step/],
    ['agent.inject', /\binject\s*\(\s*(?:input|message)\s*:\s*UserMessage/],
    ['agent.steer', /\bsteer\s*\(\s*(?:input|message)\s*:\s*UserMessage/],
    ['agent.followup', /\bfollowup\s*\(\s*(?:input|message)\s*:\s*UserMessage/],
    ['PreStepDecision', /\bPreStepDecision\b/],
  ],
  'dsh-tools': [
    ['pre-execute waterfall', /tools\/pre-execute/],
    ['PreToolDecision', /\bPreToolDecision\b/],
    ['ask decision', /['"]ask['"]/],
    ['deny decision', /['"]deny['"]/],
  ],
  'dsh-llm': [
    ['createUserMessage', /\bcreateUserMessage\b/],
    ['UserMessage', /\bUserMessage\b/],
  ],
  'dsh-session': [
    ['user/message event', /user\/message/],
  ],
}

function parseArgs(argv) {
  const args = { json: false, versions: ['0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5'] }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') args.json = true
    else if (argv[i] === '--versions' && argv[i + 1]) {
      args.versions = argv[i + 1].split(',').map(v => v.trim()).filter(Boolean).map(v => v.startsWith('0.') ? v : `0.3.0-${v}`)
      i += 1
    }
  }
  return args
}

function collectText(dir) {
  let text = ''
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (/\.(d\.ts|ts|js|mjs|cjs|json)$/.test(entry.name) && !entry.name.endsWith('.map')) {
        try {
          text += '\n' + fs.readFileSync(full, 'utf8')
        } catch {
          // Ignore unreadable optional assets.
        }
      }
    }
  }
  return text
}

async function fetchTarball(name, version, cacheDir) {
  const pkgName = `@deepseek-ai/${name}`
  const metadata = await (await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkgName)}/${version}`, { cache: 'no-store' })).json()
  if (!metadata?.dist?.tarball) throw new Error(`missing tarball for ${pkgName}@${version}`)
  const target = path.join(cacheDir, `${name}-${version}`)
  if (fs.existsSync(path.join(target, 'package', 'package.json'))) return target
  const tgz = path.join(cacheDir, `${name}-${version}.tgz`)
  if (!fs.existsSync(tgz)) {
    const res = await fetch(metadata.dist.tarball, { cache: 'no-store' })
    if (!res.ok) throw new Error(`download failed ${pkgName}@${version}: HTTP ${res.status}`)
    fs.writeFileSync(tgz, Buffer.from(await res.arrayBuffer()))
  }
  fs.mkdirSync(target, { recursive: true })
  execFileSync('tar', ['-xzf', tgz, '-C', target], { stdio: 'ignore' })
  return target
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cacheDir = path.join(os.tmpdir(), 'dsh-decision-host-matrix')
  fs.mkdirSync(cacheDir, { recursive: true })
  const matrix = []
  for (const version of args.versions) {
    const row = { version, packages: {}, ok: true }
    for (const name of PACKAGES) {
      try {
        const dir = await fetchTarball(name, version, cacheDir)
        const text = collectText(dir)
        const checks = Object.fromEntries(MARKERS[name].map(([label, pattern]) => [label, pattern.test(text)]))
        row.packages[name] = checks
        if (Object.values(checks).some(value => !value)) row.ok = false
      } catch (error) {
        row.packages[name] = { error: error?.message || String(error) }
        row.ok = false
      }
    }
    matrix.push(row)
  }
  if (args.json) {
    console.log(JSON.stringify(matrix, null, 2))
  } else {
    for (const row of matrix) {
      console.log(`${row.version}: ${row.ok ? 'OK' : 'MISSING/Failed'}`)
      for (const [name, checks] of Object.entries(row.packages)) {
        for (const [label, value] of Object.entries(checks)) {
          console.log(`  ${name} · ${label}: ${value === true ? 'yes' : String(value)}`)
        }
      }
    }
  }
  process.exitCode = matrix.every(row => row.ok) ? 0 : 1
}

await main()
