import { crc32, deflateSync } from "node:zlib";

/*
 * Pictures for the sample data, drawn in code so nothing has to be shipped:
 * photos of a trap on a tiled floor, and signatures. They only have to look
 * like something on the job card and in the PDF.
 */

type Pixel = [number, number, number, number];

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** A PNG with an alpha channel, one pixel at a time. */
export function pngOf(
  width: number,
  height: number,
  pixel: (x: number, y: number) => Pixel,
): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  let at = 0;
  for (let y = 0; y < height; y++) {
    raw[at++] = 0; // no filter
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y);
      raw[at++] = r;
      raw[at++] = g;
      raw[at++] = b;
      raw[at++] = a;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per channel
  header[9] = 6; // red, green, blue, alpha
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));

/**
 * A trap lid on a tiled kitchen floor. "dirty" adds grease around it,
 * "open" shows the trap open, and "crack" draws a cracked tile.
 */
export function trapPhoto(
  options: {
    dirty?: boolean;
    open?: boolean;
    crack?: boolean;
    shift?: number;
  } = {},
): Buffer {
  const width = 480;
  const height = 360;
  const shift = options.shift ?? 0;
  return pngOf(width, height, (x, y) => {
    const tile = (Math.floor((x + shift) / 60) + Math.floor(y / 60)) % 2;
    const grout = (x + shift) % 60 < 2 || y % 60 < 2;
    let r = grout ? 150 : tile ? 205 : 190;
    let g = grout ? 146 : tile ? 202 : 188;
    let b = grout ? 138 : tile ? 194 : 180;
    const dx = x - 240;
    const dy = y - 190;
    const lid = Math.abs(dx) < 120 && Math.abs(dy) < 80;
    if (lid) {
      const edge = Math.abs(dx) > 112 || Math.abs(dy) > 72;
      if (options.open && !edge) {
        // The open trap: dark water.
        const depth = 1 - Math.abs(dy) / 80;
        r = 40 + 20 * depth;
        g = 48 + 25 * depth;
        b = 40 + 10 * depth;
      } else {
        r = edge ? 70 : 104;
        g = edge ? 78 : 112;
        b = edge ? 76 : 108;
        // Bolts in the corners.
        for (const [bx, by] of [
          [-100, -60],
          [100, -60],
          [-100, 60],
          [100, 60],
        ]) {
          if ((dx - (bx ?? 0)) ** 2 + (dy - (by ?? 0)) ** 2 < 36) {
            r = 50;
            g = 52;
            b = 50;
          }
        }
      }
    }
    if (options.dirty && !lid) {
      const near = Math.hypot(dx / 1.4, dy) < 150;
      if (near) {
        const spot = Math.sin(x * 0.07) * Math.cos(y * 0.09);
        if (spot > 0.2) {
          r -= 60;
          g -= 55;
          b -= 70;
        }
      }
    }
    if (options.crack) {
      const line = Math.abs(y - 60 - (x - 20) * 0.45 - 8 * Math.sin(x / 9));
      if (x > 20 && x < 120 && line < 1.6) {
        r = 60;
        g = 58;
        b = 55;
      }
    }
    return [clamp(r), clamp(g), clamp(b), 255];
  });
}

/** A drawn signature: dark ink on a clear background. */
export function signaturePicture(seed: number): Buffer {
  const width = 360;
  const height = 120;
  const ink = new Uint8Array(width * height);
  const dot = (cx: number, cy: number) => {
    for (let y = Math.floor(cy - 2); y <= cy + 2; y++) {
      for (let x = Math.floor(cx - 2); x <= cx + 2; x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= 4.5) ink[y * width + x] = 1;
      }
    }
  };
  const loops = 3 + (seed % 3);
  for (let step = 0; step <= 1400; step++) {
    const t = step / 1400;
    const x = 30 + t * 290;
    const y =
      62 +
      26 * Math.sin(t * Math.PI * loops * 2 + seed) * Math.cos(t * 3 + seed) -
      18 * Math.sin(t * Math.PI * 9 + seed * 0.7) * (1 - t);
    dot(x, y);
  }
  // The underline.
  for (let x = 40; x < 300; x++) dot(x, 100 + 2 * Math.sin(x / 30 + seed));
  return pngOf(width, height, (x, y) =>
    ink[y * width + x] ? [20, 32, 27, 255] : [255, 255, 255, 0],
  );
}

/** A facility's weigh ticket on a clipboard: printed lines on white paper. */
export function ticketPhoto(seed: number): Buffer {
  const width = 480;
  const height = 360;
  return pngOf(width, height, (x, y) => {
    const onPaper = x > 120 && x < 360 && y > 30 && y < 340;
    if (!onPaper) {
      // The clipboard, brown with a little grain.
      const grain = ((x * 13 + y * 7 + seed) % 17) - 8;
      return [clamp(120 + grain), clamp(84 + grain), clamp(52 + grain), 255];
    }
    const row = Math.floor((y - 60) / 22);
    const inRow = (y - 60) % 22;
    const length = 120 + ((row * 37 + seed * 11) % 90);
    const printed = y > 60 && inRow < 6 && x > 140 && x < 140 + length;
    const header = y > 40 && y < 52 && x > 140 && x < 300;
    const ink = printed || header;
    const shade = 248 - Math.round((x - 120) / 40);
    return ink ? [40, 40, 44, 255] : [shade, shade, shade - 4, 255];
  });
}
