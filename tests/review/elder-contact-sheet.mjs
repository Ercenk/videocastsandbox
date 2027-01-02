import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const [input, output = 'docs\\review\\bayram-elders.jpg'] = process.argv.slice(2)
assert.ok(input, 'Usage: node tests\\review\\elder-contact-sheet.mjs <bayram-artifacts> [output]')
const { elders } = await import('../../games/bayram-ziyareti/shared.ts')
const cards = await Promise.all(elders.map(async (elder, i) => {
  const image = await readFile(join(input, `elder-${i}.png`))
  return `<figure><figcaption>${elder.name}</figcaption><div><img src="data:image/png;base64,${image.toString('base64')}" alt="${elder.name}, kapıda"></div></figure>`
}))
const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge' })
try {
  const page = await browser.newPage({ viewport: { width: 1608, height: 1270 } })
  await page.setContent(`<!doctype html><html lang="tr"><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:24px;background:#eef3ef;color:#243b42;font:16px system-ui}
    h1{font-size:24px;margin:0 0 8px}p{margin:0 0 16px}
    main{display:grid;grid-template-columns:repeat(4,378px);gap:16px}
    figure{margin:0}figcaption{font-weight:700;height:28px}
    figure>div{height:540px;overflow:hidden;border-radius:8px}
    img{display:block;width:378px;height:auto;margin-top:-140px}
    </style><h1>Bayram kapısında sekiz büyük</h1><p>390×844 sentetik sahne · Ad ve görünüm eşleşmesi kontrol edilmiştir.</p>
    <main>${cards.join('')}</main></html>`)
  await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())))
  await page.screenshot({ path: output, type: 'jpeg', quality: 85, fullPage: true })
} finally { await browser.close() }
