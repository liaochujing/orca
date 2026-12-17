#!/usr/bin/env node
// Overlay this fork's server JavaScript onto the official `orca-server-linux-x64.tar.gz` of the
// same version, the way stage-win-patch.py overlays desktop JS onto official Windows binaries.
// Everything that is not JavaScript (pinned Node, orca-terminal-host, provider exec, node-pty,
// watcher, ripgrep, the mobile web page) stays byte-identical to the official tarball.
//
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/custom/stage-server-patch.mjs \
//     --base <official tar.gz> --base-sha256 <hex> --out-dir <dir>
//
// Prints one JSON line: { archive, sha256, version, commit, orcadVersion, officialOrcadVersion }.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { build } from 'esbuild'
import { c as createTar } from 'tar'
import {
  ORCAD_BUNDLE_PLUGINS,
  ORCAD_CHILD_ENTRY_POINTS,
  ORCAD_COMMONJS_MODULE_OPTIONS,
  ORCAD_EXTERNAL_MODULES,
  ORCAD_SERVER_BUILD_TARGET,
  buildOrcadCli,
  buildOrcadEntry,
  buildOrcadLauncher,
  orcadChildOutputFilename
} from '../../config/scripts/orcad-distribution/server-bundle/orcad-entry-build.mjs'
import { computeOrcadFullVersion } from '../../config/scripts/orcad-distribution/server-bundle/orcad-artifact-version.mjs'
import { smokeProfileStateWorkers } from '../../config/scripts/orcad-distribution/server-bundle/profile-state-worker-smoke.mjs'
import { smokeForeignSqliteReaderWorker } from '../../config/scripts/orcad-distribution/server-bundle/foreign-sqlite-reader-worker-smoke.mjs'
import { smokeSessionScannerService } from '../../config/scripts/orcad-distribution/server-bundle/session-scanner-service-smoke.mjs'
import { resolveBuildSourceCommit } from '../../config/scripts/build-identity/build-source-commit.mjs'
import {
  ORCAD_CLI_ENTRY_FILENAME,
  ORCAD_CLI_PACKAGE_FILENAME,
  ORCAD_LAUNCHER_FILENAME,
  ORCAD_NODE_RUNTIME_MARKER_FILENAME,
  ORCAD_SERVER_ENTRY_FILENAME,
  ORCAD_SERVER_TARGET_FILENAME,
  ORCAD_VERSION_FILENAME,
  orcadNodeRuntimeRelativePath
} from '../../src/shared/remote-runtime/orcad-distribution/orcad-artifacts.ts'
import { NODE_RUNTIME_ASSETS } from '../../src/shared/node-runtime/node-runtime-pin.ts'

const ROOT = resolve(import.meta.dirname, '../..')
const TARGET = 'linux-x64-glibc'
const SLOT = 'orcad'
const ASSET = 'orca-server-linux-x64.tar.gz'

function argument(name) {
  const index = process.argv.indexOf(name)
  return index === -1 ? null : (process.argv[index + 1] ?? null)
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function log(message) {
  process.stderr.write(`[stage-server] ${message}\n`)
}

function git(...args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : ''
}

function run(program, args, options = {}) {
  const result = spawnSync(program, args, { encoding: 'utf8', timeout: 120_000, ...options })
  if (result.error || result.status !== 0) {
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.slice(0, 2000)
    throw new Error(
      `${[program, ...args].join(' ')} failed (status=${result.status ?? 'none'} signal=${result.signal ?? 'none'} error=${result.error?.message ?? 'none'})\n${output}`
    )
  }
  return result.stdout
}

function listEntries(dir, base = dir) {
  const entries = []
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  )) {
    const path = join(dir, entry.name)
    entries.push(relative(base, path))
    if (entry.isDirectory()) {
      entries.push(...listEntries(path, base))
    }
  }
  return entries
}

/** Every JavaScript file the official slot ships; each must be rebuilt from this checkout. */
function officialJavaScript(slotDir) {
  const topLevel = readdirSync(slotDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => entry.name)
  return [...topLevel, ORCAD_CLI_ENTRY_FILENAME].sort()
}

// JavaScript the official tarball ships that this overlay deliberately keeps: third-party module
// code (node-pty, watcher), the phone web page, and the packer's fixed serve-selection script.
const KEPT_JAVASCRIPT = [
  /^orcad\/node_modules\//,
  /^orcad\/out\/mobile-web\//,
  /^out\/main\/orcad\/orcad-local-serve-selection-entry\.js$/
]
// Built here but not shipped in the Linux server tarball.
const BUILT_NOT_SHIPPED = new Set(['daemon-relay-entry.js'])

/** Any script in the tree that is neither rebuilt nor knowingly kept means upstream moved code. */
function unexpectedJavaScript(topDir, official) {
  const rebuilt = new Set(official.map((file) => `${SLOT}/${file}`))
  return listEntries(topDir).filter(
    (file) =>
      /\.(?:js|mjs|cjs)$/.test(file) &&
      !rebuilt.has(file) &&
      !KEPT_JAVASCRIPT.some((pattern) => pattern.test(file))
  )
}

// Mirrors build-orcad.mjs's buildForkedChild: flat beside orcad.js under the source basename.
function buildChild(entryPoint, outfile) {
  return build({
    ...ORCAD_COMMONJS_MODULE_OPTIONS,
    entryPoints: [join(ROOT, entryPoint)],
    bundle: true,
    platform: 'node',
    target: ORCAD_SERVER_BUILD_TARGET,
    format: 'cjs',
    outfile,
    external: ORCAD_EXTERNAL_MODULES,
    plugins: ORCAD_BUNDLE_PLUGINS,
    metafile: true,
    minify: true,
    sourcemap: false,
    define: { ...ORCAD_COMMONJS_MODULE_OPTIONS.define, 'process.env.NODE_ENV': '"production"' },
    logLevel: 'error'
  })
}

/** Builds every server entry into jsDir; returns the source files the bundles took in. */
async function buildJavaScript(jsDir) {
  mkdirSync(jsDir, { recursive: true })
  const results = await Promise.all(
    Object.values(ORCAD_CHILD_ENTRY_POINTS).map((entryPoint) =>
      buildChild(entryPoint, join(jsDir, orcadChildOutputFilename(entryPoint)))
    )
  )
  results.push(await buildOrcadEntry(join(jsDir, ORCAD_SERVER_ENTRY_FILENAME)))
  results.push(await buildOrcadCli(join(jsDir, ORCAD_CLI_ENTRY_FILENAME)))
  // The launcher embeds orcad-server.js's hash, so it is built after the server entry.
  results.push(await buildOrcadLauncher(join(jsDir, ORCAD_LAUNCHER_FILENAME)))
  return new Set(results.flatMap((result) => Object.keys(result.metafile?.inputs ?? {})))
}

/** This fork's changes since the official tag that ended up in the server bundles. */
function customSources(version, inputs) {
  if (!git('rev-parse', '--verify', '--quiet', `v${version}^{commit}`)) {
    return null
  }
  const changed = new Set(
    [
      git('diff', '--name-only', `v${version}`, '--'),
      git('ls-files', '--others', '--exclude-standard', '--', 'src')
    ]
      .join('\n')
      .split('\n')
      .filter(Boolean)
  )
  return [...changed].filter((file) => inputs.has(file)).sort()
}

function loadCheck(nodePath, slotDir) {
  const server = join(slotDir, ORCAD_SERVER_ENTRY_FILENAME)
  run(nodePath, [server, '--orcad-smoke-load-check'], { timeout: 60_000 })
  run(nodePath, [server, '--orcad-structured-provider-load-check'], { timeout: 60_000 })
  run(nodePath, ['-e', `require(${JSON.stringify(join(slotDir, 'daemon-entry.js'))})`], {
    timeout: 60_000,
    env: { ...process.env, ORCA_DAEMON_ENTRY_LOAD_CHECK: '1' }
  })
}

async function main() {
  const base = resolve(argument('--base') ?? '')
  const baseSha256 = (argument('--base-sha256') ?? '').toLowerCase()
  const outDir = resolve(argument('--out-dir') ?? join(ROOT, 'out', 'orca-server-custom'))
  if (!existsSync(base) || !/^[0-9a-f]{64}$/.test(baseSha256)) {
    throw new Error(
      'Usage: stage-server-patch.mjs --base <tar.gz> --base-sha256 <hex> --out-dir <dir>'
    )
  }
  const actualBase = sha256(base)
  if (actualBase !== baseSha256) {
    throw new Error(`${base} hashed ${actualBase}; GitHub's digest is ${baseSha256}`)
  }
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  const commit = resolveBuildSourceCommit()
  const dirty = git('status', '--porcelain', '--untracked-files=no') !== ''

  const work = join(outDir, `.work-${process.pid}`)
  const part = join(outDir, `.${ASSET}.part-${process.pid}`)
  rmSync(work, { recursive: true, force: true })
  mkdirSync(join(work, 'base'), { recursive: true })
  try {
    run('tar', ['-xzf', base, '-C', join(work, 'base')])
    const [topDir, ...extra] = readdirSync(join(work, 'base'))
    if (!topDir || extra.length > 0) {
      throw new Error(`${ASSET} should hold exactly one top directory, found ${[topDir, ...extra]}`)
    }
    const top = join(work, 'base', topDir)
    const slotDir = join(top, SLOT)
    const versionFile = readFileSync(join(top, 'VERSION'), 'utf8')
    if (!versionFile.split('\n').includes(`orca ${version}`)) {
      throw new Error(`The official tarball is not ${version}:\n${versionFile}`)
    }
    const runtimeSha = NODE_RUNTIME_ASSETS[TARGET].executableSha256
    const markers = {
      [ORCAD_SERVER_TARGET_FILENAME]: TARGET,
      [ORCAD_NODE_RUNTIME_MARKER_FILENAME]: runtimeSha
    }
    for (const [file, expected] of Object.entries(markers)) {
      const actual = readFileSync(join(slotDir, file), 'utf8').trim()
      if (actual !== expected) {
        throw new Error(`${SLOT}/${file} is ${actual}; this checkout expects ${expected}`)
      }
    }
    // The official build must come from the tag this branch is based on.
    const officialCommit = JSON.parse(
      readFileSync(join(slotDir, ORCAD_CLI_PACKAGE_FILENAME), 'utf8')
    ).commit
    const tagCommit = git('rev-parse', '--verify', '--quiet', `v${version}^{commit}`)
    if (!tagCommit || tagCommit !== officialCommit) {
      throw new Error(
        `The official tarball was built from ${officialCommit}; tag v${version} here is ${tagCommit || 'missing'}`
      )
    }
    if (
      spawnSync('git', ['merge-base', '--is-ancestor', tagCommit, 'HEAD'], { cwd: ROOT }).status !==
      0
    ) {
      throw new Error(`HEAD is not based on v${version}; sync this branch to the tag first`)
    }
    const officialOrcadVersion = readFileSync(join(slotDir, ORCAD_VERSION_FILENAME), 'utf8').trim()
    const hashOptions = { target: TARGET, agentBrowserFilename: null, standalone: false }
    // Same artifact list as the official pack, or this checkout no longer matches the base.
    const recomputed = computeOrcadFullVersion(slotDir, hashOptions)
    if (recomputed !== officialOrcadVersion) {
      throw new Error(
        `Official ${SLOT}/.version is ${officialOrcadVersion} but this checkout hashes it as ${recomputed}; the artifact list changed`
      )
    }

    const jsDir = join(work, 'js')
    log(`building server JavaScript from ${commit.slice(0, 12)}${dirty ? ' (dirty)' : ''}`)
    const inputs = await buildJavaScript(jsDir)
    const custom = customSources(version, inputs)
    log(
      custom === null
        ? `tag v${version} is missing here; cannot list the custom sources in the bundles`
        : custom.length > 0
          ? `custom sources in the server bundles (${custom.length}):\n  ${custom.join('\n  ')}`
          : 'no custom source reaches the server bundles; this build behaves like the official one'
    )
    const official = officialJavaScript(slotDir)
    const missing = official.filter((file) => !existsSync(join(jsDir, file)))
    if (missing.length > 0) {
      throw new Error(`The build no longer emits official files: ${missing.join(', ')}`)
    }
    const unexpected = unexpectedJavaScript(top, official)
    if (unexpected.length > 0) {
      throw new Error(
        `The official tarball ships scripts this overlay neither rebuilds nor keeps: ${unexpected.join(', ')}`
      )
    }
    const replaced = {}
    for (const file of official) {
      copyFileSync(join(jsDir, file), join(slotDir, file))
      replaced[`${SLOT}/${file}`] = sha256(join(slotDir, file))
    }
    const builtOnly = listEntries(jsDir).filter(
      (file) => file.endsWith('.js') && !official.includes(file)
    )
    const unknownBuilt = builtOnly.filter((file) => !BUILT_NOT_SHIPPED.has(file))
    if (unknownBuilt.length > 0) {
      throw new Error(
        `The build emits scripts the official tarball does not ship: ${unknownBuilt.join(', ')}; decide whether the server needs them`
      )
    }
    writeFileSync(
      join(slotDir, ORCAD_CLI_PACKAGE_FILENAME),
      `${JSON.stringify({ type: 'commonjs', private: true, version, commit })}\n`
    )
    const orcadVersion = computeOrcadFullVersion(slotDir, hashOptions)
    writeFileSync(join(slotDir, ORCAD_VERSION_FILENAME), `${orcadVersion}\n`)
    writeFileSync(join(top, 'VERSION'), versionFile.replace(/^orcad .*$/m, `orcad ${orcadVersion}`))
    writeFileSync(
      join(top, 'CUSTOM-BUILD'),
      `${JSON.stringify(
        {
          version,
          commit,
          dirty,
          subject: git('log', '-1', '--format=%s'),
          builtAt: new Date().toISOString(),
          base: { asset: ASSET, sha256: baseSha256, orcad: officialOrcadVersion },
          orcad: orcadVersion,
          customSources: custom,
          replaced
        },
        null,
        2
      )}\n`
    )

    const nodePath = join(slotDir, ...orcadNodeRuntimeRelativePath(TARGET, runtimeSha))
    log('load-checking the server, daemon and workers under the pinned Node')
    loadCheck(nodePath, slotDir)
    await smokeProfileStateWorkers(slotDir, { runtimePath: nodePath })
    await smokeForeignSqliteReaderWorker(slotDir, { runtimePath: nodePath })
    await smokeSessionScannerService(slotDir, { runtimePath: nodePath })

    mkdirSync(outDir, { recursive: true })
    const epoch = Number(git('log', '-1', '--format=%ct')) || 0
    await createTar(
      {
        file: part,
        cwd: join(work, 'base'),
        gzip: { level: 9 },
        portable: true,
        noDirRecurse: true,
        mtime: new Date(epoch * 1000)
      },
      [topDir, ...listEntries(top).map((entry) => `${topDir}/${entry}`)]
    )
    const digest = sha256(part)
    const name = `orca-server-linux-x64-${version}-custom-${digest.slice(0, 10)}.tar.gz`
    const archive = join(outDir, name)
    renameSync(part, archive)
    writeFileSync(`${archive}.sha256`, `${digest}  ${name}\n`)
    process.stdout.write(
      `${JSON.stringify({ archive, sha256: digest, version, commit, orcadVersion, officialOrcadVersion })}\n`
    )
  } finally {
    rmSync(work, { recursive: true, force: true })
    rmSync(part, { force: true })
  }
}

await main()
