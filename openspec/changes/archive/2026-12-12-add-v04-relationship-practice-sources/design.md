# Design

## 关系画像：手动笔记，不是第三方档案

- 数据模型（移动端 `LocalData.relationships`，上限 12 位联系人）：`id`、称呼 `name`（≤24 字）、关系类型 `relationType`（≤24 字，预设芯片：伴侣/家人/朋友/同事/领导/客户/其他，也可自填）、沟通偏好 `preferences`（≤240 字）、雷区/在意点 `sensitivities`（≤240 字）、近期状态 `recentState`（≤240 字）、`updatedAt`。全部由用户手动填写，系统不从聊天记录推断、不打分、不生成人格标签——延续 MVP `relationship-insight` 规格的“不建立第三方永久人格档案”原则：画像是用户自己的沟通备忘，用户随时可改可删，只存本机。
- 注入路径：教练页选择当前联系人（默认不使用画像，用户显式选择才注入）；练习页使用当前激活画像。请求体新增顶层 `relationship` 字段；前端 `payloadRelationship` 在背景授权关闭时返回 null，后端在 `background` scope 关闭时再次强制过滤（即使客户端发送了画像也不进模型请求，双重保险与 v0.3 的 samples/background 处理一致）。注入内容经 `redact` 脱敏，且不发送称呼原文以外的标识——只发送关系类型、偏好、雷区、近期状态四项要点。
- 提示词：COACH 增加关系画像使用规则——结合偏好与雷区组织建议、尊重近期状态、不把画像当作对方心理推断、不在候选回复中复述雷区原文。练习反馈提示词同理。
- 导出/删除：导出 JSON 新增 `relationships`；分项删除新增“删除全部关系画像”；单条画像可在设置页删除。删除后教练页选择自动失效（sanitize 时清理悬空的 activeRelationshipId）。

## 练习 AI 反馈：结构化契约 + 诚实回退

- 后端 `POST /api/practice-feedback`：请求含 selection、consent（purpose 复用 `coaching`）、作答（≤600 字）、goal、sceneId、语气偏好、可选关系画像。走 `Engine.selection` 与同意管线：对话 scope 关闭直接 403 且零模型调用；供应商未配置返回 503 `provider_not_configured`。
- 输出契约 `PracticeFeedbackResult`：`strengths`（亮点 ≤4 条）、`issues`（问题 ≤4 条）、`improved`（改进版说法 ≤300 字）、`nextPractice`（下一练建议 ≤180 字）、`safety`。严格 JSON 校验，攻击性表达拦截复用教练的正则防线；输出全部 `redact`。
- 前端回退：未连接后端、模型未配置、或 AI 请求失败时，自动使用本地 `practiceFeedback` 规则反馈，UI 明确标注“本地规则反馈”与回退原因；AI 成功时标注“真实 AI 反馈 · 模型名”。练习记录在提交时只记一次，回退不重复计数。
- 同意流程：练习页复用 `AiConsent` 弹窗（对话/风格/背景三开关 + 资料预览），与教练页一致，不另造同意路径。

## 数据源补强

- 可选 API key：`S2_API_KEY`（Semantic Scholar 请求头 `x-api-key`）、`OPENALEX_API_KEY`（已有配置字段，本轮补 `.env.example` 与文档并补测试）、`GITEE_ACCESS_TOKEN`（已有，补测试）。全部 `SecretStr`，只进请求头/参数，不进日志与响应；未配置时请求与 v0.3 完全一致。
- RSSHub 多实例回退：配置 `RSSHUB_FALLBACK_BASE_URLS`（逗号分隔，默认含两个公共实例）。`_fetch_rsshub` 对每条路由依次尝试主实例与备用实例，首个成功即用；平台状态新增 `rsshubInstance` 记录实际命中的实例；全部实例失败才计入错误（全部路由失败才 degraded/error）。这直接解决贴吧/机器之心在单实例 503 时无路可走的问题。
- 上次成功透出：平台状态新增 `lastSuccessAt` 与 `lastSuccessItemCount`，只在抓取成功时更新，失败保留旧值；缓存文件同步持久化。`/api/sources` 透出，数据源页显示“上次成功抓取：时间 · N 条”，与当前状态分开，用户能分清“抓取失败但有旧数据”与“从没抓到过”。

## 登录可选：免登录优先，登录只解锁搜索深度

用户明确要求“不要登录不行嘛”——登录必须是可选项，不登录也要能拿到知乎/微博内容。实测（2026-12-12）RSSHub 公共实例 `rsshub.rssforever.com/zhihu/hot` 免登录返回知乎热榜 30 条、`/zhihu/daily` 知乎日报通；小红书 keyword 路由在公共实例不可用。

- **知乎 A 层免登录源**：注册表 `zhihu` 改为 A 层 RSSHub 路由 `zhihu/hot` + `zhihu/daily`（走多实例回退），经现有管线过滤打标（热榜含新闻类条目，敏感过滤必须生效并有测试）。新增 B 层条目 `zhihu-search`（知乎搜索，登录增强），cn-scraper 适配器继续提供 zhihu_search，登录只解锁关键词搜索深度。
- **微博搜索免登录回退**：cn-scraper 适配器在 `weibo_search` 因未登录失败时，不再把未登录当硬错误：用同轮 `weibo_hot_list` 结果做本地关键词过滤（查询词与沟通/面试/职场等关键词命中优先，其余按热度），结果标注 `method=hotlist_keyword_fallback`，toolErrors 不再包含微博搜索的登录错误（改为说明性 note）。热搜本身已是免登录真通（51 条实测）。
- **小红书如实保持 B 层**：公共免登录搜索路线不存在，不伪造。UI 与文档文案改为“登录可选：不登录时小红书内容经手动导入 URL 补充”，数据源页小红书条目内直接提供手动导入入口（粘贴公开笔记 URL 抓正文）。
- **全局文案**：数据源页顶部与 `docs/data-sources.md` 明确写清“不登录也能用：微博热搜、豆瓣、知乎热榜/日报免登录；登录只解锁知乎/小红书/微博的关键词搜索深度”。

## 兼容与边界

- `CoachingRequest.relationship` 为可选字段，旧客户端不传时行为与 v0.3 一致；`LocalData` 仍为 version 1，新增字段在 sanitize 时给安全默认值，旧本机数据无损升级。
- 后端不保存关系画像与练习作答正文（与现有无正文日志一致）；画像与作答只在单次请求内进入模型调用。
- 本轮测试使用非 9222/18080 端口，不触碰本机正在运行的扫码登录会话。
