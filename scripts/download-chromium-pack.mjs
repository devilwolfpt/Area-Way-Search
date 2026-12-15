import { createWriteStream, existsSync } from 'node:fs';
import { rename, rm, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import browserAiRuntime from '../lib/browser-ai-runtime.js';

const { CHROMIUM_RELEASE, CHROMIUM_PACK_FILENAME } = browserAiRuntime;
const release = CHROMIUM_RELEASE;
const filename = CHROMIUM_PACK_FILENAME;
const sourceUrl = `https://github.com/Sparticuz/chromium/releases/download/${release}/${filename}`;
const outputPath = resolve('public', filename);
const temporaryPath = `${outputPath}.download`;

async function downloadPack() {
  await rm(temporaryPath, { force: true });
  const response = await fetch(sourceUrl);
  if (!response.ok || !response.body) {
    throw new Error(`Could not download Chromium pack: HTTP ${response.status}.`);
  }

  await pipeline(
    Readable.fromWeb(response.body),
    createWriteStream(temporaryPath),
  );
  const downloaded = await stat(temporaryPath);
  if (downloaded.size < 50_000_000) {
    throw new Error(`Downloaded Chromium pack is incomplete (${downloaded.size} bytes).`);
  }

  await rm(outputPath, { force: true });
  await rename(temporaryPath, outputPath);
  console.log(`Downloaded Chromium pack (${downloaded.size} bytes).`);
}

if (existsSync(outputPath) && (await stat(outputPath)).size >= 50_000_000) {
  console.log('Using existing Chromium pack.');
} else {
  await downloadPack();
}
