# 更新日志

## 0.4.0
- 关系画像落地：用户手动为联系人填写关系类型、沟通偏好、雷区/在意点、近期状态（本机存储，最多 12 位）；教练页可选择当前联系人、练习页可选择练习对象，AI 仅在背景授权开启时注入画像要点（前端过滤 + 后端强制过滤），来源中标注参考情况；导出包含画像，隐私页可整组删除，设置页可单条编辑/删除。画像是用户自己的沟通备忘，不推断对方心理、不打分。
- 练习 AI 结构化反馈：后端新增 `POST /api/practice-feedback`（走现有供应商与同意管线），返回亮点、问题、改进版说法与下一练建议；未连接/未配置/请求失败时回退本地规则反馈并在 UI 明示“本地规则反馈”。
- 登录可选：知乎热榜/日报经 RSSHub 免登录进 A 层（2026-12-12 实测 28 条入库，敏感过滤生效），知乎关键词搜索单列 B 层登录增强；微博搜索未登录时自动回退热搜关键词过滤并标注 `method=hotlist_keyword_fallback`；小红书文案改为登录可选、条目内直接提供手动导入 URL 入口；数据源页与文档写清免登录范围。
- 数据源补强：`S2_API_KEY`（Semantic Scholar 请求头）、`OPENALEX_API_KEY`、`GITEE_ACCESS_TOKEN` 可选 key（配置后带 key，未配置行为不变）；RSSHub 多实例回退（`RSSHUB_FALLBACK_BASE_URLS`，主实例失败自动试备用并记录命中实例）；每个平台显示上次成功抓取时间与条数，失败保留旧值。
- 测试：后端 57 项、移动端 24 项全绿，typecheck 通过；OpenSpec 严格校验通过。
- 已知未完成：真实模型服务 live 联调、Android 真机完整验证（需用户密钥/设备）；小红书/知乎搜索登录解锁需用户本人扫码（可选）。

## 0.3.0
- 全平台数据源层：58 个平台覆盖矩阵（中文/全球社交与视频、岗位、代码/工具/模型、论文、课程、资讯 RSS），A 层内置直连抓取（GitHub/arXiv/HN/V2EX/B站/RSSHub/官方 RSS/岗位信号/yt-dlp/trafilatura/WeWe-RSS 消费）、B 层用户授权适配器（cn-scraper-mcp MCP 客户端、Douyin_TikTok_Download_API HTTP 客户端、MediaCrawler/Boss 文件接入、twscrape 客户端，默认关、逐个确认风险）、C 层手动 URL/文本兜底；统一管线（去重→安全过滤→脱敏→打标→本地缓存→分频道洞察），2026-12-12 实测 29 个 A 层平台真通（337 条素材）。
- 场景库：单一场景定义文件（12 场景，含汇报/面试/谈判/道歉/催进度/拒绝加班/跨部门协作），离线模板、AI 提示词与练习共用。
- 练习进步可视化：按技能独立率、最近 7 天趋势、薄弱技能与下一练推荐。
- 细粒度同意（ai-v2）：对话原文/风格摘要/背景分开授权，后端强制过滤，撤回立即生效。
- 数据导出（带版本与时间）与分项删除（样本/练习/风格摘要/全部），来源失效的风格摘要自动清除。
- 后端补强：/health 返回供应商配置状态（无密钥）、请求 ID 与无正文日志、Ollama 本地模型供应商。
- 测试：后端 44 项、移动端 21 项全绿；OpenSpec 严格校验通过。
- 已知未完成：真实模型服务 live 联调、Android 真机完整验证、B 层适配器真机冒烟（需用户本机部署登录）。

## 0.2.0（开发中）
- Android 应用（Expo + React Native）：ChatCoach 对话教练、PracticeScreen
  练习、StyleAnalysis 风格分析、ProfileScreen 档案、AiConsent/PrivacyScreen
  同意与隐私、AiConnection 连接配置。
- FastAPI 后端（services/api）：提示词组装、模型路由（DeepSeek / 百炼）、
  `APP_ACCESS_TOKEN` 令牌保护。
- 文档：README 快速开始与隐私边界、公网展示页、PRIVACY.md 隐私与同意清单、
  示例对话（虚构标注）、故障排查、.env 配置说明、CONTRIBUTING。
- 已知未完成：真实模型服务 live 联调、Android 真机完整验证。

## 0.1.0
- 项目骨架与规格文档（openspec/）。
