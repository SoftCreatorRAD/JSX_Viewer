const fs = require('fs');
const path = require('path');

const libDir = path.join(__dirname, '..', 'lib');

const copies = [
  {
    src: path.join(__dirname, '..', 'node_modules', 'react', 'umd', 'react.production.min.js'),
    dest: path.join(libDir, 'react.production.min.js'),
  },
  {
    src: path.join(__dirname, '..', 'node_modules', 'react-dom', 'umd', 'react-dom.production.min.js'),
    dest: path.join(libDir, 'react-dom.production.min.js'),
  },
  {
    src: path.join(__dirname, '..', 'node_modules', '@babel', 'standalone', 'babel.min.js'),
    dest: path.join(libDir, 'babel.min.js'),
  },
];

if (!fs.existsSync(libDir)) {
  fs.mkdirSync(libDir, { recursive: true });
}

for (const { src, dest } of copies) {
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    console.log(`Copied: ${path.basename(dest)}`);
  } else {
    console.warn(`Warning: ${src} not found`);
  }
}

console.log('Library copy complete.');
