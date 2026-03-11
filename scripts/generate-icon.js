const sharp = require('sharp');
const path = require('path');

const svgPath = path.join(__dirname, '..', 'assets', 'icon.svg');
const pngPath = path.join(__dirname, '..', 'assets', 'icon.png');

async function generate() {
  await sharp(svgPath)
    .resize(256, 256)
    .png()
    .toFile(pngPath);
  console.log('Generated icon.png (256x256)');
}

generate().catch(err => {
  console.error('Icon generation failed:', err);
  process.exit(1);
});
