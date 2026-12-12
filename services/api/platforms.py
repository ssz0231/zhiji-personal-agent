"""全平台覆盖矩阵注册表：每个平台一条记录，一个都不 silently 省略。

tier: A=内置直连抓取（默认开、无需账号）；B=用户授权适配器（默认关，用户本机部署开源工具）；
C=手动导入兜底（无合法自动抓取路线，标注原因，UI 提供手动导入入口）。
useTags 为用途标签（喂给教练）：热点话题/场景素材/表达素材/岗位与面试信号/沟通课程与文章/工具动态。
kind: api=专用采集器函数；rss=直连 RSS；rsshub=RSSHub 路由；adapter=B 层适配器；manual=C 层。
"""

USE_TAGS = ('热点话题', '场景素材', '表达素材', '岗位与面试信号', '沟通课程与文章', '工具动态')

# 政治/敏感话题过滤词表（热点与推荐输出统一过滤；保守词表，只拦明确敏感类）
SENSITIVE_KEYWORDS = (
    '选举', '政治', '抗议', '示威', '游行', '战争', '军事', '台独', '港独', '疆独', '藏独',
    '法轮', '维权', '上访', '政变', '总统大选', '议会', '政党', '独裁', '镇压', '暴动',
    '中央政治局', '经济工作会议', '全国人大', '政协', '国务院', '外交部', '国防部', '政府工作报告', '两会', '中央军委',
    'election', 'protest', 'warfare', 'military strike', 'coup',
)


def _p(id, platform, category, tier, tool, access, use_tags, kind, feeds=None, routes=None, api=None, adapter=None, manual_reason='', license_note='仅元数据与短摘要，链接回原平台'):
    return {
        'id': id, 'platform': platform, 'category': category, 'tier': tier, 'tool': tool,
        'access': access, 'useTags': list(use_tags), 'kind': kind, 'feeds': feeds or [],
        'routes': routes or [], 'api': api or '', 'adapter': adapter or '',
        'manualReason': manual_reason, 'license': license_note,
    }


PLATFORMS = [
    # ---------- 中文社交/社区 ----------
    _p('weibo', '微博', '中文社交/社区', 'B', 'cn-scraper-mcp（热搜免登录）', '登录可选：weibo_hot_list 游客免登录真通；weibo_search 需 SUB 登录态，未登录时自动回退热搜关键词过滤（method=hotlist_keyword_fallback），登录只解锁搜索深度', ('热点话题', '场景素材'), 'adapter', adapter='cn-scraper'),
    _p('zhihu', '知乎热榜/日报', '中文社交/社区', 'A', 'RSSHub（免登录）', 'A 层 RSSHub 路由 zhihu/hot + zhihu/daily 免登录抓取（走多实例回退，2026-12-12 实测热榜 30 条）；关键词搜索见 B 层“知乎搜索（登录增强）”', ('热点话题', '表达素材', '沟通课程与文章'), 'rsshub', routes=['zhihu/hot', 'zhihu/daily']),
    _p('zhihu-search', '知乎搜索（登录增强）', '中文社交/社区', 'B', 'cn-scraper-mcp', '登录可选：B 层 cn-scraper-mcp zhihu_search/zhihu_hot_list 需登录态（z_c0+d_c0）；不登录时知乎内容由 A 层热榜/日报覆盖，登录只解锁关键词搜索深度', ('热点话题', '表达素材', '沟通课程与文章'), 'adapter', adapter='cn-scraper'),
    _p('xiaohongshu', '小红书', '中文社交/社区', 'B', 'cn-scraper-mcp / MediaCrawler fork / redbooks', '登录可选：公共免登录搜索路线不存在，搜索需 Chrome+cookie；不登录时小红书内容经手动导入 URL 补充（数据源页条目内可直接粘贴公开笔记链接）', ('热点话题', '表达素材', '场景素材'), 'adapter', adapter='cn-scraper'),
    _p('douban', '豆瓣', '中文社交/社区', 'B', 'cn-scraper-mcp', 'B 层适配器 douban_search（移动端 JSON API，可能风控）', ('表达素材', '场景素材'), 'adapter', adapter='cn-scraper'),
    _p('tieba', '百度贴吧', '中文社交/社区', 'A', 'RSSHub（自建优先）', 'RSSHub 贴吧路由（公共实例该路由返回 503，建议自建 RSSHub 并配置吧名）', ('热点话题', '场景素材'), 'rsshub', routes=['tieba/forum/沟通技巧']),
    _p('v2ex', 'V2EX', '中文社交/社区', 'A', '官方公开 API', 'v2ex.com/api/topics/hot.json', ('热点话题', '场景素材'), 'api', api='v2ex'),
    _p('jike', '即刻', '中文社交/社区', 'C', '手动导入', '无官方公开接口，RSSHub 路由需个人 token', ('热点话题', '表达素材'), 'manual', manual_reason='无合法自动抓取路线（接口需个人登录 token），走粘贴 URL/文本导入'),
    _p('juejin', '掘金', '中文社交/社区', 'A', '官方公开接口', 'api.juejin.cn 推荐流公开接口', ('沟通课程与文章', '工具动态'), 'api', api='juejin'),
    _p('csdn', 'CSDN', '中文社交/社区', 'C', '手动导入 / RSSHub(指定博主)', 'RSSHub 路由需指定博主 ID，无全站公开接口', ('沟通课程与文章',), 'manual', manual_reason='全站内容无稳定公开接口；可在 RSSHUB_ROUTES 添加 csdn/blog/:博主ID 路由，或手动导入'),
    _p('segmentfault', 'SegmentFault', '中文社交/社区', 'A', '官方 RSS', 'segmentfault.com/feeds', ('沟通课程与文章', '工具动态'), 'rss', feeds=['https://segmentfault.com/feeds']),
    _p('sspai', '少数派', '中文社交/社区', 'A', '官方 RSS', 'sspai.com/feed', ('表达素材', '沟通课程与文章'), 'rss', feeds=['https://sspai.com/feed']),
    _p('kr36', '36氪', '中文社交/社区', 'A', '官方 RSS', '36kr.com/feed', ('热点话题', '工具动态'), 'rss', feeds=['https://www.36kr.com/feed']),
    _p('huxiu', '虎嗅', '中文社交/社区', 'A', 'RSSHub', 'RSSHub 文章路由', ('热点话题', '表达素材'), 'rsshub', routes=['huxiu/article']),
    _p('infoq', 'InfoQ 中文', '中文社交/社区', 'A', 'RSSHub', 'RSSHub 推荐路由', ('沟通课程与文章', '工具动态'), 'rsshub', routes=['infoq/recommend']),
    _p('wechat', '微信公众号', '中文社交/社区', 'A', 'WeWe-RSS（自建）', '用户自建 WeWe-RSS 实例的 RSS 订阅（cooderl/wewe-rss ★9610）', ('表达素材', '沟通课程与文章'), 'api', api='wewe'),
    # ---------- 中文视频 ----------
    _p('bilibili', 'B站', '中文视频', 'A', '官方公开接口 + yt-dlp', 'api.bilibili.com 公开搜索接口（仅元数据）', ('沟通课程与文章', '场景素材', '热点话题'), 'api', api='bilibili'),
    _p('douyin', '抖音', '中文视频', 'B', 'Douyin_TikTok_Download_API', 'B 层适配器：自托管 API 搜索/热搜接口（Evil0ctal ★21878）', ('热点话题', '表达素材'), 'adapter', adapter='douyin'),
    _p('kuaishou', '快手', '中文视频', 'B', 'MediaCrawler fork', 'B 层适配器：MediaCrawler fork 本地输出文件接入（需用户登录）', ('热点话题', '表达素材'), 'adapter', adapter='mediacrawler'),
    _p('ixigua', '西瓜视频', '中文视频', 'C', 'yt-dlp（指定 URL）/ 手动导入', 'yt-dlp 支持西瓜视频单 URL 元数据，无公开搜索接口', ('表达素材',), 'manual', manual_reason='无公开搜索接口；粘贴具体视频 URL 可用 yt-dlp 取元数据，或手动导入'),
    _p('xhs-video', '小红书视频', '中文视频', 'B', 'cn-scraper-mcp / MediaCrawler fork', 'B 层适配器：同小红书搜索（视频笔记）', ('表达素材', '热点话题'), 'adapter', adapter='cn-scraper'),
    # ---------- 全球社交/社区 ----------
    _p('x', 'X (Twitter)', '全球社交/社区', 'B', 'twscrape / 官方 API', 'B 层适配器 twscrape（用户自备账号 cookie，有封号风险，UI 明示）；或官方付费 API', ('热点话题', '工具动态'), 'adapter', adapter='twscrape'),
    _p('reddit', 'Reddit', '全球社交/社区', 'A', '公开 JSON 接口', 'reddit.com 公开 .json 接口（低频）', ('热点话题', '场景素材'), 'api', api='reddit'),
    _p('hackernews', 'Hacker News', '全球社交/社区', 'A', 'Algolia 公开接口', 'hn.algolia.com 公开搜索接口', ('热点话题', '工具动态'), 'api', api='hackernews'),
    _p('threads', 'Threads', '全球社交/社区', 'C', '手动导入', 'Meta 官方接口需应用审核与用户授权，无公开内容接口', ('表达素材',), 'manual', manual_reason='无合法自动抓取路线（官方接口需应用审核），走手动导入'),
    _p('instagram', 'Instagram', '全球社交/社区', 'C', '手动导入', '官方 Graph API 需应用审核与账号授权', ('表达素材',), 'manual', manual_reason='无合法自动抓取路线（官方接口需审核授权），走手动导入'),
    _p('facebook', 'Facebook', '全球社交/社区', 'C', '手动导入', '官方 Graph API 需应用审核与页面授权', ('场景素材',), 'manual', manual_reason='无合法自动抓取路线（官方接口需审核授权），走手动导入'),
    _p('linkedin', 'LinkedIn', '全球社交/社区', 'C', '手动导入', '官方接口需合作伙伴审核，平台明确禁止抓取', ('岗位与面试信号',), 'manual', manual_reason='平台条款禁止自动抓取且官方接口需合作伙伴审核，走手动导入岗位信息'),
    _p('producthunt', 'Product Hunt', '全球社交/社区', 'A', '官方 RSS', 'producthunt.com/feed', ('工具动态', '热点话题'), 'rss', feeds=['https://www.producthunt.com/feed']),
    # ---------- 全球视频 ----------
    _p('youtube', 'YouTube', '全球视频', 'A', '频道 RSS + yt-dlp + Data API(可选)', '频道 RSS 直连；yt-dlp 只读元数据；Data API 需自备密钥', ('沟通课程与文章', '表达素材'), 'api', api='ytdlp'),
    _p('tiktok', 'TikTok', '全球视频', 'B', 'Douyin_TikTok_Download_API', 'B 层适配器：自托管 API（同抖音适配器）', ('热点话题', '表达素材'), 'adapter', adapter='douyin'),
    _p('vimeo', 'Vimeo', '全球视频', 'A', '公开 RSS', 'Vimeo Staff Picks 公开 RSS', ('表达素材',), 'rss', feeds=['https://vimeo.com/channels/staffpicks/videos/rss']),
    # ---------- 岗位/职场 ----------
    _p('boss', 'Boss直聘', '岗位/职场', 'B', 'boss-zhipin-scraper（文件接入）', 'B 层适配器：用户本机运行抓取工具后接入其输出文件；仅岗位信号聚合，绝不自动投递', ('岗位与面试信号',), 'adapter', adapter='boss'),
    _p('lagou', '拉勾', '岗位/职场', 'C', '手动导入', '登录墙平台，无公开岗位接口', ('岗位与面试信号',), 'manual', manual_reason='无合法自动抓取路线（登录墙），走手动导入岗位文本'),
    _p('liepin', '猎聘', '岗位/职场', 'C', '手动导入', '登录墙平台，无公开岗位接口', ('岗位与面试信号',), 'manual', manual_reason='无合法自动抓取路线（登录墙），走手动导入岗位文本'),
    _p('hn-hiring', 'HN Who is hiring', '岗位/职场', 'A', 'Algolia 公开接口', 'hn.algolia.com 搜索 Who is hiring 帖', ('岗位与面试信号',), 'api', api='hn-hiring'),
    _p('remoteok', 'RemoteOK', '岗位/职场', 'A', '公开接口', 'remoteok.com/api', ('岗位与面试信号',), 'api', api='remoteok'),
    _p('arbeitnow', 'Arbeitnow', '岗位/职场', 'A', '公开接口', 'arbeitnow.com/api/job-board-api', ('岗位与面试信号',), 'api', api='arbeitnow'),
    _p('wellfound', 'Wellfound', '岗位/职场', 'C', '手动导入', '登录墙平台，无公开岗位接口', ('岗位与面试信号',), 'manual', manual_reason='无合法自动抓取路线（登录墙），走手动导入'),
    # ---------- 代码/工具/模型 ----------
    _p('github', 'GitHub', '代码/工具/模型', 'A', '官方 Search API', 'api.github.com/search/repositories（无需令牌）', ('工具动态', '沟通课程与文章'), 'api', api='github'),
    _p('gitlab', 'GitLab', '代码/工具/模型', 'A', '官方公开 API', 'gitlab.com/api/v4/projects', ('工具动态',), 'api', api='gitlab'),
    _p('gitee', 'Gitee', '代码/工具/模型', 'A', '官方公开 API', 'gitee.com/api/v5/search/repositories', ('工具动态',), 'api', api='gitee'),
    _p('huggingface', 'Hugging Face', '代码/工具/模型', 'A', '官方公开 API', 'huggingface.co/api/models 与 daily_papers', ('工具动态', '沟通课程与文章'), 'api', api='huggingface'),
    _p('mcp-registry', 'MCP 官方注册表', '代码/工具/模型', 'A', '官方注册表 API', 'registry.modelcontextprotocol.io/v0/servers', ('工具动态',), 'api', api='mcp-registry'),
    _p('openrouter', 'OpenRouter', '代码/工具/模型', 'A', '公开 API', 'openrouter.ai/api/v1/models', ('工具动态',), 'api', api='openrouter'),
    # ---------- 论文/知识 ----------
    _p('arxiv', 'arXiv', '论文/知识', 'A', '官方 Atom 接口', 'export.arxiv.org/api/query', ('沟通课程与文章',), 'api', api='arxiv'),
    _p('semanticscholar', 'Semantic Scholar', '论文/知识', 'A', '官方公开 API', 'api.semanticscholar.org/graph/v1/paper/search', ('沟通课程与文章',), 'api', api='semanticscholar'),
    _p('openalex', 'OpenAlex', '论文/知识', 'A', '官方公开 API', 'api.openalex.org/works', ('沟通课程与文章',), 'api', api='openalex'),
    _p('crossref', 'Crossref', '论文/知识', 'A', '官方公开 API', 'api.crossref.org/works', ('沟通课程与文章',), 'api', api='crossref'),
    # ---------- 课程 ----------
    _p('ms-learn', 'Microsoft Learn', '课程', 'A', '官方目录 API', 'learn.microsoft.com/api/catalog', ('沟通课程与文章',), 'api', api='ms-learn'),
    _p('deeplearning', 'DeepLearning.AI', '课程', 'A', '官方 sitemap', 'deeplearning.ai/sitemap.xml 解析 The Batch 文章（官方无 RSS，实测 /feed/ 404）', ('沟通课程与文章',), 'api', api='sitemap', feeds=['https://www.deeplearning.ai/sitemap.xml'], routes=['/the-batch/']),
    _p('coursera-edx', 'Coursera / edX', '课程', 'C', '手动导入', '公开目录接口需合作伙伴密钥', ('沟通课程与文章',), 'manual', manual_reason='目录 API 需合作伙伴密钥；粘贴课程页 URL 可抓公开正文，或手动导入'),
    # ---------- 资讯 RSS 包 ----------
    _p('news-openai', 'OpenAI 官方博客', '资讯RSS', 'A', '官方 RSS', 'openai.com/news/rss.xml', ('工具动态', '热点话题'), 'rss', feeds=['https://openai.com/news/rss.xml']),
    _p('news-anthropic', 'Anthropic 官方动态', '资讯RSS', 'A', '官方 sitemap', 'anthropic.com/sitemap.xml 解析 /news/ 文章（官方无 RSS）', ('工具动态',), 'api', api='anthropic'),
    _p('news-deepmind', 'Google DeepMind 博客', '资讯RSS', 'A', '官方 RSS', 'deepmind.google/blog/rss.xml', ('工具动态',), 'rss', feeds=['https://deepmind.google/blog/rss.xml']),
    _p('news-langchain', 'LangChain 博客', '资讯RSS', 'A', '官方 RSS', 'blog.langchain.dev/rss', ('工具动态', '沟通课程与文章'), 'rss', feeds=['https://blog.langchain.dev/rss.xml']),
    _p('news-qbitai', '量子位', '资讯RSS', 'A', '官方 RSS', 'qbitai.com/feed', ('热点话题', '工具动态'), 'rss', feeds=['https://www.qbitai.com/feed']),
    _p('news-jiqizhixin', '机器之心', '资讯RSS', 'A', 'RSSHub', 'RSSHub 机器之心路由', ('热点话题', '工具动态'), 'rsshub', routes=['jiqizhixin/daily']),
    _p('rss-custom', '自定义 RSS 订阅', '资讯RSS', 'A', '直连 RSS', 'SOURCES_RSS_FEEDS 配置的公开订阅', ('表达素材', '沟通课程与文章'), 'api', api='rss'),
]

CATEGORIES = ('中文社交/社区', '中文视频', '全球社交/社区', '全球视频', '岗位/职场', '代码/工具/模型', '论文/知识', '课程', '资讯RSS')

BY_ID = {platform['id']: platform for platform in PLATFORMS}
