#!/usr/bin/env node
/**
 * End-to-end isolated release smoke test for @rainfun/dsh-decision.
 *
 * Creates a fresh web profile, installs the release tarball, boots the DSH
 * web server, verifies the auth flow, page boot payload, and Decision health
 * endpoint, then removes the plugin and deletes only the profile created here.
 *
 * Usage:
 *   node tools/release-smoke.mjs [path-to-tarball]
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const releaseDir = join(repoRoot, 'release')
const dshInstallDir = process.env.DSH_INSTALL_DIR || ''
const cli = dshInstallDir ? join(dshInstallDir, 'lib', 'bin.js') : ''
const dshHome = resolve(process.env.DSH_HOME || join(homedir(), '.dsh'))
const profilesDir = join(dshHome, 'profiles')
const pluginName = '@rainfun/dsh-decision'

const report = {
  ok: false,
  startedAt: new Date().toISOString(),
  profile: null,
  profileDir: null,
  tarball: null,
  checks: {},
  cleanup: {},
  errors: [],
}

let profileName = null
let profileDir = null
let profileCreatedByThisRun = false
let serverChild = null
let pluginInstalled = false

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function stripAnsi(text) {
  return String(text).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
}

function tail(text, max = 2000) {
  const value = String(text || '')
  return value.length > max ? value.slice(-max) : value
}

function runCli(args, timeout = 120_000) {
  const startedAt = Date.now()
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: repoRoot,
    env: process.env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout,
    windowsHide: true,
  })
  return {
    args,
    status: result.status,
    signal: result.signal,
    error: result.error?.message ?? null,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    ms: Date.now() - startedAt,
  }
}

function readProfilePackage() {
  const packagePath = join(profileDir, 'package.json')
  if (!existsSync(packagePath)) return null
  try {
    return JSON.parse(readFileSync(packagePath, 'utf8'))
  } catch (error) {
    throw new Error(`profile package.json is not valid JSON: ${error.message}`)
  }
}

function bundlesOf(profilePackage) {
  const bundles = profilePackage?.dsh?.profile?.bundles
  return Array.isArray(bundles) ? bundles : []
}

function cliFailure(label, result) {
  const parts = [`${label} failed`]
  if (result.status !== null && result.status !== undefined) parts.push(`exit ${result.status}`)
  if (result.signal) parts.push(`signal ${result.signal}`)
  if (result.error) parts.push(result.error)
  const detail = tail(result.stderr || result.stdout, 1500)
  if (detail) parts.push(detail)
  return parts.join(': ')
}

function findTarball() {
  const fromArg = process.argv[2] ? resolve(process.argv[2]) : null
  if (fromArg) return fromArg
  const manifestPath = join(releaseDir, 'release-manifest.json')
  if (!existsSync(manifestPath)) {
    throw new Error(`release manifest not found: ${manifestPath}. Run tools/release/build-release.mjs first.`)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (!manifest.tarball) throw new Error('release-manifest.json has no tarball field')
  return resolve(releaseDir, manifest.tarball)
}

function uniqueProfileName() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const name = `decision-release-${Date.now()}${attempt ? `-${attempt}` : ''}`
    if (!existsSync(join(profilesDir, name))) return name
  }
  throw new Error('could not allocate a fresh profile name')
}

async function waitForServerUrl(child, getOutput, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`DSH server exited before printing a URL (exit ${child.exitCode}): ${tail(getOutput(), 1500)}`)
    }
    const match = stripAnsi(getOutput()).match(/https?:\/\/[^\s]+?\?token=[^\s]+/)
    if (match) return match[0]
    await delay(100)
  }
  throw new Error(`DSH server did not print a URL within ${timeoutMs}ms: ${tail(getOutput(), 1500)}`)
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) })
}

function setCookiesFrom(response) {
  if (typeof response.headers.getSetCookie === 'function') {
    return response.headers.getSetCookie()
  }
  const single = response.headers.get('set-cookie')
  return single ? [single] : []
}

async function terminateServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return { wasRunning: false, exitCode: child?.exitCode ?? null, signalCode: child?.signalCode ?? null }
  }
  const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })))
  child.kill()
  const first = await Promise.race([
    exited,
    delay(5000).then(() => 'timeout'),
  ])
  if (first === 'timeout') {
    child.kill('SIGKILL')
    await Promise.race([exited, delay(2000)])
  }
  return { wasRunning: true, exitCode: child.exitCode, signalCode: child.signalCode }
}

async function cleanup() {
  if (serverChild) {
    try {
      report.cleanup.server = await terminateServer(serverChild)
    } catch (error) {
      report.errors.push(`server cleanup failed: ${error.message}`)
    }
    serverChild = null
  }

  if (profileCreatedByThisRun && profileDir) {
    try {
      rmSync(profileDir, {
        recursive: true,
        force: true,
        maxRetries: 20,
        retryDelay: 250,
      })
      report.cleanup.profileDirRemoved = !existsSync(profileDir)
      if (existsSync(profileDir)) {
        report.errors.push(`profile directory still exists after cleanup: ${profileDir}`)
      }
    } catch (error) {
      report.cleanup.profileDirRemoved = false
      report.errors.push(`profile cleanup failed: ${error.message}`)
    }
  } else {
    report.cleanup.profileDirRemoved = !profileDir || !existsSync(profileDir)
  }
}

async function main() {
  if (!cli || !existsSync(cli)) {
    throw new Error(`DSH CLI not found. Set DSH_INSTALL_DIR and ensure $DSH_INSTALL_DIR/lib/bin.js exists. Current value: ${dshInstallDir || '<empty>'}`)
  }

  const tarball = findTarball()
  if (!existsSync(tarball)) throw new Error(`release tarball not found: ${tarball}`)
  report.tarball = tarball

  profileName = uniqueProfileName()
  profileDir = join(profilesDir, profileName)
  report.profile = profileName
  report.profileDir = profileDir

  // 1. Create a fresh web profile from the shipped default template.
  const create = runCli(
    ['--profile', profileName, '--from-default-profile', 'web', '--dump-config'],
    90_000,
  )
  report.checks.createProfile = {
    exitCode: create.status,
    ms: create.ms,
    stdoutBytes: create.stdout.length,
    stderrTail: tail(create.stderr, 500) || undefined,
  }
  if (existsSync(profileDir)) profileCreatedByThisRun = true
  if (!existsSync(profileDir)) throw new Error(cliFailure('profile creation', create))
  if (!existsSync(join(profileDir, 'package.json'))) {
    throw new Error(`profile was created without package.json: ${profileDir}`)
  }
  const initialBundles = bundlesOf(readProfilePackage())
  report.checks.createProfile.bundles = initialBundles
  if (!initialBundles.includes('@deepseek-ai/dsh-base') || !initialBundles.includes('@deepseek-ai/dsh-web-app')) {
    throw new Error(`fresh web profile has unexpected bundles: ${JSON.stringify(initialBundles)}`)
  }

  // 2. Install the release tarball through the DSH plugin command.
  const add = runCli(['plugin', '--profile', profileName, 'add', tarball], 180_000)
  report.checks.install = {
    exitCode: add.status,
    ms: add.ms,
    stderrTail: tail(add.stderr, 500) || undefined,
  }
  if (add.status !== 0) throw new Error(cliFailure('plugin add', add))
  const installedPackage = readProfilePackage()
  const installedBundles = bundlesOf(installedPackage)
  const dependency = installedPackage?.dependencies?.[pluginName] ?? null
  report.checks.install.dependency = dependency
  report.checks.install.bundles = installedBundles
  if (!dependency) throw new Error(`profile dependencies do not contain ${pluginName}`)
  if (!installedBundles.includes(pluginName)) {
    throw new Error(`profile bundles do not include ${pluginName} after install`)
  }
  pluginInstalled = true

  // 3. Boot the profile with an ephemeral port and capture the authenticated URL.
  const serverStartedAt = Date.now()
  let stdout = ''
  let stderr = ''
  serverChild = spawn(
    process.execPath,
    [cli, '--profile', profileName, '--no-open', '--port', '0'],
    {
      cwd: repoRoot,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  serverChild.stdout.setEncoding('utf8')
  serverChild.stderr.setEncoding('utf8')
  serverChild.stdout.on('data', chunk => { stdout += chunk })
  serverChild.stderr.on('data', chunk => { stderr += chunk })
  report.checks.server = {
    pid: serverChild.pid,
    args: ['--profile', profileName, '--no-open', '--port', '0'],
  }

  const authUrl = await waitForServerUrl(serverChild, () => `${stdout}\n${stderr}`, 20_000)
  report.checks.server.startupMs = Date.now() - serverStartedAt
  const parsedAuthUrl = new URL(authUrl)
  report.checks.server.port = Number(parsedAuthUrl.port)
  report.checks.server.origin = parsedAuthUrl.origin

  // 4. Exchange the launch token for the browser-session cookie.
  let authResponse = null
  const authDeadline = Date.now() + 10_000
  while (Date.now() < authDeadline) {
    if (serverChild.exitCode !== null) {
      throw new Error(`DSH server exited during auth exchange (exit ${serverChild.exitCode}): ${tail(stderr || stdout, 1500)}`)
    }
    try {
      authResponse = await fetchWithTimeout(authUrl, { redirect: 'manual' }, 5000)
      if ([200, 301, 302, 303, 307, 308].includes(authResponse.status)) break
    } catch {
      // Server is still settling; retry until the auth deadline.
    }
    await delay(250)
  }
  if (!authResponse) throw new Error('auth URL did not return a response within 10s')

  const setCookies = setCookiesFrom(authResponse)
  const cookieHeader = setCookies.map(value => value.split(';')[0].trim()).filter(Boolean).join('; ')
  report.checks.auth = {
    status: authResponse.status,
    location: authResponse.headers.get('location') ?? null,
    cookieCount: setCookies.length,
  }
  if (![200, 301, 302, 303, 307, 308].includes(authResponse.status)) {
    throw new Error(`auth exchange returned HTTP ${authResponse.status}`)
  }
  if (!cookieHeader) throw new Error('auth exchange did not issue a session cookie')

  // 5. Fetch the boot page with the cookie and confirm the plugin client bundle is in the boot payload.
  const pageUrl = new URL('./', authUrl).href
  const pageResponse = await fetchWithTimeout(pageUrl, {
    headers: { cookie: cookieHeader, accept: 'text/html' },
    redirect: 'manual',
  }, 10_000)
  const html = await pageResponse.text()
  const bootMarker = '__DSH_BOOT__'
  const clientMarker = '@rainfun/dsh-decision/client.js'
  const hasBootPayload = html.includes(bootMarker)
  const hasDecisionClient = html.includes(clientMarker)
  report.checks.page = {
    url: pageUrl,
    status: pageResponse.status,
    bytes: Buffer.byteLength(html, 'utf8'),
    hasBootPayload,
    clientBundleInBootPayload: hasDecisionClient,
  }
  if (pageResponse.status !== 200) throw new Error(`boot page returned HTTP ${pageResponse.status}`)
  if (!hasBootPayload) throw new Error('boot page does not contain __DSH_BOOT__')
  if (!hasDecisionClient) throw new Error(`boot payload does not contain ${clientMarker}`)

  // 6. Verify the Decision health endpoint with the same authenticated session.
  const healthUrl = new URL('api/decision/health', pageUrl).href
  const healthResponse = await fetchWithTimeout(healthUrl, {
    headers: { cookie: cookieHeader, accept: 'application/json' },
  }, 10_000)
  const healthText = await healthResponse.text()
  let healthBody = null
  try {
    healthBody = JSON.parse(healthText)
  } catch {
    // Recorded below with the raw body.
  }
  report.checks.health = {
    url: healthUrl,
    status: healthResponse.status,
    body: healthBody ?? tail(healthText, 1000),
  }
  if (healthResponse.status !== 200) throw new Error(`health endpoint returned HTTP ${healthResponse.status}: ${tail(healthText, 1000)}`)
  if (!healthBody || healthBody.ok !== true) throw new Error(`health endpoint did not return ok:true: ${tail(healthText, 1000)}`)
  if (healthBody.name !== 'dsh-decision') throw new Error(`health endpoint returned unexpected name: ${JSON.stringify(healthBody.name)}`)

  // 7. Terminate only the server child we spawned.
  report.cleanup.server = await terminateServer(serverChild)
  serverChild = null
  report.checks.server.exitCode = report.cleanup.server.exitCode

  // 8. Remove the plugin and verify the bundle entry is gone.
  const remove = runCli(['plugin', '--profile', profileName, 'remove', pluginName], 180_000)
  const removedPackage = readProfilePackage()
  const removedBundles = bundlesOf(removedPackage)
  const removedDependency = removedPackage?.dependencies?.[pluginName] ?? null
  report.checks.removePlugin = {
    exitCode: remove.status,
    ms: remove.ms,
    bundles: removedBundles,
    dependency: removedDependency,
    stderrTail: tail(remove.stderr, 500) || undefined,
  }
  if (remove.status !== 0) throw new Error(cliFailure('plugin remove', remove))
  if (removedBundles.includes(pluginName)) {
    throw new Error(`profile bundles still include ${pluginName} after remove`)
  }
  if (removedDependency) {
    throw new Error(`profile dependencies still contain ${pluginName} after remove`)
  }
  pluginInstalled = false

  report.ok = true
}

try {
  await main()
} catch (error) {
  report.errors.push(error.message)
} finally {
  await cleanup()
  if (report.errors.length > 0) report.ok = false
  report.finishedAt = new Date().toISOString()
  console.log(JSON.stringify(report, null, 2))
  process.exitCode = report.ok && report.errors.length === 0 ? 0 : 1
}
