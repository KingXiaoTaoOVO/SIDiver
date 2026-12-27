import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const types = {
  css: 'text/css',
  mjs: 'text/javascript',
  js: 'text/javascript',
  html: 'text/html',
  woff2: 'font/woff2',
  woff: 'font/woff',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  webmanifest: 'application/manifest+json',
}

// Deliberate allowlist. Never serve the checkout, desktop bridge, env or dotfiles.
export function start(port = 4173) {
  const server = createServer(async (req, res) => {
    const url = (req.url || '').split('?')[0]
    if (url === '/') return res.writeHead(302, { Location: '/ui/index.html' }).end()
    if (url === '/favicon.ico') return res.writeHead(204).end()
    const file = url
    // Serve every UI helper (including desktop-trial.mjs, launch.mjs and the
    // rebuilt react-shell.js) plus the browser-side core modules imported by
    // tests through /src/*.mjs. Keep traversal and hidden files rejected.
    const allowedUiAsset = /^\/ui\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:html|css|mjs|js|woff2?|svg|png|jpe?g|webp|webmanifest)$/.test(file)
    const allowedUiFont = /^\/ui\/fonts\/[A-Za-z0-9][A-Za-z0-9._-]*\.woff2?$/.test(file)
    const allowedSrcModule = /^\/src\/[A-Za-z0-9][A-Za-z0-9._-]*\.mjs$/.test(file)
    if (
      !['HEAD', 'GET'].includes(req.method) ||
      (!allowedUiAsset && !allowedUiFont && !allowedSrcModule)
    ) {
      res.writeHead(404).end()
      return
    }
    try {
      const data = await readFile(join(root, file))
      res.writeHead(200, {
        'Content-Type': types[file.split('.').at(-1)] + '; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'",
      })
      res.end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  return server.listen(port, '127.0.0.1')
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = start(Number(process.env.PORT || 4173))
  server.once('listening', () =>
    console.log('SIDiver · http://127.0.0.1:' + server.address().port + '/ui/index.html'),
  )
}
