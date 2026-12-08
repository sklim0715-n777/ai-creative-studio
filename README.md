# AI 创作工作台 · Doubao Edition

输入标题和一个 idea，自动拆成 **10 类可执行创作方案**（剧情 / 脚本 / 分镜 / 图片提示词 / 动画 / 配音 / 特效 / 光感 / 动态文字 / 剪辑），
分类可编辑，可存进创作档案做进度管理，**图片直接由豆包（火山方舟 Seedream）生成**，数据和代码都放在 GitHub 上。

这套东西来自一份 WorkBuddy 平台的档案（`README.md` + `AI创作工作台档案.zip`），本仓库是它的迁移重构版。

**在线使用**：https://sklim0715-n777.github.io/ai-creative-studio/ （GitHub Pages，推 main 自动部署）

---

## 一、这个仓库做了什么

| 原版 | 本版 | 说明 |
| --- | --- | --- |
| 两个独立单文件 HTML，靠 URL 传参打通 | 一个 `index.html`，三个标签页 | URL 传 base64 的方案换成了同一份数据源，不再有跨页丢参数的坑 |
| `createWorkBuddyCloud()` + `cloud.llm.chat.completions.create()` | `POST {base}/chat/completions`（OpenAI 兼容） | 只换传输层，`SYSTEM_PROMPT` 与 `response_format: json_object` 原样保留，换任何兼容模型都能跑 |
| `window.__SMART_PAGE__.database`（5 个调用） | `data/works.json` + GitHub Contents API | 17 字段结构不变，仓库即数据库，多设备可同步 |
| 「去豆包生图」= 复制提示词 + `window.open` 手动粘贴 | **真实出图**：豆包直出，或 Seedream 直连，或 Actions 队列，或导入回填 | 四条通道，见第三节 |
| 无 API Key 就用不了 | 无 Key 走「复制提示词 → 豆包对话 → 粘回 JSON」 | 兜底通道，功能不中断 |

`SYSTEM_PROMPT`（10 类拆分规则）、60 条灵感库、17 字段模型都是原样迁移的核心资产。

## 二、目录结构

```
index.html                  单文件应用（拆解 / 创作档案 / 设置）
data/works.json             作品数据，GitHub 充当数据库
scripts/gen-image.mjs       Actions 里的出图脚本（Node 20）
assets/gen/                 出图产物（由 Actions 提交）
.github/workflows/pages.yml 推 main 自动部署 Pages
.github/workflows/gen-image.yml  批量出图（issue 触发 / 手动触发）
.github/ISSUE_TEMPLATE/gen-image.yml  出图请求表单（自动打 gen-image 标签）
```

## 三、出图的四条通道

0. **豆包直出（默认，不需要任何 Key）**：把作品的「图片提示词」发给豆包（本页右侧就是对话入口），豆包直接出图并提交到 `assets/gen/`，
   同时把图片挂进作品的 `images[]`。这条通道不依赖浏览器、不依赖 Secret，也不受 CORS 限制——因为出图和入库都不在你的浏览器里发生。
1. **直连 Seedream**：设置里填火山方舟 API Key，点「出图」直接返回图片并挂到作品上，状态自动从「构思中」推到「制作中」。
   模型默认 `doubao-seedream-3-0-t2i-250415`，画幅按作品的 9:16 / 16:9 / 1:1 自动换算成 `720x1280` / `1280x720` / `1024x1024`。
2. **对话回填（无 Key）**：自动复制提示词并打开豆包生图页，生成后点「导入图片」，粘贴图片 URL 或选本地文件，压缩到 1280px 后存进档案。
3. **Actions 批量（适合排队跑量）**：在仓库 New issue 里选「豆包出图请求」表单填提示词和画幅，或手动建一个带 `gen-image` 标签的 issue，
   标题写 `[9:16] 你的提示词`，正文 `work: <作品id>` 指定归档目标。
   Action 调 Seedream 出图、提交到 `assets/gen/`、把可访问地址评论回 issue 并自动关闭。需要仓库 Secret `ARK_API_KEY`；
   没配 Secret 时工作流不会假装成功，会明确回报「改用豆包直出通道」。

## 四、快速开始

**本地打开**：双击 `index.html` 就能用，数据存浏览器 localStorage，不需要任何配置。

**上线 Pages**：已启用，Settings → Pages 的 Source 为 *GitHub Actions*，推 main 或手动跑 `Deploy Pages` 即可发布。
站点地址：`https://sklim0715-n777.github.io/ai-creative-studio/`。

**配置（页面内「设置」标签）**

- AI：Base URL 填 `https://ark.cn-beijing.volces.com/api/v3`，Key 填方舟的 API Key，模型填推理接入点或 `doubao-seed-1-6-250615`。
- 数据仓库：Owner / Repo / 分支 / 数据文件路径，以及一个 **fine-grained PAT**（只需 `Contents: Read and write`）。
- 令牌只写入本机 localStorage，不经过任何第三方服务器。

## 五、数据模型（17 字段）

`作品名称` `创作需求` `视频风格` `画面比例` `视频时长` `制作状态` `剧情大纲` `脚本台词` `分镜脚本`
`图片提示词` `动画设计` `配音文案` `特效设计` `光感氛围` `动态文字` `剪辑方案` `创建时间`

外加一个 `images[]`（url / prompt / at / source），用来存放出图结果。原版的 select 选项 ID 映射（`findOptId()`）不再需要——本地直接用选项文本，少一层易错的 ID 对照。

## 六、边界

- 浏览器直连 Ark 需要服务端放开 CORS；被拦截时页面会提示并自动转到「复制提示词 + 导入回填」，不会静默失败。
- 上传图片以 dataURL 存进 JSON，单条建议不超过 1–2MB，否则 `works.json` 会变大、GitHub API 提交变慢。
- 本页负责**结构化拆解与素材沉淀**，不渲染成片；剪映/Pr 侧仍需按分镜与剪辑方案落地。
- 匿名/无 Key 模式下拆解依赖你手动把 JSON 贴回来，这是平台限制，不是 bug。