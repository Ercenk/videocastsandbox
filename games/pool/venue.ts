import '@fontsource/barlow-condensed/latin-900-italic.css'

// Paint the fixed scenery once at broadcast resolution, behind the 3D performers.
export async function drawVenue() {
  await document.fonts.load('italic 900 160px "Barlow Condensed"')
  const c = document.querySelector<HTMLCanvasElement>('#venue')!.getContext('2d')!
  let seed = 9421
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  type Paint = string | CanvasGradient
  function gradient(y: number, bottom: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, bottom)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  function box(x: number, y: number, w: number, h: number, color: Paint, radius = 0) {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, radius)
    c.fill()
  }
  function oval(x: number, y: number, w: number, h: number, color: Paint) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI)
    c.fill()
  }
  function poly(color: Paint, ...points: number[]) {
    c.fillStyle = color
    c.beginPath()
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
    c.closePath()
    c.fill()
  }
  function light(x: number, y: number, size: number, color: string) {
    const g = c.createRadialGradient(x, y, 0, x, y, size)
    g.addColorStop(0, color)
    g.addColorStop(1, 'transparent')
    c.save()
    c.globalCompositeOperation = 'lighter'
    oval(x, y, size, size, g)
    c.restore()
  }
  box(0, 0, 1080, 800, gradient(0, 570, '#271657', '#8538ad', '#ff488b', '#ff9252', '#ffda79'))
  for (let i = 0; i < 135; i++) {
    const x = random() * 1080, y = random() * 390, r = random() * 2.5
    oval(x, y, r, r, '#ffe8d3aa')
  }
  light(545, 408, 430, '#ff7227a0')
  c.save()
  c.beginPath()
  c.arc(540, 425, 222, 0, Math.PI * 2)
  c.clip()
  const sunshine = gradient(220, 485, '#fffbc1', '#ffd066', '#ff7f6e')
  box(300, 200, 480, 131, sunshine)
  for (let i = 0; i < 9; i++) box(300, 335 + i * 21, 480, 17 - i, sunshine)
  c.restore()
  for (let i = 0; i < 30; i++) {
    const x = random() * 1080, y = 280 + random() * 200
    poly('#ffdaba42', x, y, x + 150, y - 6, x + 65, y + 4, x - 100, y + 6)
  }
  for (const [depth, color] of ['#a14386', '#512868', '#251d51'].entries()) {
    for (let x = -20; x < 1080;) {
      const w = 30 + random() * 73
      const y = 460 + depth * 72 - random() * 208 + Math.sin(x / 344) * 116
      box(x, y, w, 800 - y, color)
      box(x, y, 5, 800 - y, '#ff877c65')
      if (random() < .5) {
        box(x + w / 3, y - 19, w / 2, 20, color)
        box(x + w / 2, y - 76, 3, 66, color)
        oval(x + w / 2, y - 75, 4, 4, '#ff5366')
      }
      for (let k = 12; k < w - 7; k += 14) {
        for (let j = y + 15; j < 800; j += 19) {
          if (random() < .4) box(x + k, j, 7, 10, random() < .7 ? '#ffcb84ab' : '#f677e3ab')
        }
      }
      x += w + 3
    }
  }
  function palm(x: number, y: number, scale: number) {
    c.save()
    c.translate(x, y)
    c.scale(scale, scale)
    const ink = '#191338'
    poly(ink, -12, 0, 12, 0, -10, 265, -26, 690, -87, 690, -36, 260)
    for (let i = 0; i < 12; i++) {
      c.save()
      c.rotate(-2.95 + i * .42)
      const length = 200 + random() * 165
      for (let j = 0; j < 24; j++) {
        const t = j / 24, px = length * t, py = length * (t * t - .7 * t) * .6
        const d = (1 - t) * 53 + random() * 14
        poly(ink, px - 10, py - 10, px + 29, py, px + 16, py + 16,
          px + d * .7, py + d, px, py + 11, px - 10, py + 11, px + d * .5, py - d * .6)
      }
      c.restore()
    }
    c.restore()
  }
  palm(64, 120, .94)
  palm(1038, 99, -1.06)
  palm(-15, 533, .52)
  palm(1080, 500, -.5)
  for (let i = 0; i <= 1080; i++) {
    const y = 5 + 56 * Math.sin(i * Math.PI / 1080)
    box(i, y, 2, 4, '#201441')
    if (i % 68 === 28) {
      box(i, y, 3, 14, '#211141')
      light(i, y + 15, 38, '#ff7b3899')
      oval(i, y + 15, 7, 9, '#fff7bb')
    }
  }
  c.save()
  c.translate(535, 201)
  c.rotate(-.055)
  c.textAlign = 'center'
  c.lineJoin = 'round'
  for (const [label, size, baseline, color] of [
    ['ROOFTOP', 128, 0, '#fff8d8'], ['POOL PARTY', 153, 124, '#ffda60'],
  ] as const) {
    c.font = `italic 900 ${size}px "Barlow Condensed"`
    c.strokeStyle = '#36134f'
    c.lineWidth = 18
    c.strokeText(label, 0, baseline + 11)
    c.strokeStyle = '#c22170'
    c.lineWidth = 10
    c.strokeText(label, 0, baseline + 6)
    c.fillStyle = gradient(baseline - size * .64, baseline, '#fffef0', color)
    c.fillText(label, 0, baseline)
  }
  c.restore()
  box(0, 772, 1080, 1148, gradient(770, 1840, '#392364', '#b16178', '#804776', '#362955'))
  for (let y = 775; y < 1920; y += (y - 740) * .09 + 13) {
    box(0, y, 1080, 4, '#180c3d88')
    box(0, y + 5, 1080, 2, '#f8af9966')
    for (let i = 0; i < 38; i++) box(random() * 1080, y + random() * 22, random() * 120, 2, '#ffbed11f')
  }
  for (let i = -9; i <= 9; i++) {
    poly('#28123455', 540 + i * 70, 774, 543 + i * 70, 774, 545 + i * 238, 1920, 540 + i * 238, 1920)
  }
  box(0, 746, 1080, 32, '#291650')
  box(0, 744, 1080, 6, '#fc69d9')
  for (const x of [80, 1000]) {
    const color = x === 80 ? '#ff44ac' : '#5deaff'
    poly(gradient(465, 880, 'transparent', color + '88'), x - 185, 430, x + 125, 430, x, 890)
    box(x - 68, 675, 136, 254, '#140e2a', 16)
    for (const y of [741, 863]) {
      oval(x, y, 53, 53, '#352449')
      oval(x, y, 46, 46, color)
      oval(x, y, 40, 40, '#1e1635')
      oval(x, y, 21, 21, '#493069')
    }
    light(x, 950, 200, color + '77')
  }
  box(128, 866, 824, 99, '#271645', 28)
  box(128, 876, 824, 8, '#ff90f9')
  box(128, 935, 824, 8, '#864aff')
  for (let i = 0; i < 20; i++) light(145 + i * 41, 886, 45, '#c82bff55')

  // Infinity pool, beveled tile rim and refracted highlights.
  function pool(top: number, inset: number, color: Paint) {
    poly(color, inset, top, 1080 - inset, top, 1250 - inset, 1920, inset - 170, 1920)
  }
  pool(1140, 242, '#f7bcba')
  pool(1153, 263, '#f6eff7')
  pool(1167, 276, '#4d3db1')
  pool(1187, 281, '#67feff')
  pool(1196, 290, gradient(1196, 1920, '#17b9e9', '#1ef2e4', '#209de1', '#2047b8'))
  c.save()
  c.clip()
  for (let i = 0; i < 900; i++) {
    const x = random() * 1080, y = 1196 + random() * 724, len = random() * 64
    poly(random() > .3 ? '#ecffff42' : '#4a46bc32', x - len, y, x, y - 4, x + len, y, x + 12, y + 2)
  }
  for (let i = 0; i < 45; i++) {
    const x = random() * 1080, y = 1196 + random() * 724
    light(x, y, 38, '#92fff6a8')
    poly('#e1fffe', x - 16, y, x - 2, y - 2, x, y - 11, x + 2, y - 2, x + 16, y, x, y + 5)
  }
  c.restore()
  for (const side of [1, -1]) {
    c.save()
    c.translate(side === 1 ? 0 : 1080, 0)
    c.scale(side, 1)
    const color = side === 1 ? '#ff508e' : '#8d59eb'
    c.translate(58, 1520)
    c.rotate(.22)
    box(-59, -97, 128, 280, '#17124288', 14)
    box(-65, -113, 128, 270, '#fff1dd', 12)
    for (let x = -60; x < 60; x += 40) box(x, -109, 19, 260, color, 5)
    box(-62, -88, 122, 58, '#f4dcff', 10)
    c.restore()
    c.save()
    c.translate(side === 1 ? 18 : 1062, 1277)
    c.scale(1, .66)
    for (let i = 0; i < 10; i++) {
      c.rotate(Math.PI / 5)
      poly(i % 2 ? color : '#fff1df', 0, 0, 176, -1, 142.4, 104)
      poly('#43205022', 0, 0, 176, -1, 156, 57)
    }
    oval(0, 0, 10, 10, '#ffe5ab')
    c.restore()
  }
}
