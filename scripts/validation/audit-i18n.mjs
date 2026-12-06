// Audit i18n : (1) parité FR/EN/AR, (2) clés t('...') utilisées dans le code
// mais absentes des messages (affichage de la clé brute).
// Usage : npm run check:i18n
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LOCALE_FILE = join(ROOT, 'src', 'i18n', 'messages.ts');
const MESSAGES_DIR = join(ROOT, 'src', 'i18n', 'messages');

const localeFiles = [
  LOCALE_FILE,
  ...(existsSync(MESSAGES_DIR)
    ? readdirSync(MESSAGES_DIR, { withFileTypes: true })
        .filter(e => e.isFile() && e.name.endsWith('.ts'))
        .map(e => join(MESSAGES_DIR, e.name))
    : []),
];

const extract = (name) => localeFiles.map((filePath) => {
  const content = readFileSync(filePath, 'utf8');
  const startMarker = `  ${name}: {\n`;
  const start = content.indexOf(startMarker);
  if (start === -1) return '';
  const bodyStart = start + startMarker.length;
  const end = content.indexOf('\n  },', bodyStart);
  return end === -1 ? '' : content.slice(bodyStart, end);
}).join('\n');

/** Les tables découpées vivent dans messages/<locale>/*.ts (sans bloc fr/en/ar). */
const splitPairs = (locale) => {
  const directory = join(MESSAGES_DIR, locale);
  if (!existsSync(directory)) return new Map();
  return readdirSync(directory)
    .filter(file => file.endsWith('.ts') && file !== 'index.ts')
    .map(file => parsePairs(readFileSync(join(directory, file), 'utf8')))
    .reduce((all, map) => new Map([...all, ...map]), new Map());
};

const decode = (s) => s.replace(/\\'/g, "'").replace(/\\n/g, '\n').replace(/\\\\/g, '\\');

const parsePairs = (text) => {
  const map = new Map();
  const re = /'((?:[^'\\]|\\.)*)'\s*:\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[2];
    const value = raw[0] === "'" ? decode(raw.slice(1, -1).replace(/\\'/g, "'")) : decode(raw.slice(1, -1).replace(/\\"/g, '"'));
    map.set(decode(m[1]), value);
  }
  return map;
};

const merge = (split, domains) => new Map([...split, ...domains]);
const fr = merge(splitPairs('fr'), parsePairs(extract('fr')));
const en = merge(splitPairs('en'), parsePairs(extract('en')));
const ar = merge(splitPairs('ar'), parsePairs(extract('ar')));

// ---- (1) parité ----
const onlyIn = (a, b, label) => [...a.keys()].filter((k) => !b.has(k)).map((k) => `${label} : ${k}`);
const parity = [
  ...onlyIn(en, fr, 'EN sans FR'),
  ...onlyIn(ar, fr, 'AR sans FR'),
  ...onlyIn(fr, en, 'FR sans EN'),
  ...onlyIn(fr, ar, 'FR sans AR'),
];
console.log(`Clés : FR=${fr.size} EN=${en.size} AR=${ar.size}`);
console.log(`\n[Parité] différences (${parity.length}) :`);
for (const p of parity) console.log('  ' + p);

// ---- (2) clés utilisées dans le code ----
const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir)) {
    if (['node_modules', 'dist', '.git', '.qwen'].includes(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (['.ts', '.tsx'].includes(extname(entry))) out.push(full);
  }
  return out;
};

const usedKeys = new Map(); // key -> [files]
const addKey = (key, filePath) => {
  if (!key) return;
  const rel = filePath.replace(ROOT, '');
  if (!usedKeys.has(key)) usedKeys.set(key, []);
  if (!usedKeys.get(key).includes(rel)) usedKeys.get(key).push(rel);
};

const keyRe = [
  /\bt\(\s*'((?:[^'\\]|\\.)*)'/g,
  /\bt\(\s*"((?:[^"\\]|\\.)*)"/g,
  /translateLocaleMessage\(\s*[^,]+,\s*'((?:[^'\\]|\\.)*)'/g,
];

const scanDirs = ['src', 'api', 'tests'].map(d => join(ROOT, d)).filter(existsSync);
for (const filePath of scanDirs.flatMap(dir => walk(dir))) {
  const src = readFileSync(filePath, 'utf8');
  for (const re of keyRe) {
    let m;
    while ((m = re.exec(src)) !== null) addKey(decode(m[1]), filePath);
  }
}

const missing = [...usedKeys.keys()].filter((k) => !fr.has(k)).sort();
console.log(`\n[Code] clés t('...') absentes des messages (${missing.length}) :`);
for (const k of missing) {
  console.log(`  ${k}`);
  for (const f of usedKeys.get(k)) console.log(`      <- ${f}`);
}
