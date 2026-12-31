const $ = (id) => document.getElementById(id);
const call = window.wutu;
const keys = ['title', 'body', 'tags'];
const marks = ['小红书', '♪', 'bili', '◉', '▶', '𝕏', '◎'];
const blank = () => ({ title: '', body: '', tags: '' });
let sites = [],
  draft,
  selected,
  records = JSON.parse(localStorage.records || '[]'),
  results = {},
  busy = false;
const slot = () => $('slot').value;
const version = () => $('edition').value;
const store = () => {
  localStorage['draft' + slot()] = JSON.stringify({ draft, ids: [...selected] });
  $('saved').textContent = '已保存到本机 · ' + new Date().toLocaleTimeString();
};
function load() {
  const cached = JSON.parse(localStorage['draft' + slot()] || 'null');
  draft = cached?.draft || { '': blank() };
  selected = new Set(cached?.ids || ['red', 'dou', 'bili']);
  results = {};
  $('edition').value = '';
  removeVideo();
  proof();
  populate();
  render();
}
function populate() {
  for (const k of keys) $(k).value = (draft[version()] || draft[''])[k];
  count();
}
function count() {
  $('count').textContent =
    Array.from($('body').value).length +
    ' 字 · ' +
    (version() && draft[version()] ? '独立文案' : '跟随通用版');
  $('reset').hidden = !version();
}
function post(id) {
  const d = draft[id] || draft[''];
  const title = d.title.trim();
  const tags = [...new Set(d.tags.split(/[\s,，#]+/).filter(Boolean))].map((t) => '#' + t).join(' ');
  return {
    title,
    body: [!sites.find((s) => s.id === id)?.hasTitle && title, d.body.trim(), tags]
      .filter(Boolean)
      .join('\n\n'),
  };
}
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function tell(t) {
  $('status').textContent = t;
}
function render() {
  $('amount').textContent = selected.size + ' / ' + sites.length;
  $('all').textContent = selected.size === sites.length ? '取消全选' : '全选';
  $('send').disabled = busy || !selected.size;
  $('send').textContent = busy ? '正在分发…' : '一键上传到 ' + selected.size + ' 个平台';
  $('list').replaceChildren();
  $('links').replaceChildren();
  sites.forEach(({ id, name, url }, i) => {
    const row = el('div', '', 'site'),
      label = el('label'),
      input = el('input'),
      info = el('div'),
      badge = el('span', marks[i], 'badge ' + id);
    input.type = 'checkbox';
    input.checked = selected.has(id);
    input.disabled = busy;
    input.onchange = () => {
      input.checked ? selected.add(id) : selected.delete(id);
      store();
      render();
    };
    const state = el('p', results[id] || (draft[id] ? '独立文案' : '通用文案'));
    state.id = 'state-' + id;
    info.append(el('b', name), state);
    label.append(input, badge, info);
    const edit = el('button', '改稿'),
      open = el('button', '打开 ↗');
    edit.onclick = () => {
      $('edition').value = id;
      populate();
      $('body').focus();
    };
    const go = async () => {
      try {
        await call('open', { id, slot: slot() });
      } catch {
        alert('未能打开平台，请检查网络与登录窗口');
      }
    };
    open.onclick = go;
    row.append(label, edit, open);
    $('list').append(row);
    const link = el('div', '', 'site'),
      login = el('button', '登录 / 核对账号 ↗');
    login.onclick = go;
    link.append(badge.cloneNode(true), el('b', name), el('p', new URL(url).hostname), login);
    $('links').append(link);
  });
}
function removeVideo() {
  const v = document.querySelector('video');
  if (v.src) URL.revokeObjectURL(v.src);
  v.removeAttribute('src');
  v.load();
  window.selectedVideo = null;
  $('media').value = '';
  $('drop').hidden = false;
  $('preview').hidden = true;
  tell('');
}
async function choose(f) {
  if (!f || busy) return;
  removeVideo();
  window.selectedVideo = f;
  try {
    if (call) await call('media');
    $('drop').hidden = true;
    $('preview').hidden = false;
    document.querySelector('video').src = URL.createObjectURL(f);
    $('filename').textContent =
      f.name +
      ' · ' +
      (f.size < 1048576 ? Math.ceil(f.size / 1024) + ' KB' : (f.size / 1048576).toFixed(1) + ' MB');
    results = {};
    render();
  } catch {
    removeVideo();
    tell('无法读取视频，请重新选择一个本机 MP4、MOV 或 WebM 文件');
  }
}
$('media').onchange = (e) => choose(e.target.files[0]);
$('change').onclick = () => $('media').click();
document.ondragover = (e) => e.preventDefault();
document.ondrop = (e) => {
  e.preventDefault();
  if (!$('compose').hidden && !$('check').closest('dialog').open) choose(e.dataTransfer.files[0]);
};
for (const k of keys)
  $(k).oninput = () => {
    draft[version()] = Object.fromEntries(keys.map((key) => [key, $(key).value]));
    store();
    count();
    render();
  };
$('edition').onchange = populate;
$('reset').onclick = () => {
  if (version()) delete draft[version()];
  store();
  populate();
  render();
};
$('copy').onclick = async () => {
  const data = post(version());
  const str =
    version() && sites.find((s) => s.id === version()).hasTitle
      ? [data.title, data.body].filter(Boolean).join('\n\n')
      : data.body;
  try {
    await navigator.clipboard.writeText(str);
    $('saved').textContent = '文案已复制';
  } catch {
    prompt('请复制文案', str);
  }
};
$('import').onclick = () => $('json').click();
$('json').onchange = async (e) => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 500000) throw Error();
    const imp = JSON.parse((await f.text()).replace(/^\uFEFF/, ''));
    const next = {};
    for (const [key, data] of Object.entries(imp)) {
      if (key !== 'common' && !sites.some((s) => s.id === key)) throw Error();
      if (!keys.every((k) => typeof data[k] === 'string')) throw Error();
      next[key === 'common' ? '' : key] = data;
    }
    if (!next['']) throw Error();
    if (confirm('用导入的文案替换当前账号组的草稿？')) {
      draft = next;
      store();
      populate();
      render();
    }
  } catch {
    alert('请按 example.json 格式导入小于 500KB 的 JSON');
  }
  e.target.value = '';
};
$('slot').onchange = () => {
  load();
  $('saved').textContent = '已切换账号组';
};
$('all').onclick = () => {
  selected = new Set(selected.size === sites.length ? [] : sites.map((s) => s.id));
  store();
  render();
};
$('clear').onclick = () => {
  if (confirm('清空这组草稿与视频选择？')) {
    localStorage.removeItem('draft' + slot());
    load();
  }
};
const dialog = document.querySelector('dialog');
$('send').onclick = () => {
  if (!call) return tell('请使用启动脚本打开工作台');
  if (!window.selectedVideo || !selected.size) return tell('请先选择一个视频和至少一个目标平台');
  $('check').textContent =
    slot() +
    ' 组 · ' +
    window.selectedVideo.name +
    ' → ' +
    sites
      .filter((s) => selected.has(s.id))
      .map((s) => s.name)
      .join('、');
  dialog.showModal();
};
$('cancel').onclick = () => dialog.close();
window.report = (id, text) => {
  results[id] = text;
  $('state-' + id).textContent = text;
};
$('go').onclick = async () => {
  if (busy) return;
  dialog.close();
  const posts = Object.fromEntries([...selected].map((id) => [id, post(id)]));
  busy = true;
  results = {};
  tell('请保持工作台打开，平台可能需要登录');
  const lock = (flag) => {
    for (const k of ['slot', 'all', 'send', 'change', 'clear', 'import']) $(k).disabled = flag;
  };
  lock(true);
  render();
  try {
    await call('send', { slot: slot(), posts });
    tell('本批处理结束，请逐站检查。只勾选未成功的平台重试。');
    records.unshift({
      time: new Date().toLocaleString(),
      slot: slot(),
      file: window.selectedVideo.name,
      results: { ...results },
    });
    records = records.slice(0, 100);
    localStorage.records = JSON.stringify(records);
    historyView();
  } catch {
    tell('上传中断，请确认文件未修改、浏览器已打开');
  } finally {
    busy = false;
    lock(false);
    render();
  }
};
function historyView() {
  $('log').textContent = records.length ? '' : '还没有上传记录';
  for (const r of records) {
    const line = el('div', r.time + ' · ' + r.slot + ' · ' + r.file);
    for (const [id, v] of Object.entries(r.results)) line.append(el('p', id + ' · ' + v));
    $('log').append(line);
  }
}
$('export').onclick = () => {
  const csv = [
    ['时间', '组', '文件', '平台', '状态'],
    ...records.flatMap((r) =>
      Object.entries(r.results).map(([id, s]) => [r.time, r.slot, r.file, id, s]),
    ),
  ];
  const body = csv
    .map((row) =>
      row
        .map(
          (t) =>
            '"' +
            String(t)
              .replace(/^[\s=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n');
  const a = el('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + body], { type: 'text/csv' }));
  a.download = 'wutu.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
};
document.querySelectorAll('nav button').forEach(
  (btn) =>
    (btn.onclick = () => {
      document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b === btn));
      document.querySelectorAll('section').forEach((s) => (s.hidden = s.id !== btn.dataset.view));
      historyView();
      proof();
    }),
);
async function init() {
  $('warn').hidden = !!call;
  sites = call
    ? await call('init')
    : ['小红书', '抖音', '哔哩哔哩', '微信视频号', 'YouTube', 'X', 'Instagram'].map((name, i) => ({
        name,
        id: ['red', 'dou', 'bili', 'wx', 'yt', 'x', 'ig'][i],
        url: 'https://example.org',
        hasTitle: i < 5,
      }));
  for (const s of sites) $('edition').add(new Option(s.name, s.id));
  load();
}
init();
function view(name) {
  document.querySelector('button[data-view="' + name + '"]').click();
  window.scrollTo(0, 0);
}
$('proofLink').onclick = () => view('proof');
$('back').onclick = () => view('compose');
$('backup').onclick = () => {
  const data = Object.fromEntries(Object.entries(draft).map(([id, d]) => [id || 'common', d]));
  const a = el('a');
  a.download = 'Wutu-' + slot() + '-' + Date.now() + '.json';
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function proof() {
  const cards = $('cards');
  cards.replaceChildren();
  $('summary').textContent = selected.size
    ? '已选 ' + selected.size + ' 个平台　·　以下为将要填写的文字，实际排版以平台为准。'
    : '请先回到创作页选择平台。';
  sites.forEach(({ id, name, hasTitle }, i) => {
    if (!selected.has(id)) return;
    const card = el('article'),
      head = el('div', '', 'row'),
      actions = el('div', '', 'row');
    const { title, body } = post(id);
    const text = [hasTitle && title, body].filter(Boolean).join('\n\n');
    head.append(
      el('span', marks[i], 'badge ' + id),
      el('b', name),
      el('span', draft[id] ? '独立文案' : '通用文案', 'kind'),
    );
    card.append(head);
    if (hasTitle && title) card.append(el('h2', title));
    card.append(el('p', body || '尚未填写正文', 'sample'));
    const copy = el('button', '复制全文'),
      edit = el('button', '改这篇 →', 'revise');
    copy.disabled = !text;
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = '已复制';
      } catch {
        prompt('请复制文案', text);
      }
    };
    edit.onclick = () => {
      view('compose');
      $('edition').value = id;
      populate();
      $('body').focus();
    };
    actions.append(el('span', Array.from(text).length + ' 字符'), copy, edit);
    card.append(actions);
    cards.append(card);
  });
}
