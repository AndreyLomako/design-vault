import fs from 'node:fs/promises';
import sharp from '../server/node_modules/sharp/lib/index.js';
import { processUploadedScreen } from '../server/dist/services/imageProcessor.js';

const svg = `
<svg width="1440" height="4200" xmlns="http://www.w3.org/2000/svg">
  <rect width="1440" height="1080" fill="#141413"/>
  <rect x="96" y="280" width="920" height="140" fill="#F6F5F1"/>
  <rect x="96" y="560" width="260" height="60" fill="#C84B31"/>
  <rect y="1080" width="1440" height="120" fill="#F6F5F1"/>
  <rect y="1200" width="1440" height="1060" fill="#F6F5F1"/>
  <rect x="96" y="1380" width="390" height="360" fill="#FFFFFF" stroke="#E3E0D8" stroke-width="2"/>
  <rect x="525" y="1380" width="390" height="360" fill="#FFFFFF" stroke="#E3E0D8" stroke-width="2"/>
  <rect y="2260" width="1440" height="120" fill="#FFFFFF"/>
  <rect y="2380" width="1440" height="1040" fill="#FFFFFF"/>
  <rect x="96" y="2580" width="600" height="720" fill="#F6F5F1"/>
  <rect y="3420" width="1440" height="780" fill="#141413"/>
</svg>`;

const buf = await sharp(Buffer.from(svg)).png().toBuffer();
const res = await processUploadedScreen({
  projectId: '_unit_test',
  screenId: 'sc1',
  buffer: buf,
  pageType: 'home',
});

console.log(
  JSON.stringify(
    {
      width: res.width,
      height: res.height,
      viewport: res.viewport,
      polarity: res.polarity,
      palette: res.palette,
      slices: res.slices.map((s) => ({
        idx: s.sliceIndex,
        y: [s.yStart, s.yEnd],
        h: s.height,
        type: s.sectionType,
      })),
    },
    null,
    2
  )
);

await fs.rm('./data/vault/projects/_unit_test', { recursive: true, force: true });
