import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import http from 'node:http'

const prefix = '/exam-analysis/'
const server = http.createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  const file = path.slice(prefix.length) || 'index.html'
  if (
    !path.startsWith(prefix) ||
    !/^((assets\/[\w-]+\.(css|js))|index\.html)$/.test(file)
  ) {
    res.writeHead(404).end()
    return
  }
  try {
    const bytes = await readFile('dist-pages/' + file)
    res.setHeader(
      'Content-Type',
      { html: 'text/html', css: 'text/css', js: 'text/javascript' }[
        file.split('.').pop()
      ],
    )
    res.end(bytes)
  } catch {
    res.writeHead(404).end()
  }
})
if (!process.env.PAGES_URL)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url =
  process.env.PAGES_URL || 'http://127.0.0.1:' + server.address().port + prefix
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  page.setDefaultTimeout(12000)
  let requests = 0
  await page.route(
    'https://model.invalid/v1/chat/completions',
    async (route) => {
      const req = route.request()
      if (req.method() === 'OPTIONS')
        return route.fulfill({
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'content-type,authorization',
            'Access-Control-Allow-Methods': 'POST',
          },
        })
      const content = req.postDataJSON().messages[0].content
      requests++
      assert.equal(req.postDataJSON().reasoning_effort, 'xhigh')
      assert.equal(req.headers().authorization, 'Bearer fake-key')
      if (Array.isArray(content))
        assert.match(content[1].image_url.url, /^data:image\/jpeg;base64,/)
      await route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: {
          choices: [
            {
              message: {
                content:
                  typeof content === 'string'
                    ? 'OK'
                    : JSON.stringify({
                        name: '测试学生',
                        score: 87,
                        num: '999',
                      }),
              },
            },
          ],
        },
      })
    },
  )
  const response = await page.goto(url)
  assert.equal(response.status(), 200)
  await page.getByText('陈思远').waitFor()
  assert.equal(await page.locator('.metric strong').first().innerText(), '42份')
  assert.equal(
    await page
      .locator('.metrics')
      .evaluate((el) => getComputedStyle(el).display),
    'grid',
  )
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  await click('模型设置')
  const dialog = page.locator('dialog')
  const effort = dialog.getByLabel('推理强度', { exact: true })
  assert.equal(await effort.inputValue(), '')
  await effort.selectOption('xhigh')
  await dialog.getByLabel('接口地址').fill('https://model.invalid/v1')
  await dialog.locator('input[type=password]').fill('fake-key')
  await click('测试连接')
  await dialog.getByText(/连接成功/).waitFor()
  await click('保存设置')
  await click('上传考卷')
  const file = {
    name: 'test.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  }
  await page.locator('input[type=file]').setInputFiles(file)
  await dialog.getByRole('button', { name: /开始分析/ }).click()
  await page.getByText('测试学生').click()
  await click('确认成绩')
  await dialog.waitFor({ state: 'detached' })
  await page.reload()
  await page.getByText('测试学生').waitFor()
  assert.equal(await page.locator('.metric strong').first().innerText(), '43份')
  assert.equal(requests, 2)
  await page.setViewportSize({ width: 390, height: 844 })
  await click('模型设置')
  assert.equal(await effort.inputValue(), 'xhigh')
  await effort.selectOption('')
  await page.keyboard.press('Escape')
  await click('成绩分析')
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Verified Pages site, styles, direct model protocol (mock), photo review and persistence:',
    url,
  )
} finally {
  await browser?.close()
  if (server.listening) server.close()
}
