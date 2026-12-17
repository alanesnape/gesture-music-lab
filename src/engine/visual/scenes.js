// Every backdrop is generated locally. Only one landscape is retained per stage.
const { sin, cos, PI, exp, sqrt } = Math
const tau = PI * 2
export const clamp = v => Math.max(0, Math.min(v, 1))

export const palettes = {
  Minimal: ['#d5dde6', '#fff5d5', '#ff9675', '#a7e9d3'],
  Galaxy: ['#c5acff', '#ffd496', '#ff77ad', '#94dfff'],
  Aurora: ['#a7a3ff', '#ffe0a6', '#ff95b4', '#68f9d9'],
  Ink: ['#142f3a', '#c13522', '#ab351f', '#166567'],
  Neon: ['#ff68ea', '#fff464', '#ff684f', '#52fbff'],
  Ocean: ['#68daff', '#fff5af', '#ff988e', '#8fffd9'],
}

export function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function disc(c, x, y, r, color, alpha = 1) {
  c.fillStyle = color
  c.globalAlpha = alpha
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fill()
}

export function halo(c, x, y, r, color, alpha, ratio = 1) {
  const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  shade.addColorStop(0, color)
  shade.addColorStop(.32, color + '70')
  shade.addColorStop(1, color + '00')
  c.save()
  c.translate(x, y)
  c.scale(r, r * ratio)
  c.fillStyle = shade
  c.globalAlpha = alpha
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

function wash(c, w, h, colors) {
  const g = c.createLinearGradient(0, 0, 0, h)
  colors.forEach(([t, color]) => g.addColorStop(t, color))
  c.globalAlpha = 1
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
}

function polarHeight(x, layer) {
  if (layer === 0) return .5 + .153 * sin(6.8 * x - 1.27) + .044 * sin(13 * x + .4) + .017 * cos(24 * x + .5)
  if (layer === 1) return .57 + .156 * sin(6.6 * x + 2.24) + .049 * cos(14 * x - .15) + .014 * cos(35 * x + 4)
  return .65 + .082 * cos(8 * x + 3.23) + .048 * sin(15 * x + 5)
}

// Sample three folds of the curtain. A sharp lower edge bleeds into the
// atmosphere below, with fine, uneven columns of light reaching upwards.
function aurora(c, w, h) {
  const data = c.createImageData(w, h)
  const pixels = data.data
  const rnd = randomStream(317)
  const fold = new Float32Array(w * 6)
  for (let i = 0; i < w; i++) {
    const x = i / w
    for (let j = 0; j < 3; j++) {
      const z = x + j * 2 + .015 * sin(x * 28 + j)
      const density = .86 + .06 * sin(z * 71) + .075 * sin(z * 119) + .05 * sin(z * 270) + .17 * rnd()
      fold[i * 6 + j * 2] = polarHeight(x, j)
      fold[i * 6 + j * 2 + 1] = density * (.54 + .38 * cos((x - .22) * 9 - j * 5))
    }
  }
  for (let row = 0, p = 0; row < h; row++) {
    const y = row / h
    const sky = sin(y * PI) ** 2
    const scale = 1 / (1.15 - y * .15)
    for (let i = 0; i < w; i++) {
      const x = (i / w - .5) * scale + .5
      const col = Math.floor(x * w) * 6
      const violet = clamp((x - .28) * 1.72)
      const dither = (rnd() - .5) * 4
      let red = 4 + dither + 8 * sky
      let green = 9 + dither + 16 * sky
      let blue = 23 + dither + 34 * sky
      for (let j = col; j < col + 6; j += 2) {
        const d = fold[j] - y
        const edge = exp(-Math.abs(d) * 47)
        const veil = d < 0 ? exp(d * 16) : exp(-d * 6)
        const power = fold[j + 1] * (j === col ? 1 : j === col + 2 ? .65 : .4)
        const light = power * (.75 * veil + .25 * edge)
        const tint = j === col + 2 ? 1 - violet : violet
        red += light * (10 + 115 * tint) + power * edge * 33
        green += light * (200 - 137 * tint) + power * edge * 26
        blue += light * (173 + 71 * tint) + power * edge * 22
      }
      pixels[p++] = red
      pixels[p++] = green
      pixels[p++] = blue
      pixels[p++] = 255
    }
  }
  c.putImageData(data, 0, 0)
}

function stars(c, w, h, rnd) {
  const count = Math.min(1700, w * h / 480)
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h
    const size = rnd() ** 6
    if (size > .93) halo(c, x, y, 7, '#aad8ff', .28)
    if (size > .988) {
      halo(c, x, y, 10, '#b4ebff', .72, .075)
      halo(c, x, y, .85, '#b4ebff', .72, 13)
    }
    disc(c, x, y, .42 + .9 * size, i % 4 ? '#d5edff' : '#ffe9ce', .12 + .64 * rnd())
  }
}

function galaxy(c, w, h, rnd) {
  wash(c, w, h, [[0, '#09081f'], [1, '#140d29']])
  c.globalCompositeOperation = 'lighter'
  c.translate(w * .5, h * .49)
  c.rotate(-.34)
  c.scale(1, .55)
  const size = Math.max(w * .52, h * .72)
  halo(c, 0, 0, size, '#5a247a', .5)
  for (let i = 0; i < 9800; i++) {
    const r = rnd()
    const a = 5.4 * r + i * PI + (rnd() + rnd() - 1) * 1.18
    const x = r * cos(a) * size, y = r * sin(a) * size
    const tint = r < .23 ? '#ffd8ba' : i % 2 ? '#8e77ff' : '#ce70dc'
    if (i < 720) halo(c, x, y, size * (.03 + rnd() * .1), tint, .049 * (1 - r))
    disc(c, x, y, .32 + rnd() ** 5 * 1.23, tint, (.02 + rnd() * .56) * (1 - r))
  }
  halo(c, 0, 0, size * .22, '#ffd6ce', .46)
}

function ink(c, w, h, rnd) {
  wash(c, w, h, [[0, '#e7e4d8'], [.7, '#fffced'], [1, '#dedbcc']])
  disc(c, .72 * w, .27 * h, .088 * Math.min(w, h), '#c24b35', .95)
  for (let j = 0; j < 6; j++) {
    const base = h * (.52 + j * .095)
    const g = c.createLinearGradient(0, base - h * .1, 0, base + h * .08)
    g.addColorStop(0, '#233b42')
    g.addColorStop(1, '#faf8ed')
    c.fillStyle = g
    c.globalAlpha = .15 + .105 * j
    c.beginPath()
    c.moveTo(0, h)
    let jag = 0
    for (let i = 0; i <= w; i++) {
      jag = jag * .96 + (rnd() - .5) * .008
      const x = i / w + j * .49
      const crest = .084 * sin(7 * x) + .041 * sin(24 * x) + .022 * sin(36 * x) + .012 * cos(82 * x)
      c.lineTo(i, base - h * (crest + jag))
    }
    c.lineTo(w, h)
    c.fill()
  }
  c.globalAlpha = .055
  c.fillStyle = '#332519'
  for (let i = 0; i < w * h * .08; i++) c.fillRect(w * rnd(), h * rnd(), 1, 1)
}

function ocean(c, w, h, rnd) {
  wash(c, w, h, [[0, '#21a7bc'], [.2, '#075c7f'], [.68, '#052849'], [1, '#02152d']])
  halo(c, w * .3, 0, w * .64, '#8cfaff', .68)
  const g = c.createLinearGradient(0, 0, 0, h * .85)
  g.addColorStop(0, '#bbffff')
  g.addColorStop(1, '#96ffff00')
  c.fillStyle = g
  for (let i = 0; i < 86; i++) {
    const x = rnd() ** 1.3 * w
    const r = rnd() ** 2 * .052 * w
    c.globalAlpha = rnd() * .097
    c.beginPath()
    c.moveTo(x, 0)
    c.lineTo(x + r, 0)
    c.lineTo(x * 1.8 + r * 2 - w * .12, h)
    c.lineTo(x * 1.8 - w * .12, h)
    c.fill()
  }
  for (let i = 0; i < 2600; i++) {
    const x = w * rnd(), y = h * rnd() ** 2 * .14
    halo(c, x, y, 2 + rnd() * 23, '#d6fffa', rnd() * .45 * exp(-y * 18 / h), .11)
  }
}

function neon(c, w, h, rnd) {
  wash(c, w, h, [[0, '#10052c'], [.48, '#54205f'], [.66, '#f33693'], [.66, '#2b0b57'], [1, '#0b041d']])
  stars(c, w, h * .51, rnd)
  const r = .225 * Math.min(w, h)
  halo(c, w * .5, h * .45, 2 * r, '#fb4680', .53)
  c.beginPath()
  c.arc(w * .5, h * .45, r, 0, tau)
  c.clip()
  const g = c.createLinearGradient(0, h * .45 - r, 0, h * .45 + r)
  g.addColorStop(0, '#ffd573')
  g.addColorStop(1, '#ff2687')
  c.fillStyle = g
  c.globalAlpha = 1
  const horizon = h * .45 - .18 * r
  c.fillRect(0, 0, w, horizon)
  for (let k = 0; k < 9; k++) c.fillRect(0, horizon + k * r * .14, w, r * (.13 - k * .012))
}

function minimal(c, w, h) {
  wash(c, w, h, [[0, '#161a20'], [1, '#0e1115']])
  c.fillStyle = '#34383d'
  for (let x = w / 2 % 26; x < w; x += 26)
    for (let y = h / 2 % 26; y < h; y += 26) c.fillRect(x, y, 1.3, 1.3)
}

export function landscape(canvas, theme) {
  // Separate from the live surface. No video pixels ever enter the cache.
  const width = Math.min(canvas.width, 1280)
  const height = Math.min(canvas.height, 800)
  const tile = canvas.ownerDocument?.createElement('canvas') ?? new OffscreenCanvas(width, height)
  tile.width = width
  tile.height = height
  const c = tile.getContext('2d', { alpha: false })
  const rnd = randomStream(671)
  c.save()
  const painter = { Minimal: minimal, Aurora: aurora, Galaxy: galaxy, Ink: ink, Neon: neon, Ocean: ocean }
  painter[theme](c, width, height, rnd)
  c.restore()
  if (theme === 'Aurora' || theme === 'Galaxy') stars(c, width, height, rnd)
  return tile
}

function waves(c, w, h, theme, t, energy) {
  const sea = theme === 'Ocean'
  const count = sea ? 29 : theme === 'Aurora' ? 15 : 1
  c.lineWidth = .85
  c.strokeStyle = sea ? '#79ebfa' : '#d0fff8'
  for (let k = 0; k < count; k++) {
    c.globalAlpha = (count === 1 ? .4 : .07 + .055 * cos(k * .34)) + energy * .08
    c.beginPath()
    for (let i = 0; i <= 110; i++) {
      const x = i / 110
      const amp = (.048 + energy * .068) * (count === 1 ? .24 + energy * 2 : 1)
      const y = sea ? .72 + k * .008 + amp * sin(9 * x + t + k * .11) + .04 * cos(15 * x + k * .31 - t * .72)
        : count === 1 ? .5 + amp * sin(14 * x - t) * sin(x * PI) ** 2
          : .61 + .128 * sin(6.8 * x + t * .38 + k * .048) + amp * sin(13 * x - t * .65) + k * .0023
      c.lineTo(w * x, y * h)
    }
    c.stroke()
  }
}

export function animateScene(c, w, h, theme, t, energy) {
  c.save()
  if (theme === 'Neon') {
    c.strokeStyle = '#bd6aff'
    c.globalAlpha = .56 + energy * .36
    c.lineWidth = 1
    c.beginPath()
    for (let j = -16; j <= 16; j++) {
      c.moveTo((.5 + j * .028) * w, .66 * h)
      c.lineTo((.5 + j * .19) * w, h)
    }
    for (let i = 0; i < 11; i++) {
      const y = h * (.66 + .34 * ((i + t % 1) / 11) ** 2.45)
      c.moveTo(0, y)
      c.lineTo(w, y)
    }
    c.stroke()
  } else if (theme !== 'Ink' && theme !== 'Galaxy') waves(c, w, h, theme, t, energy)
  if (theme === 'Aurora' || theme === 'Galaxy' || theme === 'Ocean') {
    const sea = theme === 'Ocean'
    const rnd = randomStream(7054)
    for (let i = 0; i < 76; i++) {
      const size = rnd()
      const x = (rnd() + .007 * sin(t * .3 + i)) * w
      const y = ((rnd() + 1 - (t * (sea ? .052 : .006) * size) % 1) % 1) * h
      const a = (.49 + .35 * sin(t * (size + 1) + i) + energy * .14) * sin(y / h * PI)
      if (size > .8) halo(c, x, y, 11, '#abf5ff', a * .44)
      disc(c, x, y, .45 + (sea ? 2 : 1) * size, '#eeffff', a)
    }
  }
  c.restore()
}
