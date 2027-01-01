import { bodyFor, requestError } from './model.js'
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import http from 'node:http'
import assert from 'node:assert/strict'
import { stats, result } from './data.js'
import { readFile } from 'node:fs/promises'
const rows = [0, 90, 105, 120, 135, 150].map((score) => ({
  score,
  status: '已完成',
}))
assert.deepEqual(
  stats({ rows: [...rows, { score: 1, status: '待复核' }], max: 150 }).bins,
  [1, 1, 1, 1, 2],
)
assert.equal(stats({ rows: [], max: 100 }).rate, '—')
assert.equal(result({ score: 110 }, 100).score, null)
for (const effort of [undefined, '', 'low', 'medium', 'high', 'xhigh']) {
  const body = JSON.parse(bodyFor({ test: true, reasoning_effort: effort }))
  assert.equal(Object.hasOwn(body, 'reasoning_effort'), !!effort)
  if (effort) assert.equal(body.reasoning_effort, effort)
}
assert.throws(
  () => bodyFor({ test: true, reasoning_effort: 'invalid' }),
  /推理强度/,
)
assert.match(requestError(400, 'high'), /默认/)
const calls = []
const stub = http.createServer(async (req, res) => {
  let data = ''
  for await (const chunk of req) data += chunk
  const body = JSON.parse(data)
  const content = body.messages[0].content
  calls.push({
    content,
    url: req.url,
    auth: req.headers.authorization,
    model: body.model,
    effort: body.reasoning_effort,
  })
  if (body.model === 'fail') {
    res.writeHead(401)
    res.end()
    return
  }
  const score =
    Array.isArray(content) && content[0].text.includes('仅识别试卷结构')
      ? {
          paperMax: 100,
          sections: [{ path: ['第 1 题'], max: 100 }],
          items: [{ path: ['第 1 题'], q: '（1）', type: '解答题', max: 100 }],
        }
      : {
          name: '测试同学',
          num: '2027001',
          score: 86,
          items: [
            { q: '1（1）', type: '解答题', points: 86, note: '测试说明' },
          ],
        }
  res.end(
    JSON.stringify({
      choices: [
        {
          message: {
            content: Array.isArray(content)
              ? '\x60\x60\x60json\n' + JSON.stringify(score) + '\n\x60\x60\x60'
              : 'OK',
          },
        },
      ],
    }),
  )
})
await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
const server = spawn(process.execPath, ['server.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: '3401',
    LOCAL_MODEL_URL: 'http://127.0.0.1:' + stub.address().port + '/v1',
  },
})
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(11000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  const text = (s) => page.getByText(s, { exact: true })
  const click = (s) => text(s).first().click()
  const dialog = page.locator('dialog')
  const field = (s) => dialog.getByLabel(s, { exact: true })
  const file = {
    name: '考卷.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  }
  await page.goto('http://localhost:3401')
  await text('陈思远').waitFor()
  for (const width of [320, 390, 768, 960, 1280, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    assert.equal(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      true,
      'overflow ' + width,
    )
  }
  await page.getByPlaceholder('搜索姓名或学号').fill('林雨桐')
  assert.equal(await page.locator('.student').count(), 1)
  await click('考试管理')
  await click('新建考试')
  await field('考试名称').fill('期末考试')
  await field('班级').fill('三班')
  await click('创建考试')
  await click('上传考卷')
  await page.locator('input[type=file]').setInputFiles([file, file])
  await page.getByRole('checkbox').check()
  await dialog.locator('select').selectOption('grade')
  await dialog.locator('textarea').fill('选择题满分100')
  await dialog.getByRole('button', { name: /开始分析/ }).click()
  await field('接口地址').fill('local')
  await field('推理强度').selectOption('high')
  await field('模型名称').fill('mock')
  assert.equal(
    await page.getByRole('checkbox', { name: '记住 API Key' }).isChecked(),
    false,
  )
  await dialog.locator('input[type=password]').fill('test-secret')
  await click('测试连接')
  await dialog.getByText(/连接成功/).waitFor()
  await click('保存设置')
  const merge = page.getByRole('checkbox', { name: /合并为同一位学生/ })
  await merge.waitFor()
  assert.equal(await merge.isChecked(), true)
  assert.equal(await dialog.locator('select').inputValue(), 'grade')
  await dialog.getByRole('button', { name: /开始分析/ }).click()
  await click('测试同学')
  assert.equal(calls[0].effort, 'high')
  assert.equal(calls[1].effort, 'high')
  assert.equal(calls[1].content.length, 3)
  assert.ok(
    calls[1].content[1].image_url.url.startsWith('data:image/jpeg;base64,'),
  )
  assert.match(calls[1].content[0].text, /选择题满分100/)
  assert.equal(calls[1].auth, 'Bearer test-secret')
  assert.equal(calls[1].url, '/v1/chat/completions')
  assert.equal(await page.locator('.metric strong').first().innerText(), '0份')
  await dialog.locator('img').waitFor()
  await page.getByLabel('旋转').click()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth))
  await dialog.getByLabel('得分', { exact: true }).fill('91')
  await click('使用分题合计 91 分')
  await click('确认成绩')
  await dialog.waitFor({ state: 'detached' })
  await page.reload()
  await text('测试同学').waitFor()
  assert.equal(await page.locator('.metric strong').nth(1).innerText(), '91分')
  await click('成绩分析')
  await text('待设分值').waitFor()
  await click('去设置')
  await field('满分 1').fill('100')
  await click('保存分值')
  await dialog.waitFor({ state: 'detached' })
  await page.locator('.rate strong', { hasText: '91%' }).waitFor()
  await page.reload()
  await page.locator('.rate strong', { hasText: '91%' }).waitFor()
  assert.equal(await text('成绩排名').count(), 0)
  assert.equal(await page.locator('.question-line').count(), 1)
  await page.locator('.question-line').click()
  await text('实得 91 分 ÷ 应得 100 分').waitFor()
  const download = page.waitForEvent('download')
  await click('导出成绩')
  const csv = await readFile(await (await download).path(), 'utf8')
  assert.match(csv, /测试同学.*91/)
  const rateDownload = page.waitForEvent('download')
  await click('导出小题统计')
  const ratesCsv = await readFile(await (await rateDownload).path(), 'utf8')
  assert.match(ratesCsv, /91%/)
  assert.ok(!ratesCsv.includes('测试同学'))
  await click('模型设置')
  assert.equal(await dialog.locator('input[type=password]').inputValue(), '')
  await field('模型名称').fill('fail')
  await dialog.locator('input[type=password]').fill('bad')
  await click('保存设置')
  await click('上传考卷')
  await page.locator('input[type=file]').setInputFiles(file)
  assert.equal(await dialog.getByLabel('阅卷方式').inputValue(), 'grade')
  assert.ok(await merge.isChecked())
  await merge.uncheck()
  await dialog.getByLabel('阅卷方式').selectOption('read')
  await dialog.getByRole('button', { name: /开始分析/ }).click()
  await page.locator('.badge.bad').click()
  await dialog.getByText(/401/).waitFor()
  await field('姓名').fill('学生乙')
  await field('学号').fill('2027001')
  assert.ok(await text('确认成绩').isDisabled())
  await field('学号').fill('2027002')
  await dialog.locator('input[type=number]').first().fill('51')
  await click('确认成绩')
  await dialog.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.metric strong').nth(1).innerText(), '71分')
  await click('模型设置')
  await field('模型名称').fill('mock')
  await field('API Key').fill('test-updated')
  const remember = page.getByRole('checkbox', { name: '记住 API Key' })
  await remember.check()
  await click('保存设置')
  await dialog.waitFor({ state: 'detached' })
  await page.reload()
  await click('模型设置')
  assert.equal(await field('API Key').inputValue(), 'test-updated')
  assert.ok(await remember.isChecked())
  await remember.uncheck()
  await click('保存设置')
  await dialog.waitFor({ state: 'detached' })
  await click('上传考卷')
  await page.locator('input[type=file]').setInputFiles([file, file])
  assert.equal(await merge.isChecked(), false)
  assert.equal(await dialog.getByLabel('阅卷方式').inputValue(), 'read')
  await dialog.getByRole('button', { name: /开始分析/ }).click()
  await page
    .locator('.student .badge')
    .filter({ hasText: '待复核' })
    .nth(1)
    .waitFor()
  await page.locator('.student').first().click()
  await field('学号').fill('2027003')
  await click('确认并复核下一份')
  await page.waitForFunction(
    () =>
      document.querySelector('dialog form label input')?.value === '测试同学' &&
      document.querySelectorAll('dialog form label input')[1].value ===
        '2027001',
  )
  await field('学号').fill('2027004')
  await click('确认成绩')
  await dialog.waitFor({ state: 'detached' })
  assert.equal(
    await page.locator('.metric strong').nth(1).innerText(),
    '78.5分',
  )
  assert.equal(calls.at(-1).auth, 'Bearer test-updated')
  assert.match(calls.at(-1).content[0].text, /"max":100/)
  assert.match(calls.at(-1).content[0].text, /最小独立计分的小题/)
  await click('成绩分析')
  await page.locator('.rate strong', { hasText: '87.7%' }).waitFor()
  assert.equal(await page.locator('.samples').innerText(), '3 / 4')
  await click('识别试卷')
  await page.locator('input[type=file]').setInputFiles([file, file])
  await click('开始识别')
  await text('核对识别结果').waitFor()
  assert.equal(calls.at(-1).content.length, 3)
  assert.ok(calls.at(-1).content[0].text.includes('仅识别试卷结构'))
  assert.equal(await field('满分 1').inputValue(), '100')
  await click('确认并保存结构')
  await dialog.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.samples').innerText(), '3 / 4')
  await page.reload()
  await click('模型设置')
  assert.equal(await field('API Key').inputValue(), '')
  assert.equal(await remember.isChecked(), false)
  await page.keyboard.press('Escape')
  await click('考试管理')
  await click('编辑')
  await click('删除考试')
  await page
    .locator('.examRow')
    .filter({ hasText: '高一数学期中考试' })
    .waitFor()
  await page
    .locator('.examRow')
    .filter({ hasText: '期末考试' })
    .waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log(
    'OK: responsive layout, exam CRUD, multi-page grading, review, persistent statistics, export, failed requests and manual entry',
  )
} finally {
  await browser?.close()
  server.kill()
  stub.close()
}
