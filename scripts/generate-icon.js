// Grauque icon generator — renders the orb mark at every macOS icon size.
// Design: near-black squircle, a sphere of warm-white dots, one emerald spark.
// Pure Node (zlib only) so it runs anywhere without image dependencies.

const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

/* ---------- Minimal PNG encoder ---------- */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function writePNG(file, width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const png = Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  fs.writeFileSync(file, png);
}

/* ---------- Scene helpers ---------- */

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Signed distance to a rounded rectangle centered at (cx, cy).
function roundedRectSDF(px, py, half, radius) {
  const qx = Math.abs(px) - (half - radius);
  const qy = Math.abs(py) - (half - radius);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - radius;
}

function mix(base, added, amount) {
  return [
    base[0] + (added[0] - base[0]) * amount,
    base[1] + (added[1] - base[1]) * amount,
    base[2] + (added[2] - base[2]) * amount
  ];
}

/* ---------- The orb mark ---------- */

const BG = [10, 10, 11];        // #0A0A0B
const DOT = [244, 244, 246];    // warm white — the whole mark is monochrome
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

function orbPoints(count) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = i * GOLDEN;
    points.push([Math.cos(phi) * r, y, Math.sin(phi) * r]);
  }
  return points;
}

function renderIcon(size) {
  const S = 4; // supersampling factor
  const W = size * S;
  const rgba = Buffer.alloc(W * W * 4);

  const half = W / 2;
  const corner = 0.2237 * W;               // Apple-style squircle radius
  const tilt = (-20 * Math.PI) / 180;      // viewing angle, slightly from above

  const dotCount = size >= 512 ? 168 : size >= 256 ? 120 : size >= 128 ? 84 : size >= 64 ? 52 : 24;
  const points = orbPoints(dotCount);

  const R = 0.315 * W;                     // orb radius in px
  const spacing = Math.sqrt((4 * Math.PI * R * R) / dotCount);
  // Small icons need fewer, fatter dots so the orb reads as one shape, not noise.
  const dotBase = spacing * (size >= 64 ? 0.30 : 0.46);

  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const dots = points.map((p) => {
    const [x, y, z] = p;
    const yv = y * cosT - z * sinT;
    const zv = y * sinT + z * cosT;
    const depth = (zv + 1) / 2;            // 0 = far, 1 = near
    return {
      x: half + x * R,
      y: half - yv * R,
      depth,
      radius: dotBase * (0.62 + 0.38 * depth),
      alpha: size >= 64
        ? 0.16 + 0.84 * Math.pow(depth, 1.6)
        : 0.28 + 0.72 * Math.pow(depth, 1.2),
      color: DOT
    };
  });

  for (let py = 0; py < W; py++) {
    for (let px = 0; px < W; px++) {
      const idx = (py * W + px) * 4;

      // Rounded-rect coverage with a 1px antialiased edge.
      const d = roundedRectSDF(px - half + 0.5, py - half + 0.5, half, corner);
      const cover = clamp01(0.5 - d * S);
      if (cover <= 0) continue; // transparent corner

      let color = BG;
      let alpha = cover;

      // Inner hairline to catch light on the dark squircle.
      const inset = 2.5 * S;
      const hair = Math.abs(roundedRectSDF(px - half + 0.5, py - half + 0.5, half - inset, corner - inset));
      if (hair < 0.75 * S) {
        color = mix(color, [255, 255, 255], 0.07);
      }

      // Orb dots, painter's order far -> near.
      let dotA = 0;
      let dotColor = null;
      for (const dot of dots) {
        const ddx = px + 0.5 - dot.x;
        const ddy = py + 0.5 - dot.y;
        const dist = Math.hypot(ddx, ddy);
        if (dist < dot.radius) {
          const a = clamp01(1 - dist / dot.radius); // soft dot edge
          const combined = dot.alpha * (0.35 + 0.65 * a);
          if (combined > dotA) { dotA = combined; dotColor = dot.color; }
        }
      }

      if (dotColor) {
        color = mix(color, dotColor, dotA);
        alpha = Math.max(alpha, Math.min(1, alpha + dotA * (1 - alpha)));
      }

      rgba[idx] = Math.round(color[0]);
      rgba[idx + 1] = Math.round(color[1]);
      rgba[idx + 2] = Math.round(color[2]);
      rgba[idx + 3] = Math.round(alpha * 255);
    }
  }

  // Box downsample S×S -> 1×1.
  if (S > 1) {
    const out = Buffer.alloc(size * size * 4);
    const area = S * S;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let sy = 0; sy < S; sy++) {
          for (let sx = 0; sx < S; sx++) {
            const i = ((y * S + sy) * W + (x * S + sx)) * 4;
            const av = rgba[i + 3] / 255;
            r += rgba[i] * av;
            g += rgba[i + 1] * av;
            b += rgba[i + 2] * av;
            a += av;
          }
        }
        const o = (y * size + x) * 4;
        const outA = a / area;
        if (outA > 0) {
          out[o] = Math.round(r / a);
          out[o + 1] = Math.round(g / a);
          out[o + 2] = Math.round(b / a);
        }
        out[o + 3] = Math.round(outA * 255);
      }
    }
    return out;
  }
  return rgba;
}

/* ---------- Menu bar mark ---------- */

// The menu bar wants the orb by itself: no squircle, no dark plate, just the
// dots on transparency. Rendered black so macOS can treat it as a template
// image and recolor it for light and dark menu bars.
function renderTrayIcon(size) {
  const S = 8;
  const W = size * S;
  const rgba = Buffer.alloc(W * W * 4);

  const half = W / 2;
  const tilt = (-20 * Math.PI) / 180;
  const dotCount = size >= 32 ? 28 : 24;
  const points = orbPoints(dotCount);

  const R = 0.34 * W;
  const spacing = Math.sqrt((4 * Math.PI * R * R) / dotCount);
  const dotBase = spacing * 0.40;

  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const dots = points.map((p) => {
    const [x, y, z] = p;
    const yv = y * cosT - z * sinT;
    const zv = y * sinT + z * cosT;
    const depth = (zv + 1) / 2;
    return {
      x: half + x * R,
      y: half - yv * R,
      depth,
      radius: dotBase * (0.62 + 0.38 * depth),
      alpha: 0.28 + 0.72 * Math.pow(depth, 1.2)
    };
  });

  for (let py = 0; py < W; py++) {
    for (let px = 0; px < W; px++) {
      const idx = (py * W + px) * 4;
      let dotA = 0;
      for (const dot of dots) {
        const ddx = px + 0.5 - dot.x;
        const ddy = py + 0.5 - dot.y;
        const dist = Math.hypot(ddx, ddy);
        if (dist < dot.radius) {
          const a = clamp01(1 - dist / dot.radius);
          const combined = dot.alpha * (0.35 + 0.65 * a);
          if (combined > dotA) dotA = combined;
        }
      }
      if (dotA <= 0) continue;
      rgba[idx] = 0;
      rgba[idx + 1] = 0;
      rgba[idx + 2] = 0;
      rgba[idx + 3] = Math.round(dotA * 255);
    }
  }

  if (S > 1) {
    const out = Buffer.alloc(size * size * 4);
    const area = S * S;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let a = 0;
        for (let sy = 0; sy < S; sy++) {
          for (let sx = 0; sx < S; sx++) {
            a += rgba[((y * S + sy) * W + (x * S + sx)) * 4 + 3] / 255;
          }
        }
        const o = (y * size + x) * 4;
        out[o + 3] = Math.round((a / area) * 255);
      }
    }
    return out;
  }
  return rgba;
}

/* ---------- Build every size ---------- */

const root = path.join(__dirname, '..');
const iconsetDir = path.join(root, 'build', 'icon.iconset');
fs.mkdirSync(iconsetDir, { recursive: true });

const trayOnly = process.argv.includes('--tray-only');

const targets = [
  ['icon_16x16.png', 16],
  ['icon_16x16@2x.png', 32],
  ['icon_32x32.png', 32],
  ['icon_32x32@2x.png', 64],
  ['icon_128x128.png', 128],
  ['icon_128x128@2x.png', 256],
  ['icon_256x256.png', 256],
  ['icon_256x256@2x.png', 512],
  ['icon_512x512.png', 512],
  ['icon_512x512@2x.png', 1024]
];

if (!trayOnly) {
  for (const [name, size] of targets) {
    writePNG(path.join(iconsetDir, name), size, size, renderIcon(size));
    console.log(`rendered ${name} (${size}x${size})`);
  }

  // Master copies used by the repo and renderer.
  writePNG(path.join(root, 'build', 'icon.png'), 1024, 1024, renderIcon(1024));
  writePNG(path.join(root, 'src', 'renderer', 'assets', 'icon.png'), 512, 512, renderIcon(512));
  console.log('rendered build/icon.png and src/renderer/assets/icon.png');
}

// Menu bar: 18pt with a 36px retina companion, transparent background.
for (const [name, size] of [['tray-icon.png', 18], ['tray-icon@2x.png', 36]]) {
  writePNG(path.join(root, 'build', name), size, size, renderTrayIcon(size));
  console.log(`rendered ${name} (${size}x${size})`);
}
