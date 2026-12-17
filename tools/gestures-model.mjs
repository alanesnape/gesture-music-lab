import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { model, verifyModel } from '../src/engine/tracking/model.js';

const target = model.file;
const existing = await readFile(target).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
if (existing && await verifyModel(existing).catch(() => false)) {
  console.log('Verified cached Hand Landmarker model.');
} else {
  const source = process.argv[2];
  const temp = target + '.' + process.pid + '.part';
  await mkdir(dirname(target), { recursive: true });
  try {
    const bytes = source ? await readFile(source) : await download();
    await writeFile(temp, await verifyModel(bytes), { flag: 'wx' });
    await rename(temp, target);
    console.log('Installed verified Hand Landmarker model.');
  } finally {
    await rm(temp, { force: true });
  }
}

async function download() {
  const response = await fetch(model.url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error('Model download failed with HTTP ' + response.status);
  return new Uint8Array(await response.arrayBuffer());
}
