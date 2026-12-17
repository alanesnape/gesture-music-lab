import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const mount = '/gesture-music-lab/'
const mime = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.wasm': 'application/wasm' }

// Mount only public app files on a project Pages subpath. No dev server,
// node_modules, installed model, or SPA rewrite can mask a missing dependency.
export async function run(callback, options = {}) {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      const name = path.slice(mount.length) || 'index.html'
      const file = resolve(root, name)
      if (!path.startsWith(mount) || !/^(?:assets\/|src\/engine\/|index\.html$|favicon\.svg$|LICENSE$)/.test(name)
        || !file.startsWith(resolve(root) + sep)) throw Error()
      const bytes = await readFile(file)
      res.writeHead(200, {'Content-Type': mime[extname(file)] ?? 'text/plain'}).end(bytes)
    } catch { res.writeHead(404).end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  let browser
  try {
    const baseURL = `http://127.0.0.1:${server.address().port}${mount}`
    browser = await chromium.launch({ channel: 'chrome', headless: true,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], ...options })
    await callback({ browser, baseURL })
  } finally {
    await browser?.close()
    server.close()
    server.closeAllConnections()
  }
}
