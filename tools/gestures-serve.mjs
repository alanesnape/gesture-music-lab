// Serve only this experiment, never the root application or other repo files.
import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { model } from '../src/engine/tracking/model.js';

const host = '127.0.0.1';
const stage = process.argv[2] === 'stage';
const instrument = process.argv[2] === 'instrument';
const entry = stage ? 'stage' : instrument ? 'instrument' : 'gestures';
const port = Number(process.env.PORT || (stage ? 4390 : instrument ? 4389 : 4388));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.task': 'application/octet-stream' };
const allowed = [
  /^playground\/(?:gestures|instrument|stage)\/[\w-]+\.(?:html|css|js)$/,
  /^src\/engine\/(?:[\w-]+\/)*[\w-]+\.js$/,
  /^node_modules\/@mediapipe\/tasks-vision\/(?:vision_bundle\.mjs|wasm\/vision_wasm_(?:module_|nosimd_)?internal\.(?:js|wasm))$/,
];
if (process.env.MUSIC_TEST === '1') allowed.push(/^tests\/music\/offline\.js$/);
if (process.env.STAGE_TEST === '1') allowed.push(/^tests\/stage\/alignment\.js$/);

const server = createServer(async (req, res) => {
  const origin = host + ':' + server.address().port;
  if (req.headers.host !== origin || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(403).end();
    return;
  }
  let file = req.url.split('?')[0].slice(1);
  if (file === '' || /^playground\/(?:gestures|instrument|stage)$/.test(file)) {
    res.writeHead(302, { Location: file ? '/' + file + '/' : '/playground/' + entry + '/' }).end();
    return;
  }
  if (/^playground\/(?:gestures|instrument|stage)\/$/.test(file)) file += 'index.html';
  try {
    if (file !== model.file && !allowed.some(pattern => pattern.test(file))) throw Error();
    if (await realpath(file) !== resolve(file)) throw Error();
    const bytes = await readFile(file);
    res.writeHead(200, {
      'Content-Type': types[extname(file)], 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Permissions-Policy': file === 'playground/stage/index.html' ? 'microphone=(self), camera=(self)' : 'microphone=(), camera=(self)',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; media-src 'self' blob:; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(port, host, () => console.log(`Engine playground at http://${host}:${server.address().port}/playground/${entry}/`));
