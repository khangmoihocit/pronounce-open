import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { constants, gunzipSync, gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const ortOnly = process.argv.includes('--ort-only');

const VOCAB_URL = 'https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en/resolve/main/vocab.json';

function copyOrtDist() {
  const ortDist = join(root, 'node_modules', 'onnxruntime-web', 'dist');
  const outDir = join(root, 'public', 'ort');
  if (!existsSync(ortDist)) {
    console.warn('[prepare-assets] onnxruntime-web/dist not found yet; run npm install first.');
    return;
  }
  mkdirSync(outDir, { recursive: true });
  let count = 0;
  for (const name of readdirSync(ortDist)) {
    if (name.endsWith('.wasm') || name.endsWith('.mjs') || name.endsWith('.js')) {
      copyFileSync(join(ortDist, name), join(outDir, name));
      count += 1;
    }
  }
  console.log(`[prepare-assets] Copied ${count} onnxruntime-web runtime files -> public/ort/`);
}

function normalizeVocab(raw) {
  if (Array.isArray(raw)) return raw;
  return Object.entries(raw)
    .sort((a, b) => a[1] - b[1])
    .map(([token]) => token);
}

async function ensureModels() {
  const outDir = join(root, 'public', 'models');
  mkdirSync(outDir, { recursive: true });

  const siblingOpenPronounce = join(root, '..', 'OpenPronounce');
  const shippedModels = join(siblingOpenPronounce, 'openpronounce', 'models');
  const cmuSource = join(siblingOpenPronounce, 'openpronounce', 'data', 'cmudict.dict.gz');
  const cmuLicense = join(siblingOpenPronounce, 'openpronounce', 'data', 'cmudict.LICENSE');
  const britfoneDir = join(root, '..', 'PeakFour_Full_Source', 'PeakFour', 'third_party', 'britfone-3.0.1');
  const britfoneCsv = join(britfoneDir, 'britfone.main.3.0.1.csv');
  const britfoneLicense = join(britfoneDir, 'LICENSE.txt');

  if (existsSync(shippedModels)) {
    const mapping = {
      'word_mdd_en.json': 'word_mdd_en_student.json',
      'scorer_en.json': 'scorer_en_student.json',
      'word_missing_generic.json': 'word_missing_generic.json',
    };
    for (const [targetName, srcName] of Object.entries(mapping)) {
      const srcPath = join(shippedModels, srcName);
      if (existsSync(srcPath)) {
        const parsed = JSON.parse(readFileSync(srcPath, 'utf8'));
        writeFileSync(join(outDir, targetName), JSON.stringify(parsed));
        console.log(`[prepare-assets] Wrote public/models/${targetName}`);
      }
    }
  }

  if (existsSync(cmuSource)) {
    const lines = [];
    for (let line of gunzipSync(readFileSync(cmuSource)).toString('utf8').split('\n')) {
      line = line.split('#')[0].trim();
      if (!line) continue;
      const [word, ...symbols] = line.split(/\s+/);
      if (!word.includes('(')) lines.push(`${word} ${symbols.join(' ')}`);
    }
    const gz = gzipSync(Buffer.from(lines.join('\n') + '\n'), { level: constants.Z_BEST_COMPRESSION });
    writeFileSync(join(outDir, 'cmudict.txt.gz'), gz);
    if (existsSync(cmuLicense)) copyFileSync(cmuLicense, join(outDir, 'cmudict.LICENSE'));
    console.log(`[prepare-assets] Wrote public/models/cmudict.txt.gz (${lines.length} entries)`);
  }

  if (existsSync(britfoneCsv)) {
    const ukMap = new Map();
    const symbolMap = { g: 'ɡ', 'ɐ': 'ʌ', 'ɛə': 'eə', 'ɪə': 'iə' };
    for (const rawLine of readFileSync(britfoneCsv, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const comma = line.indexOf(',');
      if (comma === -1) continue;
      const rawWord = line.slice(0, comma).trim();
      const variantMatch = rawWord.match(/\((\d+)\)$/);
      if (variantMatch && variantMatch[1] !== '1') continue;
      const word = rawWord.replace(/\(\d+\)$/, '').toLowerCase();
      if (!word || ukMap.has(word)) continue;
      const phones = line
        .slice(comma + 1)
        .trim()
        .split(/\s+/)
        .map((sym) => {
          const clean = sym.replace(/[ˈˌ]/g, '');
          return symbolMap[clean] ?? clean;
        })
        .filter(Boolean);
      if (phones.length) ukMap.set(word, `${word} ${phones.join(' ')}`);
    }
    const ukGz = gzipSync(Buffer.from([...ukMap.values()].join('\n') + '\n'), {
      level: constants.Z_BEST_COMPRESSION,
    });
    writeFileSync(join(outDir, 'britfone.txt.gz'), ukGz);
    if (existsSync(britfoneLicense)) copyFileSync(britfoneLicense, join(outDir, 'britfone.LICENSE'));
    console.log(`[prepare-assets] Wrote public/models/britfone.txt.gz (${ukMap.size} entries)`);
  }

  const vocabTarget = join(outDir, 'vocab.json');
  if (!existsSync(vocabTarget)) {
    console.log(`[prepare-assets] Downloading vocab.json from ${VOCAB_URL}...`);
    const res = await fetch(VOCAB_URL);
    if (!res.ok) throw new Error(`Failed to fetch vocab.json: HTTP ${res.status}`);
    const vocabData = normalizeVocab(await res.json());
    writeFileSync(vocabTarget, JSON.stringify(vocabData));
    console.log(`[prepare-assets] Wrote public/models/vocab.json (${vocabData.length} tokens)`);
  }
}

copyOrtDist();
if (!ortOnly) {
  await ensureModels();
}
