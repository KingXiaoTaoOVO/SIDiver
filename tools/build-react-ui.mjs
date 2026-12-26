// Build the React 19 chrome bundle used by ui/index.html.
import { build } from 'esbuild'

const result = await build({
  entryPoints: ['ui/react/shell.jsx'],
  outfile: 'ui/react-shell.js',
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  charset: 'utf8',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
})
if (result.errors.length) {
  console.error(result.errors)
  process.exit(1)
}
console.log('Built ui/react-shell.js')