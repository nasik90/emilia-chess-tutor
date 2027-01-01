import { defineConfig } from 'vite'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

// Keep the JS and WASM next to each other. No runtime requests to CDNs.
mkdirSync('public/engine', { recursive: true })
for (const ext of ['js', 'wasm']) {
  const name = `stockfish-19-lite-single.${ext}`
  copyFileSync('node_modules/stockfish/bin/' + name, 'public/engine/' + name)
}
copyFileSync('node_modules/stockfish/Copying.txt', 'public/engine/COPYING.txt')
const notices = [
  'chess.js',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/manrope',
  '@fontsource-variable/golos-text',
  '@lichess-org/chessground',
]
writeFileSync(
  'public/engine/NOTICES.txt',
  notices
    .map((pkg) => pkg + '\n' + readFileSync('node_modules/' + pkg + '/LICENSE', 'utf8'))
    .join('\n\n'),
)
export default defineConfig({ server: { proxy: { '/api': 'http://127.0.0.1:8080' } } })
