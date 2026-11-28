import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wranglerConfig = path.resolve(__dirname, '../wrangler.toml');
const wranglerBin = path.resolve(__dirname, '../node_modules/wrangler/bin/wrangler.js');
const HEALTH_URL = 'https://flatledger-admin.singhaankit165.workers.dev/health';

function promptMaskedPin(promptText) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    let value = '';

    process.stdout.write(promptText);
    if (stdin.isTTY) {
      stdin.setRawMode(true);
    }
    stdin.resume();
    stdin.setEncoding('utf8');

    const cleanup = () => {
      stdin.removeListener('data', onData);
      if (stdin.isTTY) {
        stdin.setRawMode(false);
      }
      stdin.pause();
    };

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          cleanup();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          cleanup();
          process.stdout.write('\nCancelled.\n');
          process.exit(1);
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }
        if (/^\d$/.test(ch)) {
          value += ch;
          process.stdout.write('*');
        }
      }
    };

    stdin.on('data', onData);
  });
}

async function main() {
  if (!fs.existsSync(wranglerBin)) {
    console.error('Error: Wrangler binary not found. Run "npm --prefix worker install" first.');
    process.exit(1);
  }

  const pin = (await promptMaskedPin('Enter new 6-digit Administrator PIN: ')).trim();
  if (!/^\d{6}$/.test(pin)) {
    console.error('Error: PIN must contain exactly 6 numeric digits.');
    process.exit(1);
  }

  const confirm = (await promptMaskedPin('Confirm 6-digit Administrator PIN: ')).trim();
  if (pin !== confirm) {
    console.error('Error: PIN and confirmation do not match.');
    process.exit(1);
  }

  // Exact parameters matching worker/src/crypto.ts (PBKDF2-SHA256, 100,000 iterations, 256-bit)
  const salt = crypto.randomBytes(16);
  const derived = crypto.pbkdf2Sync(pin, salt, 100_000, 32, 'sha256');
  const formattedHash = `${salt.toString('hex')}:${derived.toString('hex')}`;

  console.log('Uploading INITIAL_ADMIN_PIN_HASH secret to Cloudflare Worker...');
  const result = spawnSync(
    process.execPath,
    [wranglerBin, 'secret', 'put', 'INITIAL_ADMIN_PIN_HASH', '--config', wranglerConfig],
    {
      input: formattedHash,
      stdio: ['pipe', 'inherit', 'inherit'],
      encoding: 'utf8',
    }
  );

  if (result.error) {
    console.error('Error launching Wrangler:', result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error('Error: Failed to upload INITIAL_ADMIN_PIN_HASH secret.');
    process.exit(result.status ?? 1);
  }

  console.log('Verifying Worker /health endpoint...');
  const res = await fetch(HEALTH_URL);
  const health = await res.json();
  if (health?.configured?.pin === true) {
    console.log('Success: Worker /health reports "pin": true.');
  } else {
    console.error('Warning: Worker /health did not report "pin": true:', JSON.stringify(health));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : 'Unexpected error');
  process.exit(1);
});
