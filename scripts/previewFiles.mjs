import fs from 'node:fs';
import path from 'node:path';

// Only serve regular files inventoried before the local test server starts.
export function previewFiles(directory) {
  const files = new Map();
  function visit(dir, prefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = prefix + '/' + entry.name;
      const absolute = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(absolute, name);
      else if (entry.isFile()) files.set(name, absolute);
    }
  }
  visit(directory, '');
  const home = files.get('/index.html');
  if (!home) throw new Error('Missing dist/index.html. Run npm run build first.');
  return (url = '/') => {
    const pathname = url.split('?', 1)[0];
    return files.get(pathname) ?? home;
  };
}
