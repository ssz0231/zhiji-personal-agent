"""B 层用户授权适配器：需登录态平台的真实客户端。

知己本体不内置绕过登录/验证码/反爬的代码。用户在本机自行部署开源工具后，
知己按各工具的真实接口调用其公开内容搜索：
- douyin: Evil0ctal/Douyin_TikTok_Download_API 自托管 HTTP API（抖音/TikTok）
- cn-scraper: goesByhc/cn-scraper-mcp 的 MCP stdio 协议（小红书/微博/知乎/豆瓣/B站等）
- mediacrawler: lewis-007/MediaCrawler fork 本地输出文件接入（原仓库已停维护删码）
- twscrape: twscrape 库（X，用户自备账号 cookie，有封号风险）
- boss: boss-zhipin-scraper 输出文件接入（仅岗位信号，绝不自动投递）
默认全部关闭；启用需逐个确认风险（acknowledged=True），未确认不发任何请求。
凭据只保存在后端进程内存（本机），不写仓库、不进导出与日志。
"""

import asyncio
import json
import os
import time
from pathlib import Path

import httpx

from config import Settings
from sources import _clean, _item, _now, _tags_for, clean_pipeline

ADAPTER_DEFS = [
    {
        'id': 'douyin', 'name': '抖音/TikTok 适配器', 'platforms': ['douyin', 'tiktok'],
        'tool': 'Evil0ctal/Douyin_TikTok_Download_API', 'repo': 'https://github.com/Evil0ctal/Douyin_TikTok_Download_API',
        'stars': 21878, 'maintenance': '活跃维护', 'license': 'MIT（部署前请复核仓库 LICENSE）',
        'risk': '自托管 API 需用户自备抖音 cookie（部分接口）；请遵守抖音/TikTok 平台条款，只抓公开内容并限速，账号风险由用户自行承担。',
        'userSteps': ['克隆 Douyin_TikTok_Download_API 并按其 README 用 Docker 或本地启动（默认端口按部署配置）', '在知己数据源页填适配器地址（如 http://localhost:8080）并确认风险', '如接口要求 cookie，按工具文档在本机配置，不要把 cookie 发给任何人'],
        'useTags': ['热点话题', '表达素材'],
    },
    {
        'id': 'cn-scraper', 'name': '中文平台 MCP 适配器', 'platforms': ['xiaohongshu', 'xhs-video', 'douban', 'weibo', 'zhihu-search'],
        'tool': 'goesByhc/cn-scraper-mcp', 'repo': 'https://github.com/goesByhc/cn-scraper-mcp',
        'stars': 92, 'maintenance': '活跃维护（2026-12-12 实测 PyPI 0.5.0；豆瓣搜索需打补丁，见 docs/patches/）', 'license': 'MIT',
        'risk': '登录可选：微博热搜与豆瓣搜索免登录可抓，微博搜索未登录时自动回退热搜关键词过滤，知乎热榜/日报由 A 层免登录覆盖；登录只解锁知乎/小红书/微博的关键词搜索深度。小红书搜索需本地 Chrome+cookie 且数据中心 IP 被平台拦截（需住宅 IP/本机 Chrome），不登录时经手动导入 URL 补充；登录在平台官方页面完成，cookie 只存本机 ~/.cn-scraper-cookies；只抓公开内容，账号风险由用户承担。',
        'userSteps': ['pip install cn-scraper-mcp（实测 0.5.0）', '豆瓣：按 docs/patches/cn-scraper-douban-search-fix.patch 给已安装包打补丁（上游未修复前）', '免登录即可用微博热搜（搜索自动回退热搜过滤）与豆瓣搜索；知乎热榜/日报走 A 层免登录源', '想解锁搜索深度时（可选）：用 guided_login(platform=weibo/zhihu/xiaohongshu) 在官方页面扫码/登录（需本机 Chrome，cookie 只存本机）', '在知己数据源页确认风险后启用；知己通过 MCP stdio 协议调用其搜索工具'],
        'useTags': ['热点话题', '表达素材', '场景素材'],
    },
    {
        'id': 'mediacrawler', 'name': 'MediaCrawler 文件接入', 'platforms': ['kuaishou'],
        'tool': 'lewis-007/MediaCrawler（fork）', 'repo': 'https://github.com/lewis-007/MediaCrawler',
        'stars': 518, 'maintenance': '原仓库 NanmiCoder/MediaCrawler（★72034）已永久停止维护且代码已删除；选用 fork lewis-007（★518，星数高于 jun5764/MediaCrawler-new ★48）', 'license': '原项目为非商业许可倾向，部署前必须复核 fork 仓库 LICENSE',
        'risk': '需用户扫码登录目标平台；只抓公开内容并限速；平台条款与账号风险由用户承担。知己只读取其本地输出文件，不代为登录。',
        'userSteps': ['克隆 fork 并按其 README 安装依赖', '用自己的账号扫码登录后运行抓取（关键词：沟通技巧/职场沟通）', '在知己数据源页填输出目录并确认风险，知己读取 JSON/JSONL 输出'],
        'useTags': ['热点话题', '表达素材'],
    },
    {
        'id': 'twscrape', 'name': 'X 适配器', 'platforms': ['x'],
        'tool': 'twscrape', 'repo': 'https://github.com/vladkens/twscrape',
        'stars': 0, 'maintenance': '仍在维护（2026-11 有版）；snscrape/Twint/Nitter 已死，twikit 停滞', 'license': 'MIT',
        'risk': '必须自备 X 账号 cookie；2026-11 有账号被封报告，封号风险真实存在。只抓公开帖子并严格限速；介意风险请改用 X 官方付费 API 或手动导入。',
        'userSteps': ['pip install twscrape', '用 twscrape CLI 添加自己的 X 账号（cookie 只存本机 accounts.db）', '在知己数据源页填 accounts.db 路径并确认封号风险后启用'],
        'useTags': ['热点话题', '工具动态'],
    },
    {
        'id': 'boss', 'name': 'Boss 岗位信号接入', 'platforms': ['boss'],
        'tool': 'eatmoreduck/boss-zhipin-scraper', 'repo': 'https://github.com/eatmoreduck/boss-zhipin-scraper',
        'stars': 1876, 'maintenance': '社区维护', 'license': '部署前请复核仓库 LICENSE',
        'risk': '复用用户浏览器登录态抓岗位；知己只做岗位与面试技能信号聚合，绝不自动投递、不自动沟通；账号与平台条款风险由用户承担。',
        'userSteps': ['按工具 README 在本机运行抓取（复用自己的浏览器登录态）', '在知己数据源页填输出文件/目录并确认风险', '知己只读取岗位标题、薪资区间与技能词做信号统计'],
        'useTags': ['岗位与面试信号'],
    },
]

BY_ID = {definition['id']: definition for definition in ADAPTER_DEFS}
MIN_FETCH_INTERVAL = 10.0


class AdapterStore:
    def __init__(self, settings: Settings, client: httpx.AsyncClient):
        self.settings = settings
        self.client = client
        self.state: dict[str, dict] = {}
        for definition in ADAPTER_DEFS:
            self.state[definition['id']] = {
                **definition, 'enabled': False, 'acknowledged': False, 'status': 'disabled',
                'baseUrl': '', 'outputDir': '', 'accountsDb': '', 'token': '',
                'lastFetchedAt': '', 'itemCount': 0, 'error': '', 'items': [], '_fetched_mono': 0.0,
            }

    def public_state(self, adapter_id: str) -> dict:
        state = self.state.get(adapter_id)
        if state is None:
            return {'status': 'unknown', 'itemCount': 0, 'lastFetchedAt': '', 'error': '适配器不存在'}
        return {'status': state['status'], 'itemCount': state['itemCount'], 'lastFetchedAt': state['lastFetchedAt'], 'error': state['error']}

    def catalog(self) -> dict:
        adapters = []
        for state in self.state.values():
            adapters.append({key: state[key] for key in ('id', 'name', 'platforms', 'tool', 'repo', 'stars', 'maintenance', 'license', 'risk', 'userSteps', 'useTags', 'enabled', 'acknowledged', 'status', 'lastFetchedAt', 'itemCount', 'error')})
        return {'adapters': adapters}

    def all_items(self) -> list[dict]:
        items: list[dict] = []
        for state in self.state.values():
            if state['enabled']:
                items.extend(state['items'])
        return items

    def enable(self, adapter_id: str, acknowledged: bool, base_url: str = '', output_dir: str = '', accounts_db: str = '', token: str = '') -> dict:
        state = self.state.get(adapter_id)
        if state is None:
            raise KeyError(adapter_id)
        if not acknowledged:
            raise PermissionError('启用适配器前必须逐个确认风险说明')
        state.update({'enabled': True, 'acknowledged': True, 'status': 'idle', 'error': ''})
        if base_url:
            state['baseUrl'] = base_url.rstrip('/')
        if output_dir:
            state['outputDir'] = output_dir
        if accounts_db:
            state['accountsDb'] = accounts_db
        if token:
            state['token'] = token  # 仅进程内存，不落盘、不进日志与导出
        return self.public_state(adapter_id) | {'id': adapter_id, 'enabled': True}

    def disable(self, adapter_id: str) -> dict:
        state = self.state.get(adapter_id)
        if state is None:
            raise KeyError(adapter_id)
        state.update({'enabled': False, 'status': 'disabled', 'token': ''})
        return {'id': adapter_id, 'enabled': False, 'status': 'disabled'}

    def clear(self, adapter_id: str) -> dict:
        state = self.state.get(adapter_id)
        if state is None:
            raise KeyError(adapter_id)
        cleared = len(state['items'])
        state['items'] = []
        state['itemCount'] = 0
        return {'id': adapter_id, 'clearedItems': cleared}

    async def fetch(self, adapter_id: str, query: str = '沟通技巧') -> dict:
        state = self.state.get(adapter_id)
        if state is None:
            raise KeyError(adapter_id)
        if not state['enabled'] or not state['acknowledged']:
            return {'id': adapter_id, 'status': 'disabled', 'itemCount': 0, 'error': '适配器未启用或未确认风险，未发任何请求'}
        age = time.monotonic() - state['_fetched_mono']
        if state['_fetched_mono'] > 0 and age < MIN_FETCH_INTERVAL:
            return {'id': adapter_id, 'status': state['status'], 'itemCount': state['itemCount'], 'cached': True, 'note': '限速：10 秒内不重复抓取'}
        started = time.monotonic()
        try:
            raw = await getattr(self, f'_fetch_{adapter_id.replace("-", "_")}')(state, query)
            items = clean_pipeline(raw, state['useTags'])[:60]
            state['items'] = items
            state['itemCount'] = len(items)
            state['status'] = 'ok'
            state['error'] = ''
            state['lastFetchedAt'] = _now()
            state['_fetched_mono'] = time.monotonic()
            result = {'id': adapter_id, 'status': 'ok', 'itemCount': len(items), 'ms': round((time.monotonic() - started) * 1000)}
            tool_errors = state.pop('_tool_errors', [])
            if tool_errors:
                result['toolErrors'] = tool_errors
                state['error'] = _clean('；'.join(tool_errors), 240)
            notes = state.pop('_tool_notes', [])
            if notes:
                result['notes'] = notes
            method = state.pop('_fetch_method', '')
            if method:
                result['method'] = method
            return result
        except Exception as error:
            state['status'] = 'degraded' if state['items'] else 'error'
            state['error'] = _clean(str(error) or error.__class__.__name__, 240)
            state['_fetched_mono'] = time.monotonic()
            return {'id': adapter_id, 'status': state['status'], 'itemCount': state['itemCount'], 'error': state['error'], 'ms': round((time.monotonic() - started) * 1000)}

    # ---------- Douyin_TikTok_Download_API 真实 HTTP 客户端 ----------
    async def _fetch_douyin(self, state: dict, query: str) -> list[dict]:
        base = state['baseUrl'] or self.settings.douyin_api_base_url
        headers = {'Authorization': f"Bearer {state['token']}"} if state['token'] else {}
        items: list[dict] = []
        errors: list[str] = []
        try:
            response = await self.client.get(f'{base}/api/douyin/web/fetch_video_search_result', params={'keyword': query, 'offset': 0, 'count': 10}, headers=headers, timeout=httpx.Timeout(25, connect=8))
            if response.status_code != 200:
                raise RuntimeError(f'搜索接口返回 {response.status_code}')
            data = response.json().get('data') or {}
            for aweme in data.get('aweme_list') or []:
                info = aweme.get('aweme_info') or aweme
                items.append(_item('douyin', 'material', info.get('desc', ''), f"https://www.douyin.com/video/{info.get('aweme_id', '')}", (info.get('author') or {}).get('nickname', ''), '', _tags_for(info.get('desc', ''))))
        except Exception as error:
            errors.append(f'视频搜索：{error}')
        try:
            response = await self.client.get(f'{base}/api/douyin/web/fetch_hot_search_result', headers=headers, timeout=httpx.Timeout(25, connect=8))
            if response.status_code == 200:
                data = response.json().get('data') or {}
                for word in (data.get('word_list') or [])[:10]:
                    items.append(_item('douyin', 'inspiration', word.get('word', ''), 'https://www.douyin.com/hot', f"热度 {word.get('hot_value', '')}", '', _tags_for(word.get('word', ''))))
        except Exception as error:
            errors.append(f'热搜：{error}')
        if not items:
            raise RuntimeError('；'.join(errors) or '适配器无返回（请确认 Douyin_TikTok_Download_API 已在本机启动）')
        return items

    # ---------- cn-scraper-mcp 真实 MCP stdio 客户端 ----------
    _LOGIN_ERROR_HINTS = ('登录', 'login', 'SUB', 'cookie', 'Cookie', '未登录', 'login_expired', 'XHS_LOGIN')

    @classmethod
    def _is_login_error(cls, error: Exception) -> bool:
        return any(hint in str(error) for hint in cls._LOGIN_ERROR_HINTS)

    @staticmethod
    def _hotlist_keyword_fallback(hot_items: list[dict], query: str) -> list[dict]:
        """微博搜索免登录回退：热搜条目按关键词命中优先、其余按热度排序，并标注方法。"""
        keywords = [word for word in (query or '').split() if word] + ['沟通', '面试', '职场', '表达', '拒绝', '谈判', '汇报', '求职']

        def heat(item: dict) -> int:
            import re as _re

            match = _re.search(r'热度\s*(\d+)', item.get('summary') or '')
            return int(match.group(1)) if match else 0

        def matched(item: dict) -> bool:
            haystack = f"{item.get('title', '')} {item.get('summary', '')}"
            return any(word in haystack for word in keywords)

        ordered = sorted(hot_items, key=lambda item: (not matched(item), -heat(item)))
        return [{**item, 'method': 'hotlist_keyword_fallback', 'tags': list(dict.fromkeys([*(item.get('tags') or []), '微博热搜关键词过滤']))} if matched(item) else {**item, 'method': 'hotlist_keyword_fallback'} for item in ordered]

    async def _fetch_cn_scraper(self, state: dict, query: str) -> list[dict]:
        command = [part for part in self.settings.cn_scraper_mcp_command.split() if part]
        if not command:
            raise RuntimeError('未配置 CN_SCRAPER_MCP_COMMAND')
        tools = [
            ('weibo_hot_list', {}),
            ('weibo_search', {'keyword': query, 'limit': 10}),
            ('zhihu_hot_list', {}),
            ('zhihu_search', {'keyword': query, 'limit': 10}),
            ('douban_search', {'keyword': query, 'limit': 10}),
            ('xiaohongshu_search', {'keyword': query, 'limit': 10}),
        ]
        items: list[dict] = []
        errors: list[str] = []
        notes: list[str] = []
        hot_items: list[dict] = []
        weibo_search_login_blocked = False
        for tool_name, arguments in tools:
            try:
                payload = await self._mcp_call(command, tool_name, arguments)
                parsed = self._parse_mcp_payload(payload, tool_name)
                if tool_name == 'weibo_hot_list':
                    hot_items = parsed
                items.extend(parsed)
            except Exception as error:
                if tool_name == 'weibo_search' and self._is_login_error(error):
                    # 登录可选：微博搜索未登录不是硬错误，下面用热搜关键词过滤回退
                    weibo_search_login_blocked = True
                    continue
                errors.append(f'{tool_name}：{error}')
        if weibo_search_login_blocked and hot_items:
            fallback = self._hotlist_keyword_fallback(hot_items, query)
            items = [item for item in items if item.get('sourceId') != 'weibo'] + fallback
            state['_fetch_method'] = 'hotlist_keyword_fallback'
            notes.append('微博搜索未登录：已回退热搜关键词过滤（method=hotlist_keyword_fallback），登录可解锁搜索深度')
        elif weibo_search_login_blocked:
            errors.append('weibo_search：需要登录，且同轮热搜无结果可回退')
        state['_tool_errors'] = errors
        state['_tool_notes'] = notes
        if not items:
            raise RuntimeError('；'.join(errors) or 'MCP 工具无返回')
        return items

    async def _mcp_call(self, command: list[str], tool_name: str, arguments: dict) -> dict:
        # cn-scraper-mcp 依赖的 httpx 在 NO_PROXY 含裸 IPv6 条目（如 ::1）时会崩溃；
        # 子进程只传净化后的 NO_PROXY，代理变量本身保留。
        env = {**os.environ, 'NO_PROXY': 'localhost,127.0.0.1', 'no_proxy': 'localhost,127.0.0.1'}
        process = await asyncio.create_subprocess_exec(*command, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, env=env)
        try:
            async def send(message: dict) -> None:
                process.stdin.write((json.dumps(message) + '\n').encode())
                await process.stdin.drain()

            async def read_response(expected_id: int) -> dict:
                while True:
                    line = await asyncio.wait_for(process.stdout.readline(), timeout=40)
                    if not line:
                        raise RuntimeError('MCP 服务无响应（进程已退出）')
                    try:
                        message = json.loads(line.decode('utf-8', 'replace'))
                    except json.JSONDecodeError:
                        continue
                    if message.get('id') == expected_id:
                        return message

            await send({'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {'protocolVersion': '2024-11-05', 'capabilities': {}, 'clientInfo': {'name': 'zhiji', 'version': '0.4.0'}}})
            init = await read_response(1)
            if 'error' in init:
                raise RuntimeError(f"MCP 初始化失败：{init['error']}")
            await send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
            await send({'jsonrpc': '2.0', 'id': 2, 'method': 'tools/call', 'params': {'name': tool_name, 'arguments': arguments}})
            response = await read_response(2)
            if 'error' in response:
                raise RuntimeError(f"MCP 工具错误：{response['error']}")
            return response.get('result') or {}
        finally:
            try:
                process.stdin.close()
            except Exception:
                pass
            try:
                await asyncio.wait_for(process.wait(), timeout=5)
            except Exception:
                process.kill()

    def _parse_mcp_payload(self, payload: dict, tool_name: str) -> list[dict]:
        platform = {
            'xiaohongshu_search': 'xiaohongshu', 'weibo_hot_list': 'weibo', 'weibo_search': 'weibo',
            'zhihu_search': 'zhihu', 'zhihu_hot_list': 'zhihu', 'douban_search': 'douban',
        }.get(tool_name, 'cn-scraper')
        # 真实工具（cn-scraper-mcp 0.5.0）把结构化结果放在 structuredContent，
        # 登录/风控错误以 {error, hint} 或 {ok:false, error:{code,message,hint}} 返回；
        # 旧 mock 只给 content 文本，两种形状都兼容。
        datasets: list = []
        structured = payload.get('structuredContent')
        if isinstance(structured, (dict, list)):
            datasets.append(structured)
        for block in payload.get('content', []):
            if block.get('type') != 'text':
                continue
            try:
                datasets.append(json.loads(block.get('text', '')))
            except json.JSONDecodeError:
                continue
        items: list[dict] = []
        seen_urls: set[str] = set()
        for data in datasets:
            if isinstance(data, dict):
                error = data.get('error')
                action = data.get('action_required') or (error.get('action_required') if isinstance(error, dict) else None)
                if data.get('ok') is False and isinstance(error, dict):
                    hint = error.get('hint') or ''
                    raise RuntimeError(_clean(f"{error.get('code', 'PLATFORM_ERROR')}：{error.get('message', '')} {hint}", 200))
                if isinstance(error, str) and error:
                    raise RuntimeError(_clean(f"{error} {data.get('hint', '')}", 200))
                if data.get('error_code') or data.get('state') == 'login_expired':
                    raise RuntimeError(_clean(f"{data.get('error_code', 'LOGIN_EXPIRED')}：{data.get('error_message', '登录态失效')}", 200))
                if action:
                    raise RuntimeError(_clean(f"ACTION_REQUIRED：{action}", 200))
                rows = data.get('items') or data.get('results') or data.get('data') or []
            else:
                rows = data
            for row in rows[:15] if isinstance(rows, list) else []:
                if not isinstance(row, dict):
                    continue
                title = row.get('title') or row.get('word') or row.get('name') or row.get('note') or row.get('desc') or ''
                url = row.get('url') or row.get('link') or row.get('note_url') or ''
                if not title or not url or url in seen_urls:
                    continue
                seen_urls.add(url)
                summary = row.get('summary') or row.get('desc') or row.get('abstract') or row.get('card_subtitle') or ''
                if platform == 'weibo' and row.get('num'):
                    summary = f"热度 {row['num']} {summary}".strip()
                items.append(_item(platform, 'inspiration', title, url, summary, str(row.get('time') or row.get('created_at') or ''), _tags_for(title)))
        return items

    # ---------- MediaCrawler / Boss 文件接入 ----------
    def _read_output_files(self, directory: str) -> list[dict]:
        root = Path(directory)
        if not root.exists():
            raise RuntimeError(f'输出目录不存在：{directory}（请先按操作清单在本机运行抓取工具）')
        rows: list[dict] = []
        files = sorted([*root.rglob('*.json'), *root.rglob('*.jsonl')])[:20]
        if not files:
            raise RuntimeError('输出目录中没有 JSON/JSONL 文件（请先运行抓取工具完成一次抓取）')
        for path in files:
            try:
                text = path.read_text(encoding='utf-8', errors='replace')[:2_000_000]
                if path.suffix == '.jsonl':
                    rows.extend(json.loads(line) for line in text.splitlines() if line.strip())
                else:
                    data = json.loads(text)
                    rows.extend(data if isinstance(data, list) else [data])
            except Exception:
                continue
        return rows[:200]

    async def _fetch_mediacrawler(self, state: dict, query: str) -> list[dict]:
        directory = state['outputDir'] or self.settings.mediacrawler_output_dir
        if not directory:
            raise RuntimeError('未配置 MediaCrawler 输出目录：请先在本机运行 fork 完成抓取，再填输出目录')
        rows = await asyncio.to_thread(self._read_output_files, directory)
        items = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            title = row.get('title') or row.get('desc') or row.get('content') or ''
            url = row.get('note_url') or row.get('url') or row.get('detail_url') or ''
            if title and url:
                items.append(_item('kuaishou', 'inspiration', title, url, row.get('desc') or '', str(row.get('time') or ''), _tags_for(title)))
        if not items:
            raise RuntimeError('输出文件中没有可识别的公开内容条目')
        return items

    async def _fetch_boss(self, state: dict, query: str) -> list[dict]:
        directory = state['outputDir'] or self.settings.mediacrawler_output_dir
        if not directory:
            raise RuntimeError('未配置 Boss 抓取输出目录：请先在本机运行 boss-zhipin-scraper，再填输出目录（仅岗位信号，不自动投递）')
        rows = await asyncio.to_thread(self._read_output_files, directory)
        items = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            title = row.get('jobName') or row.get('title') or row.get('position') or ''
            company = row.get('brandName') or row.get('company') or ''
            salary = row.get('salaryDesc') or row.get('salary') or ''
            url = row.get('url') or row.get('job_url') or 'https://www.zhipin.com'
            skills = row.get('skills') or row.get('skill') or []
            if title:
                items.append(_item('boss', 'job', f'{title} @ {company}' if company else title, url, salary, '', [str(skill) for skill in skills][:8] if isinstance(skills, list) else _tags_for(title)))
        if not items:
            raise RuntimeError('输出文件中没有可识别的岗位条目')
        return items

    # ---------- twscrape 真实客户端 ----------
    async def _fetch_twscrape(self, state: dict, query: str) -> list[dict]:
        db_path = state['accountsDb'] or self.settings.twscrape_accounts_db
        if not db_path:
            raise RuntimeError('未配置 twscrape accounts.db：请先用 twscrape CLI 添加自己的 X 账号（有封号风险，见风险说明）')
        try:
            from twscrape import API, gather
        except ImportError:
            raise RuntimeError('后端环境未安装 twscrape：pip install twscrape') from None
        api = API(db_path)
        accounts = await api.pool.get_all()
        if not accounts:
            raise RuntimeError('twscrape accounts.db 中没有可用账号：请先添加自己的 X 账号（有封号风险）')
        tweets = await gather(api.search(query, limit=10))
        return [_item('x', 'inspiration', tweet.rawContent[:160], tweet.url, '', tweet.date.isoformat() if tweet.date else '', _tags_for(tweet.rawContent)) for tweet in tweets]
