# 知己 · 个人 AI 沟通教练

**个人 AI 沟通教练：Android 应用配合受保护的本地模型后端，在明确同意与披露边界下，提供个性化表达建议；v0.3 新增全平台数据源层，场景素材、热点与岗位信号来自可核查的公开平台数据。**

> 公网展示页：https://xiyangsuna.github.io/zhiji-personal-agent/（静态介绍页；应用与后端仍为个人自托管）

## 是什么

「知己」是一个帮你把话说得更好的个人教练：它结合你的表达风格与具体场景，给出回复建议、练习反馈和风格分析。设计上把隐私放在前面——AI 连接需要你明确同意，哪些内容会发给模型、发给谁，在界面里说清楚；模型后端跑在你自己控制的环境里，并用访问令牌保护。

## 组成

```
apps/mobile/    Expo + React Native 移动应用（Android 为主，可跑 Web 预览）
services/api/   FastAPI 模型后端（提示词、模型路由、访问令牌保护）
openspec/       规格驱动开发文档
```

移动应用主要模块：

- **ChatCoach**：对话式沟通教练（12 个场景库场景：汇报/面试/谈判/道歉/催进度/拒绝加班/跨部门协作等），给出表达建议
- **PracticeScreen**：场景练习 + 进步可视化（按技能独立率、7 天趋势、薄弱技能推荐）
- **StyleAnalysis**：个人表达风格分析
- **ProfileScreen**：个人档案与偏好
- **SourcesScreen**：全网数据源覆盖矩阵（58 个平台）、适配器开关、手动 URL 抓取、洞察频道
- **AiConsent / PrivacyScreen**：按数据类型细粒度同意（对话/风格/背景）、数据导出与分项删除
- **AiConnection**：后端连接配置与状态

后端（`services/api`，Python ≥3.12，FastAPI + uvicorn）：负责提示词组装、模型调用与路由（DeepSeek / 百炼 / Ollama 本地模型），接口用 `APP_ACCESS_TOKEN` 保护；同时运行全平台数据源层（见下方数据源章节）。

## 数据源（全网聚合）

v0.3 起后端维护一份**全平台覆盖矩阵**（58 个平台：中文社交/视频、全球社交/视频、岗位、代码/工具/模型、论文、课程、资讯 RSS），每个平台都有抓取路线与实测状态，完整矩阵与实测结果见 [docs/data-sources.md](docs/data-sources.md)。三层架构：

- **A 层 内置直连抓取**（默认开）：GitHub/GitLab/Gitee/Hugging Face/MCP 注册表/OpenRouter、arXiv/Semantic Scholar/OpenAlex/Crossref、HN/V2EX/掘金/B站/Reddit、RSSHub 路由、官方 RSS（少数派/36氪/量子位/OpenAI/DeepMind 等）、岗位信号（RemoteOK/Arbeitnow/HN Who is hiring）、yt-dlp 频道元数据、trafilatura 网页正文抽取、WeWe-RSS 公众号订阅消费。2026-12-12 实测 29 个 A 层平台真通（单次抓取 337 条素材），失败源如实标注原因（限流/平台拦截/需自建实例）。
- **B 层 用户授权适配器**（默认关）：小红书/抖音/微博/知乎/X/Boss 等需登录态平台，由你在本机部署开源工具（cn-scraper-mcp、Douyin_TikTok_Download_API、MediaCrawler fork、twscrape、boss-zhipin-scraper），知己按真实协议调用其公开内容接口；启用需逐个确认风险（平台条款、账号风险），凭据只存本机。知己不内置绕过登录/验证码/反爬的代码。
- **C 层 手动兜底**：粘贴 URL 抓公开正文、粘贴文本/TXT 导入。

管线统一：抓取 → 去重 → 安全过滤（政治/敏感话题）→ 脱敏 → 打标（场景/技能/用途）→ 本地缓存 → `/api/insights` 分频道输出（热点话题/场景素材/表达素材/岗位与面试信号/沟通课程与文章/工具动态）。数据源请求绝不携带你的个人资料；每源可停用、可删除已抓数据。

## 快速开始

### 1. 启动后端

```bash
cd services/api
# 安装依赖（fastapi / uvicorn / httpx / pydantic-settings，见 pyproject.toml）
pip install -e .   # 或按你的环境管理方式安装 pyproject.toml 中的依赖
cp .env.example .env
```

编辑 `.env`，至少设置：

- `APP_ACCESS_TOKEN`：后端访问令牌，自己生成一串随机字符，App 连接时要填同一个
- `API_PORT`：后端监听端口
- 模型服务配置（按需选一个）：`DEEPSEEK_API_KEY` + `DEEPSEEK_MODELS`，或 `DASHSCOPE_API_KEY` + `BAILIAN_BASE_URL` + `BAILIAN_MODELS`

然后运行后端入口 `run.py`（具体参数见 `configure.py` / `config.py`）。

⚠️ `.env` 含密钥，不要提交到仓库；仓库里只有 `.env.example` 模板。

### 2. 启动移动应用

```bash
cd apps/mobile
npm install
npm run android     # 在 Android 设备/模拟器上运行
# 或 npm start      # Expo 开发服务
# 或 npm run web    # Web 预览（8081 端口）
```

首次使用时在 App 里完成 AI 同意确认，并填入后端地址与访问令牌。

打包与真机调试：

```bash
npm run build:apk     # 构建 Android APK
npm run debug:usb     # USB 真机调试
npm run install:usb   # USB 安装到真机
```

## 测试

```bash
# 移动应用
cd apps/mobile && npm test && npm run typecheck

# 后端
cd services/api && pytest
```

## 隐私与同意边界

- AI 功能启用前需要明确同意；隐私说明在 App 内可随时查看
- 模型调用经由你自己部署的后端转发，后端用访问令牌保护；密钥只存在后端 `.env`，不进 App、不进仓库
- 个人档案与风格数据以本地使用为前提设计；接入云端模型时，发送内容以你同意的范围为准
- 完整说明与启用云端模型前的自查清单：[PRIVACY.md](PRIVACY.md)

## 文档

- [PRIVACY.md](PRIVACY.md) — 隐私与同意边界、数据流向、启用前自查清单
- [docs/examples.md](docs/examples.md) — 示例对话（虚构标注）：教练建议长什么样
- [docs/env-guide.md](docs/env-guide.md) — `.env` 每个变量填什么、令牌怎么生成
- [docs/troubleshooting.md](docs/troubleshooting.md) — 连不上后端/模型无回复/真机问题排查
- [docs/data-sources.md](docs/data-sources.md) — 全平台覆盖矩阵、工具实测表、B 层适配器部署与对接契约
- [docs/interview.md](docs/interview.md) — 面试讲述要点（30 秒版 + 3 分钟版）
- [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md)

## 路线

v0.5.0 已完成：洞察质量修复（跨频道去重 + 场景素材相关性评分）、每日简报、周复盘（含 Markdown 导出）、示范朗读、CI workflow 准备。v0.4.0 已完成：关系画像、练习 AI 结构化反馈、登录可选数据源（知乎热榜/日报免登录、微博搜索回退热搜过滤）、数据源可选 API key 与 RSSHub 多实例回退、上次成功抓取透出。v0.3.0 已完成：全平台数据源层（A/B/C 三层）、场景库扩充（12 场景）、练习进步可视化、细粒度同意、数据导出与分项删除、Ollama 本地供应商。

- [ ] 真实模型 live 联调 + Android 真机完整验证（当前最大缺口）
- [ ] B 层适配器登录解锁冒烟（可选：扫码登录后解锁知乎/小红书/微博关键词搜索深度）
- [ ] 截图导入与端侧 OCR

## v0.5 新增功能

- **每日简报**：教练页顶部卡片，30 秒决定今天练什么。受益场景：求职者早上打开 App，先看到一条面试相关真实素材、岗位信号里 interview 居首、推荐练“面试表达”，点一下直接进练习；上班族通勤时扫一眼灵感与弱项素材，不用自己翻频道拼凑。无练习记录时按岗位信号推荐，理由写明依据；后端没连时按本地记录回退推荐，不空白。
- **周复盘**：练习页看本周练习次数、独立率比上周涨了多少、进步最快与仍薄弱的技能、连续练习天数，并可复制 Markdown 报告。受益场景：坚持练了一周的用户周五把复盘贴进周报或发给朋友，“拒绝类独立率从 20% 升到 60%”看得见；统计只描述尝试记录，不含作答正文。
- **示范朗读**：练习示范与 AI 改进版说法可点朗读（本机合成，不上传）。受益场景：练“拒绝加班”前先听一遍示范的语气与停顿，再自己开口跟读，比默读更接近真实说话；自己的作答只有主动点击才朗读。
- **洞察去重与场景相关性**：同一素材不再跨频道重复出现，场景素材按相关性评分过滤误命中（标注匹配分）。受益场景：翻六个频道每条都新鲜；练“给自己一点空间”时素材真的是沟通相关，不再混入物理题。

## v0.4 新增功能

- **关系画像**：在“我的分身”页为联系人记下关系类型、沟通偏好、雷区/在意点和近期状态。受益场景：职场新人给直属领导汇报前，教练会按“先结论后过程”改稿；给对象回消息时，会体谅“最近工作压力大”并避开在意点；给家人打电话前，先看一眼近期状态再开口。画像只存本机，背景授权关闭时绝不发送给模型，导出可带走、隐私页可整组删除。
- **练习 AI 反馈**：练习作答可获得 AI 的亮点、问题、改进版说法与下一练建议；没连 AI 时自动回退本地规则反馈并明示，不冒充 AI。
- **不登录也能用**：微博热搜、豆瓣、知乎热榜/日报免登录；登录只解锁知乎/小红书/微博的关键词搜索深度。小红书不登录时可在数据源页直接粘贴公开笔记链接导入。

## 现状与限制

- 当前版本 0.5.0，仍在开发中
- **真实模型服务的 live 联调与 Android 真机完整验证尚未完成**，部分流程可能需要在真机上再调
- 后端为个人自托管设计，不是多用户公网服务；不要把带令牌的后端直接暴露到公网
- 仓库公开的是代码与文档；个人档案、密钥与 .env 不进仓库，接入云端模型前请复查提示词与发送范围
