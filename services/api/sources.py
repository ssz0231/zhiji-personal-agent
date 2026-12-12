"""全平台数据源层：平台覆盖矩阵驱动的三层抓取。

A 层内置直连抓取（公开 API/RSS/RSSHub/yt-dlp/trafilatura）；B 层见 adapters.py；
C 层手动导入。管线统一：抓取→去重→安全过滤（政治/敏感）→脱敏→打标（场景/技能/用途）
→本地缓存文件（来源 URL+抓取时间）→/api/insights 分频道输出。
出站请求只含公开检索词，绝不携带用户资料；单源失败降级保留旧缓存。
"""

import asyncio
import ipaddress
import json
import re
import shutil
import socket
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from config import Settings
from platforms import PLATFORMS, SENSITIVE_KEYWORDS
from scenes import SCENES

USER_AGENT = 'zhiji-personal-agent/0.4 (+https://github.com/xiyangsuna/zhiji-personal-agent)'
MIN_REFRESH_INTERVAL = 5.0

SKILL_KEYWORDS = [
    'communication', 'presentation', 'negotiation', 'interview', 'collaboration',
    'stakeholder', 'writing', 'leadership', 'mentoring', 'feedback',
    '沟通', '汇报', '面试', '谈判', '协作', '表达', '演讲', '写作',
]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean(text: str, limit: int = 200) -> str:
    text = re.sub(r'<[^>]+>', ' ', text or '')
    return re.sub(r'\s+', ' ', text).strip()[:limit]


def _redact(text: str) -> str:
    text = re.sub(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[邮箱]', text)
    text = re.sub(r'(?<!\d)(?:\+?86[ -]?)?1[3-9]\d{9}(?!\d)', '[手机号]', text)
    return re.sub(r'(?<!\d)\d{17}[\dXx](?!\d)', '[证件号]', text)


def _tags_for(text: str) -> list[str]:
    lowered = text.lower()
    return [word for word in SKILL_KEYWORDS if word.lower() in lowered][:6]


def _is_sensitive(text: str) -> bool:
    lowered = text.lower()
    return any(word.lower() in lowered for word in SENSITIVE_KEYWORDS)


def _item(source_id: str, kind: str, title: str, url: str, summary: str = '', published: str = '', tags: list[str] | None = None) -> dict:
    return {'sourceId': source_id, 'kind': kind, 'title': _clean(title, 160), 'url': url, 'summary': _clean(summary), 'publishedAt': published or '', 'fetchedAt': _now(), 'tags': tags or []}


def clean_pipeline(items: list[dict], use_tags: list[str]) -> list[dict]:
    """抓取管线：去重（URL）→安全过滤→脱敏→打标（技能/场景/用途）。"""
    seen: set[str] = set()
    cleaned = []
    for item in items:
        url = (item.get('url') or '').strip()
        title = _redact(_clean(item.get('title', ''), 160))
        summary = _redact(_clean(item.get('summary', '')))
        if not url or not title or url in seen:
            continue
        if _is_sensitive(f'{title} {summary}'):
            continue
        seen.add(url)
        haystack = f'{title} {summary}'.lower()
        tags = list(dict.fromkeys([*(item.get('tags') or []), *_tags_for(haystack)]))[:8]
        scenes = [scene['id'] for scene in SCENES if any(tag.lower() in haystack for tag in scene['tags'])][:3]
        cleaned.append({**item, 'title': title, 'summary': summary, 'tags': tags, 'sceneIds': scenes, 'useTags': use_tags})
    return cleaned


def _parse_xml(xml_text: str):
    try:
        return ET.fromstring(xml_text)
    except ET.ParseError:
        fixed = re.sub(r'&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)', '&amp;', xml_text)
        return ET.fromstring(fixed)


def parse_feed(xml_text: str, source_id: str, kind: str = 'inspiration') -> list[dict]:
    root = _parse_xml(xml_text)
    entries = root.findall('.//item') or root.findall('.//{http://www.w3.org/2005/Atom}entry')
    items = []
    for entry in entries[:15]:
        title = entry.findtext('title') or entry.findtext('{http://www.w3.org/2005/Atom}title') or ''
        link = entry.findtext('link') or ''
        if not link:
            link_el = entry.find('{http://www.w3.org/2005/Atom}link')
            link = link_el.get('href', '') if link_el is not None else ''
        summary = entry.findtext('description') or entry.findtext('{http://www.w3.org/2005/Atom}summary') or entry.findtext('{http://www.w3.org/2005/Atom}content') or ''
        published = entry.findtext('pubDate') or entry.findtext('{http://www.w3.org/2005/Atom}published') or entry.findtext('{http://www.w3.org/2005/Atom}updated') or ''
        if title and link:
            items.append(_item(source_id, kind, title, link, summary, published, _tags_for(title)))
    return items


class _TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = 0
        self.title = ''
        self._in_title = False
        self.parts: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'nav', 'footer', 'header', 'noscript', 'svg'):
            self.skip += 1
        if tag == 'title':
            self._in_title = True

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'nav', 'footer', 'header', 'noscript', 'svg') and self.skip:
            self.skip -= 1
        if tag == 'title':
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif not self.skip and data.strip():
            self.parts.append(data.strip())


def extract_page(html_text: str, url: str) -> dict:
    """公开网页正文抽取：优先 trafilatura，失败降级到内置解析。"""
    title, text, engine = '', '', 'builtin'
    try:
        import trafilatura

        extracted = trafilatura.extract(html_text, include_comments=False, include_tables=False)
        metadata = trafilatura.extract_metadata(html_text)
        if extracted:
            text, engine = extracted, 'trafilatura'
            title = (metadata.title if metadata else '') or ''
    except Exception:
        text = ''
    if not text:
        parser = _TextExtractor()
        parser.feed(html_text)
        title = title or parser.title.strip()
        text = '\n'.join(parser.parts)
    text = _clean(text, 4000)
    return {'title': _clean(title, 160) or url, 'url': url, 'summary': _redact(_clean(text, 200)), 'text': _redact(text), 'engine': engine, 'fetchedAt': _now()}


class SourceStore:
    """平台覆盖矩阵 + TTL 缓存 + 本地缓存文件。B 层适配器状态由 AdapterStore 提供并合并展示。"""

    def __init__(self, settings: Settings, client: httpx.AsyncClient, resolve_check: bool = False):
        self.settings = settings
        self.client = client
        self.resolve_check = resolve_check
        self.state: dict[str, dict] = {}
        for platform in PLATFORMS:
            self.state[platform['id']] = {
                **platform,
                'enabled': platform['tier'] == 'A',
                'status': 'idle' if platform['tier'] == 'A' else ('adapter' if platform['tier'] == 'B' else 'manual'),
                'lastFetchedAt': '', 'itemCount': 0, 'error': '', 'items': [], '_fetched_mono': 0.0,
                'lastSuccessAt': '', 'lastSuccessItemCount': 0, 'rsshubInstance': '',
            }
        self._load_cache()

    # ---------- 缓存文件 ----------
    def _cache_path(self) -> Path:
        path = Path(self.settings.sources_cache_file)
        return path if path.is_absolute() else Path(__file__).with_name(path.name) if path.parent == Path('.') else Path(__file__).parent / path

    def _load_cache(self) -> None:
        try:
            data = json.loads(self._cache_path().read_text(encoding='utf-8'))
            for source_id, saved in (data.get('sources') or {}).items():
                if source_id in self.state and isinstance(saved, dict):
                    self.state[source_id]['items'] = saved.get('items', [])[:30]
                    self.state[source_id]['itemCount'] = len(self.state[source_id]['items'])
                    self.state[source_id]['lastFetchedAt'] = saved.get('lastFetchedAt', '')
                    self.state[source_id]['lastSuccessAt'] = saved.get('lastSuccessAt', '') or saved.get('lastFetchedAt', '')
                    self.state[source_id]['lastSuccessItemCount'] = saved.get('lastSuccessItemCount', len(self.state[source_id]['items']))
                    self.state[source_id]['rsshubInstance'] = saved.get('rsshubInstance', '')
                    if self.state[source_id]['items']:
                        self.state[source_id]['status'] = 'cached'
        except Exception:
            pass

    def _save_cache(self) -> None:
        try:
            path = self._cache_path()
            path.parent.mkdir(parents=True, exist_ok=True)
            payload = {'savedAt': _now(), 'sources': {sid: {'items': s['items'], 'lastFetchedAt': s['lastFetchedAt'], 'lastSuccessAt': s['lastSuccessAt'], 'lastSuccessItemCount': s['lastSuccessItemCount'], 'rsshubInstance': s['rsshubInstance']} for sid, s in self.state.items() if s['items']}}
            path.write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
        except Exception:
            pass

    # ---------- 公开视图 ----------
    def catalog(self, adapters=None) -> dict:
        platforms = []
        for state in self.state.values():
            entry = {key: state[key] for key in ('id', 'platform', 'category', 'tier', 'tool', 'access', 'useTags', 'license', 'enabled', 'status', 'lastFetchedAt', 'itemCount', 'error', 'manualReason', 'adapter', 'lastSuccessAt', 'lastSuccessItemCount', 'rsshubInstance')}
            if state['tier'] == 'B' and adapters is not None:
                adapter_state = adapters.public_state(state['adapter'])
                entry['status'] = adapter_state['status']
                entry['itemCount'] = adapter_state['itemCount']
                entry['lastFetchedAt'] = adapter_state['lastFetchedAt']
                entry['error'] = adapter_state['error']
            platforms.append(entry)
        return {'platforms': platforms, 'cacheTtlSeconds': self.settings.sources_cache_ttl, 'totalPlatforms': len(platforms)}

    def all_items(self, adapters=None) -> list[dict]:
        items: list[dict] = []
        for state in self.state.values():
            if state['tier'] == 'A' and state['enabled']:
                items.extend(state['items'])
        if adapters is not None:
            items.extend(adapters.all_items())
        return items

    def summary(self) -> dict:
        return {
            'enabled': sum(1 for s in self.state.values() if s['tier'] == 'A' and s['enabled']),
            'cachedItems': sum(len(s['items']) for s in self.state.values() if s['tier'] == 'A' and s['enabled']),
            'platforms': len(self.state),
        }

    # ---------- 开关/删除/刷新 ----------
    def toggle(self, source_id: str, enabled: bool) -> dict | None:
        state = self.state.get(source_id)
        if state is None or state['tier'] != 'A':
            return None
        state['enabled'] = enabled
        state['status'] = 'disabled' if not enabled else 'idle'
        return self._public(state)

    def clear(self, source_id: str | None = None) -> dict:
        targets = [self.state[source_id]] if source_id in self.state else [s for s in self.state.values() if s['tier'] == 'A']
        cleared = 0
        for state in targets:
            cleared += len(state['items'])
            state['items'] = []
            state['itemCount'] = 0
            state['status'] = 'idle' if state['enabled'] else 'disabled'
        self._save_cache()
        return {'clearedItems': cleared}

    def _public(self, state: dict) -> dict:
        return {key: state[key] for key in ('id', 'platform', 'category', 'tier', 'tool', 'access', 'useTags', 'license', 'enabled', 'status', 'lastFetchedAt', 'itemCount', 'error', 'manualReason', 'adapter', 'lastSuccessAt', 'lastSuccessItemCount', 'rsshubInstance')}

    async def refresh(self, source_id: str | None = None, force: bool = False) -> dict:
        targets = [self.state[source_id]] if source_id in self.state else [s for s in self.state.values() if s['tier'] == 'A']
        results = []
        for state in targets:
            if state['tier'] != 'A':
                results.append({'id': state['id'], 'status': state['status'], 'itemCount': 0, 'note': 'B/C 层平台不走 A 层刷新'})
                continue
            if not state['enabled']:
                results.append({'id': state['id'], 'status': 'disabled', 'itemCount': state['itemCount']})
                continue
            age = time.monotonic() - state['_fetched_mono']
            if state['_fetched_mono'] > 0 and age < MIN_REFRESH_INTERVAL:
                results.append({'id': state['id'], 'status': state['status'], 'itemCount': state['itemCount'], 'cached': True, 'note': '限速：5 秒内不重复抓取'})
                continue
            if state['_fetched_mono'] > 0 and age < self.settings.sources_cache_ttl and not force:
                results.append({'id': state['id'], 'status': state['status'], 'itemCount': state['itemCount'], 'cached': True})
                continue
            started = time.monotonic()
            result = await self._collect(state)
            result['ms'] = round((time.monotonic() - started) * 1000)
            results.append(result)
        self._save_cache()
        return {'results': results, 'refreshedAt': _now()}

    async def _collect(self, state: dict) -> dict:
        try:
            raw_items = await self._fetch_platform(state)
            items = clean_pipeline(raw_items, state['useTags'])[:30]
            state['items'] = items
            state['itemCount'] = len(items)
            state['status'] = 'ok'
            state['error'] = ''
            state['lastFetchedAt'] = _now()
            state['lastSuccessAt'] = state['lastFetchedAt']
            state['lastSuccessItemCount'] = len(items)
            state['_fetched_mono'] = time.monotonic()
            return {'id': state['id'], 'status': 'ok', 'itemCount': len(items), 'lastSuccessAt': state['lastSuccessAt'], 'lastSuccessItemCount': len(items)}
        except Exception as error:
            state['status'] = 'degraded' if state['items'] else 'error'
            state['error'] = _clean(str(error) or error.__class__.__name__, 200)
            state['_fetched_mono'] = time.monotonic()
            return {'id': state['id'], 'status': state['status'], 'itemCount': state['itemCount'], 'error': state['error']}

    async def _fetch_platform(self, state: dict) -> list[dict]:
        kind = state['kind']
        if kind == 'rss':
            items: list[dict] = []
            for feed in state['feeds']:
                items.extend(parse_feed((await self._get(feed)).text, state['id']))
            return items
        if kind == 'rsshub':
            return await self._fetch_rsshub(state)
        collector = getattr(self, f"_api_{state['api'].replace('-', '_')}", None)
        if collector is None:
            raise RuntimeError(f"平台 {state['platform']} 无 A 层采集器")
        return await collector(state)

    async def _fetch_rsshub(self, state: dict) -> list[dict]:
        routes = state['routes']
        if state['id'] == 'rsshub':
            routes = [route.strip() for route in self.settings.rsshub_routes.split(',') if route.strip()]
        instances = self.settings.rsshub_instances()
        items: list[dict] = []
        errors: list[str] = []
        for route in routes:
            route_errors: list[str] = []
            for instance in instances:
                try:
                    response = await self._get(f"{instance}/{route.lstrip('/')}")
                    parsed = parse_feed(response.text, state['id'])
                    items.extend(parsed)
                    state['rsshubInstance'] = instance
                    route_errors = []
                    break
                except Exception as error:
                    route_errors.append(f'{instance}: {error}')
            if route_errors:
                errors.append(f"{route} 全部实例失败（{'；'.join(route_errors)}）")
        if not items and errors:
            raise RuntimeError('；'.join(errors))
        return items

    async def _get(self, url: str, params: dict | None = None, retry: bool = True, headers: dict | None = None) -> httpx.Response:
        request_headers = {'User-Agent': USER_AGENT, 'Accept': 'application/json, text/xml, */*', **(headers or {})}
        try:
            response = await self.client.get(url, params=params, headers=request_headers, timeout=httpx.Timeout(25, connect=10))
        except (httpx.TimeoutException, httpx.RemoteProtocolError, httpx.ConnectError):
            if retry:
                await asyncio.sleep(1)
                return await self._get(url, params, retry=False, headers=headers)
            raise RuntimeError('请求超时或连接被断开') from None
        except httpx.HTTPError as error:
            raise RuntimeError(f'网络错误：{error.__class__.__name__}') from None
        if response.status_code == 429:
            raise RuntimeError('平台限流（429），稍后重试')
        if response.status_code != 200:
            raise RuntimeError(f'平台返回 {response.status_code}')
        return response

    # ---------- A 层专用采集器 ----------
    async def _api_github(self, state: dict) -> list[dict]:
        response = await self._get('https://api.github.com/search/repositories', {'q': 'communication templates OR prompt library OR 面试 沟通', 'sort': 'stars', 'per_page': 10})
        return [_item('github', 'material', repo.get('full_name', ''), repo.get('html_url', ''), repo.get('description') or '', repo.get('updated_at', ''), _tags_for(repo.get('full_name', ''))) for repo in response.json().get('items', [])]

    async def _api_gitlab(self, state: dict) -> list[dict]:
        response = await self._get('https://gitlab.com/api/v4/projects', {'order_by': 'star_count', 'sort': 'desc', 'per_page': 10, 'search': 'communication'})
        return [_item('gitlab', 'material', project.get('path_with_namespace', ''), project.get('web_url', ''), project.get('description') or '', project.get('last_activity_at', '')) for project in response.json()]

    async def _api_gitee(self, state: dict) -> list[dict]:
        params = {'q': 'communication', 'per_page': 10}
        token = self.settings.gitee_access_token.get_secret_value()
        if token:
            params['access_token'] = token
        response = await self._get('https://gitee.com/api/v5/search/repositories', params)
        data = response.json()
        rows = data if isinstance(data, list) else data.get('items', [])
        if not rows:
            raise RuntimeError('Gitee 搜索接口返回空结果（无令牌时搜索受限，可配置 GITEE_ACCESS_TOKEN）')
        return [_item('gitee', 'material', repo.get('full_name', ''), repo.get('html_url', ''), repo.get('description') or '', repo.get('updated_at', '')) for repo in rows]

    async def _api_anthropic(self, state: dict) -> list[dict]:
        return await self._fetch_sitemap('https://www.anthropic.com/sitemap.xml', '/news/', state['id'])

    async def _api_sitemap(self, state: dict) -> list[dict]:
        return await self._fetch_sitemap(state['feeds'][0], state['routes'][0] if state['routes'] else '/', state['id'])

    async def _fetch_sitemap(self, url: str, path_filter: str, source_id: str) -> list[dict]:
        response = await self._get(url)
        root = _parse_xml(response.text)
        ns = {'sm': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
        items = []
        for entry in root.findall('sm:url', ns):
            loc = entry.findtext('sm:loc', '', ns)
            if path_filter not in loc:
                continue
            slug = loc.rstrip('/').rsplit('/', 1)[-1].replace('-', ' ')
            items.append(_item(source_id, 'inspiration', slug.title(), loc, '官方站点 sitemap 索引', entry.findtext('sm:lastmod', '', ns)))
            if len(items) >= 10:
                break
        if not items:
            raise RuntimeError('sitemap 中没有匹配路径的条目')
        return items

    async def _api_huggingface(self, state: dict) -> list[dict]:
        items = []
        papers = await self._get('https://huggingface.co/api/daily_papers')
        for entry in papers.json()[:8]:
            paper = entry.get('paper') or {}
            items.append(_item('huggingface', 'material', paper.get('title', ''), f"https://huggingface.co/papers/{paper.get('id', '')}", paper.get('summary', ''), entry.get('publishedAt', '')))
        models = await self._get('https://huggingface.co/api/models', {'sort': 'downloads', 'direction': -1, 'limit': 8, 'search': 'dialogue'})
        for model in models.json():
            items.append(_item('huggingface', 'material', model.get('id', ''), f"https://huggingface.co/{model.get('id', '')}", f"下载量 {model.get('downloads', 0)}", model.get('lastModified', '')))
        return items

    async def _api_mcp_registry(self, state: dict) -> list[dict]:
        response = await self._get('https://registry.modelcontextprotocol.io/v0/servers', {'limit': 15})
        items = []
        for entry in response.json().get('servers', []):
            server = entry.get('server') or entry
            items.append(_item('mcp-registry', 'material', server.get('name', ''), server.get('websiteUrl') or 'https://registry.modelcontextprotocol.io', server.get('description', ''), ''))
        return items

    async def _api_openrouter(self, state: dict) -> list[dict]:
        response = await self._get('https://openrouter.ai/api/v1/models')
        models = response.json().get('data', [])[:15]
        return [_item('openrouter', 'material', model.get('name', ''), f"https://openrouter.ai/{model.get('id', '')}", model.get('description', ''), '') for model in models]

    async def _api_arxiv(self, state: dict) -> list[dict]:
        response = await self._get('https://export.arxiv.org/api/query', {'search_query': 'all:"communication skills" OR all:"dialogue system" OR all:"negotiation"', 'start': 0, 'max_results': 10, 'sortBy': 'submittedDate', 'sortOrder': 'descending'}, retry=True)
        root = ET.fromstring(response.text)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        return [_item('arxiv', 'material', entry.findtext('atom:title', '', ns), entry.findtext('atom:id', '', ns), entry.findtext('atom:summary', '', ns), entry.findtext('atom:published', '', ns), _tags_for(entry.findtext('atom:title', '', ns))) for entry in root.findall('atom:entry', ns)]

    async def _api_semanticscholar(self, state: dict) -> list[dict]:
        headers = {}
        key = self.settings.s2_api_key.get_secret_value()
        if key:
            headers['x-api-key'] = key
        response = await self._get('https://api.semanticscholar.org/graph/v1/paper/search', {'query': 'communication skills dialogue', 'limit': 10, 'fields': 'title,abstract,url,publicationDate'}, headers=headers or None)
        return [_item('semanticscholar', 'material', paper.get('title', ''), paper.get('url', ''), paper.get('abstract') or '', paper.get('publicationDate') or '') for paper in response.json().get('data', [])]

    async def _api_openalex(self, state: dict) -> list[dict]:
        params = {'search': 'communication skills', 'per-page': 10, 'sort': 'publication_date:desc', 'mailto': 'zhiji@example.com'}
        key = self.settings.openalex_api_key.get_secret_value()
        if key:
            params['api_key'] = key
        response = await self._get('https://api.openalex.org/works', params)
        return [_item('openalex', 'material', work.get('title') or work.get('display_name', ''), work.get('doi') or work.get('id', ''), '', work.get('publication_date', '')) for work in response.json().get('results', [])]

    async def _api_crossref(self, state: dict) -> list[dict]:
        response = await self._get('https://api.crossref.org/works', {'query': 'communication skills negotiation', 'rows': 10, 'sort': 'published', 'order': 'desc'})
        items = []
        for work in response.json().get('message', {}).get('items', []):
            title = (work.get('title') or [''])[0]
            items.append(_item('crossref', 'material', title, work.get('URL', ''), '', ''))
        return items

    async def _api_hackernews(self, state: dict) -> list[dict]:
        response = await self._get('https://hn.algolia.com/api/v1/search', {'query': 'communication skills workplace interview', 'tags': 'story', 'hitsPerPage': 10})
        return [_item('hackernews', 'inspiration', hit.get('title') or '', hit.get('url') or f"https://news.ycombinator.com/item?id={hit.get('objectID', '')}", '', hit.get('created_at', ''), _tags_for(hit.get('title') or '')) for hit in response.json().get('hits', [])]

    async def _api_hn_hiring(self, state: dict) -> list[dict]:
        response = await self._get('https://hn.algolia.com/api/v1/search', {'query': 'Who is hiring', 'tags': 'story', 'hitsPerPage': 5})
        return [_item('hn-hiring', 'job', hit.get('title') or '', f"https://news.ycombinator.com/item?id={hit.get('objectID', '')}", 'HN 月度招聘帖，评论区为岗位与技能需求', hit.get('created_at', ''), ['communication', 'interview']) for hit in response.json().get('hits', [])]

    async def _api_reddit(self, state: dict) -> list[dict]:
        try:
            response = await self._get('https://www.reddit.com/r/communication/hot.json', {'limit': 10})
            items = []
            for child in response.json().get('data', {}).get('children', []):
                post = child.get('data') or {}
                items.append(_item('reddit', 'inspiration', post.get('title', ''), f"https://www.reddit.com{post.get('permalink', '')}", post.get('selftext', ''), ''))
            return items
        except RuntimeError:
            # 数据中心 IP 常被 Reddit 拦截 JSON 接口，退到公开 RSS 再试一次
            response = await self._get('https://www.reddit.com/r/communication/.rss', {'limit': 10})
            return parse_feed(response.text, 'reddit')

    async def _api_v2ex(self, state: dict) -> list[dict]:
        response = await self._get('https://www.v2ex.com/api/topics/hot.json')
        data = response.json()
        return [_item('v2ex', 'inspiration', topic.get('title', ''), topic.get('url', ''), (topic.get('node') or {}).get('title', ''), '', _tags_for(topic.get('title', ''))) for topic in (data[:15] if isinstance(data, list) else [])]

    async def _api_juejin(self, state: dict) -> list[dict]:
        response = await self.client.post('https://api.juejin.cn/recommend_api/v1/article/recommend_all_feed', json={'id_type': 2, 'sort_type': 200, 'cursor': '0', 'limit': 10}, headers={'User-Agent': USER_AGENT}, timeout=httpx.Timeout(25, connect=10))
        if response.status_code != 200:
            raise RuntimeError(f'平台返回 {response.status_code}')
        items = []
        for entry in response.json().get('data', []):
            info = (entry.get('item_info') or {}).get('article_info') or {}
            if info.get('article_id'):
                items.append(_item('juejin', 'material', info.get('title', ''), f"https://juejin.cn/post/{info['article_id']}", info.get('brief_content', ''), ''))
        return items

    async def _api_bilibili(self, state: dict) -> list[dict]:
        response = await self._get('https://api.bilibili.com/x/web-interface/search/all/v2', {'keyword': '沟通技巧'})
        data = response.json()
        if data.get('code') != 0:
            raise RuntimeError(f"Bilibili 接口返回 code={data.get('code')}（可能需要签名或风控），已降级")
        items = []
        for group in (data.get('data') or {}).get('result', []):
            if group.get('result_type') != 'video':
                continue
            for video in group.get('data', [])[:10]:
                items.append(_item('bilibili', 'material', video.get('title', ''), f"https://www.bilibili.com/video/{video.get('bvid', '')}", video.get('author', ''), '', _tags_for(video.get('title', ''))))
        return items

    async def _api_remoteok(self, state: dict) -> list[dict]:
        response = await self._get('https://remoteok.com/api')
        data = response.json()
        items = []
        for job in data[1:16] if isinstance(data, list) else []:
            tags = [str(tag) for tag in job.get('tags', [])][:8]
            items.append(_item('remoteok', 'job', f"{job.get('position', '')} @ {job.get('company', '')}", job.get('url', ''), ', '.join(tags), job.get('date', ''), tags))
        return items

    async def _api_arbeitnow(self, state: dict) -> list[dict]:
        response = await self._get('https://www.arbeitnow.com/api/job-board-api')
        return [_item('arbeitnow', 'job', f"{job.get('title', '')} @ {job.get('company_name', '')}", job.get('url', ''), ', '.join(job.get('tags') or []), '', [str(t) for t in (job.get('tags') or [])][:8]) for job in (response.json().get('data') or [])[:10]]

    async def _api_ms_learn(self, state: dict) -> list[dict]:
        response = await self._get('https://learn.microsoft.com/api/catalog/', {'locale': 'zh-cn'})
        items = []
        for module in (response.json().get('modules') or [])[:200]:
            title = module.get('title', '')
            if any(word in title for word in ('沟通', 'communication', 'Communication', '协作', '演示')):
                items.append(_item('ms-learn', 'material', title, module.get('url', ''), module.get('summary', ''), ''))
            if len(items) >= 10:
                break
        return items

    async def _api_rss(self, state: dict) -> list[dict]:
        items: list[dict] = []
        for feed in [f.strip() for f in self.settings.sources_rss_feeds.split(',') if f.strip()]:
            items.extend(parse_feed((await self._get(feed)).text, state['id']))
        return items

    async def _api_wewe(self, state: dict) -> list[dict]:
        feeds = [f.strip() for f in self.settings.wewe_rss_feeds.split(',') if f.strip()]
        if not feeds:
            raise RuntimeError('未配置 WEWE_RSS_FEEDS：请先自建 WeWe-RSS 实例并填入其 RSS 地址（见 docs/data-sources.md）')
        items: list[dict] = []
        for feed in feeds:
            items.extend(parse_feed((await self._get(feed)).text, state['id'], kind='material'))
        return items

    async def _api_ytdlp(self, state: dict) -> list[dict]:
        items: list[dict] = []
        channels = [c.strip() for c in self.settings.ytdlp_channels.split(',') if c.strip()]
        for channel in channels:
            try:
                response = await self._get('https://www.youtube.com/feeds/videos.xml', {'channel_id': channel})
                items.extend(parse_feed(response.text, state['id'], kind='material'))
            except Exception:
                continue
        binary = shutil.which('yt-dlp')
        if binary and channels:
            try:
                items.extend(await self._ytdlp_metadata(binary, channels[0]))
            except Exception:
                pass  # yt-dlp 增强失败不影响频道 RSS 结果
        if not items:
            raise RuntimeError('频道 RSS 无结果且 yt-dlp 元数据不可用')
        return items

    async def _ytdlp_metadata(self, binary: str, channel: str) -> list[dict]:
        process = await asyncio.create_subprocess_exec(
            binary, '--dump-single-json', '--flat-playlist', '--playlist-end', '5', '--no-download',
            f'https://www.youtube.com/channel/{channel}/videos',
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
        )
        stdout, _ = await asyncio.wait_for(process.communicate(), timeout=30)
        data = json.loads(stdout.decode('utf-8', 'replace'))
        return [_item('youtube', 'material', entry.get('title', ''), entry.get('url') or f"https://www.youtube.com/watch?v={entry.get('id', '')}", entry.get('channel', ''), '') for entry in data.get('entries', []) if entry.get('title')]

    # ---------- C 层：粘贴 URL 抓公开正文 ----------
    async def fetch_url(self, raw_url: str) -> dict:
        url = urlsplit(raw_url.strip())
        loopback = url.hostname in ('localhost', '127.0.0.1')
        if url.scheme not in ('https', 'http') or not url.hostname or url.username or url.password:
            raise ValueError('只支持公开 http/https 网页地址')
        if url.scheme == 'http' and not loopback:
            raise ValueError('明文 HTTP 只允许本机地址，公开网页请用 HTTPS')
        try:
            literal = ipaddress.ip_address(url.hostname)
            if literal.is_private and not literal.is_loopback:
                raise ValueError('不抓取内网地址')
        except ValueError:
            pass
        if self.resolve_check and not loopback:
            infos = await asyncio.to_thread(socket.getaddrinfo, url.hostname, 443, proto=socket.IPPROTO_TCP)
            for info in infos:
                if ipaddress.ip_address(info[4][0]).is_private:
                    raise ValueError('目标解析到内网地址，已拒绝')
        response = await self._get(raw_url.strip())
        content_type = response.headers.get('content-type', '')
        if 'html' not in content_type and 'text' not in content_type:
            raise ValueError(f'只抓取网页文本，目标类型为 {content_type or "未知"}')
        if len(response.content) > 512_000:
            raise ValueError('网页内容超过 512KB 抓取上限')
        return extract_page(response.text, raw_url.strip())

    # ---------- 洞察（分频道） ----------
    def insights(self, adapters=None) -> dict:
        items = self.all_items(adapters)
        today = datetime.now(timezone.utc).date().isoformat()
        # 频道按来源轮转混排：A 层条目先入库时不能把 B 层适配器条目挤出前 10。
        by_source: dict[str, list[dict]] = {}
        for item in sorted(items, key=lambda entry: entry.get('fetchedAt') or '', reverse=True):
            by_source.setdefault(item.get('sourceId') or '', []).append(item)
        diversified: list[dict] = []
        queues = list(by_source.values())
        while queues:
            for queue in queues:
                diversified.append(queue.pop(0))
            queues = [queue for queue in queues if queue]
        channels: dict[str, list[dict]] = {}
        for item in diversified:
            for tag in item.get('useTags') or []:
                channels.setdefault(tag, []).append(item)
        channels = {tag: channel_items[:10] for tag, channel_items in channels.items()}
        inspiration_pool = channels.get('表达素材') or channels.get('热点话题') or items
        daily = inspiration_pool[sum(ord(char) for char in today) % len(inspiration_pool)] if inspiration_pool else None
        scene_materials: dict[str, list[dict]] = {}
        for scene in SCENES:
            matched = [item for item in items if scene['id'] in (item.get('sceneIds') or [])]
            if matched:
                scene_materials[scene['id']] = matched[:3]
        job_counts: dict[str, int] = {}
        for item in items:
            if item['kind'] != 'job':
                continue
            words = {*(item.get('tags') or []), *_tags_for(f"{item['title']} {item['summary']}")}
            for word in words:
                job_counts[word] = job_counts.get(word, 0) + 1
        job_signals = [{'skill': word, 'count': count} for word, count in sorted(job_counts.items(), key=lambda pair: -pair[1])][:15]
        return {
            'date': today,
            'dailyInspiration': daily,
            'channels': channels,
            'sceneMaterials': scene_materials,
            'jobSignals': job_signals,
            'totalItems': len(items),
            'note': '素材来自公开平台并标注出处，热点已过滤政治/敏感话题；无缓存时本地场景库仍完整可用。' if items else '尚无外部素材缓存：本地场景库完整可用，可在数据源页刷新公开数据。',
        }


async def refresh_quietly(store: SourceStore) -> None:
    try:
        await asyncio.wait_for(store.refresh(), timeout=60)
    except Exception:
        pass
