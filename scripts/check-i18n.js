/**
 * i18n Key Verification Script
 * Validates that all keys present in en.json exist in hi.json and mr.json.
 * Reports any missing keys and returns exit code 0 if all keys are aligned.
 */

const fs = require('fs');
const path = require('path');

const localesDir = path.join(__dirname, '..', 'src', 'locales');
const enPath = path.join(localesDir, 'en.json');
const hiPath = path.join(localesDir, 'hi.json');
const mrPath = path.join(localesDir, 'mr.json');

function flattenKeys(obj, prefix = '') {
  let keys = [];
  for (const k of Object.keys(obj)) {
    if (k.startsWith('__')) continue; // Skip comments
    const nextKey = prefix ? `${prefix}.${k}` : k;
    if (typeof obj[k] === 'object' && obj[k] !== null && !Array.isArray(obj[k])) {
      keys = keys.concat(flattenKeys(obj[k], nextKey));
    } else {
      keys.push(nextKey);
    }
  }
  return keys;
}

try {
  const enData = JSON.parse(fs.readFileSync(enPath, 'utf8'));
  const hiData = JSON.parse(fs.readFileSync(hiPath, 'utf8'));
  const mrData = JSON.parse(fs.readFileSync(mrPath, 'utf8'));

  const enKeys = flattenKeys(enData);
  const hiKeys = new Set(flattenKeys(hiData));
  const mrKeys = new Set(flattenKeys(mrData));

  console.log(`\n========================================`);
  console.log(`🌐 AlphaCare i18n Key Verification Check`);
  console.log(`========================================`);
  console.log(`Total base keys in en.json: ${enKeys.length}`);

  const missingInHi = enKeys.filter(k => !hiKeys.has(k));
  const missingInMr = enKeys.filter(k => !mrKeys.has(k));

  let hasError = false;

  if (missingInHi.length > 0) {
    console.error(`\n❌ Missing keys in hi.json (${missingInHi.length}):`);
    missingInHi.forEach(k => console.error(`  - ${k}`));
    hasError = true;
  } else {
    console.log(`✅ hi.json: 0 missing keys (100% matched)`);
  }

  if (missingInMr.length > 0) {
    console.error(`\n❌ Missing keys in mr.json (${missingInMr.length}):`);
    missingInMr.forEach(k => console.error(`  - ${k}`));
    hasError = true;
  } else {
    console.log(`✅ mr.json: 0 missing keys (100% matched)`);
  }

  console.log(`========================================\n`);

  if (hasError) {
    process.exit(1);
  } else {
    console.log(`🎉 ALL LOCALES FULLY SYNCHRONIZED. Zero missing keys!\n`);
    process.exit(0);
  }
} catch (err) {
  console.error('Error during i18n check:', err);
  process.exit(1);
}

