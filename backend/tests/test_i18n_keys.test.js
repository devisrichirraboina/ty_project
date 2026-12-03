const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

describe('i18n Locale Completeness Suite', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const enPath = path.join(rootDir, 'src/locales/en.json');
  const hiPath = path.join(rootDir, 'src/locales/hi.json');
  const mrPath = path.join(rootDir, 'src/locales/mr.json');

  test('All locale files (en.json, hi.json, mr.json) exist and are valid JSON', () => {
    assert.ok(fs.existsSync(enPath), 'en.json must exist');
    assert.ok(fs.existsSync(hiPath), 'hi.json must exist');
    assert.ok(fs.existsSync(mrPath), 'mr.json must exist');

    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(enPath, 'utf8')), 'en.json must parse as JSON');
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(hiPath, 'utf8')), 'hi.json must parse as JSON');
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(mrPath, 'utf8')), 'mr.json must parse as JSON');
  });

  test('All i18n keys used in src/ exist across all locales (en, hi, mr)', () => {
    const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
    const hi = JSON.parse(fs.readFileSync(hiPath, 'utf8'));
    const mr = JSON.parse(fs.readFileSync(mrPath, 'utf8'));

    function getNested(obj, keyPath) {
      const parts = keyPath.split('.');
      let curr = obj;
      for (const p of parts) {
        if (!curr || typeof curr !== 'object' || !(p in curr)) return undefined;
        curr = curr[p];
      }
      return curr;
    }

    const usedKeys = new Set();
    function scanDir(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scanDir(full);
        else if (/\.(js|jsx)$/.test(entry.name)) {
          const code = fs.readFileSync(full, 'utf8');
          const regex = /\bt\(\s*['"]([a-zA-Z0-9_.-]+)['"]/g;
          let m;
          while ((m = regex.exec(code)) !== null) {
            usedKeys.add(m[1]);
          }
        }
      }
    }
    scanDir(path.join(rootDir, 'src'));

    assert.ok(usedKeys.size > 0, 'Should find keys in src/');

    const missingEn = [];
    const missingHi = [];
    const missingMr = [];

    for (const k of usedKeys) {
      if (getNested(en, k) === undefined) missingEn.push(k);
      if (getNested(hi, k) === undefined) missingHi.push(k);
      if (getNested(mr, k) === undefined) missingMr.push(k);
    }

    assert.deepEqual(missingEn, [], `Keys missing in en.json: ${missingEn.join(', ')}`);
    assert.deepEqual(missingHi, [], `Keys missing in hi.json: ${missingHi.join(', ')}`);
    assert.deepEqual(missingMr, [], `Keys missing in mr.json: ${missingMr.join(', ')}`);
  });
});

