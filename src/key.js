// The Presage key lives in .env, which Git ignores.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

// Read on every try, so a key added or corrected in .env works without a restart.
function readKey(file = path.join(__dirname, '..', '.env')) {
  let saved = {};
  try { saved = parseEnv(fs.readFileSync(file, 'utf8')); } catch { /* no .env yet */ }
  return (saved.SMARTSPECTRA_API_KEY || process.env.SMARTSPECTRA_API_KEY || '').trim();
}

module.exports = { readKey };
