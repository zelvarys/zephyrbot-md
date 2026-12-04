const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');

for (const name of ['content', 'assets']) {
  const source = path.join(root, name);
  const target = path.join(dist, name);

  if (!fs.existsSync(source)) continue;

  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(source, target, { recursive: true });
  console.log(`Copied ${name} to dist/${name}`);
}

export {};
