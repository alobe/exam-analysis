import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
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
const profile = await mkdtemp(join(tmpdir(), 'exam-pages-test-'))
let browser
const errors = []
let requests = 0
async function openBrowser() {
  browser = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  page.setDefaultTimeout(12000)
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
                        items: [
                          {
                            q: '第 13 题 (1)',
                            points: 3.5,
                            max: 5,
                            type: '解答题',
                          },
                        ],
                        num: '999',
                      }),
              },
            },
          ],
        },
      })
    },
  )
  page.on('dialog', (d) => d.accept())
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
  return page
}

async function storedKeyInfo(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('exam-analysis-v1')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    try {
      const record = await new Promise((resolve, reject) => {
        const req = db
          .transaction('papers')
          .objectStore('papers')
          .get('model-settings')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      if (JSON.stringify(record).includes('fake-key'))
        throw new Error('Found unencrypted test data')
      const c = record.credential
      if (!c) return null
      return {
        algo: c.key.algorithm.name,
        length: c.key.algorithm.length,
        extractable: c.key.extractable,
        iv: c.iv.byteLength,
        encrypted: c.ciphertext.byteLength > 0,
      }
    } finally {
      db.close()
    }
  })
}

try {
  let page = await openBrowser()
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  await click('模型设置')
  const dialog = () => page.locator('dialog')
  const effort = () => dialog().getByLabel('推理强度', { exact: true })
  const remember = () => page.getByRole('checkbox', { name: '记住 API Key' })
  const apiKey = () => dialog().getByLabel('API Key', { exact: true })
  assert.equal(await effort().inputValue(), '')
  await effort().selectOption('xhigh')
  await dialog().getByLabel('接口地址').fill('https://model.invalid/v1')
  await dialog().locator('input[type=password]').fill('fake-key')
  assert.equal(await remember().isChecked(), false)
  await remember().check()
  await click('测试连接')
  await dialog()
    .getByText(/连接成功/)
    .waitFor()
  await click('保存设置')
  await dialog().waitFor({ state: 'detached' })
  assert.deepEqual(await storedKeyInfo(page), {
    algo: 'AES-GCM',
    length: 256,
    extractable: false,
    iv: 12,
    encrypted: true,
  })
  const file = {
    name: 'test.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  }
  await click('上传考卷')
  await page.locator('input[type=file]').setInputFiles(file)
  await dialog().getByLabel('阅卷方式').selectOption('grade')
  await page.getByRole('checkbox', { name: /合并为同一位学生/ }).check()
  await browser.close()
  page = await openBrowser()
  await click('上传考卷')
  await page.locator('input[type=file]').setInputFiles(file)
  assert.equal(await dialog().getByLabel('阅卷方式').inputValue(), 'grade')
  assert.ok(
    await page.getByRole('checkbox', { name: /合并为同一位学生/ }).isChecked(),
  )
  await dialog().getByLabel('阅卷方式').selectOption('read')
  await dialog()
    .getByRole('button', { name: /开始分析/ })
    .click()
  await page.getByText('测试学生').click()
  await click('确认成绩')
  await dialog().waitFor({ state: 'detached' })
  await page.reload()
  await page.getByText('测试学生').waitFor()
  assert.equal(await page.locator('.metric strong').first().innerText(), '43份')
  assert.equal(requests, 2)
  await page.setViewportSize({ width: 390, height: 844 })
  await click('模型设置')
  assert.equal(await effort().inputValue(), 'xhigh')
  assert.equal(await apiKey().inputValue(), 'fake-key')
  assert.ok(await remember().isChecked())
  await dialog().getByLabel('接口地址').fill('https://other.invalid/v1')
  assert.equal(await apiKey().inputValue(), '')
  assert.equal(await remember().isChecked(), false)
  await page.keyboard.press('Escape')
  await click('模型设置')
  assert.ok(await dialog().evaluate((el) => el.scrollWidth <= el.clientWidth))

  await click('清除密钥')
  await dialog().getByText('密钥已清除。').waitFor()
  assert.equal(await apiKey().inputValue(), '')
  assert.equal(await storedKeyInfo(page), null)
  await page.reload()
  await page.getByText('测试学生').waitFor()
  await click('模型设置')
  assert.equal(await effort().inputValue(), 'xhigh')
  assert.equal(await apiKey().inputValue(), '')
  assert.equal(await remember().isChecked(), false)
  await page.keyboard.press('Escape')
  await click('成绩分析')
  await page.getByText('小题得分率', { exact: false }).first().waitFor()
  assert.equal(await page.getByText('成绩排名', { exact: true }).count(), 0)
  assert.equal(await page.locator('.question-row').count(), 20)
  await page.getByLabel('筛选题型').selectOption('解答题')
  await page.locator('.question-row').nth(8).waitFor({ state: 'detached' })
  assert.equal(await page.locator('.question-row').count(), 8)
  await page.getByLabel('按得分率排序').click()
  await page.locator('.sort-rate .lucide-arrow-up').waitFor()
  const rates = await page.locator('.rate strong').allTextContents()
  assert.deepEqual(
    rates,
    rates.slice().sort((a, b) => parseFloat(a) - parseFloat(b)),
  )
  await page.reload()
  await page.locator('.question-panel').waitFor()
  assert.equal(await page.getByLabel('筛选题型').inputValue(), '解答题')
  assert.deepEqual(await page.locator('.rate strong').allTextContents(), rates)
  await page.getByText('第 13 题（1）', { exact: true }).click()
  assert.ok(
    (await page.locator('.question-details').innerText()).includes('215 分'),
  )
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Verified Pages site, styles, direct model protocol (mock), photo review, encrypted restart and removal:',
    url,
  )
} finally {
  await browser?.close()
  await rm(profile, { force: true, recursive: true })
  if (server.listening) server.close()
}
