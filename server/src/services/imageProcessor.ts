import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from '../config.js';
import type { PaletteSwatch } from '../types.js';

export interface GeneratedSlice {
  sliceIndex: number;
  relativePath: string;
  width: number;
  height: number;
  yStart: number;
  yEnd: number;
  sectionType: string;
}

export interface ProcessedScreenResult {
  filePath: string;
  thumbPath: string;
  width: number;
  height: number;
  viewport: 'desktop' | 'mobile' | 'component';
  polarity: 'light' | 'dark' | 'mixed';
  palette: PaletteSwatch[];
  slices: GeneratedSlice[];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function relativeLuminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export async function extractPaletteAndPolarity(
  imageBuffer: Buffer
): Promise<{ palette: PaletteSwatch[]; polarity: 'light' | 'dark' | 'mixed' }> {
  const { data, info } = await sharp(imageBuffer)
    .resize(96, 96, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPixels = info.width * info.height;
  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();

  let lightPixels = 0;
  let darkPixels = 0;

  for (let i = 0; i < data.length; i += 3) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const lum = relativeLuminance(r, g, b);
    if (lum > 0.62) lightPixels++;
    else if (lum < 0.35) darkPixels++;

    const qr = Math.round(r / 16) * 16;
    const qg = Math.round(g / 16) * 16;
    const qb = Math.round(b / 16) * 16;
    const key = `${qr},${qg},${qb}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count++;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  const sorted = [...buckets.values()]
    .map((b) => ({
      rgb: [b.r / b.count, b.g / b.count, b.b / b.count] as [number, number, number],
      count: b.count,
    }))
    .sort((a, b) => b.count - a.count);

  const merged: Array<{ rgb: [number, number, number]; count: number }> = [];
  for (const item of sorted) {
    const close = merged.find((m) => colorDist(m.rgb, item.rgb) < 34);
    if (close) {
      const total = close.count + item.count;
      close.rgb = [
        (close.rgb[0] * close.count + item.rgb[0] * item.count) / total,
        (close.rgb[1] * close.count + item.rgb[1] * item.count) / total,
        (close.rgb[2] * close.count + item.rgb[2] * item.count) / total,
      ];
      close.count = total;
    } else {
      merged.push({ rgb: [...item.rgb] as [number, number, number], count: item.count });
    }
    if (merged.length >= 16) break;
  }

  merged.sort((a, b) => b.count - a.count);

  // Also grab most saturated accent candidate even if small area (>0.3%)
  const topCandidates = merged.slice(0, 6);
  const accentCandidate = merged
    .slice(1)
    .filter((c) => c.count / totalPixels >= 0.003 && saturation(...c.rgb) > 0.32)
    .sort((a, b) => saturation(...b.rgb) - saturation(...a.rgb))[0];

  if (accentCandidate && !topCandidates.includes(accentCandidate)) {
    topCandidates.pop();
    topCandidates.push(accentCandidate);
  }

  const bgLum = topCandidates[0] ? relativeLuminance(...topCandidates[0].rgb) : 0.9;
  const palette: PaletteSwatch[] = topCandidates.map((c, idx) => {
    const lum = relativeLuminance(...c.rgb);
    const sat = saturation(...c.rgb);
    let role: PaletteSwatch['role'] = 'secondary';
    if (idx === 0) role = 'background';
    else if (sat > 0.32) role = 'accent';
    else if (Math.abs(lum - bgLum) > 0.45) role = 'ink';
    else if (idx === 1) role = 'surface';

    return {
      hex: rgbToHex(...c.rgb),
      ratio: Number(((c.count / totalPixels) * 100).toFixed(1)),
      role,
    };
  });

  const lightRatio = lightPixels / Math.max(1, totalPixels);
  const darkRatio = darkPixels / Math.max(1, totalPixels);
  let polarity: 'light' | 'dark' | 'mixed' = 'mixed';
  if (lightRatio >= 0.55) polarity = 'light';
  else if (darkRatio >= 0.55) polarity = 'dark';

  return { palette, polarity };
}

/**
 * Computes horizontal row visual energy to find clean whitespace/solid seams
 * between page sections so tall mockups are sliced cleanly without chopping text.
 */
async function computeRowEnergy(normalizedBuf: Buffer, width: number, height: number): Promise<Float32Array> {
  const sampleWidth = Math.min(180, width);
  const sampleHeight = Math.min(4000, height);
  const scaleY = height / sampleHeight;

  const { data, info } = await sharp(normalizedBuf)
    .resize(sampleWidth, sampleHeight, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rowEnergy = new Float32Array(height);
  const w = info.width;

  for (let sy = 0; sy < info.height; sy++) {
    const rowOffset = sy * w;
    let sum = 0;
    let diffSum = 0;
    for (let x = 0; x < w; x++) {
      const val = data[rowOffset + x];
      sum += val;
      if (x > 0) diffSum += Math.abs(val - data[rowOffset + x - 1]);
    }
    const mean = sum / w;
    let variance = 0;
    for (let x = 0; x < w; x++) {
      const d = data[rowOffset + x] - mean;
      variance += d * d;
    }
    const energy = Math.sqrt(variance / w) + (diffSum / w) * 1.4;

    const origStart = Math.floor(sy * scaleY);
    const origEnd = Math.min(height, Math.ceil((sy + 1) * scaleY));
    for (let y = origStart; y < origEnd; y++) {
      rowEnergy[y] = energy;
    }
  }

  return rowEnergy;
}

function findBestCutY(
  rowEnergy: Float32Array,
  idealY: number,
  minY: number,
  maxY: number
): { y: number; isCleanSeam: boolean } {
  const start = Math.max(minY, idealY - 260);
  const end = Math.min(maxY, idealY + 260);
  if (start >= end) return { y: idealY, isCleanSeam: false };

  // Prefer a calm 12px horizontal band (padding between sections)
  const band = 12;
  let bestY = idealY;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestRawEnergy = Number.POSITIVE_INFINITY;

  for (let y = start; y <= end; y++) {
    let bandSum = 0;
    let count = 0;
    for (let k = -band; k <= band; k++) {
      const yy = y + k;
      if (yy >= 0 && yy < rowEnergy.length) {
        bandSum += rowEnergy[yy];
        count++;
      }
    }
    const avgEnergy = bandSum / Math.max(1, count);
    // Slight distance penalty so equally calm seams pick closer to idealY
    const distPenalty = (Math.abs(y - idealY) / 260) * 2.5;
    const score = avgEnergy + distPenalty;

    if (score < bestScore) {
      bestScore = score;
      bestY = y;
      bestRawEnergy = avgEnergy;
    }
  }

  return { y: bestY, isCleanSeam: bestRawEnergy < 6.5 };
}

function inferViewport(width: number, height: number, pageType: string): 'desktop' | 'mobile' | 'component' {
  if (pageType === 'mobile') return 'mobile';
  if (pageType === 'modal' || pageType === 'component' || pageType === 'ui-kit') return 'component';
  if (width <= 520 && height >= width * 1.3) return 'mobile';
  if (width < 900 && height < 900) return 'component';
  return 'desktop';
}

export async function processUploadedScreen(params: {
  projectId: string;
  screenId: string;
  buffer: Buffer;
  pageType: string;
}): Promise<ProcessedScreenResult> {
  const { projectId, screenId, buffer, pageType } = params;

  const projectDir = path.join(config.vaultDir, 'projects', projectId);
  const screensDir = path.join(projectDir, 'screens');
  const slicesDir = path.join(projectDir, 'slices', screenId);

  await fs.mkdir(screensDir, { recursive: true });
  await fs.mkdir(slicesDir, { recursive: true });

  const meta = await sharp(buffer, { limitInputPixels: false }).metadata();
  const origW = meta.width ?? 1440;
  const origH = meta.height ?? 900;

  // Normalize max width to 1440px (crisp 1:1 desktop scale, prevents huge 4K retina bloat)
  const maxWidth = 1440;
  const shouldResize = origW > maxWidth;
  const normalizedPipeline = sharp(buffer, { limitInputPixels: false }).rotate();
  if (shouldResize) {
    normalizedPipeline.resize({ width: maxWidth, withoutEnlargement: true });
  }

  const normalizedWebpBuffer = await normalizedPipeline.webp({ quality: 88 }).toBuffer();
  const normMeta = await sharp(normalizedWebpBuffer, { limitInputPixels: false }).metadata();
  const width = normMeta.width ?? origW;
  const height = normMeta.height ?? origH;

  const fullRelPath = path.posix.join('projects', projectId, 'screens', `${screenId}.webp`);
  const thumbRelPath = path.posix.join('projects', projectId, 'screens', `${screenId}_thumb.webp`);

  await fs.writeFile(path.join(config.vaultDir, fullRelPath), normalizedWebpBuffer);

  // Thumbnail (top crop for tall pages so gallery cards look crisp, full fit for compact screens)
  const thumbSharp = sharp(normalizedWebpBuffer, { limitInputPixels: false });
  if (height > width * 1.45) {
    const cropH = Math.min(height, Math.round(width * 1.15));
    await thumbSharp
      .extract({ left: 0, top: 0, width, height: cropH })
      .resize({ width: 640, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(path.join(config.vaultDir, thumbRelPath));
  } else {
    await thumbSharp
      .resize({ width: 640, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(path.join(config.vaultDir, thumbRelPath));
  }

  const { palette, polarity } = await extractPaletteAndPolarity(normalizedWebpBuffer);
  const viewport = inferViewport(width, height, pageType);

  // Smart Viewport Slicing
  const slices: GeneratedSlice[] = [];
  const maxSingleHeight = viewport === 'mobile' ? 1200 : 1650;

  if (height <= maxSingleHeight) {
    const sliceRelPath = path.posix.join('projects', projectId, 'slices', screenId, `slice_00.webp`);
    await fs.writeFile(path.join(config.vaultDir, sliceRelPath), normalizedWebpBuffer);
    slices.push({
      sliceIndex: 0,
      relativePath: sliceRelPath,
      width,
      height,
      yStart: 0,
      yEnd: height,
      sectionType: pageType === 'modal' ? 'modal' : pageType === 'ui-kit' ? 'ui-kit' : 'hero',
    });
  } else {
    const rowEnergy = await computeRowEnergy(normalizedWebpBuffer, width, height);
    const targetSliceH = viewport === 'mobile' ? Math.round(width * 1.75) : Math.round(width * 0.85);
    const minSliceH = Math.round(targetSliceH * 0.55);

    const ranges: Array<{ yStart: number; yEnd: number }> = [];
    let cursor = 0;

    while (cursor < height) {
      const remaining = height - cursor;
      if (remaining <= targetSliceH * 1.32) {
        ranges.push({ yStart: cursor, yEnd: height });
        break;
      }

      const idealCut = cursor + targetSliceH;
      const cut = findBestCutY(rowEnergy, idealCut, cursor + minSliceH, height - 220);
      ranges.push({ yStart: cursor, yEnd: cut.y });

      // Small overlap only if cut wasn't a clean background seam
      cursor = cut.isCleanSeam ? cut.y : Math.max(cursor + minSliceH, cut.y - 64);

      if (ranges.length >= 24) {
        ranges.push({ yStart: cursor, yEnd: height });
        break;
      }
    }

    for (let i = 0; i < ranges.length; i++) {
      const { yStart, yEnd } = ranges[i];
      const sliceH = Math.max(1, yEnd - yStart);
      const sliceName = `slice_${String(i).padStart(2, '0')}.webp`;
      const sliceRelPath = path.posix.join('projects', projectId, 'slices', screenId, sliceName);

      await sharp(normalizedWebpBuffer, { limitInputPixels: false })
        .extract({ left: 0, top: yStart, width, height: sliceH })
        .webp({ quality: 86 })
        .toFile(path.join(config.vaultDir, sliceRelPath));

      let tentativeType = 'section';
      if (i === 0 && (pageType === 'landing' || pageType === 'home' || pageType === 'page')) {
        tentativeType = 'hero';
      } else if (i === ranges.length - 1 && ranges.length >= 2 && pageType !== 'modal') {
        tentativeType = 'footer';
      } else if (pageType === 'modal') {
        tentativeType = 'modal';
      } else if (pageType === 'ui-kit') {
        tentativeType = 'ui-kit';
      }

      slices.push({
        sliceIndex: i,
        relativePath: sliceRelPath,
        width,
        height: sliceH,
        yStart,
        yEnd,
        sectionType: tentativeType,
      });
    }
  }

  return {
    filePath: fullRelPath,
    thumbPath: thumbRelPath,
    width,
    height,
    viewport,
    polarity,
    palette,
    slices,
  };
}

export function mergeProjectPalettes(palettes: PaletteSwatch[][]): PaletteSwatch[] {
  const flat = palettes.flat();
  if (flat.length === 0) return [];
  const byHex = new Map<string, { hex: string; ratioSum: number; count: number; role: PaletteSwatch['role'] }>();
  for (const s of flat) {
    const cur = byHex.get(s.hex);
    if (cur) {
      cur.ratioSum += s.ratio;
      cur.count++;
    } else {
      byHex.set(s.hex, { hex: s.hex, ratioSum: s.ratio, count: 1, role: s.role });
    }
  }
  return [...byHex.values()]
    .sort((a, b) => b.ratioSum - a.ratioSum)
    .slice(0, 6)
    .map((item) => ({
      hex: item.hex,
      ratio: Number((item.ratioSum / palettes.length).toFixed(1)),
      role: item.role,
    }));
}
