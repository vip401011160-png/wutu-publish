export const sites = [
  [
    'red',
    '小红书',
    'https://creator.xiaohongshu.com/publish/publish?target=video',
    'input[placeholder*="标题"]',
    '[contenteditable="true"].tiptap, .ql-editor[contenteditable=true]',
  ],
  [
    'dou',
    '抖音',
    'https://creator.douyin.com/creator-micro/content/upload',
    'input[placeholder*="标题"]',
    '[data-placeholder*="描述"][contenteditable=true],.zone-container[contenteditable=true],.public-DraftEditor-content',
  ],
  [
    'bili',
    '哔哩哔哩',
    'https://member.bilibili.com/platform/upload/video/frame',
    'input[placeholder*="标题"], .video-title input',
    '.ql-editor[contenteditable=true],.editor-container [contenteditable=true]',
  ],
  [
    'wx',
    '微信视频号',
    'https://channels.weixin.qq.com/platform/post/create',
    'input[placeholder*="短标题"]',
    '[contenteditable=true][data-placeholder*="描述"],.input-editor[contenteditable=true]',
  ],
  [
    'yt',
    'YouTube',
    'https://studio.youtube.com/',
    'ytcp-social-suggestions-textbox#title-textarea #textbox,#title-textarea [contenteditable=true]',
    '#description-textarea [contenteditable=true]',
  ],
  [
    'x',
    'X',
    'https://x.com/compose/post',
    '',
    '[data-testid="tweetTextarea_0"][contenteditable=true], [data-testid="tweetTextarea_0"] [contenteditable=true]',
  ],
  [
    'ig',
    'Instagram',
    'https://www.instagram.com/',
    '',
    '[contenteditable=true][aria-label*="caption" i],[contenteditable=true][aria-label*="说明"]',
  ],
].map(([id, name, url, title, body]) => ({ id, name, url, title, body }));

export function allowed(site, url) {
  try {
    const u = new URL(url);
    return (
      u.origin === new URL(site.url).origin &&
      !/login|signin|passport|challenge|accounts\/|verify/i.test(u.pathname)
    );
  } catch {
    return false;
  }
}

// Only attach media to a known publisher on the expected origin. Never submit.
export function publisher(site, url) {
  if (!allowed(site, url)) return false;
  const path = new URL(url).pathname;
  return {
    red: /^\/publish\//,
    dou: /^\/creator-micro\/content\//,
    bili: /^\/platform\/upload\//,
    wx: /^\/platform\/post\//,
    yt: /^\/(?:channel\/|$)/,
    x: /^\/compose\/post/,
    ig: /^\/$/,
  }[site.id].test(path);
}
export async function attach(page, site, path, wait = 14000) {
  const end = Date.now() + wait;
  let reason = '请先登录或打开视频上传框，再单独重试';
  do {
    if (page.isClosed()) throw Error('窗口已关闭');
    if (publisher(site, page.url())) {
      for (const frame of page.frames()) {
        if (!allowed(site, frame.url())) continue;
        if (site.id === 'ig' && !(await frame.locator('[role=dialog]').count())) continue;
        const files = frame.locator(
          site.id === 'ig' ? '[role=dialog] input[type=file]' : 'input[type=file]',
        );
        for (const input of await files.all()) {
          const accept = ((await input.getAttribute('accept', { timeout: 800 })) || '').toLowerCase();
          if (!/video|\.mp4|\.mov|\.webm/.test(accept)) continue;
          if (!publisher(site, page.url()) || !allowed(site, frame.url()))
            throw Error('页面切换，请重试');
          if (await input.evaluate((e) => e.files.length > 0)) throw Error('已有文件');
          await input.setInputFiles(path, { timeout: 8000 });
          return;
        }
      }
    }
    await page.waitForTimeout(400);
  } while (Date.now() < end);
  throw Error(reason);
}

export async function fillDraft(page, site, data, wait = 10000) {
  const pending = new Set(['title', 'body'].filter((k) => site[k] && data[k]));
  const end = Date.now() + wait;
  do {
    if (!allowed(site, page.url())) break;
    for (const frame of page.frames()) {
      if (!allowed(site, frame.url())) continue;
      for (const key of [...pending]) {
        const field = frame.locator(site[key]).first();
        if (!(await field.isVisible())) continue;
        try {
          const old = await field.evaluate((e) => ('value' in e ? e.value : e.innerText).trim());
          if (old && old !== data[key]) continue;
          if (!old) await field.fill(data[key], { timeout: 1500 });
          const value = await field.evaluate((e) => ('value' in e ? e.value : e.innerText).trim());
          if (value === data[key]) pending.delete(key);
        } catch {
          /* rich editor not ready */
        }
      }
    }
    if (!pending.size) break;
    await page.waitForTimeout(500);
  } while (Date.now() < end);
  return pending.size ? '已选视频 · 请手动核对或粘贴文案' : '已选视频 · 请检查进度并确认发布';
}
