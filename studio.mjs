import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { join, extname, basename } from 'node:path';
import { stat } from 'node:fs/promises';
import { sites, allowed, attach, fillDraft } from './platforms.mjs';

export async function launch(profile, more = {}) {
  const errors = [];
  for (const channel of ['chrome', 'msedge']) {
    try {
      const options = { headless: false, channel, viewport: null, ...more };
      return profile
        ? await chromium.launchPersistentContext(profile, options)
        : await chromium.launch(options);
    } catch (e) {
      errors.push(e.message.slice(0, 120));
    }
  }
  throw Error('请安装 Chrome 或 Edge，并关闭占用本工具账号目录的旧窗口。' + errors.join(' / '));
}
export async function chosen(page) {
  const session = await page.context().newCDPSession(page);
  try {
    const { result } = await session.send('Runtime.evaluate', { expression: 'window.selectedVideo' });
    if (!result.objectId) throw Error('请重新选取文件');
    const { path } = await session.send('DOM.getFileInfo', { objectId: result.objectId });
    if (!path || !['.mp4', '.mov', '.webm'].includes(extname(path).toLowerCase()))
      throw Error('请使用 MP4、MOV 或 WebM 文件');
    const info = await stat(path);
    if (!info.isFile() || !info.size) throw Error('请选择非空视频');
    return { path, size: info.size, mtime: info.mtimeMs };
  } finally {
    await session.detach();
  }
}
const home = join(homedir(), '.wutu-publish');
const local = new URL('./index.html', import.meta.url).href;
export async function start(options = {}) {
  const browser = await launch(options.home || join(home, 'desk'), options.launch);
  const page = browser.pages()[0] || (await browser.newPage());
  const contexts = new Map(),
    tabs = new Map(),
    used = new WeakSet();
  let media = null,
    running = false;
  async function open(site, slot) {
    if (!contexts.has(slot)) {
      const promise = (
        options.accountFactory ? options.accountFactory(slot) : launch(join(home, 'account-' + slot))
      )
        .then((c) => {
          c.on('close', () => contexts.delete(slot));
          return c;
        })
        .catch((e) => {
          contexts.delete(slot);
          throw e;
        });
      contexts.set(slot, promise);
    }
    const ctx = await contexts.get(slot);
    const key = slot + site.id;
    let tab = tabs.get(key);
    if (!tab || tab.isClosed()) {
      tab = await ctx.newPage();
      tabs.set(key, tab);
      await tab.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    }
    return tab;
  }
  await page.exposeBinding('wutu', async ({ frame }, cmd, arg = {}) => {
    if (frame !== page.mainFrame() || frame.url() !== local) throw Error('只允许本地工作台操作');
    if (cmd === 'init')
      return sites.map(({ id, name, url, title }) => ({ id, name, url, hasTitle: !!title }));
    if (cmd === 'media') {
      media = await chosen(page);
      return basename(media.path);
    }
    if (!['A', 'B', 'C'].includes(arg.slot)) throw Error('账号组无效');
    const find = (id) => sites.find((s) => s.id === id);
    if (cmd === 'open' && find(arg.id)) {
      const tab = await open(find(arg.id), arg.slot);
      await tab.bringToFront();
      return;
    }
    if (cmd !== 'send' || running || !media) throw Error('请先选视频并等待当前批次结束');
    const file = media,
      info = await stat(file.path);
    if (info.size !== file.size || info.mtimeMs !== file.mtime) throw Error('文件有变化，请重新选择');
    const queue = sites.filter((s) => Object.hasOwn(arg.posts, s.id));
    const status = (id, text) => page.evaluate(([id, text]) => window.report(id, text), [id, text]);
    running = true;
    try {
      async function worker() {
        while (queue.length) {
          const site = queue.shift();
          let attached = false;
          try {
            await status(site.id, '正在打开上传页');
            const tab = await open(site, arg.slot);
            if (used.has(tab)) throw Error('旧页已使用');
            if (allowed(site, tab.url())) {
              // Only navigate into creation dialogs. No publish buttons.
              if (site.id === 'yt' && !(await tab.locator('input[type=file]').count())) {
                await tab
                  .locator('#create-icon')
                  .first()
                  .click({ timeout: 2500 })
                  .catch(() => {});
                await tab
                  .locator(
                    '#upload-video, ytcp-ve[role=menuitem]:has-text("上传视频"),ytcp-ve[role=menuitem]:has-text("Upload videos")',
                  )
                  .first()
                  .click({ timeout: 1800 })
                  .catch(() => {});
              }
              if (site.id === 'ig' && !(await tab.locator('[role=dialog]').count())) {
                await tab
                  .locator('svg[aria-label="New post"],svg[aria-label="新帖子"]')
                  .first()
                  .click({ timeout: 2000 })
                  .catch(() => {});
              }
            }
            await status(site.id, '等待视频选择框');
            await attach(tab, site, file.path);
            used.add(tab);
            attached = true;
            await status(site.id, '已选视频 · 等待编辑器');
            await status(site.id, await fillDraft(tab, site, arg.posts[site.id]));
          } catch (e) {
            await status(
              site.id,
              attached
                ? '已选视频 · 请手动检查'
                : e.message === '旧页已使用'
                  ? '请先关闭上一次的投稿页'
                  : e.message.includes('请先登录')
                    ? e.message
                    : '请看平台页，确认是否已添加后再试',
            );
          }
        }
      }
      await Promise.all([worker(), worker()]);
    } finally {
      running = false;
    }
  });
  page.on('close', async () => {
    await Promise.allSettled([...contexts.values()].map(async (c) => (await c).close()));
    await browser.close().catch(() => {});
  });
  await page.goto(local);
  return page;
}
if (process.argv[1] && process.argv[1].toLowerCase() === fileURLToPath(import.meta.url).toLowerCase())
  start().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
