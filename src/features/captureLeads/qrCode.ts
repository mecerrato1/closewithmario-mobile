// The sign-up QR code is made on the device. The link is never sent to a QR service or any
// other outside API: this file only does arithmetic on the link's text.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const QRCodeCore = require('qrcode/lib/core/qrcode') as {
  create(text: string, options: { errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H' }): {
    modules: { size: number; get(row: number, col: number): number | boolean };
  };
};

export type QrMatrix = { size: number; dark: boolean[] };

/** Quiet zone around the code, in modules. Matches the web (margin 2). */
export const QR_MARGIN = 2;

export function qrMatrix(text: string): QrMatrix {
  const { modules } = QRCodeCore.create(text, { errorCorrectionLevel: 'M' });
  const dark: boolean[] = [];
  for (let row = 0; row < modules.size; row += 1) {
    for (let col = 0; col < modules.size; col += 1) dark.push(Boolean(modules.get(row, col)));
  }
  return { size: modules.size, dark };
}

/** One SVG path drawing every dark module, in a (size + 2 × margin) unit square. */
export function qrSvgPath(matrix: QrMatrix, margin = QR_MARGIN) {
  let path = '';
  for (let row = 0; row < matrix.size; row += 1) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.dark[row * matrix.size + col]) {
        col += 1;
        continue;
      }
      const start = col;
      while (col < matrix.size && matrix.dark[row * matrix.size + col]) col += 1;
      path += `M${start + margin} ${row + margin}h${col - start}v1h${start - col}z`;
    }
  }
  return path;
}

// ---- PNG, black and white, one bit per pixel ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

const u32 = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];

function chunk(type: string, data: Uint8Array) {
  const typed = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i += 1) typed[i] = type.charCodeAt(i);
  typed.set(data, 4);
  const out = new Uint8Array(12 + data.length);
  out.set(u32(data.length), 0);
  out.set(typed, 4);
  out.set(u32(crc32(typed)), 8 + data.length);
  return out;
}

/** zlib stream with uncompressed ("stored") blocks: simple and always valid. */
function zlibStored(data: Uint8Array) {
  const blocks = Math.max(1, Math.ceil(data.length / 65535));
  const out = new Uint8Array(2 + data.length + blocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let at = 2;
  for (let block = 0; block < blocks; block += 1) {
    const start = block * 65535;
    const length = Math.min(65535, data.length - start);
    out[at] = block === blocks - 1 ? 1 : 0;
    out[at + 1] = length & 0xff;
    out[at + 2] = (length >>> 8) & 0xff;
    out[at + 3] = ~length & 0xff;
    out[at + 4] = (~length >>> 8) & 0xff;
    out.set(data.subarray(start, start + length), at + 5);
    at += 5 + length;
  }
  out.set(u32(adler32(data)), at);
  return out;
}

/** The QR as PNG bytes, about `targetPx` wide, black on white with the quiet zone. */
export function qrPngBytes(matrix: QrMatrix, targetPx = 1024, margin = QR_MARGIN) {
  const modulesWide = matrix.size + margin * 2;
  const scale = Math.max(1, Math.floor(targetPx / modulesWide));
  const width = modulesWide * scale;
  const rowBytes = Math.ceil(width / 8);
  const raw = new Uint8Array((rowBytes + 1) * width);
  for (let y = 0; y < width; y += 1) {
    const rowStart = y * (rowBytes + 1);
    raw[rowStart] = 0; // filter: none
    const moduleRow = Math.floor(y / scale) - margin;
    for (let x = 0; x < width; x += 1) {
      const moduleCol = Math.floor(x / scale) - margin;
      const dark = moduleRow >= 0 && moduleRow < matrix.size && moduleCol >= 0 && moduleCol < matrix.size
        && matrix.dark[moduleRow * matrix.size + moduleCol];
      // Greyscale 1-bit: 1 is white, 0 is black.
      if (!dark) raw[rowStart + 1 + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  const header = new Uint8Array([...u32(width), ...u32(width), 1, 0, 0, 0, 0]);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlibStored(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    png.set(part, at);
    at += part.length;
  }
  return { bytes: png, width };
}
