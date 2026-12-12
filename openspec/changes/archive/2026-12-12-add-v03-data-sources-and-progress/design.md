# Design

## Context

v0.2.0 已有：FastAPI 后端（DeepSeek/百炼路由、`APP_ACCESS_TOKEN`、背景披露三档、脱敏、严格 JSON 校验、22 项后端测试）、Expo/RN 移动端（离线固定模板、4 个练习目标、同意全有/全无、无导出/分项删除、无外部数据源）。用户批准 v0.3 并要求数据源接入全网数据、各种平台。本设计在不退化既有安全校验的前提下补齐数据源层与成长闭环。

## Goals / Non-Goals

**Goals:**
- 让场景素材与每日灵感来自可核查的公开平台数据，而不是写死的模板；每条素材可溯源。
- 让用户看得见练习进步、能按数据类型控制授权、能导出和删净自己的数据。
- 数据源或本地模型不可用时，主流程（离线模板、已有供应商）完整可用。

**Non-Goals:**
- 不抓取登录墙平台，不模拟登录，不绕过平台条款；无官方公开接口的平台跳过。
- 不整段复制受版权保护文本，只存标题、链接、短摘要与元数据。
- 不把任何用户个人资料发送给数据源；数据源请求只含公开检索词。
- 不做多用户公网服务、付费数据源与真实密钥配置。

## Decisions

### 1. 三层数据源架构（参考 GitHub 现有抓取工具调研，2026-12-12）

调研结论（星数/维护状态为调研时值，详见 docs/data-sources.md）：通用层首选 DIYgod/RSSHub（★47652，千级路由）；微信公众号经 cooderl/wewe-rss（★9610，私有化部署）转 RSS 后消费；视频元数据可用 yt-dlp（★214861）；网页正文抽取参考 trafilatura（★7330）；中文社媒 MediaCrawler 原仓库（★72034）已永久停止维护且代码已删除，只能用 fork（lewis-007/MediaCrawler ★518 等）；抖音可用 Evil0ctal/Douyin_TikTok_Download_API（★21878，自托管）；多平台 MCP 有 goesByhc/cn-scraper-mcp（★92）；小红书 xiaofuqing13/redbooks（★50）；微博 lucasjinreal/weibo_terminator（★2310）；知乎 yuchenzhu-research/zhihu-scraper（★43）；Boss 岗位 eatmoreduck/boss-zhipin-scraper（★1876，仅岗位信号）；X 的 snscrape/Twint/Nitter 已死、twikit 停滞，只能官方 API（付费）或用户自备账号 twscrape（有封号报告）。Scrapling 等工具只用正常抓取能力，不做反机器人绕过。

据此分三层：

- **A 层 内置直连抓取**（默认开、无需账号）：RSSHub 路由（`RSSHUB_BASE_URL` 可配自建实例，默认公共实例）、直连 RSS、GitHub API、arXiv、HN Algolia、V2EX、B站公开接口、岗位信号（HN hiring/RemoteOK/Arbeitnow）、yt-dlp 频道 RSS/元数据（可选依赖：频道 RSS 直连，yt-dlp 存在时增强，缺失降级）、公开网页正文抽取（`POST /api/fetch-url`，trafilatura 风格的标准库抽取，只抓公开页）、WeWe-RSS 兼容订阅（用户填自建 RSS 地址后按 RSS 消费）。
- **B 层 用户授权适配器**（默认关、插件式）：小红书/抖音/微博/知乎/X/Boss 等需登录态平台，知己不内置绕过登录/验证码/反爬代码；用户在本机自行部署上述开源工具并填本地适配器地址，知己按统一契约调用其公开内容接口：`GET /health`、`GET /search?q=&limit=` 返回 `{items:[{title,url,summary,publishedAt,tags}]}`。每适配器有风险说明（平台条款、账号风险、仅抓公开内容、限速），启用需逐个确认同意（`acknowledged:true`）；凭据只存本机（后端内存/用户安全存储），绝不进仓库与导出。Boss 适配器只做岗位信号聚合，禁止自动投递。X 适配器明示封号风险。
- **C 层 手动兜底**：粘贴 URL 抓公开正文（A 层抽取接口）、粘贴文本/TXT 导入（已有），抓取结果可转为场景素材。

后端 `sources.py` 维护 A 层注册表：每源包含 `id/name/platform/access/license/enabled/status/lastFetchedAt/itemCount/error`；`adapters.py` 维护 B 层注册表。缓存为进程内 TTL 缓存（默认 3600 秒）；`POST /api/sources/refresh` 强制刷新（需令牌鉴权）；单源失败只更新状态为 `degraded/error` 并保留旧缓存；用户可逐源停用并 `POST /api/sources/clear` 删除已抓数据。条目统一结构：`{sourceId, kind(material|inspiration|job), title, url, summary(≤200字), publishedAt, fetchedAt, tags[]}`。

### 2. 洞察合并（/api/insights）

合并缓存条目产出三类结果，全部带来源：`dailyInspiration`（按日期确定性选取一条，避免每次刷新跳动）、`sceneMaterials`（按标签映射到场景库场景）、`jobSignals`（岗位标题/标签中的沟通相关技能词计数，如 communication、presentation、negotiation、面试、汇报等）。无缓存时返回空集合与 `note` 说明本地场景仍完整可用，不伪造素材。

### 3. 单一场景定义

`scenes.json` 为唯一场景定义：每场景含 `id/label/category/goal/situation/guidance/caution/templates{natural,gentle,direct×short,full}/practice{title,scene,example,prompt,tip}`。移动端 `src/scenes.json` 与后端 `scenes.json` 内容一致，由后端测试做一致性校验（仓库布局存在时比对两文件）。离线教练按场景模板作答；AI 提示词注入场景 `guidance/caution`；旧的 5 类 `scene` 字段保留兼容，新增 `sceneId` 优先。外部素材经标签映射补充场景展示，标注来源平台与链接。

### 4. 细粒度同意

同意版本升至 `ai-v2`，新增 `scopes: {conversation, style, background}`。后端规则：`conversation=false` 时教练请求直接拒绝（无原文无法教练）；`style=false` 时样本与风格摘要不进入模型请求；`background=false` 时背景不进入任何阶段（覆盖披露档位）。旧 `ai-v1` 请求按全授权兼容。移动端在授权弹窗中提供三项开关，`payloadProfile` 按 scopes 过滤，撤回后后续请求立即按新 scopes 发送。

### 5. 练习进度

`coach.ts` 纯函数 `practiceProgress(practices, now)`：按 4 个技能输出独立/辅助次数、独立率；输出最近 7 天每日独立尝试数；薄弱技能 = 独立尝试最少且（有练习时）独立率最低者；下一练推荐指向薄弱技能的对应场景练习。练习记录保留上限由 20 提升到 200 以支撑 7 天趋势，仍只存技能/模式/时间，不存回答正文。

### 6. 导出与删除

`exportData(data, now)` 输出 `{version, exportedAt, profile, practices, feedback}` JSON（不含令牌与连接配置）。删除函数：`deleteSamples`（连带清除风格摘要）、`deletePractices`、`deleteStyle`、`deleteAll`；`sanitizeLocalData` 继续保证来源失效的风格摘要不复活。UI 在隐私页提供导出（复制到剪贴板）与分项删除（二次确认）。

### 7. 后端补强与 Ollama

`/health` 返回 `{status, version, providers:{deepseek,bailian,ollama}的 configured, sources:{enabled, cachedItems}}`，绝不含密钥。请求 ID：中间件生成 UUID，写入 `X-Request-Id` 响应头，日志只记录方法/路径/状态/耗时/请求 ID，不记录正文。Ollama：`OLLAMA_BASE_URL` 仅允许 loopback（http）或 https 地址，`OLLAMA_MODELS` 为空即未配置；调用走 OpenAI 兼容 `/chat/completions`，无密钥；未配置时 catalog 显示 `configured:false`，选中调用返回明确 `provider_not_configured`。

## Risks

- 公开接口限流或变更：采集器统一超时与降级，状态可见，测试用 mock 传输覆盖成功/失败/降级。
- Bilibili 公开接口可能拒绝无签名请求：状态记为不可达并说明，不重试轰炸、不绕过风控。
- 场景 JSON 双份一致性：由测试守卫，改场景须同步两文件。
