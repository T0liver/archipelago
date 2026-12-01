import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = path.resolve(__dirname, '../src-tauri/icons');

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, 'ascii');
  if (data.length > 0) {
    data.copy(chunk, 8);
  }
  const checksum = crc32(chunk.subarray(4, 8 + data.length));
  chunk.writeUInt32BE(checksum, 8 + data.length);
  return chunk;
}

function encodeRgbaPng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = 6; // Color type 6 = truecolor with alpha (RGBA)
  ihdr[10] = 0; // Deflate compression
  ihdr[11] = 0; // Adaptive filtering
  ihdr[12] = 0; // Non-interlaced

  const stride = width * 4;
  const rawScanlines = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + stride);
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    rgba.copy(rawScanlines, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });

  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(c1, c2, t) {
  const k = clamp01(t);
  return [
    mix(c1[0], c2[0], k),
    mix(c1[1], c2[1], k),
    mix(c1[2], c2[2], k),
  ];
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const outX = Math.max(qx, 0);
  const outY = Math.max(qy, 0);
  return Math.hypot(outX, outY) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Evaluates normalized [0..1]x[0..1] icon coordinates for a cozy emerald & golden-lantern
 * island floating on deep ocean `#07131c`.
 */
function sampleCozyIslandIcon(u, v) {
  const cx = u - 0.5;
  const cy = v - 0.5;

  // Rounded badge silhouette
  const badgeDist = sdRoundedBox(cx, cy, 0.455, 0.455, 0.115);
  if (badgeDist > 0.012) {
    return [0, 0, 0, 0];
  }
  const badgeAlpha = 1 - smoothstep(-0.006, 0.008, badgeDist);

  // Base deep ocean (#07131c) with subtle lagoon depth gradient & starry twilight top
  const deepOcean = [7, 19, 28];
  const twilightSky = [13, 35, 50];
  let rgb = mixColor(twilightSky, deepOcean, smoothstep(0.15, 0.72, v));

  // Subtle warm horizon / lantern atmospheric glow in background
  const lanternX = 0.55;
  const lanternY = 0.34;
  const dLantern = Math.hypot(u - lanternX, v - lanternY);
  const skyHalo = Math.exp(-dLantern * dLantern * 18.0);
  rgb = mixColor(rgb, [245, 168, 56], skyHalo * 0.36);

  // Elliptical shoreline & turquoise reef around island base
  const waterDx = (u - 0.5) / 0.37;
  const waterDy = (v - 0.65) / 0.17;
  const waterR = Math.hypot(waterDx, waterDy);

  if (v > 0.48) {
    // Shallow turquoise lagoon glow
    const reefMask = 1 - smoothstep(0.68, 1.18, waterR);
    rgb = mixColor(rgb, [20, 148, 142], reefMask * 0.58);

    // Concentric shoreline foam ring
    const foamRing =
      Math.exp(-Math.pow((waterR - 0.94) / 0.055, 2)) * 0.75 +
      Math.exp(-Math.pow((waterR - 1.08) / 0.035, 2)) * 0.32;
    rgb = mixColor(rgb, [222, 250, 246], clamp01(foamRing));

    // Warm golden lantern reflection shimmering on water ripples below the beacon
    const reflDx = (u - lanternX) / 0.095;
    const reflDy = (v - 0.77) / 0.13;
    const reflEnv = Math.exp(-(reflDx * reflDx + reflDy * reflDy) * 1.6);
    const waveBand = 0.55 + 0.45 * Math.sin(v * 78.0);
    rgb = mixColor(rgb, [252, 206, 98], clamp01(reflEnv * waveBand * 0.65));
  }

  // Chamfered limestone & sandy cove base terrace
  const cliffDx = (u - 0.5) / 0.325;
  const cliffDy = (v - 0.635) / 0.125;
  const cliffR = Math.hypot(cliffDx, cliffDy);
  const cliffMask = 1 - smoothstep(0.93, 1.01, cliffR);
  if (cliffMask > 0) {
    const cliffShade = mixColor([219, 186, 134], [134, 118, 104], smoothstep(0.58, 0.73, v));
    rgb = mixColor(rgb, cliffShade, cliffMask);
  }

  // Lower lush emerald terrace
  const t1Dx = (u - 0.495) / 0.295;
  const t1Dy = (v - 0.585) / 0.115;
  const t1Mask = 1 - smoothstep(0.92, 1.0, Math.hypot(t1Dx, t1Dy));
  if (t1Mask > 0) {
    const emeraldLow = mixColor([52, 211, 153], [13, 148, 108], smoothstep(0.49, 0.66, v));
    rgb = mixColor(rgb, emeraldLow, t1Mask);
  }

  // Upper highland emerald terrace mound
  const t2Dx = (u - 0.515) / 0.205;
  const t2Dy = (v - 0.505) / 0.095;
  const t2Mask = 1 - smoothstep(0.9, 1.0, Math.hypot(t2Dx, t2Dy));
  if (t2Mask > 0) {
    const emeraldHigh = mixColor([110, 231, 183], [16, 185, 129], smoothstep(0.41, 0.56, v));
    rgb = mixColor(rgb, emeraldHigh, t2Mask);
  }

  // Cozy stylized pine tree on left terrace (x ~ 0.36)
  const treeX = 0.365;
  if (v >= 0.28 && v <= 0.55) {
    // Trunk
    if (v > 0.49 && Math.abs(u - treeX) < 0.016) {
      rgb = mixColor(rgb, [110, 74, 52], 0.95);
    }
    // Two stacked pine cones
    const tierA = (v - 0.29) / 0.14;
    if (tierA >= 0 && tierA <= 1) {
      const halfW = 0.015 + tierA * 0.068;
      const m = 1 - smoothstep(halfW - 0.012, halfW + 0.008, Math.abs(u - treeX));
      if (m > 0) {
        const pineCol = u < treeX ? [52, 211, 153] : [6, 118, 86];
        rgb = mixColor(rgb, pineCol, m);
      }
    }
    const tierB = (v - 0.37) / 0.145;
    if (tierB >= 0 && tierB <= 1) {
      const halfW = 0.02 + tierB * 0.082;
      const m = 1 - smoothstep(halfW - 0.012, halfW + 0.008, Math.abs(u - treeX));
      if (m > 0) {
        const pineCol = u < treeX ? [34, 197, 142] : [5, 96, 72];
        rgb = mixColor(rgb, pineCol, m);
      }
    }
  }

  // Cozy golden-lantern cottage / beacon tower on right highland (x ~ 0.55)
  const towerDist = sdRoundedBox(u - lanternX, v - 0.405, 0.056, 0.078, 0.015);
  const towerMask = 1 - smoothstep(-0.006, 0.008, towerDist);
  if (towerMask > 0) {
    const wallColor = mixColor([248, 240, 224], [206, 189, 168], smoothstep(0.49, 0.61, u));
    rgb = mixColor(rgb, wallColor, towerMask);
  }

  // Pitched warm terracotta/slate roof cap above lantern chamber
  if (v >= 0.24 && v <= 0.335) {
    const roofT = (v - 0.24) / 0.095;
    const roofHalfW = 0.01 + roofT * 0.082;
    const roofMask = 1 - smoothstep(roofHalfW - 0.01, roofHalfW + 0.008, Math.abs(u - lanternX));
    if (roofMask > 0) {
      const roofCol = u < lanternX ? [225, 104, 76] : [168, 66, 52];
      rgb = mixColor(rgb, roofCol, roofMask);
    }
  }

  // Glowing golden lantern core & warm bloom halo
  const lanternCoreDist = sdRoundedBox(u - lanternX, v - 0.368, 0.032, 0.028, 0.01);
  const lanternCoreMask = 1 - smoothstep(-0.005, 0.008, lanternCoreDist);
  if (lanternCoreMask > 0) {
    rgb = mixColor(rgb, [255, 247, 194], lanternCoreMask);
  }
  const warmBloom = Math.exp(-dLantern * dLantern * 95.0);
  rgb = mixColor(rgb, [253, 214, 92], clamp01(warmBloom * 0.72));

  // Crisp subtle inner rim border around rounded badge
  const rimBand = 1 - smoothstep(0.0, 0.016, Math.abs(badgeDist + 0.012));
  rgb = mixColor(rgb, [76, 168, 162], rimBand * 0.38);

  return [
    Math.round(clamp01(rgb[0] / 255) * 255),
    Math.round(clamp01(rgb[1] / 255) * 255),
    Math.round(clamp01(rgb[2] / 255) * 255),
    Math.round(clamp01(badgeAlpha) * 255),
  ];
}

function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  // Use 2x2 supersampling on smaller sizes for silky anti-aliased edges
  const samples = size <= 128 ? 2 : 1;
  const invSamples = 1 / (samples * samples);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const [r, g, b, a] = sampleCozyIslandIcon(u, v);
          const alphaWeight = a / 255;
          rAcc += r * alphaWeight;
          gAcc += g * alphaWeight;
          bAcc += b * alphaWeight;
          aAcc += a;
        }
      }

      const finalA = aAcc * invSamples;
      const normWeight = finalA > 0 ? 255 / aAcc : 0;
      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(Math.min(255, rAcc * normWeight));
      buf[idx + 1] = Math.round(Math.min(255, gAcc * normWeight));
      buf[idx + 2] = Math.round(Math.min(255, bAcc * normWeight));
      buf[idx + 3] = Math.round(Math.min(255, finalA));
    }
  }

  return buf;
}

function encodeIcoWithPngFrames(frames) {
  const count = frames.length;
  const dirSize = 6 + count * 16;
  const header = Buffer.alloc(dirSize);

  header.writeUInt16LE(0, 0); // Reserved = 0
  header.writeUInt16LE(1, 2); // Resource type = 1 (ICO)
  header.writeUInt16LE(count, 4);

  let dataOffset = dirSize;
  for (let i = 0; i < count; i++) {
    const { size, png } = frames[i];
    const entryPos = 6 + i * 16;
    header[entryPos] = size >= 256 ? 0 : size; // Width (0 means 256)
    header[entryPos + 1] = size >= 256 ? 0 : size; // Height (0 means 256)
    header[entryPos + 2] = 0; // Palette count
    header[entryPos + 3] = 0; // Reserved
    header.writeUInt16LE(1, entryPos + 4); // Color planes
    header.writeUInt16LE(32, entryPos + 6); // Bits per pixel (RGBA)
    header.writeUInt32LE(png.length, entryPos + 8); // Frame byte length
    header.writeUInt32LE(dataOffset, entryPos + 12); // Frame byte offset
    dataOffset += png.length;
  }

  return Buffer.concat([header, ...frames.map((f) => f.png)]);
}

function encodeIcnsWithPngFrames(entries) {
  const chunks = entries.map(({ osType, png }) => {
    if (osType.length !== 4) {
      throw new Error(`Invalid ICNS OSType: ${osType}`);
    }
    const chunkLen = 8 + png.length;
    const chunk = Buffer.alloc(chunkLen);
    chunk.write(osType, 0, 4, 'ascii');
    chunk.writeUInt32BE(chunkLen, 4);
    png.copy(chunk, 8);
    return chunk;
  });

  const bodyLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const totalLen = 8 + bodyLen;
  const header = Buffer.alloc(8);
  header.write('icns', 0, 4, 'ascii');
  header.writeUInt32BE(totalLen, 4);

  return Buffer.concat([header, ...chunks]);
}

function generateAllIcons() {
  fs.mkdirSync(ICONS_DIR, { recursive: true });

  const pngBySize = new Map();
  for (const size of [16, 32, 48, 64, 128, 256, 512]) {
    const rgba = renderIconRgba(size);
    pngBySize.set(size, encodeRgbaPng(size, size, rgba));
  }

  const outputs = [
    ['32x32.png', pngBySize.get(32)],
    ['128x128.png', pngBySize.get(128)],
    ['128x128@2x.png', pngBySize.get(256)],
    ['icon.png', pngBySize.get(512)],
  ];

  for (const [filename, buffer] of outputs) {
    fs.writeFileSync(path.join(ICONS_DIR, filename), buffer);
  }

  const icoBuffer = encodeIcoWithPngFrames([
    { size: 16, png: pngBySize.get(16) },
    { size: 32, png: pngBySize.get(32) },
    { size: 48, png: pngBySize.get(48) },
    { size: 256, png: pngBySize.get(256) },
  ]);
  fs.writeFileSync(path.join(ICONS_DIR, 'icon.ico'), icoBuffer);

  const icnsBuffer = encodeIcnsWithPngFrames([
    { osType: 'icp4', png: pngBySize.get(16) },
    { osType: 'icp5', png: pngBySize.get(32) },
    { osType: 'icp6', png: pngBySize.get(64) },
    { osType: 'ic07', png: pngBySize.get(128) },
    { osType: 'ic08', png: pngBySize.get(256) },
    { osType: 'ic09', png: pngBySize.get(512) },
    { osType: 'ic11', png: pngBySize.get(32) },
    { osType: 'ic12', png: pngBySize.get(64) },
    { osType: 'ic13', png: pngBySize.get(256) },
    { osType: 'ic14', png: pngBySize.get(512) },
  ]);
  fs.writeFileSync(path.join(ICONS_DIR, 'icon.icns'), icnsBuffer);

  console.log(
    `Generated Archipelago RGBA PNG, ICO & ICNS icons in ${path.relative(process.cwd(), ICONS_DIR)}`
  );
}

generateAllIcons();
