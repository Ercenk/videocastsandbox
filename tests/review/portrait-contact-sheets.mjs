import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const [bayram, sila, iftar, output = 'docs\\review'] = process.argv.slice(2)
assert.ok(bayram && sila && iftar, 'Usage: node tests\\review\\portrait-contact-sheets.mjs <bayram-dir> <sila-dir> <iftar-dir> [output-dir]')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
try {
  for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
    const size = `${width}x${height}`
    const columns = [
      { title: 'Bayram Ziyareti', directory: bayram, moments: [
        ['Mahallede yürüyüş', `travel-${size}.png`], ['Kapıda selam', `door-${size}.png`],
        ['Meydan kutlaması', `winner-${size}.png`],
      ] },
      { title: 'Sıla Yolu', directory: sila, moments: [
        ['Şerit ve hediye', `road-${size}.png`], ['Memlekete varış', `welcome-${size}.png`],
        ['Kazananın karşılanması', `winner-intro-${size}.png`],
      ] },
      { title: 'İftar Sofrası', directory: iftar, moments: [
        ['Pişirme ve servis', `mobile-serve-${size}.png`], ['Fenerlerin ışığı', `mobile-lanterns-${size}.png`],
        ['Sokak sofrası', `mobile-banquet-${size}.png`],
      ] },
    ]
    const cells = []
    for (let row = 0; row < 3; row++) for (const column of columns) {
      const [label, filename] = column.moments[row]
      const image = await readFile(join(column.directory, filename))
      cells.push(`<figure><figcaption>${label}</figcaption><img alt="${label}" src="data:image/png;base64,${image.toString('base64')}"></figure>`)
    }
    const page = await browser.newPage({ viewport: { width: width * 3 + 80, height: height * 3 + 244 }, deviceScaleFactor: 1 })
    await page.setContent(`<!doctype html><html lang="tr"><meta charset="utf-8"><style>
      *{box-sizing:border-box}body{margin:0;padding:24px;background:#eef3ef;color:#243b42;font:16px system-ui}
      h1{font-size:24px;margin:0 0 8px}p{margin:0 0 16px;font-size:14px}
      .titles,.grid{display:grid;grid-template-columns:repeat(3,${width}px);gap:16px}
      .titles{font-weight:700;margin-bottom:12px}.grid{row-gap:16px}
      figure{margin:0}figcaption{height:26px;font-size:14px;font-weight:600}
      img{display:block;width:${width}px;height:${height}px;border-radius:8px}
      </style><h1>Telefon dik · ${size}</h1><p>Sentetik görsel kontrol kareleri · Gerçek telefon doğrulaması değildir.</p>
      <div class="titles">${columns.map(column => `<div>${column.title}</div>`).join('')}</div>
      <div class="grid">${cells.join('')}</div></html>`)
    await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())))
    const path = join(output, `portrait-${size}.jpg`)
    await page.screenshot({ path, type: 'jpeg', quality: 82, fullPage: true })
    console.log(resolve(path))
    await page.close()
  }
} finally { await browser.close() }
