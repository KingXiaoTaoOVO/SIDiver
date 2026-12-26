// Build SIDiver's updater manifest and publish a GitHub Release.
// Usage:
//   node tools/publish-release.mjs                # write latest.json from out/
//   $env:GITHUB_TOKEN = '...'; node tools/publish-release.mjs --publish
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_REPO = 'KingXiaoTaoOVO/SIDiver'
const VERSION_RE = /^\d+\.\d+\.\d+$/

export async function fileSha256(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

export function releaseAssetNames(version) {
  if (!VERSION_RE.test(version)) throw Error('Invalid version: ' + version)
  return {
    installer: `SIDiver-${version}-windows-x64-installer.exe`,
    portable: `SIDiver-${version}-windows-x64-portable.zip`,
  }
}

async function verifyOrWriteSidecar(file, digest) {
  const sidecar = file + '.sha256'
  const name = basename(file)
  if (existsSync(sidecar)) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(readFileSync(sidecar, 'utf8').trim())
    if (!match || match[1].toLowerCase() !== digest || basename(match[2].trim()) !== name) {
      throw Error(`Checksum sidecar mismatch for ${name}`)
    }
  } else {
    writeFileSync(sidecar, `${digest}  ${name}\n`)
  }
  return sidecar
}

export async function buildManifest({ dir = join(ROOT, 'out'), version, repo = DEFAULT_REPO } = {}) {
  if (!version) version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
  if (!VERSION_RE.test(version)) throw Error('Invalid version: ' + version)
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw Error('Invalid repo: ' + repo)
  const targetDir = resolve(dir)
  const names = releaseAssetNames(version)
  const installer = join(targetDir, names.installer)
  const portable = join(targetDir, names.portable)
  if (!existsSync(installer) || !statSync(installer).isFile()) throw Error('Missing installer: ' + names.installer)
  const installerSha = await fileSha256(installer)
  await verifyOrWriteSidecar(installer, installerSha)
  const published = [installer]

  if (existsSync(portable) && statSync(portable).isFile()) {
    const portableSha = await fileSha256(portable)
    await verifyOrWriteSidecar(portable, portableSha)
    published.push(portable)
  }

  const tag = 'v' + version
  const downloadBase = `https://github.com/${repo}/releases/download/${tag}`
  const latest = {
    version,
    tag,
    releaseUrl: `https://github.com/${repo}/releases/tag/${tag}`,
    assets: {
      'win32-x64-exe': {
        name: names.installer,
        url: `${downloadBase}/${names.installer}`,
        sha256: installerSha,
        size: statSync(installer).size,
      },
    },
  }
  const latestFile = join(targetDir, 'latest.json')
  writeFileSync(latestFile, JSON.stringify(latest, null, 2) + '\n')
  const latestSha = await fileSha256(latestFile)
  writeFileSync(latestFile + '.sha256', `${latestSha}  latest.json\n`)

  const sums = []
  for (const file of [...published, latestFile]) {
    sums.push(`${await fileSha256(file)}  ${basename(file)}`)
  }
  writeFileSync(join(targetDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n')

  // latest.json is uploaded last so clients never see a manifest before its installer exists.
  const uploads = []
  for (const file of published) uploads.push(file, file + '.sha256')
  uploads.push(join(targetDir, 'SHA256SUMS.txt'), latestFile + '.sha256', latestFile)
  return { version, repo, tag, dir: targetDir, latest, uploads }
}

async function github(token, url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'sidiver-release-publisher',
      ...(init.headers || {}),
    },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    const err = Error(`GitHub API ${res.status} ${init.method || 'GET'} ${url}: ${body.slice(0, 400)}`)
    err.status = res.status
    throw err
  }
  if (res.status === 204) return null
  const type = res.headers.get('content-type') || ''
  return type.includes('json') ? res.json() : res.text()
}

async function ensureRelease(token, repo, version, notes) {
  const tag = `v${version}`
  const apiBase = `https://api.github.com/repos/${repo}`
  let release
  try {
    release = await github(token, `${apiBase}/releases/tags/${tag}`)
  } catch (err) {
    if (err.status !== 404) throw err
    release = await github(token, `${apiBase}/releases`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tag_name: tag,
        target_commitish: 'main',
        name: `SIDiver v${version}`,
        body: notes,
        draft: false,
        prerelease: false,
        make_latest: 'true',
      }),
    })
  }
  return release
}

async function deleteAsset(token, repo, assetId) {
  const url = `https://api.github.com/repos/${repo}/releases/assets/${assetId}`
  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'sidiver-release-publisher',
    },
  })
  if (!res.ok && res.status !== 404) throw Error(`Could not replace release asset (HTTP ${res.status})`)
}

async function uploadAsset(token, repo, release, file) {
  const name = basename(file)
  const existing = (release.assets || []).find((asset) => asset.name === name)
  if (existing) {
    await deleteAsset(token, repo, existing.id)
    release.assets = release.assets.filter((asset) => asset.id !== existing.id)
  }
  const uploadBase = String(release.upload_url).replace(/\{[^}]*\}$/, '')
  const url = `${uploadBase}?name=${encodeURIComponent(name)}`
  const size = statSync(file).size
  let lastError
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        duplex: 'half',
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'user-agent': 'sidiver-release-publisher',
          'content-type': 'application/octet-stream',
          'content-length': String(size),
        },
        body: createReadStream(file),
      })
      if (!res.ok) {
        const body = await res.text().catch(() => '')
        throw Error(`Upload ${name} failed (HTTP ${res.status}): ${body.slice(0, 300)}`)
      }
      const asset = await res.json()
      release.assets = [...(release.assets || []), asset]
      return asset
    } catch (err) {
      lastError = err
      if (attempt === 1) await new Promise((resolveDelay) => setTimeout(resolveDelay, 1500))
    }
  }
  throw lastError
}

export async function publishRelease({ dir = join(ROOT, 'out'), version, repo = DEFAULT_REPO, token, notes } = {}) {
  if (!token) throw Error('Missing GITHUB_TOKEN (or GH_TOKEN) for --publish')
  const built = await buildManifest({ dir, version, repo })
  const body =
    notes ||
    [
      `## SIDiver v${built.version}`,
      '',
      '- Built-in automatic updates now default to `KingXiaoTaoOVO/SIDiver` GitHub Releases (checks after launch, then every 24 hours, downloads and SHA-256 verifies automatically, one-click restart installs).',
      '- Settings → More exposes update status, manual check, automatic update toggle and restart-to-update.',
      '- Refined customizable dropdowns across the app (native `base-select` picker, hairline borders, white rounded panel, checked state, keyboard/Esc behavior).',
      '- Windows installer + portable zip; SHA-256 checksums included.',
    ].join('\n')
  const release = await ensureRelease(token, repo, built.version, body)
  const uploaded = []
  for (const file of built.uploads) {
    const asset = await uploadAsset(token, repo, release, file)
    uploaded.push({ name: asset.name, size: asset.size, state: asset.state })
    console.log(`UPLOADED ${asset.name} (${asset.size} bytes, ${asset.state})`)
  }
  return { releaseUrl: release.html_url, uploads: uploaded, latest: built.latest }
}

function parseArgs(argv) {
  const options = { dir: join(ROOT, 'out'), repo: DEFAULT_REPO, publish: false }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (flag === '--publish') {
      options.publish = true
      continue
    }
    const value = argv[++i]
    if (!value) throw Error('Missing value for ' + flag)
    if (flag === '--dir') options.dir = value
    else if (flag === '--version') options.version = value
    else if (flag === '--repo') options.repo = value
    else if (flag === '--notes') options.notes = value
    else if (flag === '--notes-file') options.notes = readFileSync(value, 'utf8')
    else throw Error('Unknown flag: ' + flag)
  }
  return options
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || ''
  if (options.publish) {
    const result = await publishRelease({ ...options, token })
    console.log('RELEASE_URL', result.releaseUrl)
    console.log('LATEST_JSON', JSON.stringify(result.latest))
  } else {
    const built = await buildManifest(options)
    console.log('LATEST_JSON', JSON.stringify(built.latest))
    console.log('UPLOADS', built.uploads.map((file) => basename(file)).join(', '))
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isMain) {
  main().catch((err) => {
    console.error('PUBLISH_FAILED', err.message)
    process.exitCode = 1
  })
}