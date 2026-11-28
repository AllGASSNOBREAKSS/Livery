import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const ICON_SIZES = Object.freeze([16, 32, 48, 256]);
export const ICON_DESIGN_VERSION = 'v1-prismdeck-diamond';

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
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function encodePngRgba(width, height, rgba) {
  const w = Math.trunc(Number(width));
  const h = Math.trunc(Number(height));
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) {
    throw new Error('Invalid PNG dimensions');
  }
  const expected = w * h * 4;
  if (!Buffer.isBuffer(rgba) && !(rgba instanceof Uint8Array)) {
    throw new Error('RGBA buffer must be a Buffer or Uint8Array');
  }
  if (rgba.length !== expected) {
    throw new Error(`Expected ${expected} RGBA bytes, got ${rgba.length}`);
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = w * 4;
  const raw = Buffer.alloc((rowStride + 1) * h);
  for (let y = 0; y < h; y++) {
    const rowOut = y * (rowStride + 1);
    raw[rowOut] = 0;
    const rowIn = y * rowStride;
    for (let i = 0; i < rowStride; i++) {
      raw[rowOut + 1 + i] = rgba[rowIn + i];
    }
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function encodeIcoFromPngs(frames) {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('At least one PNG frame is required to build an ICO file');
  }
  const count = frames.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  const payloads = [];
  let offset = headerSize + dirEntrySize * count;

  for (const frame of frames) {
    const size = Math.trunc(Number(frame.size));
    const png = Buffer.isBuffer(frame.png) ? frame.png : Buffer.from(frame.png);
    if (!Number.isInteger(size) || size <= 0 || size > 256) {
      throw new Error(`Invalid ICO frame size: ${frame.size}`);
    }
    const entry = Buffer.alloc(dirEntrySize);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    payloads.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...payloads]);
}

function lerpColor(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function prismColor(nx, ny) {
  const t = Math.min(1, Math.max(0, (nx + ny) * 0.5));
  const c1 = [56, 189, 248]; // Cyan
  const c2 = [129, 140, 248]; // Indigo
  const c3 = [244, 114, 182]; // Rose
  const c4 = [52, 211, 153]; // Emerald
  if (t < 0.34) return lerpColor(c1, c2, t / 0.34);
  if (t < 0.68) return lerpColor(c2, c3, (t - 0.34) / 0.34);
  return lerpColor(c3, c4, (t - 0.68) / 0.32);
}

export function renderPrismIconRgba(size) {
  const rgba = new Uint8Array(size * size * 4);
  const sub = size <= 32 ? 4 : 2;
  const invSub2 = 1 / (sub * sub);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const u = (px + (sx + 0.5) / sub) / size;
          const v = (py + (sy + 0.5) / sub) / size;
          const dx = Math.abs(u - 0.5);
          const dy = Math.abs(v - 0.5);
          const dOuter = dx / 0.44 + dy / 0.44;
          const dInner = dx / 0.24 + dy / 0.26;

          if (dInner <= 1.0) {
            rAcc += 248;
            gAcc += 250;
            bAcc += 252;
            aAcc += 245;
          } else if (dOuter <= 1.0) {
            const [cr, cg, cb] = prismColor(u, v);
            const isRim = dOuter >= 0.80;
            rAcc += isRim ? cr : Math.round(cr * 0.35 + 11 * 0.65);
            gAcc += isRim ? cg : Math.round(cg * 0.35 + 16 * 0.65);
            bAcc += isRim ? cb : Math.round(cb * 0.35 + 32 * 0.65);
            aAcc += isRim ? 255 : 225;
          }
        }
      }

      const idx = (py * size + px) * 4;
      rgba[idx] = Math.min(255, Math.round(rAcc * invSub2));
      rgba[idx + 1] = Math.min(255, Math.round(gAcc * invSub2));
      rgba[idx + 2] = Math.min(255, Math.round(bAcc * invSub2));
      rgba[idx + 3] = Math.min(255, Math.round(aAcc * invSub2));
    }
  }
  return rgba;
}

export function ensureStudioIcon(outputDir) {
  fs.mkdirSync(outputDir, { recursive: true });
  const iconPath = path.join(outputDir, 'prismdeck.ico');
  const versionPath = path.join(outputDir, 'prismdeck.ico.version');
  const existingVersion = fs.existsSync(versionPath) ? fs.readFileSync(versionPath, 'utf8').trim() : '';
  if (fs.existsSync(iconPath) && existingVersion === ICON_DESIGN_VERSION) {
    return { iconPath, cached: true, version: ICON_DESIGN_VERSION };
  }

  const frames = ICON_SIZES.map((size) => ({
    size,
    png: encodePngRgba(size, size, renderPrismIconRgba(size)),
  }));
  const ico = encodeIcoFromPngs(frames);
  fs.writeFileSync(iconPath, ico);
  fs.writeFileSync(versionPath, `${ICON_DESIGN_VERSION}\n`, 'utf8');
  return { iconPath, cached: false, version: ICON_DESIGN_VERSION };
}
