// Screen passes for the dream look (docs/VISUAL_SPEC.md): a tilt-shift focus band on the player,
// then a grade that lifts the shadows toward the phase colour and frames the view.
import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

/** Screen height (0 bottom, 1 top) of the focus band: where the player stands. */
export const FOCUS_Y = 0.45;
/** Half-height (in screen units) of the band around FOCUS_Y that stays fully sharp. */
const BAND = 0.18;
/** Screen distance over which the blur ramps from none to full. */
const RAMP = 0.32;
/**
 * Pixel step between blur taps at full blur; 4 taps each way. Kept under 2px: wider steps leave
 * gaps between taps that show as a dotted pattern on detailed textures.
 */
const STEP_PX = 1.6;

/** One direction of a 9-tap Gaussian whose width grows outside the focus band. */
export const TiltBlurShader = {
  name: "TiltBlurShader",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    dir: { value: new THREE.Vector2(1, 0) }, // one full-blur step, in UV units
    focus: { value: FOCUS_Y },
    band: { value: BAND },
    ramp: { value: RAMP },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 dir;
    uniform float focus;
    uniform float band;
    uniform float ramp;
    varying vec2 vUv;
    void main() {
      float amt = smoothstep(band, band + ramp, abs(vUv.y - focus));
      vec2 st = dir * amt;
      vec4 sum = texture2D(tDiffuse, vUv) * 0.1633;
      sum += (texture2D(tDiffuse, vUv - st) + texture2D(tDiffuse, vUv + st)) * 0.1531;
      sum += (texture2D(tDiffuse, vUv - st * 2.0) + texture2D(tDiffuse, vUv + st * 2.0)) * 0.12245;
      sum += (texture2D(tDiffuse, vUv - st * 3.0) + texture2D(tDiffuse, vUv + st * 3.0)) * 0.0918;
      sum += (texture2D(tDiffuse, vUv - st * 4.0) + texture2D(tDiffuse, vUv + st * 4.0)) * 0.051;
      gl_FragColor = sum;
    }`,
};

export const DreamGradeShader = {
  name: "DreamGradeShader",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tint: { value: new THREE.Color(0, 0, 0) }, // set every frame by setTint
    lift: { value: 0.12 },
    saturation: { value: 1.1 },
    vignette: { value: 0.3 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 tint;
    uniform float lift;
    uniform float saturation;
    uniform float vignette;
    varying vec2 vUv;
    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = src.rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, saturation);
      // lift the shadows toward the phase colour; highlights stay as they are
      c = mix(c, max(c, tint), lift * (1.0 - smoothstep(0.0, 0.6, luma)));
      // soft oval vignette
      vec2 d = (vUv - 0.5) * vec2(1.1, 1.0);
      c *= 1.0 - vignette * smoothstep(0.35, 0.85, length(d));
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
    }`,
};

export interface DreamPasses {
  tiltH: ShaderPass;
  tiltV: ShaderPass;
  grade: ShaderPass;
  /** Keep the blur reach the same in pixels whatever the canvas size. */
  resize(width: number, height: number): void;
  /** Follow the sky phase. */
  setTint(hex: number): void;
}

export function makeDreamPasses(width: number, height: number): DreamPasses {
  const tiltH = new ShaderPass(TiltBlurShader);
  const tiltV = new ShaderPass(TiltBlurShader);
  const grade = new ShaderPass(DreamGradeShader);
  const passes: DreamPasses = {
    tiltH,
    tiltV,
    grade,
    resize(w, h) {
      (tiltH.uniforms.dir.value as THREE.Vector2).set(STEP_PX / Math.max(1, w), 0);
      (tiltV.uniforms.dir.value as THREE.Vector2).set(0, STEP_PX / Math.max(1, h));
    },
    setTint(hex) {
      // The grade runs after OutputPass, on display (sRGB) values, so take the hex as-is with no
      // conversion to the linear working space.
      const c = grade.uniforms.tint.value as THREE.Color;
      c.setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, THREE.LinearSRGBColorSpace);
    },
  };
  passes.resize(width, height);
  return passes;
}
