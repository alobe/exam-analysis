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
let paperResult, lastPrompt, lastImageCount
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
      if (Array.isArray(content)) {
        lastPrompt = content[0].text
        lastImageCount = content.length - 1
      }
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
                    : JSON.stringify(
                        paperResult ?? {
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
                        },
                      ),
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
  assert.equal(
    await page.locator('.question-panel > .question-group').count(),
    3,
  )
  await click('全部收起')
  assert.equal(await page.locator('.question-row').count(), 0)
  await page.reload()
  await page.getByRole('button', { name: '全部展开' }).waitFor()
  assert.equal(await page.locator('.question-row').count(), 0)
  await click('全部展开')
  await click('全部小题')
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
  assert.equal(
    await page
      .getByRole('button', { name: '全部小题', exact: true })
      .getAttribute('aria-pressed'),
    'true',
  )
  await page
    .locator('.question-line')
    .filter({ hasText: '第 13 题' })
    .filter({ hasText: '（1）' })
    .click()
  assert.ok(
    (await page.locator('.question-details').innerText()).includes('215 分'),
  )
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  // Non-math paper, with repeated local numbering, mixed types in one group
  // and the same type used across two groups. Exercise the deployed UI too.
  const field = (name) => dialog().getByLabel(name, { exact: true })
  await click('考试管理')
  await click('新建考试')
  await field('考试名称').fill('语言应用测验')
  await field('班级').fill('测试班')
  await field('试卷满分').fill('15')
  await click('创建考试')
  await page.getByRole('heading', { name: '语言应用测验' }).waitFor()
  await click('成绩分析')
  await click('结构与分值')
  await click('添加大题')
  await field('所属大题 1').fill('一、阅读 / 材料甲')
  await field('题型 1').fill('信息提取')
  await field('满分 1').fill('2')
  await click('添加小题')
  assert.equal(await field('所属大题 2').inputValue(), '一、阅读 / 材料甲')
  await field('题型 2').fill('词句辨析')
  await field('满分 2').fill('8')
  await click('添加大题')
  await field('所属大题 3').fill('二、表达')
  await field('题型 3').fill('信息提取')
  await field('满分 3').fill('5')
  assert.equal(
    await field('题号 1').inputValue(),
    await field('题号 3').inputValue(),
  )
  assert.ok(await dialog().evaluate((el) => el.scrollWidth <= el.clientWidth))
  await click('保存分值')
  await dialog().waitFor({ state: 'detached' })
  await click('上传考卷')
  await field('阅卷方式').selectOption('grade')
  await dialog().locator('textarea').fill('按卷面规则计分')
  await page.reload()
  await click('上传考卷')
  assert.equal(
    await dialog().locator('textarea').inputValue(),
    '按卷面规则计分',
  )
  await page.keyboard.press('Escape')
  await click('模型设置')
  await apiKey().fill('fake-key')
  await click('保存设置')
  await dialog().waitFor({ state: 'detached' })
  paperResult = {
    name: '阅读样例',
    score: 7,
    items: [
      {
        q: '一、阅读',
        points: 4,
        children: [
          {
            q: '材料甲',
            items: [
              { q: '1', type: '信息提取', points: 2, max: 2 },
              { q: '2', type: '词句辨析', points: 2, max: 8 },
            ],
          },
        ],
      },
      {
        q: '二、表达',
        items: [{ q: '1', type: '信息提取', points: 3, max: 5 }],
      },
    ],
  }
  await click('上传考卷')
  await page.locator('input[type=file]').setInputFiles(file)
  await dialog()
    .getByRole('button', { name: /开始分析/ })
    .click()
  await page.getByText('阅读样例', { exact: true }).click()
  assert.ok(lastPrompt.includes('"path":["一、阅读","材料甲"]'))
  assert.ok(lastPrompt.includes('按卷面规则计分'))
  assert.equal(await field('所属大题 3').inputValue(), '二、表达')
  assert.equal(await field('题型 2').inputValue(), '词句辨析')
  assert.equal(await field('得分').count(), 3)
  await click('确认成绩')
  await dialog().waitFor({ state: 'detached' })
  await click('成绩分析')
  await page.locator('.question-line').first().waitFor()
  const groupRates = () =>
    page
      .locator('.question-panel > .question-group > .group-line .group-rate')
      .allTextContents()
  assert.deepEqual(await groupRates(), ['40%', '60%'])
  assert.deepEqual(await page.locator('.rate strong').allTextContents(), [
    '100%',
    '25%',
    '60%',
  ])
  await click('按题型')
  assert.deepEqual(await groupRates(), ['71.4%', '25%'])
  await page.reload()
  await page.locator('.group-line').first().waitFor()
  assert.deepEqual(await groupRates(), ['71.4%', '25%'])
  await click('结构与分值')
  await click('大题改名')
  await field('本级新名称').fill('一、现代文阅读')
  await click('应用到 2 道小题')
  assert.equal(
    await field('所属大题 2').inputValue(),
    '一、现代文阅读 / 材料甲',
  )
  await field('所属大题 3').fill('二、口语 / 材料乙')
  await click('保存分值')
  await dialog().waitFor({ state: 'detached' })
  const download = page.waitForEvent('download')
  await click('导出成绩')
  const csv = await readFile(await (await download).path(), 'utf8')
  assert.ok(csv.includes('一、现代文阅读 / 材料甲 / 第 1 题'))
  assert.ok(csv.includes('二、口语 / 材料乙 / 第 1 题'))
  assert.ok(csv.includes('"2","2","3"'))
  assert.deepEqual(await groupRates(), ['71.4%', '25%'])
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  // Re-reading an existing paper must not silently lower the confirmed maximum.
  await click('模型设置')
  await apiKey().fill('fake-key')
  await click('保存设置')
  await dialog().waitFor({ state: 'detached' })
  paperResult = {
    paperMax: 15,
    items: [
      { path: ['一、现代文阅读', '材料甲'], q: '1', max: 1, type: '填空题' },
    ],
  }
  await click('识别试卷')
  await page.locator('input[type=file]').setInputFiles(file)
  await click('开始识别')
  await dialog()
    .getByText(/低于已有得分/)
    .waitFor()
  assert.equal(await field('题型 1').inputValue(), '信息提取')
  assert.equal(await field('满分 1').inputValue(), '2')
  assert.ok(await field('试卷满分').isDisabled())
  assert.ok(!lastPrompt.includes('按卷面规则计分'))
  await page.keyboard.press('Escape')
  assert.deepEqual(await groupRates(), ['71.4%', '25%'])

  // A blank reference paper contains no student's score. Scan all selected
  // pages in one request. Retry an empty response without losing the images.
  await click('考试管理')
  await page
    .locator('.examRow')
    .filter({ hasText: '高一数学' })
    .getByRole('button')
    .first()
    .click()
  await click('上传考卷')
  await click('仅识别结构')
  const pages = [file, { ...file, name: 'second.png' }]
  await page.locator('input[type=file]').setInputFiles(pages)
  await click('上移第 2 页')
  assert.ok(
    (await dialog().locator('.files .between').first().innerText()).includes(
      'second.png',
    ),
  )
  paperResult = { items: [] }
  const initialRequests = requests
  await click('开始识别')
  await dialog()
    .getByText(/没有识别到可计分/)
    .waitFor()
  assert.equal(await dialog().locator('.files .between').count(), 2)
  paperResult = {
    title: '自然科学小测',
    paperMax: 20,
    sections: [
      { path: ['一、基础'], max: 5 },
      { path: ['二、实验'], max: 15 },
    ],
    items: [
      { path: ['一、基础'], q: '1', type: '单选题', max: 5 },
      { path: ['二、实验', '操作步骤'], q: '1', type: '作图题', max: null },
      { path: ['二、实验', '操作步骤'], q: '2', type: '实验设计', max: null },
    ],
  }
  await click('开始识别')
  await page.getByRole('heading', { name: '核对识别结果' }).waitFor()
  assert.equal(requests, initialRequests + 2)
  assert.equal(lastImageCount, 2)
  assert.match(lastPrompt, /仅识别试卷结构/)
  assert.ok(!lastPrompt.includes('三、解答题'))
  assert.equal(await field('考试名称').inputValue(), '自然科学小测')
  assert.equal(await field('试卷满分').inputValue(), '20')
  assert.equal(await field('满分 2').inputValue(), '')
  assert.equal(await field('题型 3').inputValue(), '实验设计')
  assert.equal(await field('所属大题 3').inputValue(), '二、实验 / 操作步骤')
  await dialog()
    .getByRole('button', { name: /查看原卷/ })
    .click()
  await dialog().getByRole('button', { name: '下一页', exact: true }).click()
  assert.ok(
    await dialog()
      .getByRole('button', { name: '下一页', exact: true })
      .isDisabled(),
  )
  await dialog()
    .getByRole('button', { name: /收起原卷/ })
    .click()
  await field('班级').fill('一班')
  await dialog().locator('.section-marks summary').click()
  assert.equal(await field('大题满分 二、实验').inputValue(), '15')
  assert.ok(await dialog().evaluate((el) => el.scrollWidth <= el.clientWidth))
  await field('满分 2').fill('6')
  await field('满分 3').fill('9')
  await click('确认并保存结构')
  await dialog().waitFor({ state: 'detached' })
  await page.getByRole('heading', { name: '自然科学小测' }).waitFor()
  await page.locator('.question-line').first().waitFor()
  assert.equal(await page.locator('.metric strong').first().innerText(), '0份')
  assert.equal(await page.locator('.question-line').count(), 3)
  assert.deepEqual(await page.locator('.group-max').allTextContents(), [
    '5 分',
    '15 分',
    '15 分',
  ])
  await click('阅卷工作台')
  await page.locator('.student').first().waitFor({ state: 'detached' })
  assert.equal(await page.locator('.student').count(), 0)
  // The usual student mode performs the same extraction in the original model
  // call. An unmarked sheet can be used without grading it or calling again.
  paperResult = { ...paperResult, name: '未批样卷' }
  await click('上传考卷')
  await page.locator('input[type=file]').setInputFiles(file)
  await dialog()
    .getByRole('button', { name: /开始分析/ })
    .click()
  await page.getByText('未批样卷', { exact: true }).click()
  assert.ok(lastPrompt.includes('"max":9'))
  assert.match(lastPrompt, /未作答题/)
  assert.equal(await field('小题满分').last().inputValue(), '9')
  await click('仅提取试卷结构')
  await dialog()
    .getByText(/原卷仍保留为待复核/)
    .waitFor()
  await click('确认并保存结构')
  await dialog().waitFor({ state: 'detached' })
  assert.equal(requests, initialRequests + 3)
  await page.reload()
  await page.locator('.question-line').first().waitFor()
  assert.equal(await page.locator('.metric strong').first().innerText(), '0份')
  await click('结构与分值')
  assert.equal(await field('满分 2').inputValue(), '6')
  assert.equal(await field('题型 3').inputValue(), '实验设计')
  await page.keyboard.press('Escape')
  await click('阅卷工作台')
  await page.locator('.student').waitFor()
  assert.equal(await page.locator('.student').count(), 1)
  assert.equal(await page.locator('.student .badge').innerText(), '待复核')
  assert.deepEqual(errors, [])
  console.log(
    'Verified Pages site, styles, direct model protocol (mock), photo review, encrypted restart, rubric recovery, nested sections, types, weighted scores, export, blank multi-page structure scans and reuse:',
    url,
  )
} finally {
  await browser?.close()
  await rm(profile, { force: true, recursive: true })
  if (server.listening) server.close()
}
