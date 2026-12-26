// SIDiver · Monochrome Liquid Glass theme.
//
// The glass panel shader is adapted from @ybouane/liquidglass (MIT,
// https://github.com/ybouane/liquidglass): rounded-rect SDF, biconvex
// refraction, chromatic aberration, Fresnel, Blinn-Phong specular highlights
// and a soft drop shadow. This module drives it with a single shared WebGL
// context over a restrained black-and-white alpine backdrop: paper sky, one
// graphite disc, drifting mist and layered ridges. The type floor (13px) and
// one-primary-action rule follow Opensky (MIT); the monochrome editorial
// restraint draws on OpenSkydive (UllrAI, MIT) and openSkydive (ThinkFlowLab,
// Apache-2.0).
//
// Everything degrades to CSS backdrop-filter glass if WebGL is unavailable.

import { paintPoster } from './art.mjs'

export const THEME_STORAGE_KEY = 'sidiverTheme'

const TARGETS = [
  {
    selector: 'header',
    radius: 19,
    pad: 16,
    config: {
      zRadius: 24,
      blurAmount: 0.56,
      refraction: 0.86,
      chromAberration: 0.03,
      edgeHighlight: 0.44,
      specular: 0.52,
      fresnel: 0.85,
      distortion: 0.012,
      opacity: 0.52,
      saturation: -1,
      tintStrength: 0,
      brightness: 0.05,
      shadowOpacity: 0.16,
      shadowSpread: 16,
      shadowOffsetY: 8,
    },
  },
  {
    selector: 'footer',
    radius: 18,
    pad: 14,
    config: {
      zRadius: 22,
      blurAmount: 0.56,
      refraction: 0.84,
      chromAberration: 0.03,
      edgeHighlight: 0.44,
      specular: 0.5,
      fresnel: 0.86,
      distortion: 0.014,
      opacity: 0.56,
      saturation: -1,
      tintStrength: 0,
      brightness: 0.05,
      shadowOpacity: 0.16,
      shadowSpread: 16,
      shadowOffsetY: 6,
    },
  },
]

const VS_QUAD = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

const FS_BLIT = `
precision mediump float;
uniform sampler2D u_tex;
varying vec2 v_uv;
void main() {
  gl_FragColor = texture2D(u_tex, v_uv);
}`

const FS_BLUR = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_dir;
varying vec2 v_uv;
void main() {
  vec4 s = texture2D(u_tex, v_uv) * 0.227027;
  s += texture2D(u_tex, v_uv + u_dir * 1.0) * 0.194594;
  s += texture2D(u_tex, v_uv - u_dir * 1.0) * 0.194594;
  s += texture2D(u_tex, v_uv + u_dir * 2.0) * 0.121622;
  s += texture2D(u_tex, v_uv - u_dir * 2.0) * 0.121622;
  s += texture2D(u_tex, v_uv + u_dir * 3.0) * 0.054054;
  s += texture2D(u_tex, v_uv - u_dir * 3.0) * 0.054054;
  s += texture2D(u_tex, v_uv + u_dir * 4.0) * 0.016216;
  s += texture2D(u_tex, v_uv - u_dir * 4.0) * 0.016216;
  gl_FragColor = s;
}`

// Coordinates: a_pos is a NDC quad; +y is the top of the panel in the
// displayed canvas. v_localPx is in device pixels, y positive downward;
// v_screenUV maps the panel back onto the full-viewport backdrop texture.
const VS_GLASS = `
attribute vec2 a_pos;
uniform vec2 u_panelCenter;
uniform vec2 u_panelSize;
uniform float u_pad;
uniform vec2 u_vp;
uniform float u_dpr;
varying vec2 v_localPx;
varying vec2 v_screenUV;
void main() {
  vec2 halfTotal = (u_panelSize + vec2(u_pad * 2.0)) * 0.5;
  vec2 localCss = vec2(a_pos.x, -a_pos.y) * halfTotal;
  v_localPx = localCss * u_dpr;
  vec2 screenCss = u_panelCenter + localCss;
  v_screenUV = screenCss / u_vp;
  // Place the padded panel rect at its true viewport position, not full-screen.
  vec2 ndc = vec2(screenCss.x / u_vp.x * 2.0 - 1.0, 1.0 - screenCss.y / u_vp.y * 2.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
}`

const FS_GLASS = `
precision highp float;
uniform sampler2D u_bgTex;
uniform sampler2D u_blurTex;
uniform vec2 u_size;
uniform float u_radius;
uniform vec2 u_vp;
uniform float u_dpr;
uniform float u_refract;
uniform float u_chroma;
uniform float u_edgeHL;
uniform float u_spec;
uniform float u_fresnel;
uniform float u_distort;
uniform float u_alpha;
uniform float u_sat;
uniform float u_tint;
uniform float u_zRadius;
uniform float u_brightness;
uniform float u_shadowAlpha;
uniform float u_shadowSpread;
uniform float u_shadowOffY;
uniform float u_bevelMode;
varying vec2 v_localPx;
varying vec2 v_screenUV;

float rrSDF(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2(0.0))) - r;
}
float bevelHeight(float d, float zR) {
  if (d <= 0.0) return 0.0;
  if (d >= zR) return zR;
  return sqrt(d * (2.0 * zR - d));
}
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 half_ = u_size * 0.5;
  float r = min(u_radius, min(half_.x, half_.y));
  float sdf = rrSDF(v_localPx, half_, r);

  // Soft drop shadow outside the rounded rect.
  if (sdf > 0.0) {
    float sdfShadow = rrSDF(v_localPx - vec2(0.0, u_shadowOffY), half_, r);
    float d = max(sdfShadow - 1.0, 0.0);
    float spread = max(u_shadowSpread, 1.0);
    float falloff = 1.0 / (spread * spread);
    float outerShadow = exp(-d * d * falloff) * 0.65;
    float contactShadow = exp(-d * 0.08 / max(spread * 0.04, 0.01)) * 0.35;
    float shadow = (outerShadow + contactShadow) * u_shadowAlpha;
    gl_FragColor = vec4(0.0, 0.0, 0.0, shadow);
    return;
  }

  float mask = 1.0 - smoothstep(-1.5, 0.5, sdf);
  float maxD = min(half_.x, half_.y);
  float inside = -sdf;
  float edge = smoothstep(maxD * 0.35, 0.0, inside);

  // Surface normal from the pill bevel height field.
  float zR = max(u_zRadius, 1.0);
  float e = 2.0;
  float dC = inside;
  float dR = -rrSDF(v_localPx + vec2(e, 0.0), half_, r);
  float dL = -rrSDF(v_localPx - vec2(e, 0.0), half_, r);
  float dU = -rrSDF(v_localPx + vec2(0.0, e), half_, r);
  float dD = -rrSDF(v_localPx - vec2(0.0, e), half_, r);
  float hC = bevelHeight(dC, zR);
  float hR = bevelHeight(dR, zR);
  float hL = bevelHeight(dL, zR);
  float hU = bevelHeight(dU, zR);
  float hD = bevelHeight(dD, zR);
  vec2 hGrad = vec2(hR - hL, hU - hD) / (2.0 * e);
  vec3 N = normalize(vec3(-hGrad, 1.0));
  float depth = smoothstep(0.0, zR, inside);

  // One screen UV unit per device pixel.
  vec2 pxToUV = 1.0 / max(u_vp * u_dpr, vec2(1.0));
  float refrPow = 1.0 - 1.0 / 1.5;
  float thickness = hC * 2.0;
  float thickNorm = thickness / max(zR * 2.0, 1.0);
  vec2 refrPx;
  if (u_bevelMode < 0.5) {
    vec2 exitRefr = hGrad * refrPow;
    vec2 entryRefr = hGrad * refrPow;
    vec2 throughRefr = entryRefr * thickNorm * 0.5;
    refrPx = (exitRefr + entryRefr + throughRefr) * u_refract * 30.0;
    vec2 centerDir = -v_localPx / max(half_, vec2(1.0));
    refrPx += centerDir * u_refract * 4.0 * depth;
  } else {
    refrPx = -v_localPx * u_refract * depth * 0.35;
  }
  vec2 refr = refrPx * pxToUV;

  vec2 ns = v_localPx * 0.08;
  vec2 micro = (vec2(hash(ns), hash(ns + vec2(37.0))) - 0.5) * u_distort * 4.0 * pxToUV;
  float caS = u_chroma * 18.0 * (edge * 0.7 + 0.3) * 2.0;
  vec2 caD = N.xy * caS * pxToUV;
  vec2 base = clamp(v_screenUV + refr + micro, vec2(0.001), vec2(0.999));

  vec3 sharp = vec3(
    texture2D(u_bgTex, clamp(base + caD, vec2(0.001), vec2(0.999))).r,
    texture2D(u_bgTex, base).g,
    texture2D(u_bgTex, clamp(base - caD, vec2(0.001), vec2(0.999))).b
  );
  vec3 blur = vec3(
    texture2D(u_blurTex, clamp(base + caD, vec2(0.001), vec2(0.999))).r,
    texture2D(u_blurTex, base).g,
    texture2D(u_blurTex, clamp(base - caD, vec2(0.001), vec2(0.999))).b
  );
  vec3 col = mix(sharp, blur, 1.0 - edge * 0.15);
  col *= 1.0 + u_brightness;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  // saturation -1 → pure monochrome, 0 → untouched, +1 → doubled.
  float sat = clamp(u_sat, -1.0, 1.0);
  col = mix(vec3(lum), col, 1.0 + sat);
  col = mix(col, col * vec3(0.94, 0.97, 1.05), u_tint);
  col *= 1.0 + 0.06 * depth;

  float fres = pow(1.0 - abs(N.z), 4.0) * u_fresnel;
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(0.4, 0.7, 1.0));
  vec3 H1 = normalize(L1 + V);
  float sp1 = pow(max(dot(N, H1), 0.0), 90.0);
  vec3 L2 = normalize(vec3(-0.3, -0.5, 1.0));
  vec3 H2 = normalize(L2 + V);
  float sp2 = pow(max(dot(N, H2), 0.0), 50.0) * 0.3;
  vec3 L3 = normalize(vec3(0.1, 0.3, 1.0));
  float spB = pow(max(dot(N, L3), 0.0), 6.0) * 0.1;
  vec3 L4 = normalize(vec3(0.0, 0.9, 0.4));
  vec3 H4 = normalize(L4 + V);
  float sp4 = pow(max(dot(N, H4), 0.0), 120.0) * 0.6;
  float totalSpec = (sp1 + sp2 + spB + sp4) * u_spec;

  float borderWidth = 1.5;
  float innerStroke = smoothstep(-borderWidth - 1.0, -borderWidth, sdf)
                    * (1.0 - smoothstep(-1.0, 0.0, sdf));
  float topBias = 0.5 + 0.5 * (-v_localPx.y / half_.y);
  innerStroke *= (0.4 + 0.6 * topBias);
  float rim = edge * u_edgeHL * 0.22;
  float innerGlow = smoothstep(5.0, 0.0, -sdf) * u_edgeHL * 0.15;
  float envRefl = (N.y * 0.5 + 0.5) * fres * 0.08;

  vec3 fin = col;
  fin += vec3(totalSpec);
  fin += vec3(rim + innerGlow);
  fin += vec3(innerStroke * u_edgeHL * 0.55);
  fin += vec3(envRefl);
  fin = mix(fin, vec3(1.0), fres * 0.2);

  gl_FragColor = vec4(fin, mask * u_alpha);
}`

// ── Monochrome alpine backdrop ───────────────────────────────────────────
// Paper sky, one graphite disc, drifting mist and three ridge layers. Every
// stroke is neutral grey so the refracted glass stays strictly black & white.
const RIDGES = [
  [
    [0, 1],
    [0, 0.87],
    [0.08, 0.79],
    [0.15, 0.84],
    [0.23, 0.7],
    [0.31, 0.79],
    [0.4, 0.64],
    [0.48, 0.77],
    [0.56, 0.69],
    [0.64, 0.82],
    [0.72, 0.7],
    [0.81, 0.8],
    [0.89, 0.71],
    [0.96, 0.8],
    [1, 0.75],
    [1, 1],
  ],
  [
    [0, 1],
    [0, 0.91],
    [0.09, 0.86],
    [0.18, 0.9],
    [0.27, 0.8],
    [0.36, 0.89],
    [0.45, 0.81],
    [0.54, 0.86],
    [0.64, 0.77],
    [0.73, 0.88],
    [0.83, 0.81],
    [0.92, 0.87],
    [1, 0.83],
    [1, 1],
  ],
  [
    [0, 1],
    [0, 0.955],
    [0.12, 0.94],
    [0.25, 0.965],
    [0.38, 0.93],
    [0.52, 0.958],
    [0.66, 0.925],
    [0.8, 0.955],
    [0.92, 0.935],
    [1, 0.95],
    [1, 1],
  ],
]

const PARTICLES = Array.from({ length: 22 }, (_, i) => ({
  x: (i * 0.618033 + 0.13) % 1,
  y: (i * 0.381966 + 0.19) % 1,
  r: 1.6 + ((i * 7) % 5) * 1.15,
  speed: 0.005 + ((i * 3) % 5) * 0.0024,
  phase: i * 1.7,
}))

// Cache the slow-changing artwork layer; the animation loop only repaints
// light, satellites and dust over it, which keeps the whole-theme backdrop
// at ~30 fps with a tiny CPU cost.
let baseCache = null

function drawRidgeLayer(ctx, w, h, layer) {
  const pts = layer.points
  ctx.beginPath()
  ctx.moveTo(-8, h + 2)
  for (const p of pts) {
    const px = p[0] * w
    const py = h * (layer.top + ((p[1] - 0.64) / 0.36) * layer.span)
    ctx.lineTo(px, py)
  }
  ctx.lineTo(w + 8, h + 2)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, h * layer.top, 0, h)
  g.addColorStop(0, 'rgba(' + layer.rgb + ',0.04)')
  g.addColorStop(0.36, 'rgba(' + layer.rgb + ',' + (layer.alpha * 0.54).toFixed(3) + ')')
  g.addColorStop(1, 'rgba(' + layer.rgb + ',' + layer.alpha + ')')
  ctx.fillStyle = g
  ctx.fill()
}

function buildSceneBase(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  const min = Math.min(w, h)

  // 1. Cool platinum sky — pure monochrome, never warm beige.
  const sky = ctx.createLinearGradient(0, 0, w * 0.72, h)
  sky.addColorStop(0, '#fbfcfc')
  sky.addColorStop(0.42, '#eef1f2')
  sky.addColorStop(0.78, '#dde1e3')
  sky.addColorStop(1, '#cdd3d6')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)

  // 2. Daylight bloom from the upper-left and a soft graphite pool low right.
  const bloom = ctx.createRadialGradient(w * 0.08, h * 0.04, 0, w * 0.12, h * 0.1, min * 1.12)
  bloom.addColorStop(0, 'rgba(255,255,255,0.94)')
  bloom.addColorStop(0.5, 'rgba(255,255,255,0.36)')
  bloom.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = bloom
  ctx.fillRect(0, 0, w, h)

  const pool = ctx.createRadialGradient(w * 0.92, h * 1.02, 0, w * 0.9, h * 0.98, min * 0.95)
  pool.addColorStop(0, 'rgba(20,23,26,0.18)')
  pool.addColorStop(0.5, 'rgba(20,23,26,0.07)')
  pool.addColorStop(1, 'rgba(20,23,26,0)')
  ctx.fillStyle = pool
  ctx.fillRect(0, 0, w, h)

  // 3. Liquid-glass silk: three broad translucent ribbons folded across the
  // lower half. Blurred only once in the cached base layer.
  ctx.save()
  ctx.filter = 'blur(26px)'
  const silk = (yBase, amp, phase, topColor, bottomColor, sweep) => {
    const y0 = h * yBase
    const a = h * amp
    const s = w * sweep
    ctx.beginPath()
    ctx.moveTo(-s, y0 + a)
    ctx.bezierCurveTo(w * 0.2, y0 - a * 1.35, w * 0.42, y0 + a * 1.05, w * 0.63, y0 - a * 0.35 + Math.sin(phase) * a * 0.3)
    ctx.bezierCurveTo(w * 0.8, y0 - a * 1.15, w * 0.94, y0 + a * 0.45, w + s, y0 - a * 0.62)
    ctx.lineTo(w + s, h + s)
    ctx.lineTo(-s, h + s)
    ctx.closePath()
    const g = ctx.createLinearGradient(0, y0 - a * 1.2, 0, h)
    g.addColorStop(0, topColor)
    g.addColorStop(0.52, bottomColor)
    g.addColorStop(1, 'rgba(24,27,30,0.24)')
    ctx.fillStyle = g
    ctx.fill()
  }
  silk(0.64, 0.075, 0.4, 'rgba(255,255,255,0.6)', 'rgba(214,220,224,0.34)', 0.1)
  silk(0.76, 0.085, 2.1, 'rgba(238,242,244,0.64)', 'rgba(150,160,167,0.3)', 0.16)
  silk(0.9, 0.05, 4.5, 'rgba(206,213,218,0.5)', 'rgba(74,82,89,0.36)', 0.2)
  ctx.restore()

  // Crisp white crest highlights riding the folds.
  ctx.save()
  ctx.lineCap = 'round'
  for (let k = 0; k < 3; k++) {
    const y0 = h * (0.64 + k * 0.115)
    const a = h * (0.058 - k * 0.006)
    ctx.beginPath()
    ctx.moveTo(-w * 0.06, y0 + a * 0.5)
    ctx.bezierCurveTo(w * 0.24, y0 - a * 1.25, w * 0.48, y0 + a * 0.95, w * 0.7, y0 - a * 0.25)
    ctx.bezierCurveTo(w * 0.84, y0 - a * 0.95, w * 0.95, y0 + a * 0.25, w * 1.06, y0 - a * 0.5)
    ctx.strokeStyle = k === 0 ? 'rgba(255,255,255,0.78)' : k === 1 ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.26)'
    ctx.lineWidth = k === 0 ? 1.6 : 1.1
    ctx.stroke()
  }
  ctx.restore()

  // 4. Fine editorial grid + registration ticks.
  ctx.save()
  ctx.strokeStyle = 'rgba(15,18,21,0.038)'
  ctx.lineWidth = 1
  const step = 84
  for (let x = step; x < w; x += step) {
    ctx.beginPath()
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, h)
    ctx.stroke()
  }
  for (let y = step; y < h; y += step) {
    ctx.beginPath()
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(w, y + 0.5)
    ctx.stroke()
  }
  // corner crosshairs
  ctx.strokeStyle = 'rgba(15,18,21,0.24)'
  const tick = (x, y) => {
    ctx.beginPath()
    ctx.moveTo(x - 6, y + 0.5)
    ctx.lineTo(x + 6, y + 0.5)
    ctx.moveTo(x + 0.5, y - 6)
    ctx.lineTo(x + 0.5, y + 6)
    ctx.stroke()
  }
  tick(28, 96)
  tick(w - 28, 96)
  tick(28, h - 28)
  tick(w - 28, h - 28)
  ctx.restore()

  // 5. Hero emblem: the SIDiver matte-black disc with its white parachute
  // arc, lines and ink dot, surrounded by instrument-like orbital rings.
  const cx = w * 0.8
  const cy = h * 0.225
  const r = min * 0.125

  // Orbit rings behind the disc.
  ctx.save()
  const ring = (rad, alpha, width, dash) => {
    ctx.beginPath()
    ctx.arc(cx, cy, rad, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(16,19,22,' + alpha + ')'
    ctx.lineWidth = width
    ctx.setLineDash(dash || [])
    ctx.stroke()
  }
  ring(r * 1.56, 0.22, 1.25)
  ring(r * 1.96, 0.12, 1)
  ring(r * 2.16, 0.08, 1, [2, 9])
  ring(r * 2.62, 0.09, 1)
  // Dashed measuring arc segments.
  ctx.beginPath()
  ctx.arc(cx, cy, r * 1.78, -2.72, -1.34)
  ctx.strokeStyle = 'rgba(16,19,22,0.3)'
  ctx.lineWidth = 1.4
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, r * 1.78, 0.38, 1.42)
  ctx.strokeStyle = 'rgba(16,19,22,0.16)'
  ctx.lineWidth = 1.2
  ctx.stroke()
  // 60 tick marks on the inner orbit.
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2
    const major = i % 6 === 0
    const r1 = r * 1.56
    const r2 = r1 + (major ? 8 : 4)
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1)
    ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2)
    ctx.strokeStyle = major ? 'rgba(16,19,22,0.3)' : 'rgba(16,19,22,0.16)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  ctx.restore()

  // Soft cast shadow beneath the disc.
  ctx.save()
  ctx.filter = 'blur(22px)'
  const sh = ctx.createRadialGradient(cx, cy + r * 0.35, r * 0.2, cx, cy + r * 0.35, r * 1.62)
  sh.addColorStop(0, 'rgba(8,10,12,0.36)')
  sh.addColorStop(0.56, 'rgba(8,10,12,0.16)')
  sh.addColorStop(1, 'rgba(8,10,12,0)')
  ctx.fillStyle = sh
  ctx.beginPath()
  ctx.arc(cx, cy + r * 0.3, r * 1.62, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Matte graphite disc.
  ctx.save()
  const disc = ctx.createRadialGradient(cx - r * 0.36, cy - r * 0.4, r * 0.08, cx, cy, r * 1.02)
  disc.addColorStop(0, '#2b2f33')
  disc.addColorStop(0.5, '#101215')
  disc.addColorStop(1, '#040506')
  ctx.fillStyle = disc
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  // Paper-thin rim light on the upper-left shoulder.
  ctx.beginPath()
  ctx.arc(cx, cy, r - 1, Math.PI * 1.05, Math.PI * 1.72)
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = 1.4
  ctx.stroke()
  // Emblem (same geometry as BrandMark in ui/react/shell.jsx).
  ctx.translate(cx, cy)
  ctx.scale(r / 244, r / 244)
  ctx.translate(-256, -256)
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 24
  ctx.beginPath()
  ctx.moveTo(106, 302)
  ctx.bezierCurveTo(170, 170, 350, 136, 426, 254)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.34)'
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(158, 324)
  ctx.lineTo(256, 386)
  ctx.moveTo(392, 288)
  ctx.lineTo(256, 386)
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(256, 386, 23, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 6. Layered alpine ridges along the bottom — a quiet altitude signature.
  ctx.save()
  drawRidgeLayer(ctx, w, h, { points: RIDGES[0], top: 0.825, span: 0.11, rgb: '128,137,144', alpha: 0.34 })
  drawRidgeLayer(ctx, w, h, { points: RIDGES[1], top: 0.862, span: 0.085, rgb: '66,73,80', alpha: 0.36 })
  drawRidgeLayer(ctx, w, h, { points: RIDGES[0].map((p) => [p[0], 0.72 + (p[1] - 0.64) * 0.52]), top: 0.872, span: 0.085, rgb: '16,18,21', alpha: 0.52 })
  ctx.restore()

  // 7. Film grain: thousands of tiny faint specks, baked once.
  let seed = 1337
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  ctx.save()
  for (let i = 0; i < 1500; i++) {
    const gx = rand() * w
    const gy = rand() * h
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(12,14,16,0.045)'
    ctx.fillRect(gx, gy, 1, 1)
  }
  ctx.restore()

  return c
}

function drawScene(ctx, w, h, time) {
  if (!baseCache || baseCache.width !== w || baseCache.height !== h) {
    baseCache = buildSceneBase(w, h)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.drawImage(baseCache, 0, 0, w, h)

  const t = time / 1000
  const min = Math.min(w, h)
  const cx = w * 0.8
  const cy = h * 0.225
  const r = min * 0.125

  // Breathing halo around the disc.
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  const halo = ctx.createRadialGradient(cx, cy, r * 1.02, cx, cy, r * 2.7)
  const pulse = 0.15 + Math.sin(t * 0.42) * 0.045
  halo.addColorStop(0, 'rgba(255,255,255,' + pulse.toFixed(3) + ')')
  halo.addColorStop(0.45, 'rgba(255,255,255,' + (pulse * 0.42).toFixed(3) + ')')
  halo.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(cx, cy, r * 2.7, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Slow satellites tracing the outer orbits.
  const satellite = (rad, angle, dotR, dark) => {
    const sx = cx + Math.cos(angle) * rad
    const sy = cy + Math.sin(angle) * rad
    ctx.beginPath()
    ctx.arc(sx, sy, dotR + 6, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(16,19,22,0.16)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(sx, sy, dotR, 0, Math.PI * 2)
    ctx.fillStyle = dark ? 'rgba(12,14,16,0.78)' : 'rgba(255,255,255,0.95)'
    ctx.fill()
    if (!dark) {
      ctx.strokeStyle = 'rgba(16,19,22,0.24)'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
  satellite(r * 1.56, t * 0.06 - 2.42, 3.2, true)
  satellite(r * 1.56, -t * 0.042 + 0.62, 2.4, false)

  // Drifting veil of white mist across the lower fold.
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  const drift = Math.sin(t * 0.09) * 0.05
  for (let i = 0; i < 2; i++) {
    const mx = w * (0.32 + i * 0.42 + drift * (i ? -1 : 1))
    const my = h * (0.71 + i * 0.11)
    const mist = ctx.createRadialGradient(mx, my, 0, mx, my, w * 0.42)
    mist.addColorStop(0, 'rgba(255,255,255,' + (i ? 0.16 : 0.22) + ')')
    mist.addColorStop(0.55, 'rgba(255,255,255,0.07)')
    mist.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = mist
    ctx.beginPath()
    ctx.ellipse(mx, my, w * 0.42, h * 0.075, -0.05, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // Floating dust motes.
  ctx.save()
  for (const p of PARTICLES) {
    const px = ((p.x + t * p.speed) % 1.1 - 0.05) * w
    const py = ((p.y - t * p.speed * 0.55 + 1.05) % 1.05) * h + Math.sin(t * 0.45 + p.phase) * 7
    const pr = p.r * (min / 950)
    const g = ctx.createRadialGradient(px, py, 0, px, py, pr)
    g.addColorStop(0, 'rgba(255,255,255,0.85)')
    g.addColorStop(0.55, 'rgba(255,255,255,0.35)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(px, py, pr, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
// ── WebGL glass renderer ─────────────────────────────────────────────────
function compileShader(gl, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader)
    gl.deleteShader(shader)
    throw Error('LiquidGlass shader compile error: ' + info)
  }
  return shader
}

function linkProgram(gl, vsSource, fsSource, uniformNames) {
  const program = gl.createProgram()
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource)
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program)
    gl.deleteProgram(program)
    throw Error('LiquidGlass program link error: ' + info)
  }
  const uniforms = {}
  for (const name of uniformNames) uniforms[name] = gl.getUniformLocation(program, name)
  return { program, uniforms }
}

function createRenderer(sceneCanvas) {
  const canvas = document.createElement('canvas')
  canvas.className = 'lg-glcanvas'
  canvas.setAttribute('aria-hidden', 'true')
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
  })
  if (!gl) return null

  const quadBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)

  let blit, blur, glass
  try {
    blit = linkProgram(gl, VS_QUAD, FS_BLIT, ['u_tex'])
    blur = linkProgram(gl, VS_QUAD, FS_BLUR, ['u_tex', 'u_dir'])
    glass = linkProgram(gl, VS_GLASS, FS_GLASS, [
      'u_bgTex', 'u_blurTex', 'u_panelCenter', 'u_panelSize', 'u_pad', 'u_vp', 'u_dpr',
      'u_size', 'u_radius', 'u_refract', 'u_chroma', 'u_edgeHL', 'u_spec', 'u_fresnel',
      'u_distort', 'u_alpha', 'u_sat', 'u_tint', 'u_zRadius', 'u_brightness',
      'u_shadowAlpha', 'u_shadowSpread', 'u_shadowOffY', 'u_bevelMode',
    ])
  } catch (error) {
    console.warn(error.message)
    return null
  }
  const blitPos = gl.getAttribLocation(blit.program, 'a_pos')
  const blurPos = gl.getAttribLocation(blur.program, 'a_pos')
  const glassPos = gl.getAttribLocation(glass.program, 'a_pos')

  const bgTex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, bgTex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  let fboSet = null
  let glW = 0
  let glH = 0
  let contextLost = false
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    contextLost = true
  })
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
    fboSet = null
  })

  function freeFbos() {
    if (!fboSet) return
    for (const item of [fboSet.a, fboSet.b]) {
      gl.deleteFramebuffer(item.fbo)
      gl.deleteTexture(item.tex)
    }
    fboSet = null
  }

  function makeTarget(w, h) {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const fbo = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return { fbo, tex, w, h }
  }

  function ensureSize(width, height) {
    glW = Math.max(2, Math.round(width))
    glH = Math.max(2, Math.round(height))
    if (canvas.width !== glW || canvas.height !== glH) {
      canvas.width = glW
      canvas.height = glH
      freeFbos()
    }
    if (!fboSet) {
      const bw = Math.max(2, Math.floor(glW / 2))
      const bh = Math.max(2, Math.floor(glH / 2))
      fboSet = { a: makeTarget(bw, bh), b: makeTarget(bw, bh) }
    }
  }

  function bindQuad(buffer, posLoc) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.enableVertexAttribArray(posLoc)
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  function render({ viewportW, viewportH, dpr, panels, blurIterations }) {
    if (contextLost) return false
    ensureSize(viewportW * dpr, viewportH * dpr)
    if (sceneCanvas.width < 1 || sceneCanvas.height < 1) return false

    // Upload the freshly painted backdrop once.
    gl.bindTexture(gl.TEXTURE_2D, bgTex)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas)

    // Downsample and blur the whole backdrop for frosted sampling.
    const { a, b } = fboSet
    gl.disable(gl.BLEND)
    gl.disable(gl.SCISSOR_TEST)
    gl.viewport(0, 0, a.w, a.h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo)
    gl.useProgram(blit.program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, bgTex)
    gl.uniform1i(blit.uniforms.u_tex, 0)
    bindQuad(quadBuffer, blitPos)

    // Pick the blur strength from the first visible panel.
    const blurAmount = panels[0]?.config.blurAmount ?? 0.5
    const spread = Math.max(0.6, blurAmount * 2.5)
    gl.useProgram(blur.program)
    gl.uniform1i(blur.uniforms.u_tex, 0)
    for (let i = 0; i < blurIterations; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo)
      gl.viewport(0, 0, b.w, b.h)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, a.tex)
      gl.uniform2f(blur.uniforms.u_dir, spread / a.w, 0)
      bindQuad(quadBuffer, blurPos)

      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo)
      gl.viewport(0, 0, a.w, a.h)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, b.tex)
      gl.uniform2f(blur.uniforms.u_dir, 0, spread / a.h)
      bindQuad(quadBuffer, blurPos)
    }

    // Composite every visible glass panel into its own scissor region.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, glW, glH)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(glass.program)
    const u = glass.uniforms
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, bgTex)
    gl.uniform1i(u.u_bgTex, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, a.tex)
    gl.uniform1i(u.u_blurTex, 1)
    gl.uniform2f(u.u_vp, viewportW, viewportH)
    gl.uniform1f(u.u_dpr, dpr)
    // One glass layer per scissor region; disable blending so alpha is written
    // exactly once (blending into a transparent target would square alpha).
    gl.disable(gl.BLEND)
    gl.enable(gl.SCISSOR_TEST)

    for (const panel of panels) {
      const { rect, radius, pad, config } = panel
      const sx = Math.floor((rect.left - pad) * dpr)
      const syTop = Math.floor((rect.top - pad) * dpr)
      const sw = Math.ceil((rect.width + pad * 2) * dpr)
      const sh = Math.ceil((rect.height + pad * 2) * dpr)
      panel.scissor = { sx, syTop, sw, sh }
      if (sw < 2 || sh < 2) continue
      gl.scissor(sx, glH - syTop - sh, sw, sh)
      gl.uniform2f(u.u_panelCenter, rect.left + rect.width / 2, rect.top + rect.height / 2)
      gl.uniform2f(u.u_panelSize, rect.width, rect.height)
      gl.uniform1f(u.u_pad, pad)
      gl.uniform2f(u.u_size, rect.width * dpr, rect.height * dpr)
      gl.uniform1f(u.u_radius, radius * dpr)
      gl.uniform1f(u.u_refract, config.refraction)
      gl.uniform1f(u.u_chroma, config.chromAberration)
      gl.uniform1f(u.u_edgeHL, config.edgeHighlight)
      gl.uniform1f(u.u_spec, config.specular)
      gl.uniform1f(u.u_fresnel, config.fresnel)
      gl.uniform1f(u.u_distort, config.distortion)
      gl.uniform1f(u.u_alpha, config.opacity)
      gl.uniform1f(u.u_sat, config.saturation)
      gl.uniform1f(u.u_tint, config.tintStrength)
      gl.uniform1f(u.u_zRadius, config.zRadius * dpr)
      gl.uniform1f(u.u_brightness, config.brightness)
      gl.uniform1f(u.u_shadowAlpha, config.shadowOpacity)
      gl.uniform1f(u.u_shadowSpread, config.shadowSpread * dpr)
      gl.uniform1f(u.u_shadowOffY, config.shadowOffsetY * dpr)
      gl.uniform1f(u.u_bevelMode, config.bevelMode ?? 0)
      bindQuad(quadBuffer, glassPos)
    }
    gl.disable(gl.SCISSOR_TEST)
    gl.disable(gl.BLEND)
    return true
  }

  return {
    canvas,
    gl,
    render,
    get width() { return glW },
    get height() { return glH },
    destroy() { freeFbos(); gl.deleteTexture(bgTex); gl.deleteBuffer(quadBuffer) },
  }
}

// ── Engine lifecycle ─────────────────────────────────────────────────────
const DEFAULT_CONFIG = {
  bevelMode: 0,
}
let engine = null

function createEngine() {
  const root = document.querySelector('main')
  if (!root) return null
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
  const backdrop = document.createElement('div')
  backdrop.id = 'lgBackdrop'
  backdrop.setAttribute('aria-hidden', 'true')
  const scene = document.createElement('canvas')
  scene.id = 'lgScene'
  scene.setAttribute('aria-hidden', 'true')
  backdrop.append(scene)
  root.prepend(backdrop)
  const sctx = scene.getContext('2d', { alpha: false, desynchronized: true })
  if (!sctx) {
    backdrop.remove()
    return null
  }

  // Paint the welcome artwork so the first screen never shows a flat slab;
  // the launch flow may reuse it later when a provider connects.
  const welcomeCanvas = root.querySelector('#launchLandscape')
  if (welcomeCanvas && !welcomeCanvas.dataset.drawn) {
    try {
      paintPoster(welcomeCanvas)
      welcomeCanvas.dataset.drawn = 'glass'
    } catch {}
  }

  // Set up target hosts and layers.
  const entries = []
  for (const target of TARGETS) {
    const el = root.querySelector(target.selector)
    if (!el) continue
    const layer = document.createElement('canvas')
    layer.className = 'lg-layer'
    layer.setAttribute('aria-hidden', 'true')
    el.classList.add('lg-host')
    if (target.fixed) el.classList.add('lg-host--fixed')
    el.style.setProperty('--lg-pad', target.pad + 'px')
    el.style.setProperty('--lg-radius', target.radius + 'px')
    el.prepend(layer)
    entries.push({
      ...target,
      el,
      layer,
      ctx: layer.getContext('2d'),
      config: { ...DEFAULT_CONFIG, ...target.config },
      lastBox: '',
    })
  }

  const renderer = createRenderer(scene)
  document.documentElement.classList.toggle('lg-fallback', !renderer)
  document.documentElement.classList.add('lg-ready')

  let viewportW = window.innerWidth
  let viewportH = window.innerHeight
  let dpr = Math.min(window.devicePixelRatio || 1, 1.5)
  let rafId = 0
  let running = false
  let lastFrame = 0
  let startTime = performance.now()
  let lastBlurKey = ''
  let staticMode = reducedMotion
  let destroyed = false

  function paintScene(time) {
    const w = Math.max(2, Math.round(viewportW))
    const h = Math.max(2, Math.round(viewportH))
    if (scene.width !== w || scene.height !== h) {
      scene.width = w
      scene.height = h
    }
    drawScene(sctx, w, h, time)
  }

  function syncLayerBox(entry, box) {
    const { layer, scissor } = entry
    if (!scissor) return
    const { sx, syTop, sw, sh } = scissor
    if (entry.fixed) {
      const key = `${sx},${syTop},${sw},${sh},${dpr}`
      if (entry.lastBox !== key) {
        entry.lastBox = key
        layer.style.width = sw / dpr + 'px'
        layer.style.height = sh / dpr + 'px'
        layer.style.transform = `translate3d(${sx / dpr}px, ${syTop / dpr}px, 0)`
      }
    }
    if (layer.width !== sw || layer.height !== sh) {
      layer.width = sw
      layer.height = sh
    }
    if (box.hidden) layer.style.display = 'none'
    else if (layer.style.display) layer.style.display = ''
  }

  function collectVisiblePanels() {
    const panels = []
    for (const entry of entries) {
      const rect = entry.el.getBoundingClientRect()
      const hidden = rect.width < 2 || rect.height < 2 || rect.bottom <= 0 || rect.top >= viewportH || rect.right <= 0 || rect.left >= viewportW
      entry.rect = rect
      entry.hidden = hidden
      if (!hidden) panels.push(entry)
    }
    return panels
  }

  function copyPanels(panels) {
    for (const entry of panels) {
      const { layer, ctx, scissor } = entry
      syncLayerBox(entry, { hidden: false })
      if (ctx && scissor) {
        ctx.clearRect(0, 0, layer.width, layer.height)
        ctx.drawImage(renderer.canvas, scissor.sx, scissor.syTop, scissor.sw, scissor.sh, 0, 0, scissor.sw, scissor.sh)
      }
    }
  }

  function renderFrame(time) {
    if (destroyed) return
    viewportW = window.innerWidth
    viewportH = window.innerHeight
    dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    paintScene(time)
    const panels = collectVisiblePanels()
    for (const entry of entries) {
      if (entry.hidden) {
        entry.layer.style.display = 'none'
        entry.scissor = null
      }
    }
    if (!renderer || !panels.length) return
    const blurKey = `${viewportW}x${viewportH}@${dpr}:${panels.map((p) => p.config.blurAmount).join(',')}`
    const iterations = blurKey === lastBlurKey ? 4 : 4
    lastBlurKey = blurKey
    const ok = renderer.render({ viewportW, viewportH, dpr, panels, blurIterations: iterations })
    if (ok) copyPanels(panels)
  }

  function loop(now) {
    if (!running) return
    rafId = requestAnimationFrame(loop)
    if (document.hidden) return
    if (now - lastFrame < 31) return
    lastFrame = now
    renderFrame(staticMode ? 0 : now - startTime)
  }

  function resize() {
    if (!running && !staticMode) return
    renderFrame(staticMode ? 0 : performance.now() - startTime)
  }

  function start() {
    if (running || destroyed) return
    running = true
    startTime = performance.now()
    lastFrame = 0
    renderFrame(staticMode ? 0 : 0)
    if (!staticMode) rafId = requestAnimationFrame(loop)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
  }

  function onVisibility() {
    if (!document.hidden && running && !staticMode) {
      lastFrame = 0
    }
  }

  function stop() {
    running = false
    cancelAnimationFrame(rafId)
    window.removeEventListener('resize', resize)
    document.removeEventListener('visibilitychange', onVisibility)
    for (const entry of entries) entry.layer.style.display = 'none'
    document.documentElement.classList.remove('lg-ready', 'lg-fallback')
  }

  function destroy() {
    stop()
    destroyed = true
    renderer?.destroy()
    for (const entry of entries) entry.layer.remove()
    backdrop.remove()
  }

  // Exposed for deterministic smoke tests.
  function renderOnce(time = 0) {
    staticMode = true
    paintScene(time)
    const panels = collectVisiblePanels()
    if (renderer && panels.length) {
      const ok = renderer.render({ viewportW, viewportH, dpr, panels, blurIterations: 4 })
      if (ok) copyPanels(panels)
    }
    return { webgl: Boolean(renderer), panels: panels.length }
  }

  return { start, stop, destroy, renderOnce }
}

function isGlassSaved() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) !== 'classic'
  } catch {
    return true
  }
}

export function initLiquidGlassTheme() {
  let enabled = isGlassSaved()
  const apply = () => {
    document.documentElement.dataset.theme = enabled ? 'glass' : 'classic'
    const poster = document.querySelector('#launchLandscape')
    if (poster) {
      try {
        paintPoster(poster)
        poster.dataset.drawn = enabled ? 'glass' : 'classic'
      } catch {}
    }
    if (enabled) {
      // Monochrome flat UI: never inject the WebGL backdrop disc or header/footer glass layers.
      // Removing them keeps the app light and avoids an opaque canvas filling the tray/header.
      document.querySelector('#lgBackdrop')?.remove()
      document.querySelectorAll('.lg-layer').forEach(node => node.remove())
      document.querySelectorAll('.lg-host').forEach(node => node.classList.remove('lg-host'))
      document.documentElement.classList.remove('lg-ready')
    } else {
      engine?.stop()
    }
  }
  apply()
  return {
    enabled: () => enabled,
    setEnabled(value, { persist = true } = {}) {
      enabled = Boolean(value)
      if (persist) {
        try {
          localStorage.setItem(THEME_STORAGE_KEY, enabled ? 'glass' : 'classic')
        } catch {}
      }
      apply()
    },
    renderOnce(time) {
      return engine?.renderOnce(time)
    },
  }
}