# Spec Delta

## Purpose

补强数据源的可用性与可观测性，并把登录降为可选项：不登录也能拿到知乎热榜/日报、微博热搜与豆瓣内容；登录只解锁知乎/小红书/微博的关键词搜索深度。可选 API key 降低限流概率，RSSHub 多实例回退避免单实例 503 直接降级，上次成功抓取信息让用户分清“失败”与“无数据”。

## ADDED Requirements

### Requirement: 学术与代码源可选 API key

系统 SHALL 支持可选环境变量 `GITEE_ACCESS_TOKEN`、`S2_API_KEY`、`OPENALEX_API_KEY`：配置后对应请求携带 key（请求头或参数），未配置时请求与未配置前完全一致；key MUST NOT 出现在日志、响应或导出中。

#### Scenario: 配置 S2_API_KEY 后抓取 Semantic Scholar
- **WHEN** 后端配置了 S2_API_KEY 并刷新 Semantic Scholar
- **THEN** 请求携带 x-api-key 头，响应与日志中不出现 key 原文

#### Scenario: 未配置任何 key
- **WHEN** 后端未配置上述 key 并刷新对应平台
- **THEN** 请求不携带 key 参数，行为与 v0.3 一致

### Requirement: RSSHub 多实例回退

系统 SHALL 为 RSSHub 平台维护实例列表（主实例 `RSSHUB_BASE_URL` + 备用 `RSSHUB_FALLBACK_BASE_URLS`）：主实例失败时自动尝试备用实例，全部失败才计为该路由失败；平台状态 SHALL 记录实际命中的实例。

#### Scenario: 主实例 503 备用实例成功
- **WHEN** 贴吧路由在主实例返回 503、备用实例返回有效 RSS
- **THEN** 抓取成功，平台状态记录命中的备用实例，状态为 ok

#### Scenario: 全部实例失败
- **WHEN** 某 RSSHub 平台所有路由在全部实例均失败
- **THEN** 平台降级或报错并保留旧缓存，错误信息包含实例尝试结果

### Requirement: 上次成功抓取时间与条数透出

系统 SHALL 为每个 A 层平台记录上次成功抓取时间与条数，仅在抓取成功时更新；`/api/sources` SHALL 透出该信息，数据源页 SHALL 显示“上次成功抓取”时间与条数。

#### Scenario: 抓取失败后查看状态
- **WHEN** 某平台本次抓取失败但此前成功过
- **THEN** 状态显示降级且仍展示上次成功的时间与条数

### Requirement: 知乎免登录 A 层源

系统 SHALL 将知乎热榜与知乎日报作为 A 层 RSSHub 源（路由 `zhihu/hot`、`zhihu/daily`，走多实例回退）免登录抓取，经统一管线过滤打标；知乎关键词搜索 SHALL 作为 B 层登录增强单独列出。

#### Scenario: 未登录刷新知乎
- **WHEN** 用户未做任何登录并刷新知乎平台
- **THEN** 热榜与日报条目经敏感过滤后入库，政治/敏感类条目被过滤

### Requirement: 微博搜索免登录回退

系统 SHALL 在 cn-scraper 适配器的 `weibo_search` 因未登录失败时，自动用同轮 `weibo_hot_list` 结果做本地关键词过滤（查询词与沟通类关键词命中优先，其余按热度），结果 SHALL 标注 `method=hotlist_keyword_fallback`，未登录 MUST NOT 作为硬错误返回。

#### Scenario: 未登录抓取微博
- **WHEN** 用户未登录微博并启用 cn-scraper 抓取
- **THEN** 返回热搜关键词过滤结果并标注回退方法，工具错误列表不含微博搜索登录硬错误

### Requirement: 登录可选文案与小红书手动导入入口

系统 SHALL 在数据源页与数据源文档中明确说明登录可选：不登录也能用微博热搜、豆瓣、知乎热榜/日报；登录只解锁知乎/小红书/微博的关键词搜索深度。小红书条目 SHALL 直接提供手动导入 URL 入口，并标注不登录时经手动导入补充。

#### Scenario: 未登录查看小红书条目
- **WHEN** 用户未登录并打开数据源页小红书条目
- **THEN** 条目显示“登录可选”说明与手动导入 URL 入口，不要求先登录才能继续使用
