import { build } from 'esbuild'
import {
  statSync,
  mkdirSync,
  copyFileSync,
  cpSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from 'node:fs'
const payload = readFileSync('./private/snapshot.bin')
if (payload.subarray(0, 8).toString() !== 'ATLAS001')
  throw Error('An encrypted Atlas snapshot is required.')
mkdirSync('dist/static', { recursive: true })
const packages = [
  '@fontsource-variable/inter',
  'country-flag-icons',
  'decimal.js',
  'diacritics',
  'echarts',
  'i18n-iso-countries',
  'lucide-react',
  're2js',
  'react',
  'react-dom',
  'scheduler',
  'tslib',
  'zrender',
]
writeFileSync(
  'dist/static/licenses.txt',
  packages
    .map((name) => {
      const dir = './node_modules/' + name
      const notices = readdirSync(dir).filter(
        (f) => /^(licen[cs]e|notice)(\.|$)/i.test(f) && statSync(dir + '/' + f).isFile(),
      )
      if (!notices.length) throw Error('Missing license for ' + name)
      return [name, ...notices.map((f) => readFileSync(dir + '/' + f, 'utf8'))].join('\n\n')
    })
    .join('\n\n-----\n\n'),
)
for (const name of ['_headers', 'index.html', 'robots.txt'])
  copyFileSync('public/' + name, 'dist/' + name)
copyFileSync('public/mark.svg', 'dist/static/mark.svg')
copyFileSync(
  './node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  'dist/static/inter.woff2',
)
cpSync('./node_modules/country-flag-icons/3x2', 'dist/static/flags', {
  recursive: true,
  filter: (x) => statSync(x).isDirectory() || x.endsWith('.svg'),
})
await build({
  entryPoints: { atlas: 'src/main.jsx', worker: 'src/worker.js' },
  external: ['/static/*'],
  bundle: true,
  define: { __ATLAS_ASK_ENABLED__: JSON.stringify(process.env.ATLAS_ENABLE_ASK === '1') },
  minify: true,
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  outdir: 'dist/static',
  legalComments: 'external',
})
copyFileSync('private/snapshot.bin', 'dist/snapshot.bin')
