// Native Windows x64 builder for SIDiver. Unlike upstream's Linux-host build
// script, this runs directly on Windows: it downloads the official Electron
// zip, stages resources/app, calls NSIS and also emits a portable zip.
//
// Usage: node tools/build-sidiver-windows.mjs [--with-voice <archive-or-dir>] [--zip-only]
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { manifest, root, sha256, stageApp, verifyElectron } from './stage-app.mjs'
import { patchWindowsExecutable } from './patch-exe.mjs'

const version = manifest.version
const base = `SIDiver-${version}-windows-x64`
const out = join(root, 'out')

function fail(message) {
  console.error(message)
  process.exit(1)
}

function parseArgs(argv) {
  let withVoice = null
  let zipOnly = false
  let electronZip = process.env.SIDIVER_ELECTRON_ZIP || null
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--with-voice' || arg.startsWith('--with-voice=')) {
      const value = arg.includes('=') ? arg.slice('--with-voice='.length) : argv[++i]
      if (!value || value.startsWith('--')) fail('Missing value for --with-voice')
      withVoice = resolve(value)
    } else if (arg === '--electron-zip' || arg.startsWith('--electron-zip=')) {
      const value = arg.includes('=') ? arg.slice('--electron-zip='.length) : argv[++i]
      if (!value || value.startsWith('--')) fail('Missing value for --electron-zip')
      electronZip = resolve(value)
    } else if (arg === '--zip-only') zipOnly = true
    else fail('Unknown option: ' + arg)
  }
  return { withVoice, zipOnly, electronZip }
}

function findMakensis() {
  const candidates = [
    process.env.MAKENSIS,
    join(process.env.ProgramFiles || 'C:\\Program Files', 'NSIS', 'makensis.exe'),
    join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'NSIS', 'makensis.exe'),
    join(process.env.LOCALAPPDATA || '', 'Programs', 'NSIS', 'makensis.exe'),
  ].filter(Boolean)
  for (const candidate of candidates) if (existsSync(candidate)) return candidate
  try {
    const where = execFileSync('where', ['makensis'], { encoding: 'utf8' }).trim().split(/\r?\n/)[0]
    if (where) return where
  } catch {}
  fail('NSIS (makensis.exe) was not found. Install NSIS 3.x or set MAKENSIS to makensis.exe.')
}

function run(command, args, options = {}) {
  console.log('>', command, args.join(' '))
  execFileSync(command, args, { stdio: 'inherit', ...options })
}

function smoke(binary, appDir, resourcesDir, { withVoice }) {
  const code = `
    import { createRequire } from 'node:module'
    import { pathToFileURL } from 'node:url'
    import { join } from 'node:path'
    const req = createRequire(join(${JSON.stringify(appDir)}, 'package.json'))
    req('koffi')
    req('sherpa-onnx-node')
    await import(pathToFileURL(join(${JSON.stringify(appDir)}, 'desktop/speech-packs.mjs')).href)
    console.log('SMOKE_OK', JSON.stringify({ version: ${JSON.stringify(version)}, voiceBundled: ${withVoice ? 'true' : 'false'} }))
  `
  if (withVoice) {
    // Verify bundled voice files are present before accepting the package.
    const voiceDir = join(resourcesDir, 'voice')
    if (!existsSync(voiceDir)) fail('Bundled voice directory missing: ' + voiceDir)
  }
  run(binary, ['--input-type=module', '-e', code], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ATTACH_CONSOLE: '1' },
  })
}

async function main() {
  if (process.platform !== 'win32') fail('SIDiver Windows packaging must run on Windows.')
  const { withVoice, zipOnly, electronZip } = parseArgs(process.argv.slice(2))
  if (withVoice && !existsSync(withVoice)) fail('Speech pack input not found: ' + withVoice)
  const makensis = zipOnly ? null : findMakensis()

  mkdirSync(out, { recursive: true })
  const work = mkdtempSync(join(tmpdir(), 'sidiver-win-build-'))
  let payload
  try {
    let zip = electronZip
    if (zip) {
      if (!existsSync(zip)) fail('Electron ZIP not found: ' + zip)
      console.log('Using local Electron ZIP:', zip)
    } else {
      try {
        console.log('Downloading official Electron ' + manifest.devDependencies.electron + ' win32-x64…')
        const { downloadArtifact } = await import('@electron/get')
        zip = await downloadArtifact({
          version: manifest.devDependencies.electron,
          artifactName: 'electron',
          platform: 'win32',
          arch: 'x64',
          checksums: JSON.parse(readFileSync(join(root, 'node_modules/electron/checksums.json'), 'utf8')),
        })
      } catch (error) {
        fail(
          'Electron download failed (' + (error?.cause?.message || error?.message || error) + '). ' +
            'Download electron-v' + manifest.devDependencies.electron + '-win32-x64.zip from a reachable mirror and pass --electron-zip <path>.',
        )
      }
    }
    await verifyElectron('win32-x64', zip)
    console.log('Electron zip:', zip)

    payload = join(work, 'payload')
    mkdirSync(payload, { recursive: true })
    run('tar.exe', ['-xf', zip, '-C', payload])

    let electronExe = join(payload, 'electron.exe')
    if (!existsSync(electronExe)) {
      // Some archives wrap everything in an "electron" folder.
      const inner = join(payload, 'electron')
      if (existsSync(join(inner, 'electron.exe'))) {
        for (const entry of readdirSync(inner)) renameSync(join(inner, entry), join(payload, entry))
        rmSync(inner, { recursive: true, force: true })
      }
    }
    electronExe = join(payload, 'electron.exe')
    if (!existsSync(electronExe)) fail('electron.exe missing after extracting Electron zip')

    const resourcesDir = join(payload, 'resources')
    const defaultApp = join(resourcesDir, 'default_app.asar')
    if (existsSync(defaultApp)) unlinkSync(defaultApp)
    const appDir = join(resourcesDir, 'app')
    stageApp('win32-x64', appDir, { withVoice, resourcesDir })

    // SIDiver-specific notices travel with the app.
    for (const file of ['THIRD_PARTY_NOTICES.md', 'LICENSE']) {
      const src = join(root, file)
      if (existsSync(src)) copyFileSync(src, join(appDir, file))
    }

    const exe = join(payload, 'SIDiver.exe')
    renameSync(electronExe, exe)
    const icon = join(root, 'assets/icon.ico')
    patchWindowsExecutable(exe, { iconPath: icon, version })
    copyFileSync(icon, join(payload, 'icon.ico'))
    if (!zipOnly) copyFileSync(icon, join(work, 'icon.ico'))
    writeFileSync(
      join(payload, 'install-voice.cmd'),
      [
        '@echo off',
        'setlocal',
        'set "ELECTRON_RUN_AS_NODE=1"',
        '"%~dp0SIDiver.exe" "%~dp0resources\\app\\tools\\voice-install.mjs" %*',
        'if errorlevel 1 (pause & exit /b 1)',
        'echo Voice model ready. Restart SIDiver.',
        'pause',
        '',
      ].join('\r\n'),
    )

    console.log('Running packaged smoke check (ELECTRON_RUN_AS_NODE)…')
    smoke(exe, appDir, resourcesDir, { withVoice })

    // NSIS installer
    if (!zipOnly) {
      const commands = []
      const collect = (folder) => {
        for (const entry of readdirSync(join(payload, folder), { withFileTypes: true })) {
          if (!/^[\w .@+-]+$/.test(entry.name)) fail('Unexpected payload name: ' + entry.name)
          const path = join(folder, entry.name)
          if (entry.isDirectory()) {
            commands.push('CreateDirectory "$INSTDIR\\' + path.replaceAll('/', '\\') + '"')
            collect(path)
          } else if (entry.isFile()) {
            if (entry.name === 'Uninstall.exe') continue
            commands.push('Delete "$INSTDIR\\' + path.replaceAll('/', '\\') + '"')
          } else fail('Unexpected payload entry: ' + path)
        }
      }
      collect('')
      writeFileSync(join(work, 'uninstall-files.nsh'), commands.join('\n') + '\n')
      copyFileSync(join(root, 'tools/windows-sidiver.nsi'), join(work, 'windows-sidiver.nsi'))
      run(makensis, ['-V2', '-DVERSION=' + version, 'windows-sidiver.nsi'], { cwd: work })
      const built = join(work, 'SIDiver-x64.exe')
      if (!existsSync(built)) fail('NSIS did not produce SIDiver-x64.exe')
      const installer = join(out, base + '-installer.exe')
      copyFileSync(built, installer)
      console.log('INSTALLER:', installer, statSync(installer).size, 'bytes')
      writeFileSync(installer + '.sha256', (await sha256(installer)) + '  ' + base + '-installer.exe\n')
    }

    // Portable zip with a clean top-level folder
    const portableName = `SIDiver-${version}-windows-x64`
    const portableRoot = join(work, portableName)
    renameSync(payload, portableRoot)
    payload = portableRoot
    const portableZip = join(out, base + '-portable.zip')
    run('tar.exe', ['-a', '-c', '-f', portableZip, '-C', work, portableName])
    console.log('PORTABLE:', portableZip, statSync(portableZip).size, 'bytes')
    writeFileSync(portableZip + '.sha256', (await sha256(portableZip)) + '  ' + base + '-portable.zip\n')

    writeFileSync(
      join(out, 'BUILD-INFO.txt'),
      [
        'Product: SIDiver',
        'Version: ' + version,
        'Architecture: Windows x64',
        'Built: ' + new Date().toISOString(),
        'Electron: ' + manifest.devDependencies.electron,
        'Bundled offline speech pack: ' + (withVoice ? 'yes' : 'no'),
        'Installer: ' + (zipOnly ? 'skipped' : base + '-installer.exe'),
        'Portable: ' + base + '-portable.zip',
        'Note: the installer is unsigned (built locally without a code-signing certificate).',
        '',
      ].join('\n'),
    )
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

main().catch((error) => fail(error?.stack || String(error)))