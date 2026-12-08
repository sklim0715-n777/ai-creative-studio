// 豆包（火山方舟 Seedream）批量出图脚本
// 由 .github/workflows/gen-image.yml 调用：读 issue / 手动输入 → 出图 → 写入 assets/gen → 可选回填 data/works.json
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const ARK_BASE = (process.env.ARK_BASE || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/+$/, '');
const API_KEY = process.env.ARK_API_KEY;
const MODEL = process.env.ARK_IMAGE_MODEL || 'doubao-seedream-3-0-t2i-250415';

const OUT_DIR = 'assets/gen';
const RESULT_FILE = path.join(OUT_DIR, 'last-result.json');

function sizeOf(ratio) {
  const r = String(ratio || '').replace(/\s/g, '');
  if (r.startsWith('9:16')) return '720x1280';
  if (r.startsWith('16:9')) return '1280x720';
  return '1024x1024';
}

function targetSizeFromPrompt(p) {
  if (/9:16|竖屏|vertical/i.test(p)) return '720x1280';
  if (/16:9|横屏|landscape/i.test(p)) return '1280x720';
  return '1024x1024';
}

// 解析输入：手动触发优先；否则从 issue 标题/正文里取
function parseInput() {
  const manual = process.env.INPUT_PROMPT && process.env.INPUT_PROMPT.trim();
  if (manual) {
    return {
      prompt: manual.trim(),
      ratio: process.env.INPUT_RATIO || '',
      workId: (process.env.INPUT_WORKID || '').trim(),
    };
  }
  const title = (process.env.ISSUE_TITLE || '').trim();
  const body = (process.env.ISSUE_BODY || '').trim();

  let ratio = '';
  let prompt = title
    .replace(/^\[?生图\]?\s*/i, '')
    .replace(/^\[(\d+:\d+)\]\s*/, (_, r) => {
      ratio = r;
      return '';
    })
    .trim();

  let workId = '';
  const bodyLines = body.split(/\r?\n/);
  const promptLines = [];
  // Issue 表单会把正文渲染成 "### 小标题 + 值" 的形式，这里按字段顺序逐个取值
  let field = '';
  for (const raw of bodyLines) {
    const line = raw.trim();
    const h = line.match(/^###\s*(.+)$/);
    if (h) { field = h[1].trim(); continue; }
    if (!line || line === '_No response_') continue;

    const m = line.match(/^(?:work|作品|work_id|归档作品)\s*[:：]\s*(\S+)/i);
    if (m) { workId = m[1]; continue; }
    if (/^(?:ratio|画幅)\s*[:：]/i.test(line)) {
      const r = line.match(/(\d+:\d+)/);
      if (r) ratio = r[1];
      continue;
    }

    if (/画幅|ratio/i.test(field)) {
      const r = line.match(/(\d+:\d+)/);
      if (r) ratio = r[1];
      continue;
    }
    if (/归档|作品|work/i.test(field)) {
      workId = line.replace(/^[`*"']+|[`*"']+$/g, '').trim();
      continue;
    }
    promptLines.push(line);
  }
  const bodyPrompt = promptLines.join('\n').trim();
  if (bodyPrompt.length > prompt.length) prompt = bodyPrompt;

  return { prompt, ratio, workId };
}

async function main() {
  const { prompt, ratio, workId } = parseInput();
  await mkdir(OUT_DIR, { recursive: true });

  const fail = async (error) => {
    await writeFile(RESULT_FILE, JSON.stringify({ error, file: null }, null, 2), 'utf8');
    console.error('生成失败：' + error);
    process.exit(0); // 不阻断工作流，交给 issue 评论反馈
  };

  if (!prompt || prompt.length < 4) return fail('提示词太短，无法生成');

  const size = ratio ? sizeOf(ratio) : targetSizeFromPrompt(prompt);
  const provider = API_KEY ? 'ark' : 'pollinations';
  let buf = null;

  if (API_KEY) {
    const payload = { model: MODEL, prompt, size, response_format: 'url', watermark: false };
    const res = await fetch(`${ARK_BASE}/images/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const t = await res.text();
      return fail(`HTTP ${res.status} ${t.slice(0, 300)}`);
    }
    const json = await res.json();
    const item = (json.data && json.data[0]) || {};
    if (item.url) {
      const img = await fetch(item.url);
      if (!img.ok) return fail(`下载图片失败 HTTP ${img.status}`);
      buf = Buffer.from(await img.arrayBuffer());
    } else if (item.b64_json) {
      buf = Buffer.from(item.b64_json, 'base64');
    } else {
      return fail('接口没有返回图片');
    }
  } else {
    return fail('未配置 ARK_API_KEY：请改用「豆包直出」通道——把提示词发给豆包，出图后自动提交到 assets/gen 并挂到作品上');
  }

  const stamp = Date.now();
  const slug = prompt.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30).replace(/^-+|-+$/g, '') || 'img';
  const file = `${OUT_DIR}/${slug}-${stamp}.png`;
  await writeFile(file, buf);

  // 仓库 → Pages 的可访问地址
  const repo = process.env.GITHUB_REPOSITORY || '';
  const [owner, name] = repo.split('/');
  const pagesBase = owner && name ? `https://${owner.toLowerCase()}.github.io/${name}/` : '';
  const publicUrl = pagesBase ? pagesBase + file : file;

  // 可选：回填到 data/works.json
  if (workId) {
    try {
      const raw = await readFile('data/works.json', 'utf8');
      const list = JSON.parse(raw || '[]');
      const w = list.find((x) => x.id === workId);
      if (w) {
        w.images = w.images || [];
        w.images.push({ url: publicUrl, prompt: prompt.slice(0, 300), at: new Date().toISOString().slice(0, 10), source: provider === 'ark' ? 'seedream-actions' : 'pollinations-actions' });
        await writeFile('data/works.json', JSON.stringify(list, null, 2), 'utf8');
      }
    } catch (e) {
      console.warn('回填 works.json 失败：' + e.message);
    }
  }

  await writeFile(RESULT_FILE, JSON.stringify({ url: publicUrl, file, provider, prompt: prompt.slice(0, 160) }, null, 2), 'utf8');
  console.log(`已生成（${provider}）：` + publicUrl);
}

main().catch(async (e) => {
  console.error(e);
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(RESULT_FILE, JSON.stringify({ error: String(e.message || e), file: null }, null, 2), 'utf8');
  process.exit(0);
});