import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import create_app
from config import Settings
from engine import ApiFault, Engine
from models import CoachingRequest
from scenes import SCENES
from sources import SourceStore

TOKEN = 'test_access_token_' + 'a' * 32
KEY = 'synthetic_provider_key'
SAMPLE = {'id': 'sample1', 'text': '本人样本独特文本甲', 'source': 'manual', 'createdAt': '2026-12-12'}


def settings(**values):
    return Settings(_env_file=None, app_access_token=TOKEN, deepseek_api_key=KEY, **values)


def coaching_payload(scopes=None, version='ai-v2', disclosure='mention', background='背景独特文本乙', scene_id='work-interview', selection='deepseek:deepseek-flash', provider='deepseek'):
    consent = {'accepted': True, 'version': version, 'provider': provider, 'purpose': 'coaching'}
    if scopes is not None:
        consent['scopes'] = scopes
    return {
        'selection': selection, 'consent': consent,
        'text': '对方：请介绍一下你自己。', 'scene': '职场', 'sceneId': scene_id, 'goal': 'connect',
        'profile': {'name': '', 'tone': 'natural', 'short': True, 'boundary': '不夸大经历', 'background': background, 'disclosure': disclosure, 'samples': [SAMPLE]},
    }


def valid_output():
    return {'decision': 'reply', 'explanation': '用具体例子回答。', 'tip': '例子胜过形容词。', 'candidates': [{'id': 'natural', 'text': '我用一个项目例子说明。', 'reason': '具体可信。'}], 'recommendedId': 'natural', 'safety': False, 'sourceIds': ['sample1']}


def model_response(content=None):
    return httpx.Response(200, json={'choices': [{'finish_reason': 'stop', 'message': {'content': json.dumps(content or valid_output(), ensure_ascii=False)}}], 'usage': {'total_tokens': 12}})


# ---------- 场景库 ----------

def test_scene_library_covers_high_frequency_scenes():
    ids = {scene['id'] for scene in SCENES}
    for required in ('work-report', 'work-interview', 'work-negotiate', 'work-apologize', 'work-followup', 'work-overtime', 'work-cross-team'):
        assert required in ids
    for scene in SCENES:
        assert set(scene['templates']) == {'natural', 'gentle', 'direct'}
        assert scene['guidance'] and scene['caution'] and scene['practice']['example']


def test_scene_files_consistent_between_backend_and_mobile():
    mobile = Path(__file__).resolve().parents[3] / 'apps' / 'mobile' / 'src' / 'scenes.json'
    if not mobile.exists():
        pytest.skip('移动端场景文件不在仓库布局内')
    backend = Path(__file__).resolve().parents[1] / 'scenes.json'
    assert json.loads(backend.read_text(encoding='utf-8')) == json.loads(mobile.read_text(encoding='utf-8'))


# ---------- 细粒度同意 ----------

@pytest.mark.asyncio
async def test_style_scope_off_keeps_samples_out_of_model_request():
    sent = []
    def handler(req):
        sent.append(req.content.decode())
        return model_response({**valid_output(), 'sourceIds': []})
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await Engine(settings(), client).coaching(CoachingRequest.model_validate(
            coaching_payload(scopes={'conversation': True, 'style': False, 'background': True})))
    assert '本人样本独特文本甲' not in ''.join(sent)
    assert result['origin'] == 'ai'


@pytest.mark.asyncio
async def test_background_scope_off_overrides_mention_disclosure():
    sent = []
    def handler(req):
        sent.append(req.content.decode())
        return model_response()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        await Engine(settings(), client).coaching(CoachingRequest.model_validate(
            coaching_payload(scopes={'conversation': True, 'style': True, 'background': False}, disclosure='mention')))
    assert '背景独特文本乙' not in ''.join(sent)


@pytest.mark.asyncio
async def test_conversation_scope_off_rejects_without_model_call():
    calls = []
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: calls.append(req))) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(), client).coaching(CoachingRequest.model_validate(
                coaching_payload(scopes={'conversation': False, 'style': True, 'background': True})))
    assert fault.value.code == 'consent_required'
    assert calls == []


@pytest.mark.asyncio
async def test_ai_v1_consent_remains_compatible_and_scene_guide_injected():
    sent = []
    def handler(req):
        sent.append(json.loads(req.content))
        return model_response()
    payload = coaching_payload(version='ai-v1')
    payload['consent'].pop('scopes', None)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await Engine(settings(), client).coaching(CoachingRequest.model_validate(payload))
    user_payload = json.loads(sent[0]['messages'][1]['content'])
    assert user_payload['sceneGuide']['label'] == '面试表达'
    assert '本人样本独特文本甲' in json.dumps(user_payload, ensure_ascii=False)
    assert any('场景：面试表达' in source for source in result['sources'])


# ---------- Ollama ----------

@pytest.mark.asyncio
async def test_ollama_unconfigured_is_explicit_and_offline():
    calls = []
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: calls.append(req))) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(), client).coaching(CoachingRequest.model_validate(
                coaching_payload(selection='ollama:unconfigured', provider='ollama')))
    assert fault.value.code == 'provider_not_configured'
    assert calls == []


@pytest.mark.asyncio
async def test_ollama_configured_uses_loopback_openai_compat():
    sent = []
    def handler(req):
        sent.append(req)
        return model_response()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await Engine(settings(ollama_models='qwen2.5:7b'), client).coaching(CoachingRequest.model_validate(
            coaching_payload(selection='ollama:qwen2.5:7b', provider='ollama')))
    assert result['provider'] == 'ollama'
    assert str(sent[0].url) == 'http://localhost:11434/v1/chat/completions'
    assert 'authorization' not in sent[0].headers


def test_ollama_url_rejects_remote_plain_http():
    with pytest.raises(ValueError):
        settings(ollama_base_url='http://192.168.1.10:11434/v1')
    assert settings(ollama_base_url='https://ollama.example.com/v1').ollama_base_url.startswith('https://')


# ---------- 健康与请求 ID ----------

def test_health_reports_providers_without_secrets_and_request_id_header():
    with TestClient(create_app(settings(), httpx.MockTransport(lambda req: model_response()))) as client:
        response = client.get('/health')
        assert response.status_code == 200
        body = response.json()
        assert body['version'] == '0.5.0'
        assert body['providers'] == {'deepseek': {'configured': True}, 'bailian': {'configured': False}, 'ollama': {'configured': False}}
        assert KEY not in response.text and TOKEN not in response.text
        assert response.headers.get('x-request-id')
        scenes = client.get('/api/scenes', headers={'Authorization': 'Bearer ' + TOKEN})
        assert scenes.status_code == 200 and len(scenes.json()['scenes']) >= 12


# ---------- 全平台数据源 ----------

from adapters import AdapterStore
from platforms import PLATFORMS
from sources import SourceStore, clean_pipeline, extract_page


def test_platform_matrix_covers_all_categories_without_omission():
    ids = {p['id'] for p in PLATFORMS}
    for required in ('weibo', 'zhihu', 'xiaohongshu', 'douban', 'tieba', 'v2ex', 'jike', 'juejin', 'csdn', 'segmentfault', 'sspai', 'kr36', 'huxiu', 'infoq', 'wechat',
                     'bilibili', 'douyin', 'kuaishou', 'ixigua', 'x', 'reddit', 'hackernews', 'threads', 'instagram', 'facebook', 'linkedin', 'producthunt',
                     'youtube', 'tiktok', 'vimeo', 'boss', 'lagou', 'liepin', 'hn-hiring', 'remoteok', 'arbeitnow', 'wellfound',
                     'github', 'gitlab', 'gitee', 'huggingface', 'mcp-registry', 'openrouter', 'arxiv', 'semanticscholar', 'openalex', 'crossref',
                     'ms-learn', 'deeplearning', 'coursera-edx', 'news-openai', 'news-anthropic', 'news-deepmind', 'news-langchain', 'news-qbitai', 'news-jiqizhixin'):
        assert required in ids, required
    for platform in PLATFORMS:
        assert platform['tier'] in ('A', 'B', 'C')
        assert platform['tool'] and platform['useTags']
        if platform['tier'] == 'C':
            assert platform['manualReason']
        if platform['tier'] == 'B':
            assert platform['adapter']


def test_pipeline_dedupes_redacts_and_filters_sensitive():
    items = [
        {'sourceId': 'x', 'kind': 'inspiration', 'title': '沟通技巧分享 13800138000', 'url': 'https://a.example/1', 'summary': '', 'publishedAt': '', 'fetchedAt': '', 'tags': []},
        {'sourceId': 'x', 'kind': 'inspiration', 'title': '重复条目', 'url': 'https://a.example/1', 'summary': '', 'publishedAt': '', 'fetchedAt': '', 'tags': []},
        {'sourceId': 'x', 'kind': 'inspiration', 'title': '选举抗议新闻', 'url': 'https://a.example/2', 'summary': '', 'publishedAt': '', 'fetchedAt': '', 'tags': []},
    ]
    cleaned = clean_pipeline(items, ['热点话题'])
    assert len(cleaned) == 1
    assert '13800138000' not in cleaned[0]['title']
    assert cleaned[0]['useTags'] == ['热点话题']


def test_extract_page_uses_trafilatura_or_fallback():
    html = '<html><head><title>沟通指南（合成）</title></head><body><nav>菜单</nav><article><p>这是一篇关于面试沟通的合成文章，内容用于测试正文抽取。</p><p>第二段：表达要先给结论。</p></article><script>evil()</script></body></html>'
    page = extract_page(html, 'https://example.com/a')
    assert '面试沟通' in page['text']
    assert 'evil' not in page['text']
    assert page['engine'] in ('trafilatura', 'builtin')


def platform_handler(seen):
    def handler(req):
        seen.append(req)
        url = str(req.url)
        if 'api.github.com' in url:
            return httpx.Response(200, json={'items': [{'full_name': 'demo/comm', 'html_url': 'https://github.com/demo/comm', 'description': 'communication templates', 'updated_at': '2026-12-12'}]})
        if 'export.arxiv.org' in url:
            return httpx.Response(200, text='<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Dialogue communication study</title><id>https://arxiv.org/abs/2601.1</id><summary>Synthetic.</summary><published>2026-12-01</published></entry></feed>')
        if 'hn.algolia.com' in url:
            return httpx.Response(200, json={'hits': [{'title': 'Communication at work', 'url': 'https://example.com/hn', 'objectID': '9', 'created_at': '2026-12-10'}]})
        if 'v2ex.com' in url:
            return httpx.Response(200, json=[{'title': '职场沟通（合成）', 'url': 'https://www.v2ex.com/t/9', 'node': {'title': '职场'}}])
        if 'bilibili.com' in url:
            return httpx.Response(200, json={'code': 0, 'data': {'result': [{'result_type': 'video', 'data': [{'title': '沟通技巧入门', 'bvid': 'BV1xx', 'author': '合成UP'}]}]}})
        if 'remoteok.com' in url:
            return httpx.Response(200, json=[{'legal': 'x'}, {'position': 'Support Lead', 'company': 'Demo', 'url': 'https://remoteok.com/job/1', 'tags': ['communication'], 'date': '2026-12-11'}])
        if 'rsshub' in url or '36kr.com' in url or 'segmentfault.com' in url or 'qbitai.com' in url or 'sspai.com' in url or 'producthunt.com' in url or 'vimeo.com' in url or 'deeplearning.ai' in url or 'openai.com' in url or 'deepmind.google' in url or 'langchain.dev' in url or 'hnrss.org' in url:
            return httpx.Response(200, text='<rss><channel><item><title>沟通与表达素材（合成）</title><link>https://example.com/feed1</link><description>synthetic</description></item></channel></rss>')
        if 'juejin.cn' in url:
            return httpx.Response(200, json={'data': [{'item_info': {'article_info': {'article_id': '1', 'title': '面试沟通指南', 'brief_content': '合成'}}}]})
        if 'reddit.com' in url:
            return httpx.Response(200, json={'data': {'children': [{'data': {'title': 'Communication tips', 'permalink': '/r/communication/comments/1', 'selftext': ''}}]}})
        if 'gitlab.com' in url:
            return httpx.Response(200, json=[{'path_with_namespace': 'demo/comm', 'web_url': 'https://gitlab.com/demo/comm', 'description': 'communication', 'last_activity_at': '2026-12-12'}])
        if 'gitee.com' in url:
            return httpx.Response(200, json=[{'full_name': 'demo/comm', 'html_url': 'https://gitee.com/demo/comm', 'description': '沟通', 'updated_at': '2026-12-12'}])
        if 'huggingface.co/api/daily_papers' in url:
            return httpx.Response(200, json=[{'paper': {'id': '2601.1', 'title': 'Dialogue paper', 'summary': 'synthetic'}, 'publishedAt': '2026-12-12'}])
        if 'huggingface.co/api/models' in url:
            return httpx.Response(200, json=[{'id': 'demo/dialogue', 'downloads': 100, 'lastModified': '2026-12-12'}])
        if 'registry.modelcontextprotocol.io' in url:
            return httpx.Response(200, json={'servers': [{'server': {'name': 'demo-mcp', 'description': 'communication tool', 'websiteUrl': 'https://example.com/mcp'}}]})
        if 'openrouter.ai' in url:
            return httpx.Response(200, json={'data': [{'id': 'demo/model', 'name': 'Demo Model', 'description': 'dialogue model'}]})
        if 'semanticscholar.org' in url:
            return httpx.Response(200, json={'data': [{'title': 'Communication paper', 'url': 'https://example.com/paper', 'abstract': 'synthetic', 'publicationDate': '2026-12-01'}]})
        if 'openalex.org' in url:
            return httpx.Response(200, json={'results': [{'title': 'Communication work', 'doi': 'https://doi.org/10.1/x', 'publication_date': '2026-12-01'}]})
        if 'crossref.org' in url:
            return httpx.Response(200, json={'message': {'items': [{'title': ['Communication study'], 'URL': 'https://doi.org/10.1/y'}]}})
        if 'arbeitnow.com' in url:
            return httpx.Response(200, json={'data': [{'title': 'Team Lead', 'company_name': 'Demo', 'url': 'https://example.com/job', 'tags': ['collaboration']}]})
        if 'anthropic.com/sitemap' in url:
            return httpx.Response(200, text='<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://www.anthropic.com/news/communication-update</loc><lastmod>2026-12-01</lastmod></url></urlset>')
        if 'learn.microsoft.com' in url:
            return httpx.Response(200, json={'modules': [{'title': '有效沟通技巧', 'url': 'https://learn.microsoft.com/x', 'summary': '合成'}, {'title': '无关模块', 'url': 'https://learn.microsoft.com/y', 'summary': ''}]})
        if 'youtube.com/feeds' in url:
            return httpx.Response(200, text='<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Communication talk</title><link href="https://www.youtube.com/watch?v=abc"/><summary>synthetic</summary><published>2026-12-01</published></entry></feed>')
        return httpx.Response(404, json={})
    return handler


@pytest.mark.asyncio
async def test_platform_refresh_mock_success_channels_and_no_user_data(tmp_path):
    seen = []
    async with httpx.AsyncClient(transport=httpx.MockTransport(platform_handler(seen))) as client:
        store = SourceStore(settings(sources_cache_file=str(tmp_path / 'cache.json')), client)
        result = await store.refresh(force=True)
    by_id = {entry['id']: entry for entry in result['results']}
    for platform_id in ('github', 'arxiv', 'hackernews', 'v2ex', 'bilibili', 'remoteok', 'juejin', 'reddit', 'gitlab', 'huggingface', 'mcp-registry', 'openrouter', 'semanticscholar', 'openalex', 'crossref', 'ms-learn', 'youtube', 'sspai', 'kr36', 'segmentfault', 'news-qbitai', 'news-anthropic', 'huxiu', 'infoq'):
        assert by_id[platform_id]['status'] == 'ok', (platform_id, by_id[platform_id])
    assert by_id['wechat']['status'] == 'error'  # 未配置 WeWe-RSS 时明确报错，不伪造
    assert 'WEWE_RSS_FEEDS' in by_id['wechat']['error']
    for req in seen:
        assert TOKEN not in str(req.url)
        assert '本人样本' not in str(req.url)
    insights = store.insights()
    assert insights['totalItems'] >= 20
    assert insights['channels']
    assert any(signal['skill'] == 'communication' for signal in insights['jobSignals'])
    assert (tmp_path / 'cache.json').exists()  # 本地缓存文件落盘


@pytest.mark.asyncio
async def test_platform_failure_degrades_and_clear(tmp_path):
    seen = []
    state = {'fail': False}
    base = platform_handler(seen)
    def handler(req):
        if state['fail'] and 'api.github.com' in str(req.url):
            return httpx.Response(500, json={})
        return base(req)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        store = SourceStore(settings(sources_cache_file=str(tmp_path / 'cache.json')), client)
        await store.refresh(source_id='github', force=True)
        state['fail'] = True
        store.state['github']['_fetched_mono'] = 0.0
        result = await store.refresh(source_id='github', force=True)
        assert result['results'][0]['status'] == 'degraded'
        assert result['results'][0]['itemCount'] == 1
        cleared = store.clear('github')
        assert cleared['clearedItems'] == 1
        assert store.state['github']['itemCount'] == 0


@pytest.mark.asyncio
async def test_fetch_url_extracts_public_page_and_rejects_bad_targets(tmp_path):
    def handler(req):
        return httpx.Response(200, text='<html><head><title>面试沟通（合成）</title></head><body><article><p>面试表达要先给结论，再给例子。</p></article></body></html>', headers={'content-type': 'text/html'})
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        store = SourceStore(settings(sources_cache_file=str(tmp_path / 'cache.json')), client)
        page = await store.fetch_url('https://example.com/guide')
        assert '面试表达' in page['text']
        with pytest.raises(ValueError):
            await store.fetch_url('http://example.com/guide')
        with pytest.raises(ValueError):
            await store.fetch_url('https://user:pass@example.com/')


# ---------- B 层适配器 ----------

@pytest.mark.asyncio
async def test_adapter_requires_acknowledgement_before_any_request():
    seen = []
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: seen.append(req))) as client:
        adapters = AdapterStore(settings(), client)
        result = await adapters.fetch('douyin')
        assert result['status'] == 'disabled'
        assert seen == []
        with pytest.raises(PermissionError):
            adapters.enable('douyin', acknowledged=False)


@pytest.mark.asyncio
async def test_douyin_adapter_parses_real_api_shape():
    def handler(req):
        if 'fetch_video_search_result' in str(req.url):
            return httpx.Response(200, json={'data': {'aweme_list': [{'aweme_info': {'aweme_id': '123', 'desc': '沟通技巧分享', 'author': {'nickname': '合成作者'}}}]}})
        return httpx.Response(200, json={'data': {'word_list': [{'word': '职场沟通', 'hot_value': 999}]}})
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        adapters = AdapterStore(settings(), client)
        adapters.enable('douyin', acknowledged=True, base_url='http://localhost:8080')
        result = await adapters.fetch('douyin')
    assert result['status'] == 'ok' and result['itemCount'] == 2
    assert adapters.state['douyin']['items'][0]['url'] == 'https://www.douyin.com/video/123'


@pytest.mark.asyncio
async def test_mediacrawler_and_boss_file_ingestion(tmp_path):
    output = tmp_path / 'out'
    output.mkdir()
    (output / 'contents.jsonl').write_text(json.dumps({'title': '快手沟通素材（合成）', 'url': 'https://example.com/v1', 'desc': '合成'}, ensure_ascii=False) + '\n', encoding='utf-8')
    (output / 'jobs.json').write_text(json.dumps([{'jobName': 'AI应用开发工程师', 'brandName': '合成公司', 'salaryDesc': '20-30K', 'skills': ['communication', 'Agent'], 'url': 'https://www.zhipin.com/job/1'}], ensure_ascii=False), encoding='utf-8')
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(404))) as client:
        adapters = AdapterStore(settings(), client)
        adapters.enable('mediacrawler', acknowledged=True, output_dir=str(output))
        result = await adapters.fetch('mediacrawler')
        assert result['status'] == 'ok'
        adapters.enable('boss', acknowledged=True, output_dir=str(output))
        boss = await adapters.fetch('boss')
        assert boss['status'] == 'ok'
        assert adapters.state['boss']['items'][0]['kind'] == 'job'


MOCK_MCP_SERVER = '''
import json, sys
for line in sys.stdin:
    try:
        msg = json.loads(line)
    except Exception:
        continue
    if msg.get("method") == "initialize":
        print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": {"protocolVersion": "2024-11-05", "capabilities": {}, "serverInfo": {"name": "mock", "version": "0"}}}), flush=True)
    elif msg.get("method") == "tools/call":
        tool = msg["params"]["name"]
        rows = [{"title": "小红书沟通素材（合成）", "url": "https://www.xiaohongshu.com/explore/1", "desc": "合成"}] if tool == "xiaohongshu_search" else []
        print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": {"content": [{"type": "text", "text": json.dumps(rows)}]}}), flush=True)
'''


@pytest.mark.asyncio
async def test_cn_scraper_mcp_adapter_end_to_end_with_mock_server(tmp_path):
    server = tmp_path / 'mock_mcp.py'
    server.write_text(MOCK_MCP_SERVER, encoding='utf-8')
    import sys as _sys
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(404))) as client:
        adapters = AdapterStore(settings(cn_scraper_mcp_command=f'{_sys.executable} {server}'), client)
        adapters.enable('cn-scraper', acknowledged=True)
        result = await adapters.fetch('cn-scraper')
    assert result['status'] == 'ok', result
    assert adapters.state['cn-scraper']['items'][0]['sourceId'] == 'xiaohongshu'


def test_mcp_payload_parsing_structured_content_and_errors():
    # cn-scraper-mcp 0.5.0 实测形状：structuredContent 列表 / {ok:false,error} / {error,hint}
    parse = AdapterStore.__new__(AdapterStore)._parse_mcp_payload
    hot = {'structuredContent': [{'title': '热搜标题', 'url': 'https://s.weibo.com/weibo?q=x', 'num': 12345}]}
    rows = parse(hot, 'weibo_hot_list')
    assert rows[0]['title'] == '热搜标题' and '热度 12345' in rows[0]['summary']
    book = {'structuredContent': [{'id': '35797817', 'title': '沟通的艺术', 'type': 'book', 'url': 'https://m.douban.com/book/subject/35797817/'}]}
    rows = parse(book, 'douban_search')
    assert rows[0]['sourceId'] == 'douban' and rows[0]['title'] == '沟通的艺术'
    with pytest.raises(RuntimeError, match='需要登录'):
        parse({'structuredContent': {'error': '微博搜索需要登录 cookies（SUB token）', 'hint': 'guided_login'}}, 'weibo_search')
    with pytest.raises(RuntimeError, match='BROWSER_ERROR'):
        parse({'structuredContent': {'ok': False, 'error': {'code': 'BROWSER_ERROR', 'message': 'Chrome 未就绪'}}}, 'xiaohongshu_search')
    with pytest.raises(RuntimeError, match='XHS_LOGIN_EXPIRED'):
        parse({'structuredContent': {'state': 'login_expired', 'count': 0, 'items': [], 'error_code': 'XHS_LOGIN_EXPIRED', 'error_message': '检测到登录页面'}}, 'xiaohongshu_search')


@pytest.mark.asyncio
async def test_twscrape_adapter_reports_missing_account_step():
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(404))) as client:
        adapters = AdapterStore(settings(), client)
        adapters.enable('twscrape', acknowledged=True)
        result = await adapters.fetch('twscrape')
    assert result['status'] == 'error'
    assert 'accounts.db' in result['error']


def test_sources_api_matrix_adapters_and_fetch_url(tmp_path):
    seen = []
    with TestClient(create_app(settings(sources_cache_file=str(tmp_path / 'cache.json')), httpx.MockTransport(platform_handler(seen)))) as client:
        assert client.get('/api/sources').status_code == 401
        headers = {'Authorization': 'Bearer ' + TOKEN}
        catalog = client.get('/api/sources', headers=headers).json()
        assert catalog['totalPlatforms'] == len(PLATFORMS)
        tiers = {entry['id']: entry['tier'] for entry in catalog['platforms']}
        assert tiers['xiaohongshu'] == 'B' and tiers['weibo'] == 'B' and tiers['threads'] == 'C' and tiers['github'] == 'A'
        empty = client.get('/api/insights', headers=headers).json()
        assert empty['totalItems'] == 0 and empty['dailyInspiration'] is None
        refused = client.post('/api/adapters/enable', headers=headers, json={'id': 'douyin', 'acknowledged': False})
        assert refused.status_code == 403
        enabled = client.post('/api/adapters/enable', headers=headers, json={'id': 'douyin', 'acknowledged': True, 'baseUrl': 'http://localhost:8080'})
        assert enabled.status_code == 200
        page = client.post('/api/fetch-url', headers=headers, json={'url': 'https://example.com/guide'})
        assert page.status_code in (200, 502)  # mock 传输对未知域名返回 404 时明确失败，不伪造
