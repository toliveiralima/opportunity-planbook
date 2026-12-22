import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function isExecutable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// Use explicit locations, never an executable selected through PATH.
export function resolveChromeBinary() {
  const configured = process.env.CHROME_BIN || process.env.CHROMIUM_PATH;
  if (configured) {
    if (!path.isAbsolute(configured) || !isExecutable(configured)) {
      throw new Error('Configure CHROME_BIN ou CHROMIUM_PATH com o caminho absoluto de um executável.');
    }
    return configured;
  }

  for (const candidate of [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/local/bin/chromium',
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ]) {
    if (isExecutable(candidate)) return candidate;
  }

  for (const root of [path.join(os.homedir(), '.cache', 'ms-playwright'), '/ms-playwright']) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      for (const entry of entries) {
        for (const rel of [
          path.join(entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
          path.join(entry, 'chrome-linux64', 'chrome'),
          path.join(entry, 'chrome-linux', 'chrome'),
        ]) {
          const full = path.join(root, rel);
          if (isExecutable(full)) return full;
        }
      }
    } catch {
      // ignore
    }
  }

  throw new Error('Chromium/Chrome não encontrado. Defina CHROME_BIN ou instale Chromium no ambiente.');
}
