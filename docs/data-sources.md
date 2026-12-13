# 数据源说明：全平台覆盖矩阵与实测结果

知己 v0.4.0 数据源层按三层架构接入全网平台：**A 层**内置直连抓取（默认开、无需账号）；**B 层**用户授权适配器（默认关，用户在本机部署开源工具后知己调用其公开内容接口）；**C 层**手动导入兜底（粘贴 URL 抓公开正文 / 粘贴文本 / TXT）。每个平台在注册表里都有一条记录，没有合法自动抓取路线的平台也保留条目并标注原因。

## 登录可选：不登录也能用

**不登录也能用：微博热搜、豆瓣、知乎热榜/日报免登录；登录只解锁知乎/小红书/微博的关键词搜索深度。**

- 知乎：热榜（`zhihu/hot`）与日报（`zhihu/daily`）经 RSSHub 免登录进 A 层，2026-12-12 实测主实例 `rsshub.rssforever.com` 抓取成功，过滤后 28 条入库；关键词搜索是 B 层登录增强，不登录不影响热榜/日报。
- 微博：热搜游客免登录真通（51 条实测）；搜索未登录时自动回退热搜关键词过滤（`method=hotlist_keyword_fallback`），不再报登录硬错误。
- 豆瓣：游客搜索真通（需打补丁，见下）。
- 小红书：没有公共免登录搜索路线，如实保持 B 层；不登录时在数据源页小红书条目内粘贴公开笔记 URL 即可手动导入，登录只解锁关键词搜索。
- RSSHub 多实例回退：主实例失败自动试备用实例（`RSSHUB_FALLBACK_BASE_URLS`），数据源页显示实际命中实例与上次成功抓取时间/条数。
- 可选 API key：`S2_API_KEY`、`OPENALEX_API_KEY`、`GITEE_ACCESS_TOKEN` 配置后降低限流概率，未配置行为不变。

## 合规红线

- 不绕过访问控制、不解验证码、不养假账号、不抓私密内容；只聚合公开元数据与短摘要并标注出处（来源 URL + 抓取时间）。
- 抓取管线统一：抓取 → 去重 → 安全过滤（政治/敏感话题）→ 脱敏 → 打标（场景/技能/用途）→ 本地缓存文件 → `/api/insights` 分频道输出。
- 数据源请求只含公开检索词，绝不发送用户档案、样本或聊天；每源可停用、可删除已抓数据；刷新有 5 秒限速与 TTL 缓存。
- Boss 数据只做岗位与面试技能信号聚合，绝不自动投递；X 适配器明示封号风险；适配器凭据只存本机，不进仓库与导出。

## 覆盖矩阵（平台 × 层级 × 工具 × 实测结果）

实测环境：2026-12-12 本机 VM（经代理出网）；A 层逐个真实只读抓取，mock 只用于单元测试。耗时为单源抓取毫秒数。

| 平台 | 类别 | 层级 | 接入工具 | 用途标签 | 实测结果 |
| --- | --- | --- | --- | --- | --- |
| 微博 | 中文社交/社区 | B | cn-scraper-mcp 0.5.0 | 热点话题/场景素材 | **热搜免登录真通**（2026-12-12 游客抓取 51 条，管线过滤后入库）；搜索未登录自动回退热搜关键词过滤（v0.4），登录可选解锁搜索深度 |
| 知乎热榜/日报 | 中文社交/社区 | A | RSSHub（免登录，多实例回退） | 热点话题/表达素材/沟通课程与文章 | **免登录真通**（v0.4 实测：主实例 rsshub.rssforever.com 抓取 zhihu/hot+zhihu/daily，敏感过滤后 28 条入库） |
| 知乎搜索（登录增强） | 中文社交/社区 | B | cn-scraper-mcp 0.5.0 | 热点话题/表达素材/沟通课程与文章 | 登录可选：搜索需 z_c0+d_c0；不登录时由 A 层热榜/日报覆盖，扫码登录只解锁关键词搜索深度 |
| 小红书 | 中文社交/社区 | B | cn-scraper-mcp 0.5.0 / MediaCrawler fork | 热点话题/表达素材/场景素材 | 登录可选：无公共免登录搜索路线，搜索需 Chrome+cookie；不登录时经数据源页条目内手动导入 URL 补充（数据中心 IP 可能被平台拦截，本机住宅网络更稳） |
| 豆瓣 | 中文社交/社区 | B | cn-scraper-mcp 0.5.0（需打补丁） | 表达素材/场景素材 | **游客真通**：上游 0.5.0 搜索解析与现行接口结构不兼容（subjects 为 dict 时切片崩溃），打补丁后真抓成功（沟通技巧/面试表达均有结果并入库，见 docs/patches/） |
| 百度贴吧 | 中文社交/社区 | A | RSSHub（多实例回退） | 热点话题/场景素材 | v0.3 单实例 503；v0.4 起主实例失败自动试备用实例，全部失败才降级并显示上次成功时间 |
| V2EX | 中文社交/社区 | A | 官方公开 API | 热点话题/场景素材 | ok · 10 条 · 411ms |
| 即刻 | 中文社交/社区 | C | 手动导入 | 热点话题/表达素材 | C层手动导入：无合法自动抓取路线（接口需个人登录 token），走粘贴 URL/文本导入 |
| 掘金 | 中文社交/社区 | A | 官方公开接口 | 沟通课程与文章/工具动态 | ok · 10 条 · 1209ms |
| CSDN | 中文社交/社区 | C | 手动导入 / RSSHub(指定博主) | 沟通课程与文章 | C层手动导入：全站内容无稳定公开接口；可在 RSSHUB_ROUTES 添加 csdn/blog/:博主ID 路由，或手动导入 |
| SegmentFault | 中文社交/社区 | A | 官方 RSS | 沟通课程与文章/工具动态 | ok · 15 条 · 3251ms |
| 少数派 | 中文社交/社区 | A | 官方 RSS | 表达素材/沟通课程与文章 | ok · 10 条 · 1195ms |
| 36氪 | 中文社交/社区 | A | 官方 RSS | 热点话题/工具动态 | ok · 15 条 · 2063ms |
| 虎嗅 | 中文社交/社区 | A | RSSHub | 热点话题/表达素材 | ok · 15 条 · 1311ms |
| InfoQ 中文 | 中文社交/社区 | A | RSSHub | 沟通课程与文章/工具动态 | ok · 14 条 · 403ms |
| 微信公众号 | 中文社交/社区 | A | WeWe-RSS（自建） | 表达素材/沟通课程与文章 | error · 0 条 · 0ms · 未配置 WEWE_RSS_FEEDS：请先自建 WeWe-RSS 实例并填入其 RSS 地址（见 docs/data-s |
| B站 | 中文视频 | A | 官方公开接口 + yt-dlp | 沟通课程与文章/场景素材/热点话题 | ok · 10 条 · 1287ms |
| 抖音 | 中文视频 | B | Douyin_TikTok_Download_API | 热点话题/表达素材 | B层适配器已冒烟：本机无自托管 API 服务，连接被拒（用户部署后可用） |
| 快手 | 中文视频 | B | MediaCrawler fork | 热点话题/表达素材 | B层文件接入已冒烟：未配置输出目录（用户运行 MediaCrawler fork 后可用） |
| 西瓜视频 | 中文视频 | C | yt-dlp（指定 URL）/ 手动导入 | 表达素材 | C层手动导入：无公开搜索接口；粘贴具体视频 URL 可用 yt-dlp 取元数据，或手动导入 |
| 小红书视频 | 中文视频 | B | cn-scraper-mcp / MediaCrawler fork | 表达素材/热点话题 | 同小红书适配器（登录可选，不登录经手动导入 URL 补充） |
| X (Twitter) | 全球社交/社区 | B | twscrape / 官方 API | 热点话题/工具动态 | twscrape 已安装冒烟：accounts.db 无账号（需用户自备 X 账号，有封号风险） |
| Reddit | 全球社交/社区 | A | 公开 JSON 接口 | 热点话题/场景素材 | error · 0 条 · 994ms · 平台返回 404 |
| Hacker News | 全球社交/社区 | A | Algolia 公开接口 | 热点话题/工具动态 | ok · 2 条 · 784ms |
| Threads | 全球社交/社区 | C | 手动导入 | 表达素材 | C层手动导入：无合法自动抓取路线（官方接口需应用审核），走手动导入 |
| Instagram | 全球社交/社区 | C | 手动导入 | 表达素材 | C层手动导入：无合法自动抓取路线（官方接口需审核授权），走手动导入 |
| Facebook | 全球社交/社区 | C | 手动导入 | 场景素材 | C层手动导入：无合法自动抓取路线（官方接口需审核授权），走手动导入 |
| LinkedIn | 全球社交/社区 | C | 手动导入 | 岗位与面试信号 | C层手动导入：平台条款禁止自动抓取且官方接口需合作伙伴审核，走手动导入岗位信息 |
| Product Hunt | 全球社交/社区 | A | 官方 RSS | 工具动态/热点话题 | ok · 15 条 · 418ms |
| YouTube | 全球视频 | A | 频道 RSS + yt-dlp + Data API(可选) | 沟通课程与文章/表达素材 | ok · 15 条 · 579ms |
| TikTok | 全球视频 | B | Douyin_TikTok_Download_API | 热点话题/表达素材 | 同抖音适配器 |
| Vimeo | 全球视频 | A | 公开 RSS | 表达素材 | ok · 10 条 · 907ms |
| Boss直聘 | 岗位/职场 | B | boss-zhipin-scraper（文件接入） | 岗位与面试信号 | B层文件接入已冒烟：未配置输出目录（用户运行 boss-zhipin-scraper 后可用，仅岗位信号） |
| 拉勾 | 岗位/职场 | C | 手动导入 | 岗位与面试信号 | C层手动导入：无合法自动抓取路线（登录墙），走手动导入岗位文本 |
| 猎聘 | 岗位/职场 | C | 手动导入 | 岗位与面试信号 | C层手动导入：无合法自动抓取路线（登录墙），走手动导入岗位文本 |
| HN Who is hiring | 岗位/职场 | A | Algolia 公开接口 | 岗位与面试信号 | ok · 5 条 · 683ms |
| RemoteOK | 岗位/职场 | A | 公开接口 | 岗位与面试信号 | ok · 15 条 · 1662ms |
| Arbeitnow | 岗位/职场 | A | 公开接口 | 岗位与面试信号 | ok · 10 条 · 843ms |
| Wellfound | 岗位/职场 | C | 手动导入 | 岗位与面试信号 | C层手动导入：无合法自动抓取路线（登录墙），走手动导入 |
| GitHub | 代码/工具/模型 | A | 官方 Search API | 工具动态/沟通课程与文章 | ok · 10 条 · 808ms |
| GitLab | 代码/工具/模型 | A | 官方公开 API | 工具动态 | degraded · 10 条 · 397ms · 平台限流（429），稍后重试 |
| Gitee | 代码/工具/模型 | A | 官方公开 API | 工具动态 | error · 0 条 · 无令牌时搜索受限；可配置 GITEE_ACCESS_TOKEN（v0.4 起有测试覆盖带 token 请求） |
| Hugging Face | 代码/工具/模型 | A | 官方公开 API | 工具动态/沟通课程与文章 | ok · 16 条 · 733ms |
| MCP 官方注册表 | 代码/工具/模型 | A | 官方注册表 API | 工具动态 | ok · 6 条 · 432ms |
| OpenRouter | 代码/工具/模型 | A | 公开 API | 工具动态 | ok · 15 条 · 534ms |
| arXiv | 论文/知识 | A | 官方 Atom 接口 | 沟通课程与文章 | ok · 9 条 · 686ms |
| Semantic Scholar | 论文/知识 | A | 官方公开 API | 沟通课程与文章 | error · 0 条 · 共享 IP 限流（429）；v0.4 支持 S2_API_KEY 请求头提高额度 |
| OpenAlex | 论文/知识 | A | 官方公开 API | 沟通课程与文章 | error · 0 条 · 共享 IP 限流（429）；可配置 OPENALEX_API_KEY 提高额度 |
| Crossref | 论文/知识 | A | 官方公开 API | 沟通课程与文章 | ok · 10 条 · 2026ms |
| Microsoft Learn | 课程 | A | 官方目录 API | 沟通课程与文章 | ok · 1 条 · 2314ms |
| DeepLearning.AI | 课程 | A | 官方 sitemap | 沟通课程与文章 | ok · 10 条 · 529ms |
| Coursera / edX | 课程 | C | 手动导入 | 沟通课程与文章 | C层手动导入：目录 API 需合作伙伴密钥；粘贴课程页 URL 可抓公开正文，或手动导入 |
| OpenAI 官方博客 | 资讯RSS | A | 官方 RSS | 工具动态/热点话题 | ok · 15 条 · 620ms |
| Anthropic 官方动态 | 资讯RSS | A | 官方 sitemap | 工具动态 | ok · 10 条 · 483ms |
| Google DeepMind 博客 | 资讯RSS | A | 官方 RSS | 工具动态 | ok · 15 条 · 721ms |
| LangChain 博客 | 资讯RSS | A | 官方 RSS | 工具动态/沟通课程与文章 | ok · 14 条 · 784ms |
| 量子位 | 资讯RSS | A | 官方 RSS | 热点话题/工具动态 | ok · 10 条 · 2357ms |
| 机器之心 | 资讯RSS | A | RSSHub（多实例回退） | 热点话题/工具动态 | v0.3 单实例 503；v0.4 起多实例回退，全部失败才降级 |
| 自定义 RSS 订阅 | 资讯RSS | A | 直连 RSS | 表达素材/沟通课程与文章 | ok · 15 条 · 2072ms |

## 工具使用实测表

| 工具 | 版本/来源 | 许可证 | 集成方式 | live 结果 | 未通原因与用户待办 |
| --- | --- | --- | --- | --- | --- |
| trafilatura | 2.4.0（PyPI，已锁定 pyproject） | Apache-2.0 | 后端依赖，/api/fetch-url 正文抽取，失败降级内置解析 | 真通：example.com 抽取成功（engine=trafilatura） | 无 |
| yt-dlp | 2026.12.06（PyPI，已锁定） | Unlicense | 可选增强：频道 RSS 为主，yt-dlp 只读元数据（--dump-single-json --no-download） | 频道 RSS 真通 15 条；yt-dlp 子进程在本 VM 被代理证书链拦截（CERTIFICATE_VERIFY_FAILED） | 用户本机正常网络可直接用；VM 代理证书问题非工具问题 |
| RSSHub | DIYgod/RSSHub ★47652；默认实例 rsshub.rssforever.com（实测可用），可配自建 | AGPL-3.0（自建部署时遵守） | A 层路由客户端（虎嗅/InfoQ/B站热门等） | 真通：虎嗅 15 条、InfoQ 14 条；微博/知乎/贴吧/机器之心路由在公共实例返回 503（需实例侧 cookie/配置） | 需要这些路由时请自建 RSSHub 并配置对应 cookie，改 RSSHUB_BASE_URL 即可 |
| WeWe-RSS | cooderl/wewe-rss ★9610 | MIT（部署前复核） | A 层订阅消费端：WEWE_RSS_FEEDS 填自建实例 RSS | 未配置（明确报错，不伪造） | 用户按下方步骤自建后填地址 |
| cn-scraper-mcp | 0.5.0（PyPI，goesByhc/cn-scraper-mcp ★92） | MIT | B 层 MCP stdio 真实客户端（weibo_hot_list/weibo_search/zhihu_hot_list/zhihu_search/douban_search/xiaohongshu_search；解析 structuredContent，登录错误透传为 toolErrors） | **真运行真抓（2026-12-12，用户批准）**：微博热搜游客 51 条、豆瓣游客搜索真通（打补丁后）；知乎/微博搜索/小红书卡登录，登录页均已开到扫码步。适配器单次 fetch 入库 24 条，/api/insights 频道与场景素材可见微博/豆瓣真实条目 | 用户待办：扫码登录三平台（见下方清单）；豆瓣需先打补丁 docs/patches/cn-scraper-douban-search-fix.patch（上游修复后可去掉） |
| Douyin_TikTok_Download_API | Evil0ctal ★21878 | MIT（部署前复核） | B 层 HTTP 客户端（fetch_video_search_result + fetch_hot_search_result） | 冒烟：本机无自托管服务，连接被拒并明确报错；响应解析用真实接口结构 mock 验证 | 用户待办：按其 README Docker/本地启动后填地址 |
| MediaCrawler fork | lewis-007/MediaCrawler ★518（原仓库 ★72034 已停维护删码） | 非商业倾向，部署前必须复核 LICENSE | B 层文件接入（读取 JSON/JSONL 输出） | 文件接入冒烟通过（合成输出文件）；未运行抓取本体（需用户扫码登录） | 用户待办：克隆 fork、扫码登录、运行抓取后填输出目录 |
| twscrape | 0.21.1（PyPI，已锁定） | MIT | B 层库客户端（API.search） | 真安装冒烟：accounts.db 账号数 0，明确报错需添加账号 | 用户待办：twscrape CLI 添加自备 X 账号（有封号风险）或改用官方付费 API |
| boss-zhipin-scraper | eatmoreduck ★1876 | 部署前复核 | B 层文件接入（岗位标题/薪资/技能词） | 文件接入冒烟通过；未运行抓取本体（需用户浏览器登录态） | 用户待办：本机运行后填输出目录；仅岗位信号，绝不自动投递 |
| crawl4ai / firecrawl / Scrapling | ★88899 / ★219627 / ★109135 | 各仓库 LICENSE | 未集成：正文抽取已由 trafilatura 覆盖；Scrapling 的反机器人能力不在合规范围内 | — | 如需更强抽取可后续评估 crawl4ai（只用正常抓取） |

## WeWe-RSS 自建部署（微信公众号）

1. 按 cooderl/wewe-rss 的 README 用 Docker 部署（需要一个微信读书账号扫码登录，登录态只存在你的实例里）。
2. 在 WeWe-RSS 界面添加公众号，复制生成的 RSS 地址。
3. 把地址填入后端 `.env` 的 `WEWE_RSS_FEEDS`（多个用逗号分隔），重启后端后在数据源页刷新“微信公众号”。

## B 层适配器对接契约

- 启用：数据源页逐个确认风险 → `POST /api/adapters/enable {id, acknowledged:true, baseUrl/outputDir/accountsDb}`；未确认时后端拒绝且不发任何请求。
- 抓取：`POST /api/adapters/fetch {id, query}`；10 秒限速；结果经统一管线清洗后并入 `/api/insights` 频道。
- 停用/删除：`POST /api/adapters/disable`、`POST /api/adapters/clear`；停用同时清除内存中的凭据。
- cn-scraper-mcp 走 MCP stdio 协议：后端以 `CN_SCRAPER_MCP_COMMAND`（默认 `cn-scraper-mcp`）拉起进程，依次调用 xiaohongshu_search / weibo_hot_list / zhihu_search / douban_search。

## cn-scraper-mcp 真抓实测与登录清单（2026-12-12）

安装：独立 venv `pip install cn-scraper-mcp` → 0.5.0（MIT）。环境注意：其依赖 httpx 在 `NO_PROXY` 含裸 IPv6 条目（如 `::1`）时会启动崩溃；知己适配器已在子进程环境中净化 `NO_PROXY/no_proxy`，无需用户处理。

逐平台结果（关键词：沟通技巧/面试表达，少量限速请求，只取公开元数据与摘要）：

| 平台 | 路线 | 结果 | 卡点 |
| --- | --- | --- | --- |
| 微博 | weibo_hot_list（游客） | ✅ 51 条热搜真抓，过滤后入库 | 搜索需 SUB 登录态 |
| 微博 | weibo_search | ✅ v0.4 免登录回退 | 未登录时自动用热搜做关键词过滤（`method=hotlist_keyword_fallback`），不再报硬错误；登录可选解锁搜索深度 |
| 豆瓣 | douban_search（游客，移动端 JSON API） | ✅ 真通（沟通技巧 8 条、面试表达 5 条样本，含《沟通的艺术》、面试表达小组帖） | 上游 0.5.0 解析 bug：接口现返回 `subjects.items[].target` 嵌套结构，旧代码对 dict 切片崩溃；已修复并提供补丁 |
| 知乎 | zhihu/hot + zhihu/daily（RSSHub A 层） | ✅ v0.4 免登录真通 | 实测主实例抓取成功，敏感过滤后 28 条入库；zhihu_search 仍需登录（B 层增强，可选） |
| 小红书 | xiaohongshu_search | ⏸ 需登录 | 无 cookie 时工具返回 BROWSER_ERROR；浏览器在场但未登录时返回 login_expired/XHS_EMPTY（0 条）；发现页游客可打开，搜索需登录；登录弹窗已开到扫码步。注意上游说明：数据中心 IP 会被平台拦截，本机住宅网络更稳 |

入库验证：知己后端启用 cn-scraper 适配器后单次 fetch（query=沟通技巧）入库 24 条，toolErrors 如实透传四个登录错误；`/api/insights` 热点/场景/表达频道可见微博、豆瓣真实条目，场景素材 work-report/work-interview 命中豆瓣帖子（如「一个非常有利于你的职场沟通技巧」「低年级求职者与HR沟通技巧」）。敏感过滤实测生效（微博热搜中的会议类条目被过滤）。

### 用户扫码清单（可选，只解锁搜索深度）

不扫码也能用：知乎热榜/日报、微博热搜（含搜索回退）、豆瓣都免登录。扫码只是解锁知乎/小红书/微博的关键词搜索深度。

当前 VM 内的 Chrome 已分别打开三个平台的官方登录页并停在二维码处（截图由 Muse 在对话中呈现，二维码会过期，过期时让 Muse 刷新即可）：

1. **知乎**：用知乎 App「我的页」左上角扫一扫，扫描对话中的知乎二维码并确认登录。
2. **微博**：用微博 App「我的页面 - 扫一扫」，扫描对话中的微博二维码并确认。
3. **小红书**：用小红书或微信扫一扫，扫描对话中的小红书二维码并确认。
4. 扫完后回复 Muse「扫完了」：Muse 会对每个平台调用 `harvest_cookies(platform=..., port=9222)` 把 cookie 保存到本机 `~/.cn-scraper-cookies/`（不进仓库、不回显），再用 `verify_login` 验证，然后重新 fetch 四平台并汇报新条数。

在本机自行部署时等价流程：`pip install cn-scraper-mcp` → 打豆瓣补丁（`patch -p1 < docs/patches/cn-scraper-douban-search-fix.patch`，在 site-packages 目录执行或手动改 engines/douban.py 的 search 解析）→ MCP 客户端调用 `guided_login(platform="zhihu")` 等逐个登录 → 知己数据源页确认风险启用 cn-scraper 适配器。

## 洞察质量（v0.5）

- **跨频道去重**：每条素材按亲和度（kind、技能标签、来源类别、场景匹配）只进一个频道，目标频道满 10 条时试次高亲和频道，频道不足由次优条目补位。2026-12-13 用真实缓存（349 条）实测：修复前跨频道重复投放 12 处，修复后 0 处，六频道仍各 10 条。
- **场景素材相关性评分**：场景标签命中标题 +3、摘要 +1、标签在条目 tags 中再 +1（英文词边界匹配）；分数 <3 或“单标签命中且无沟通语境佐证”时不入选，入选条目标注 `matchScore` 并降序。实测：物理题“如何通过地面影子走指定圆，反推飞机的空间轨迹？”修复前误入“给自己一点空间”场景，修复后被过滤；场景素材宁缺毋滥，无达标条目时该场景不出现。

## CI（GitHub Actions）与 workflow 网页补传

仓库含 `.github/workflows/tests.yml`：push/PR 到 main 时跑后端 pytest 与移动端 npm test + typecheck。2026-12-13 已在本地逐条执行 workflow 中的命令验证全绿（后端 68 项、移动端 26 项 + typecheck），YAML 语法校验通过。

注意：Muse 的 GitHub App 没有 Workflows 权限，无法通过连接器推送 workflow 文件。推送普通代码后，请按以下步骤在 GitHub 网页端补传（约 1 分钟）：

1. 打开仓库页 https://github.com/xiyangsuna/zhiji-personal-agent ，点 **Add file → Create new file**。
2. 文件名输入 `.github/workflows/tests.yml`（输入斜杠会自动建目录）。
3. 把本地仓库 `.github/workflows/tests.yml` 的内容整段粘贴进去。
4. 点 **Commit changes** 提交到 main 分支。
5. 打开仓库 **Actions** 页，应看到 `tests` 工作流运行；两个 job（backend / mobile）全绿即补传成功。此后每次 push/PR 都会自动跑测试。

## 已知限制（实测）

- Reddit：数据中心 IP 被平台拦截（JSON 与 RSS 均 403/404），家庭宽带环境通常可通；状态会如实显示失败。
- Semantic Scholar / OpenAlex：共享出口 IP 触发 429 限流；可配置 `S2_API_KEY` / `OPENALEX_API_KEY` 提高额度（v0.4 起请求带 key 有测试覆盖）。
- Gitee：无令牌时搜索接口返回空结果；可配置 `GITEE_ACCESS_TOKEN`。
- RSSHub：v0.4 起多实例回退（主实例失败自动试备用，页面显示命中实例与上次成功时间）；知乎热榜/日报在公共实例免登录可用，贴吧/机器之心等路由仍可能需要实例侧配置，自建 RSSHub 最稳。
- GitLab 偶发 429：降级保留旧缓存，稍后刷新恢复。
