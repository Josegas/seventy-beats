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

// Puts the key in .env, only for this user, and keeps any other line. False when it cannot be a key.
function saveKey(key, file = path.join(__dirname, '..', '.env')) {
  key = String(key).trim();
  if (!/^[\w.~+/=-]{8,200}$/.test(key)) return false;
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').split('\n').filter(line => line && !/^\s*SMARTSPECTRA_API_KEY\s*=/.test(line)); } catch { /* no .env yet */ }
  fs.writeFileSync(file, [...lines, `SMARTSPECTRA_API_KEY=${key}`, ''].join('\n'), { mode: 0o600 });
  return true;
}

module.exports = { readKey, saveKey };
