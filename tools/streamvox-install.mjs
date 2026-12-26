#!/usr/bin/env node
// Install the optional StreamVox local neural TTS runtime into an isolated
// Python 3.12 environment under the user's app-data folder.
//
// Usage:
//   npm run streamvox:install                 # auto-pick CUDA on NVIDIA GPUs, else CPU
//   npm run streamvox:install -- --cpu        # force CPU ONNX Runtime
//   npm run streamvox:install -- --directml   # AMD/Intel GPU or iGPU
//   npm run streamvox:install -- --cuda       # force full CUDA
//   npm run streamvox:install -- --wheel C:\\path\\streamvox-3.1.2-cp312-none-win_amd64.whl
//   npm run streamvox:install -- --python C:\\path\\to\\python.exe   # skip venv creation
import { spawnSync, execFileSync } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const STREAMVOX_VERSION = '3.1.2'
const WHEEL_NAME = `streamvox-${STREAMVOX_VERSION}-cp312-none-win_amd64.whl`
const WHEEL_URL = `https://github.com/RoversCode/StreamVox/releases/download/v${STREAMVOX_VERSION}/${WHEEL_NAME}`
const UV_ZIP_URL = 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip'

const args = process.argv.slice(2)
function flag(name) {
  return args.includes(name)
}
function valueOf(name) {
  const idx = args.indexOf(name)
  return idx >= 0 ? args[idx + 1] : undefined
}
function fail(message) {
  console.error(`\n[streamvox-install] ${message}`)
  process.exit(1)
}
function run(command, commandArgs, extra = {}) {
  console.log(`[streamvox-install] $ ${command} ${commandArgs.join(' ')}`)
  const result = spawnSync(command, commandArgs, { stdio: 'inherit', windowsHide: true, ...extra })
  if (result.error) fail(`${command}: ${result.error.message}`)
  if (result.status !== 0) fail(`${command} exited with code ${result.status}`)
}

if (process.platform !== 'win32') {
  fail('This installer currently supports Windows x64 (cp312 wheel). On macOS/Linux, follow the StreamVox README and set SIDIVER_STREAMVOX_PYTHON to the venv python.')
}
if (process.arch !== 'x64') fail('Only Windows x64 is supported by the prebuilt StreamVox wheel.')

const localAppData = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
const appDataDir = join(localAppData, 'SIDiver')
const venvDir = join(appDataDir, 'streamvox-venv')
const cacheDir = join(appDataDir, 'cache')
const toolsDir = join(appDataDir, 'tools')
mkdirSync(cacheDir, { recursive: true })
mkdirSync(toolsDir, { recursive: true })

function hasNvidiaGpu() {
  try {
    const out = execFileSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    })
    return out.trim().length > 0
  } catch {
    return false
  }
}

let extra = 'cpu'
if (flag('--cpu')) extra = 'cpu'
else if (flag('--directml')) extra = 'directml'
else if (flag('--cuda')) extra = 'onnx-cuda,llama-cuda'
else if (hasNvidiaGpu()) extra = 'onnx-cuda,llama-cuda'
else extra = 'cpu'
console.log(`[streamvox-install] ONNX/llama backend extra: ${extra}`)

function findUv() {
  const candidates = [
    process.env.SIDIVER_UV,
    join(localAppData, 'SIDiver', 'tools', 'uv', 'uv.exe'),
    join(homedir(), '.local', 'bin', 'uv.exe'),
    join(homedir(), '.cargo', 'bin', 'uv.exe'),
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  try {
    const out = execFileSync('where.exe', ['uv'], { encoding: 'utf8', windowsHide: true, timeout: 4000 })
    const first = out.split(/\r?\n/).map((s) => s.trim()).find((s) => s && existsSync(s))
    if (first) return first
  } catch {}
  return null
}

async function downloadFile(url, target, { minBytes = 1 } = {}) {
  if (existsSync(target) && statSync(target).size >= minBytes) {
    console.log(`[streamvox-install] Using cached ${target}`)
    return target
  }
  const partial = `${target}.part`
  console.log(`[streamvox-install] Downloading ${url}`)
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok || !response.body) fail(`Download failed (HTTP ${response.status}): ${url}`)
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial))
  const size = statSync(partial).size
  if (size < minBytes) fail(`Downloaded file is unexpectedly small (${size} bytes): ${url}`)
  rmSync(target, { force: true })
  renameSync(partial, target)
  console.log(`[streamvox-install] Saved ${target} (${(size / 1024 / 1024).toFixed(1)} MB)`)
  return target
}

function ensureUv() {
  let uv = findUv()
  if (uv) return uv
  const uvDir = join(toolsDir, 'uv')
  const zipPath = join(cacheDir, 'uv-x86_64-pc-windows-msvc.zip')
  console.log('[streamvox-install] uv was not found; downloading a local copy…')
  return (async () => {
    const res = await fetch(UV_ZIP_URL, { redirect: 'follow' })
    if (!res.ok || !res.body) fail(`Could not download uv (HTTP ${res.status})`)
    await pipeline(Readable.fromWeb(res.body), createWriteStream(zipPath))
    mkdirSync(uvDir, { recursive: true })
    run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${uvDir.replace(/'/g, "''")}' -Force`,
    ])
    uv = join(uvDir, 'uv.exe')
    if (!existsSync(uv)) {
      // Some archives nest the executables under a versioned folder.
      const found = findFileRecursive(uvDir, 'uv.exe')
      if (!found) fail('uv.exe was not found after extracting the archive')
      uv = found
      writeFileSync(join(uvDir, 'uv-path.txt'), uv)
    }
    return uv
  })()
}

function findFileRecursive(dir, name) {
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.name.toLowerCase() === name.toLowerCase()) return full
    }
  }
  return null
}

async function main() {
  const forcedPython = valueOf('--python')
  let pythonPath = forcedPython
  if (!pythonPath) {
    const uv = await ensureUv()
    console.log(`[streamvox-install] Using uv: ${uv}`)
    run(uv, ['python', 'install', '3.12'])
    run(uv, ['venv', '--python', '3.12', '--clear', venvDir])
    pythonPath = join(venvDir, 'Scripts', 'python.exe')
    if (!existsSync(pythonPath)) fail(`Virtual environment python was not created at ${pythonPath}`)
    let wheelPath = valueOf('--wheel')
    if (!wheelPath) {
      const cached = join(cacheDir, WHEEL_NAME)
      wheelPath = await downloadFile(WHEEL_URL, cached, { minBytes: 100 * 1024 * 1024 })
    } else if (!existsSync(wheelPath)) {
      fail(`Wheel not found: ${wheelPath}`)
    }
    const spec = `${wheelPath}[${extra}]`
    run(uv, ['pip', 'install', '--python', pythonPath, spec])
  }
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', STREAMVOX_HOME: join(appDataDir, 'streamvox') }
  const probe = spawnSync(pythonPath, ['-c', 'import streamvox; print(streamvox.__version__)'], {
    encoding: 'utf8',
    windowsHide: true,
    env,
    timeout: 120000,
  })
  if (probe.status !== 0) {
    console.error(probe.stdout)
    console.error(probe.stderr)
    fail('StreamVox was installed but failed to import. Check the output above.')
  }
  console.log(`\n[streamvox-install] Done. StreamVox ${String(probe.stdout).trim()} is ready at:\n  ${pythonPath}`)
  console.log('[streamvox-install] Restart SIDiver or click “Check local engine” in TTS settings. Weights download on first use.')
}

main().catch((error) => fail(error?.message || String(error)))