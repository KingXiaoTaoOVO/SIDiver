// An original, seeded landscape. The same composition in every palette makes
// a useful, non-sensitive target for visual regression and model tests.
const schemes = {
  sea: [
    '#1260ad',
    '#66b9eb',
    '#ffe4b9',
    '#fff8e6',
    '#b3c6d6',
    '#6995bc',
    '#376d9b',
    '#1e4d7c',
    '#123451',
    '#0c2237',
    '#ff5431',
  ],
  forest: [
    '#125959',
    '#7ac4b7',
    '#ffdfaa',
    '#fffad8',
    '#b3c5aa',
    '#689e91',
    '#347773',
    '#225c54',
    '#153d3a',
    '#082f2e',
    '#ffb435',
  ],
  dusk: [
    '#632c68',
    '#ef7656',
    '#ffda93',
    '#fff5ce',
    '#e6a18a',
    '#c66b65',
    '#89455f',
    '#662e54',
    '#3f2549',
    '#221a37',
    '#ffebc6',
  ],
  // Graphite / paper monochrome used by SIDiver onboarding and glass surfaces.
  mono: [
    '#171719',
    '#48484a',
    '#c9c9c3',
    '#f4f4ef',
    '#b9b9b3',
    '#8c8c87',
    '#64645f',
    '#42423f',
    '#262625',
    '#111110',
    '#f2f2ed',
  ],
}
export function paint(canvas, theme = 'mono') {
  const c = canvas.getContext('2d')
  canvas.width = 2400
  canvas.height = 1040
  c.scale(2, 2)
  let seed = 87613
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const colors = schemes[theme]
  function fill(color) {
    c.fillStyle = color
    c.fill()
  }
  function stroke(color, width) {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  function path(d, color) {
    c.fillStyle = color
    c.fill(new Path2D(d))
  }
  function circle(x, y, r, color) {
    c.beginPath()
    c.arc(x, y, r, 0, 2 * Math.PI)
    fill(color)
  }
  const sky = c.createLinearGradient(0, 0, 0, 430)
  sky.addColorStop(0, colors[0])
  sky.addColorStop(0.55, colors[1])
  sky.addColorStop(0.93, colors[2])
  c.fillStyle = sky
  c.fillRect(0, 0, 1200, 520)
  const halo = c.createRadialGradient(926, 278, 10, 926, 278, 340)
  halo.addColorStop(0, '#fff5cd99')
  halo.addColorStop(1, '#fff0c800')
  c.fillStyle = halo
  c.fillRect(400, 0, 800, 500)
  circle(945, 283, 83, colors[3])
  for (let i = 0; i < 50; i++) {
    const x = rnd() * 1380 - 90,
      y = 130 + rnd() * 190
    c.save()
    c.translate(x, y)
    c.scale(0.45 + rnd(), 0.15 + rnd() * 0.38)
    c.globalAlpha = 0.06 + rnd() * 0.18
    path('M-170 14 Q-50 8 -30 2 Q-8 -11 6 -5 Q42 -33 66 -7 Q95 -9 109 5 L184 10Z', colors[3])
    c.restore()
  }

  const ridges = [
    [294, 289, 311, 315, 334, 285, 298, 256, 304, 311, 342, 337, 329, 245, 268, 208, 220],
    [249, 285, 299, 328, 324, 356, 325, 312, 341, 330, 383, 371, 348, 322, 268, 290, 250],
    [300, 296, 347, 356, 341, 319, 287, 369, 383, 392, 395, 409, 350, 335, 323, 314, 300],
    [353, 339, 310, 343, 396, 373, 385, 399, 429, 422, 411, 386, 382, 357, 352, 338, 332],
    [408, 372, 413, 415, 456, 437, 441, 483, 464, 450, 423, 414, 385, 391, 408, 371, 354],
    [439, 445, 432, 474, 467, 505, 506, 526, 509, 493, 473, 455, 425, 429, 400, 411, 379],
  ]
  function ridge(arr, layer) {
    const line = []
    function fragment(x, y, x2, y2, spread) {
      if (x2 - x < 2) {
        line.push([x, y])
        return
      }
      const mid = (x + x2) / 2,
        height = (y + y2) / 2 + (rnd() - 0.5) * spread
      fragment(x, y, mid, height, spread * 0.63)
      fragment(mid, height, x2, y2, spread * 0.63)
    }
    for (let i = 0; i < arr.length - 1; i++)
      fragment(i * 75, arr[i], (i + 1) * 75, arr[i + 1], 35 - layer * 4)
    c.beginPath()
    c.moveTo(-5, 535)
    for (const [x, y] of line) c.lineTo(x, y)
    c.lineTo(1205, arr.at(-1))
    c.lineTo(1205, 535)
    c.closePath()
    const fog = c.createLinearGradient(0, 245, 0, 515)
    fog.addColorStop(0, colors[4 + layer])
    fog.addColorStop(1, colors[Math.min(5 + layer, 9)])
    fill(fog)
    if (layer < 3) {
      c.save()
      c.clip()
      for (let i = 8; i < line.length - 1; i += 4) {
        const [x, y] = line[i],
          [px, py] = line[i - 8]
        const len = 15 + rnd() * 65
        c.beginPath()
        c.moveTo(x, y - 1)
        c.lineTo(px, py - 1)
        c.lineTo(x - 12 + rnd() * 22, y + 8 + rnd() * 12)
        c.lineTo(x - len * 0.7, y + len)
        c.globalAlpha = ((py > y ? 0.55 : 0.17) * rnd()) / (layer + 1)
        fill(colors[3])
      }
      c.restore()
    }
    if (layer >= 3)
      for (const [x, y] of line) {
        const h = (layer - 2) ** 2 * (0.1 + rnd() ** 3) * 5
        for (let j = 0; j < 3; j++) {
          c.beginPath()
          const w = h * (0.095 + 0.038 * j),
            a = y - h + 0.22 * j * h
          c.moveTo(x, a)
          c.lineTo(x + w, a + 0.58 * h)
          c.lineTo(x - w, a + 0.58 * h)
          fill(colors[layer + 4])
        }
      }
  }
  ridges.forEach(ridge)
  for (const [x, y, size] of [
    [606, 176, 1.2],
    [659, 196, 0.7],
    [634, 163, 0.85],
    [701, 176, 0.55],
  ]) {
    c.save()
    c.translate(x, y)
    c.scale(size, size)
    path('M-9 -4 Q-4 -5 0 0 Q4 -6 10 -5 Q4 -4 0 2 Q-3 -2 -9 -4', colors[8])
    c.restore()
  }

  // A banked wing, suspension lines and harness.
  const suspension = theme === 'mono' ? 'rgba(255,255,255,0.30)' : '#202f424f'
  const wingShade = theme === 'mono' ? 'rgba(0,0,0,0.36)' : '#650d244f'
  c.save()
  c.translate(846, 78)
  c.rotate(-0.28)
  for (let i = 0; i < 7; i++) {
    c.beginPath()
    c.moveTo(-94 + i * 31, 41 - 38 * Math.sin((Math.PI * i) / 6))
    c.lineTo(i < 3 ? -8 : 6, 118)
    stroke(suspension, 0.75)
  }
  path('M-99 49 Q-87 -29 5 -33 Q89 -29 97 45 Q60 -2 -2 2 Q-60 -2 -99 49', colors[10])
  path('M-99 49 Q-81 -15 5 -16 Q65 -15 97 45 Q54 -6 -2 2 Q-70 2 -99 49', wingShade)
  path('M-78 28Q-62 -8 -37 -26L-17 -31Q-35 -13 -42 8Z', colors[3])
  for (let i = 0; i < 17; i++) {
    const t = i / 16,
      x = 184 * t - 92,
      a = 2 * t - 1
    c.beginPath()
    c.moveTo(x, -33 + 60 * a * a)
    c.quadraticCurveTo(x * 0.92, -17 + 51 * a * a, x, 2 + 36 * a * a)
    stroke(theme === 'mono' ? 'rgba(17,17,16,0.24)' : '#2e174221', 0.7)
  }
  const dark = colors[9]
  circle(-2, 117, 4, dark)
  path('M-7 120L2 119 6 131 18 127 19 130 6 137 -6 136 -10 132Z', dark)
  if (theme === 'mono') {
    c.strokeStyle = '#e9e9e4'
    c.lineWidth = 1.9
  } else stroke(dark, 1.9)
  c.beginPath()
  c.moveTo(-5, 128)
  c.lineTo(-12, 114)
  c.moveTo(1, 126)
  c.lineTo(9, 111)
  c.stroke()
  c.restore()

  const pixels = c.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const delta = 10 * (rnd() - 0.5)
    pixels.data[i] += delta
    pixels.data[i + 1] += delta
    pixels.data[i + 2] += delta
  }
  c.putImageData(pixels, 0, 0)
}

// Theme-aware poster painter: the monochrome glass theme gets a purpose-drawn
// editorial poster instead of a greyscale crop of the colour landscape.
export function paintPoster(canvas) {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'glass') {
    return paintMono(canvas)
  }
  return paint(canvas, 'sea')
}

// Portrait black-and-white alpine poster (logical 600x720, 2x backing).
export function paintMono(canvas) {
  const c = canvas.getContext('2d')
  canvas.width = 1200
  canvas.height = 1440
  c.scale(2, 2)
  let seed = 42197
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

  // Night-sky field
  let bg = c.createLinearGradient(0, 0, 0, 720)
  bg.addColorStop(0, '#1b1b1f')
  bg.addColorStop(0.55, '#101013')
  bg.addColorStop(1, '#070709')
  c.fillStyle = bg
  c.fillRect(0, 0, 600, 720)

  // Soft zenith bloom
  let bloom = c.createRadialGradient(360, 170, 8, 360, 170, 430)
  bloom.addColorStop(0, 'rgba(255,255,255,.10)')
  bloom.addColorStop(0.55, 'rgba(255,255,255,.03)')
  bloom.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = bloom
  c.fillRect(0, 0, 600, 720)

  // Editorial hairlines
  c.strokeStyle = 'rgba(255,255,255,.055)'
  c.lineWidth = 0.75
  for (const x of [48, 552]) {
    c.beginPath()
    c.moveTo(x, 0)
    c.lineTo(x, 720)
    c.stroke()
  }

  // Sun: halo, orbit ring with ticks, satellite dot, body with scan bands
  const sx = 456,
    sy = 286,
    sr = 118
  let halo = c.createRadialGradient(sx, sy, sr, sx, sy, sr * 1.95)
  halo.addColorStop(0, 'rgba(255,255,255,.13)')
  halo.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = halo
  c.beginPath()
  c.arc(sx, sy, sr * 1.95, 0, Math.PI * 2)
  c.fill()

  c.strokeStyle = 'rgba(255,255,255,.20)'
  c.lineWidth = 0.8
  c.beginPath()
  c.arc(sx, sy, sr + 28, 0, Math.PI * 2)
  c.stroke()
  c.strokeStyle = 'rgba(255,255,255,.34)'
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r1 = sr + 28
    const r2 = r1 + (i % 6 === 0 ? 9 : 4)
    c.beginPath()
    c.moveTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1)
    c.lineTo(sx + Math.cos(a) * r2, sy + Math.sin(a) * r2)
    c.stroke()
  }
  const oa = -0.66
  c.fillStyle = '#f6f6f2'
  c.beginPath()
  c.arc(sx + Math.cos(oa) * (sr + 28), sy + Math.sin(oa) * (sr + 28), 3.2, 0, Math.PI * 2)
  c.fill()

  let sunG = c.createLinearGradient(sx - sr, sy - sr, sx + sr, sy + sr)
  sunG.addColorStop(0, '#fbfbf8')
  sunG.addColorStop(0.55, '#ecece7')
  sunG.addColorStop(1, '#c6c6c0')
  c.fillStyle = sunG
  c.beginPath()
  c.arc(sx, sy, sr, 0, Math.PI * 2)
  c.fill()
  c.save()
  c.beginPath()
  c.arc(sx, sy, sr, 0, Math.PI * 2)
  c.clip()
  c.fillStyle = 'rgba(10,10,12,.07)'
  for (let i = 0; i < 5; i++) c.fillRect(sx - sr, sy + 20 + i * 17, sr * 2, i % 2 ? 2.4 : 1.2)
  c.restore()

  // Birds, upper left
  const birds = [
    [92, 168, 8],
    [112, 154, 6],
    [128, 176, 5.5],
    [150, 146, 7],
  ]
  c.strokeStyle = 'rgba(255,255,255,.48)'
  c.lineWidth = 1.15
  for (const [bx, by, bs] of birds) {
    c.beginPath()
    c.moveTo(bx - bs, by)
    c.quadraticCurveTo(bx - bs * 0.45, by - bs * 0.55, bx, by - bs * 0.08)
    c.quadraticCurveTo(bx + bs * 0.45, by - bs * 0.55, bx + bs, by)
    c.stroke()
  }

  // Far ridge with snow facets
  const poly = (pts, fill) => {
    c.fillStyle = fill
    c.beginPath()
    c.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1])
    c.closePath()
    c.fill()
  }
  poly(
    [
      [-20, 520],
      [48, 470],
      [92, 486],
      [166, 424],
      [214, 452],
      [258, 432],
      [316, 470],
      [384, 438],
      [436, 468],
      [492, 446],
      [548, 478],
      [620, 452],
      [620, 760],
      [-20, 760],
    ],
    '#28282e',
  )
  poly(
    [
      [166, 424],
      [146, 449],
      [160, 446],
      [171, 458],
      [184, 442],
    ],
    'rgba(255,255,255,.17)',
  )
  poly(
    [
      [384, 438],
      [365, 457],
      [378, 453],
      [389, 464],
      [399, 451],
    ],
    'rgba(255,255,255,.13)',
  )
  poly(
    [
      [258, 432],
      [246, 448],
      [257, 446],
      [263, 454],
      [270, 445],
    ],
    'rgba(255,255,255,.10)',
  )

  const mist = (y, h, alpha) => {
    const mg = c.createLinearGradient(0, y, 0, y + h)
    mg.addColorStop(0, 'rgba(255,255,255,0)')
    mg.addColorStop(0.5, `rgba(255,255,255,${alpha})`)
    mg.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = mg
    c.fillRect(0, y, 600, h)
  }
  mist(482, 46, 0.085)
  mist(540, 48, 0.06)

  // Mid ridge
  poly(
    [
      [-20, 560],
      [32, 522],
      [86, 540],
      [148, 498],
      [210, 535],
      [268, 508],
      [330, 542],
      [392, 512],
      [452, 538],
      [510, 514],
      [565, 540],
      [620, 516],
      [620, 760],
      [-20, 760],
    ],
    '#18181c',
  )
  mist(562, 46, 0.055)

  // Foreground silhouette; leaves a calm dark bed for the editorial title
  poly(
    [
      [-20, 624],
      [56, 596],
      [128, 612],
      [206, 584],
      [276, 606],
      [350, 588],
      [424, 610],
      [498, 590],
      [562, 604],
      [620, 588],
      [620, 760],
      [-20, 760],
    ],
    '#08080a',
  )

  // Paraglider — white crescent canopy, ribs, lines and a rim-lit pilot
  c.save()
  c.translate(256, 202)
  c.rotate(-0.15)
  const cw = 88
  const topY = (t) => -40 + 68 * t * t
  const botY = (t) => -6 + 34 * t * t
  const canopy = () => {
    c.beginPath()
    for (let i = 0; i <= 40; i++) {
      const t = -1 + (i / 40) * 2
      const x = cw * t
      const y = topY(t)
      if (i === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    for (let i = 40; i >= 0; i--) {
      const t = -1 + (i / 40) * 2
      c.lineTo(cw * t, botY(t))
    }
    c.closePath()
  }
  // Soft drop shadow under canopy
  c.save()
  c.globalAlpha = 0.28
  c.translate(4, 9)
  c.fillStyle = '#000'
  canopy()
  c.fill()
  c.restore()
  const cg = c.createLinearGradient(0, -40, 0, 30)
  cg.addColorStop(0, '#ffffff')
  cg.addColorStop(0.62, '#e9e9e4')
  cg.addColorStop(1, '#b9b9b3')
  c.fillStyle = cg
  canopy()
  c.fill()
  c.strokeStyle = 'rgba(8,8,10,.55)'
  c.lineWidth = 1.3
  c.stroke()
  // Ribs
  c.strokeStyle = 'rgba(12,12,14,.24)'
  c.lineWidth = 0.7
  for (let i = 1; i < 15; i++) {
    const t = -1 + (i / 15) * 2
    c.beginPath()
    c.moveTo(cw * t, topY(t) + 0.6)
    c.quadraticCurveTo(cw * t * 0.99, (topY(t) + botY(t)) / 2, cw * t, botY(t) - 0.6)
    c.stroke()
  }
  // Underside shadow line
  c.beginPath()
  for (let i = 0; i <= 32; i++) {
    const t = -1 + (i / 32) * 2
    if (i === 0) c.moveTo(cw * t, botY(t))
    else c.lineTo(cw * t, botY(t))
  }
  c.strokeStyle = 'rgba(8,8,10,.35)'
  c.lineWidth = 1.1
  c.stroke()
  // Suspension lines converging on the pilot
  const px = 4,
    py = 108
  for (const t of [-0.86, -0.58, -0.3, 0, 0.3, 0.58, 0.86]) {
    c.beginPath()
    c.moveTo(cw * t, botY(t))
    c.lineTo(px, py - 2)
    c.strokeStyle = t < 0 ? 'rgba(255,255,255,.50)' : 'rgba(255,255,255,.36)'
    c.lineWidth = t === 0 || Math.abs(t) === 0.3 ? 1 : 0.8
    c.stroke()
  }
  // Pilot silhouette (rim-lit light body on dark sky)
  c.fillStyle = '#0a0a0c'
  c.beginPath()
  c.ellipse(px, py + 12, 5.4, 8.6, 0.18, 0, Math.PI * 2)
  c.fill()
  c.strokeStyle = '#ecece7'
  c.lineWidth = 1.6
  c.beginPath()
  c.ellipse(px, py + 12, 5.4, 8.6, 0.18, 0, Math.PI * 2)
  c.stroke()
  c.fillStyle = '#f4f4f0'
  c.beginPath()
  c.arc(px + 0.6, py + 1.4, 4.1, 0, Math.PI * 2)
  c.fill()
  c.strokeStyle = '#ecece7'
  c.lineWidth = 1.7
  c.beginPath()
  c.moveTo(px - 3, py + 17)
  c.lineTo(px - 12, py + 21)
  c.moveTo(px + 2, py + 18)
  c.lineTo(px - 5, py + 26)
  c.stroke()
  c.restore()

  // Paper grain
  const pixels = c.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const delta = 5 * (rnd() - 0.5)
    pixels.data[i] += delta
    pixels.data[i + 1] += delta
    pixels.data[i + 2] += delta
  }
  c.putImageData(pixels, 0, 0)
}
