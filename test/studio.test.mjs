import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, chosen, launch } from '../studio.mjs';
import { sites, attach, fillDraft, allowed } from '../platforms.mjs';
test('studio: local selection, draft isolation, batch cancel and history', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'wutu-'));
  let account;
  const p = await start({
    home,
    accountFactory: async () => {
      const browser = await launch(null, { headless: true });
      t.after(() => browser.close());
      account = await browser.newContext();
      await account.route('**/*', (r) =>
        r.fulfill({
          contentType: 'text/html;charset=utf-8',
          body: '<input type=file accept="video/mp4"><input placeholder="标题"><div class="tiptap" contenteditable="true"></div><div class="zone-container" contenteditable="true"></div><div class="ql-editor" contenteditable="true"></div><button onclick="window.sent=true">发布</button>',
        }),
      );
      return account;
    },
    launch: { headless: true, viewport: { width: 1360, height: 900 } },
  });
  t.after(async () => {
    await p
      .context()
      .close()
      .catch(() => {});
    await rm(home, { force: true, recursive: true, maxRetries: 4 });
  });
  p.setDefaultTimeout(3500);
  await p.waitForSelector('#list .site');
  assert.equal(await p.locator('#list .site').count(), 7);
  if (process.env.SCREENSHOT) await p.screenshot({ path: 'docs/studio.png', fullPage: true });
  const file = join(home, '示例.mp4');
  await writeFile(file, 'test-only');
  await p.setInputFiles('#media', file);
  await p.waitForSelector('#filename');
  assert.equal((await chosen(p)).path, file);
  await p.fill('#title', '测试');
  await p.selectOption('#edition', 'red');
  await p.fill('#body', '小红书独立正文');
  await p.selectOption('#edition', '');
  assert.equal(await p.inputValue('#body'), '');
  await p.fill('#tags', '开源 #日常 开源');
  await p.click('#proofLink');
  assert.equal(await p.locator('#cards article').count(), 3);
  assert.match(await p.innerText('#cards article:first-child'), /小红书独立正文/);
  assert.match(await p.innerText('#cards article:nth-child(2)'), /#开源 #日常/);
  const saved = p.waitForEvent('download');
  await p.click('#backup');
  const json = JSON.parse(
    await (await import('node:fs/promises')).readFile(await (await saved).path(), 'utf8'),
  );
  assert.equal(json.red.body, '小红书独立正文');
  assert.equal(json.common.title, '测试');
  await p.click('#cards article:first-child .revise');
  assert.equal(await p.inputValue('#edition'), 'red');
  await p.click('#send');
  assert.match(await p.innerText('#check'), /抖音/);
  await p.click('#cancel');
  await p.click('#send');
  await p.click('#go');
  await p.waitForFunction(
    () => document.querySelector('#status').innerText.includes('本批处理结束'),
    null,
    { timeout: 15000 },
  );
  assert.equal(account.pages().length, 3);
  for (const tab of account.pages()) {
    assert.equal(await tab.locator('[type=file]').evaluate((e) => e.files[0].name), '示例.mp4');
    assert.equal(await tab.inputValue('[placeholder]'), '测试');
    assert(!(await tab.evaluate(() => window.sent)));
  }
  await p.selectOption('#slot', 'B');
  assert.equal(await p.inputValue('#title'), '');
  await p.selectOption('#slot', 'A');
  assert.equal(await p.inputValue('#title'), '测试');
  await p.setViewportSize({ width: 390, height: 850 });
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
  await p.click('[data-view=history]');
  assert.match(await p.innerText('#log'), /示例.mp4/);
});
test('seven offline origin fixtures: no submit, no overwrite, reject image input and unexpected redirects', async (t) => {
  const browser = await launch(null, { headless: true });
  t.after(() => browser.close());
  const p = await browser.newPage();
  const file = join(await mkdtemp(join(tmpdir(), 'wutu-')), 'sample.mp4');
  await writeFile(file, 'fake media for simulated file input');
  t.after(() => rm(join(file, '..'), { recursive: true, force: true }));
  const body = [
    'class="tiptap"',
    'class="zone-container"',
    'class="ql-editor"',
    'class="input-editor"',
    'id="textbox"',
    'data-testid="tweetTextarea_0"',
    'aria-label="Caption"',
  ];
  await p.route('**/*', (r) =>
    r.fulfill({ contentType: 'text/html;charset=utf-8', body: '<body></body>' }),
  );
  for (const [i, s] of sites.entries()) {
    assert(!allowed(s, 'https://example.com/'));
    assert(!allowed(s, new URL('/login', s.url)));
    await p.goto(s.url);
    await p.setContent(
      '<div role="dialog"><input type=file accept="image/*"><input type=file accept="video/*"><div id="title-textarea"><input id="textbox" contenteditable="true" placeholder="短标题"></div><div id="description-textarea"><div contenteditable="true" ' +
        body[i] +
        '> </div></div><button onclick="window.sent=true">publish</button></div>',
    );
    await attach(p, s, file, 60);
    assert.deepEqual(
      await p.locator('[type=file]').evaluateAll((es) => es.map((e) => e.files.length)),
      [0, 1],
    );
    const res = await fillDraft(p, s, { title: 'demo', body: 'hello' }, 500);
    assert.match(res, /检查进度/, s.id);
    await fillDraft(p, s, { title: 'changed', body: 'changed' }, 50);
    assert.equal(await p.innerText('div[contenteditable]'), 'hello');
    assert(!(await p.evaluate(() => window.sent)));
  }
});
