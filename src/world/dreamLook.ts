// The painted surfaces and drifting light of the dreaming Vale (docs/VISUAL_SPEC.md).
// Textures are drawn once on a canvas from a seeded generator, so the Vale looks the same on
// every visit and no image files ship.
import * as THREE from "three";

/** Park-Miller generator: the same seed always paints the same texture. */
export function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return [c, c.getContext("2d")!];
}

function texture(c: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A soft round dab, drawn on all four wrap-around copies so a tiling texture has no seam. */
function dab(g: CanvasRenderingContext2D, size: number, x: number, y: number, r: number, color: string, alpha: number) {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      const cx = x + ox;
      const cy = y + oy;
      if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.globalAlpha = alpha;
      g.fillStyle = grad;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  }
  g.globalAlpha = 1;
}

/** Meadow ground: layered soft blotches of greens with small brush strokes. Tiles seamlessly. */
export function meadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, g] = canvas(size);
  const rand = seeded(11);
  g.fillStyle = "#6fb24f";
  g.fillRect(0, 0, size, size);
  const greens = ["#5ea343", "#7cc15a", "#8fcb5f", "#4f9440", "#a3d16a", "#68ad4c"];
  for (let i = 0; i < 140; i++) {
    dab(g, size, rand() * size, rand() * size, 30 + rand() * 90, greens[i % greens.length], 0.35);
  }
  // short strokes, like brush marks of grass
  g.lineCap = "round";
  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 8;
    const lean = (rand() - 0.5) * 0.8;
    g.strokeStyle = rand() < 0.5 ? "rgba(52,110,40,0.35)" : "rgba(186,222,120,0.35)";
    g.lineWidth = 1.5 + rand() * 1.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + lean * len, y - len);
    g.stroke();
  }
  return texture(c, true);
}

/**
 * Dirt path across the V axis with a ragged, feathered edge (alpha) on both sides. U repeats
 * along the path's length. `core` is the share of the width that stays fully opaque.
 */
export function pathTexture(core = 0.62): THREE.CanvasTexture {
  const size = 256;
  const [c, g] = canvas(size);
  const rand = seeded(23);
  g.fillStyle = "#cfae72";
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    dab(g, size, rand() * size, rand() * size, 10 + rand() * 40, rand() < 0.5 ? "#b8955c" : "#dcc08a", 0.4);
  }
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.0;
    g.fillStyle = rand() < 0.5 ? "rgba(120,96,64,0.4)" : "rgba(238,222,190,0.45)";
    g.beginPath();
    g.ellipse(x, y, r * 1.3, r, rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  // Feather the two long edges. The edge line wanders with a few sine waves so it looks hand
  // drawn; each wave has a whole number of periods along U, so the texture still tiles there.
  const img = g.getImageData(0, 0, size, size);
  const half = size / 2;
  const waves = [0, 1, 2].map(() => ({ k: 1 + Math.floor(rand() * 4), ph: rand() * Math.PI * 2, amp: 0.03 + rand() * 0.04 }));
  for (let x = 0; x < size; x++) {
    let wobble = 0;
    for (const w of waves) wobble += Math.sin((x / size) * Math.PI * 2 * w.k + w.ph) * w.amp;
    for (let y = 0; y < size; y++) {
      const d = Math.abs(y - half) / half; // 0 at the centre line, 1 at the edge
      const edge = core + wobble;
      const a = d <= edge ? 1 : Math.max(0, 1 - (d - edge) / (1 - edge));
      img.data[(y * size + x) * 4 + 3] = Math.round(255 * a * a);
    }
  }
  g.putImageData(img, 0, 0);
  return texture(c, true);
}

/** Tall-grass bed: dark painterly green fading out at a ragged rim, stretched over one patch. */
export function grassBedTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, g] = canvas(size);
  const rand = seeded(37);
  g.fillStyle = "#2f7a33";
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    dab(g, size, rand() * size, rand() * size, 14 + rand() * 40, rand() < 0.5 ? "#23652a" : "#3f9140", 0.45);
  }
  const img = g.getImageData(0, 0, size, size);
  const ph = [rand(), rand(), rand(), rand()].map((v) => v * Math.PI * 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const v = y / (size - 1);
      // distance to the nearest edge, nudged by a wobble so the rim is not a clean rectangle
      const wob = Math.sin(u * 9 + ph[0]) * 0.025 + Math.sin(v * 11 + ph[1]) * 0.025 + Math.sin((u + v) * 17 + ph[2]) * 0.015;
      const d = Math.min(u, v, 1 - u, 1 - v) + wob;
      const a = Math.min(1, Math.max(0, (d - 0.02) / 0.12));
      img.data[(y * size + x) * 4 + 3] = Math.round(255 * a);
    }
  }
  g.putImageData(img, 0, 0);
  return texture(c);
}

/** Soft dark ellipse for a billboard's contact shadow. */
export function blobShadowTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  grad.addColorStop(0, "rgba(20,24,40,0.55)");
  grad.addColorStop(0.55, "rgba(20,24,40,0.3)");
  grad.addColorStop(1, "rgba(20,24,40,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return texture(c);
}

/** Round soft glow for one mote. */
function moteTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 31);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return texture(c);
}

/** Wraps v into [centre - half, centre + half), so motes stay around the player as they walk. */
export function wrapAround(v: number, centre: number, half: number): number {
  const span = half * 2;
  return ((((v - centre + half) % span) + span) % span) + centre - half;
}

/** Glowing motes drifting up and wobbling around the player. One draw call. */
export class Motes {
  readonly points: THREE.Points;
  private readonly base: Float32Array;
  private readonly phase: Float32Array;
  private readonly count: number;
  private readonly half = { x: 18, y: 6, z: 16 };

  constructor(count = 160) {
    this.count = count;
    const rand = seeded(53);
    this.base = new Float32Array(count * 3);
    this.phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.base[i * 3] = (rand() * 2 - 1) * this.half.x;
      this.base[i * 3 + 1] = rand() * this.half.y * 2;
      this.base[i * 3 + 2] = (rand() * 2 - 1) * this.half.z;
      this.phase[i] = rand() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const mat = new THREE.PointsMaterial({
      map: moteTexture(),
      size: 0.32,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false; // positions follow the player every frame
  }

  setColor(hex: number) {
    (this.points.material as THREE.PointsMaterial).color.setHex(hex);
  }

  /** `time` stops advancing under reduced motion, so the motes hold still. */
  update(time: number, cx: number, cz: number) {
    const pos = this.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const { x: hx, y: hy, z: hz } = this.half;
    for (let i = 0; i < this.count; i++) {
      const ph = this.phase[i];
      const rise = time * (0.25 + (ph % 1) * 0.3);
      arr[i * 3] = wrapAround(this.base[i * 3] + Math.sin(time * 0.6 + ph) * 0.8, cx, hx);
      arr[i * 3 + 1] = 0.3 + ((this.base[i * 3 + 1] + rise) % (hy * 2));
      arr[i * 3 + 2] = wrapAround(this.base[i * 3 + 2] + Math.cos(time * 0.5 + ph * 1.3) * 0.8, cz, hz);
    }
    pos.needsUpdate = true;
  }
}
