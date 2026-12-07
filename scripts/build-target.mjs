/* global console, process */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ALLOWED_TARGETS = new Set(['web', 'capacitor', 'tauri']);
const ALLOWED_COMMANDS = new Set(['build', 'dev', 'preview']);

const [target = '', command = 'build', ...extraArgs] = process.argv.slice(2);

if (!ALLOWED_TARGETS.has(target)) {
  console.error(
    `Invalid VITE_TARGET "${target}". Expected one of: ${Array.from(ALLOWED_TARGETS).join(', ')}`,
  );
  process.exit(1);
}

if (!ALLOWED_COMMANDS.has(command)) {
  console.error(
    `Invalid vite command "${command}". Expected one of: ${Array.from(ALLOWED_COMMANDS).join(', ')}`,
  );
  process.exit(1);
}

const viteBin = resolve(process.cwd(), 'node_modules/vite/bin/vite.js');
if (!existsSync(viteBin)) {
  console.error(`Vite CLI not found at ${viteBin}`);
  process.exit(1);
}

const args = command === 'dev' ? extraArgs : [command, ...extraArgs];
const result = spawnSync(process.execPath, [viteBin, ...args], {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_TARGET: target,
  },
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
