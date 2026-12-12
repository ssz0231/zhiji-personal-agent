import json

import httpx
import pytest
from fastapi.testclient import TestClient

from adapters import AdapterStore
from app import create_app
from config import Settings
from engine import ApiFault, Engine
from models import CoachingRequest, PracticeFeedbackRequest
from platforms import BY_ID
from sources import SourceStore

TOKEN = 'test_access_token_' + 'a' * 32
KEY = 'synthetic_provider_key'
SAMPLE = {'id': 'sample1', 'text': '本人样本独特文本甲', 'source': 'manual', 'createdAt': '2026-12-12'}
RELATIONSHIP = {
    'id': 'rel-1', 'name': '合成联系人', 'relationType': '领导',
    'preferences': '偏好独特文本丙：先结论后过程', 'sensitivities': '雷区独特文本丁', 'recentState': '近期赶项目',
    'updatedAt': '2026-12-12',
}


def settings(**values):
    values.setdefault('deepseek_api_key', KEY)
    return Settings(_env_file=None, app_access_token=TOKEN, **values)


def coaching_payload(scopes=None, relationship=RELATIONSHIP):
    consent = {'accepted': True, 'version': 'ai-v2', 'provider': 'deepseek', 'purpose': 'coaching'}
    if scopes is not None:
        consent['scopes'] = scopes
    payload = {
        'selection': 'deepseek:deepseek-flash', 'consent': consent,
        'text': '对方：这个方案再改改。', 'scene': '职场', 'sceneId': 'work-report', 'goal': 'clarify',
        'profile': {'name': '', 'tone': 'natural', 'short': True, 'boundary': '', 'background': '', 'disclosure': 'understand', 'samples': [SAMPLE]},
    }
    if relationship is not None:
        payload['relationship'] = relationship
    return payload


def coaching_output():
    return {'decision': 'reply', 'explanation': '先给结论。', 'tip': '结论先行。', 'candidates': [{'id': 'natural', 'text': '结论是先按这个版本推进。', 'reason': '贴合偏好。'}], 'recommendedId': 'natural', 'safety': False, 'sourceIds': []}


def model_response(content):
    return httpx.Response(200, json={'choices': [{'finish_reason': 'stop', 'message': {'content': json.dumps(content, ensure_ascii=False)}}], 'usage': {'total_tokens': 9}})


# ---------- 关系画像注入与同意门控 ----------

@pytest.mark.asyncio
async def test_relationship_injected_when_background_scope_on():
    sent = []
    def handler(req):
        sent.append(json.loads(req.content))
        return model_response(coaching_output())
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await Engine(settings(), client).coaching(CoachingRequest.model_validate(
            coaching_payload(scopes={'conversation': True, 'style': True, 'background': True})))
    user_payload = json.loads(sent[0]['messages'][1]['content'])
    assert user_payload['relationshipContext']['preferences'].startswith('偏好独特文本丙')
    assert '合成联系人' not in json.dumps(user_payload, ensure_ascii=False)  # 不发送称呼
    assert any('关系画像' in source and '领导' in source for source in result['sources'])


@pytest.mark.asyncio
async def test_relationship_filtered_when_background_scope_off():
    sent = []
    def handler(req):
        sent.append(req.content.decode())
        return model_response(coaching_output())
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await Engine(settings(), client).coaching(CoachingRequest.model_validate(
            coaching_payload(scopes={'conversation': True, 'style': True, 'background': False})))
    joined = ''.join(sent)
    assert '偏好独特文本丙' not in joined and '雷区独特文本丁' not in joined
    assert any('关系画像未授权' in source for source in result['sources'])


@pytest.mark.asyncio
async def test_no_relationship_keeps_v03_behavior():
    sent = []
    def handler(req):
        sent.append(json.loads(req.content))
        return model_response(coaching_output())
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        await Engine(settings(), client).coaching(CoachingRequest.model_validate(
            coaching_payload(scopes={'conversation': True, 'style': True, 'background': True}, relationship=None)))
    user_payload = json.loads(sent[0]['messages'][1]['content'])
    assert 'relationshipContext' not in user_payload


# ---------- 练习 AI 反馈 ----------

def practice_payload(scopes=None, relationship=None, selection='deepseek:deepseek-flash', provider='deepseek'):
    consent = {'accepted': True, 'version': 'ai-v2', 'provider': provider, 'purpose': 'coaching'}
    if scopes is not None:
        consent['scopes'] = scopes
    payload = {
        'selection': selection, 'consent': consent,
        'answer': '谢谢邀请，这次我先不参加了，改天我请你。', 'goal': 'decline', 'sceneId': 'daily-decline',
        'tone': 'natural', 'short': True,
    }
    if relationship is not None:
        payload['relationship'] = relationship
    return payload


def practice_output():
    return {'strengths': ['拒绝清楚且给了替代安排'], 'issues': ['可以再补一句时间'], 'improved': '谢谢邀请，这次我先不参加；下周我请你喝咖啡。', 'nextPractice': '下一次练拒绝时带上具体替代时间。', 'safety': False}


@pytest.mark.asyncio
async def test_practice_feedback_structured_with_relationship():
    sent = []
    def handler(req):
        sent.append(json.loads(req.content))
        return model_response(practice_output())
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await Engine(settings(), client).practice_feedback(PracticeFeedbackRequest.model_validate(
            practice_payload(scopes={'conversation': True, 'style': True, 'background': True}, relationship=RELATIONSHIP)))
    assert result['origin'] == 'ai'
    assert result['improved'].startswith('谢谢邀请')
    assert result['strengths'] and result['nextPractice']
    user_payload = json.loads(sent[0]['messages'][1]['content'])
    assert user_payload['relationshipContext']['relationType'] == '领导'
    assert any('关系画像' in source for source in result['sources'])


@pytest.mark.asyncio
async def test_practice_feedback_conversation_off_and_unconfigured():
    calls = []
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: calls.append(req))) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(), client).practice_feedback(PracticeFeedbackRequest.model_validate(
                practice_payload(scopes={'conversation': False, 'style': True, 'background': True})))
        assert fault.value.code == 'consent_required'
        with pytest.raises(ApiFault) as fault2:
            await Engine(settings(deepseek_api_key=''), client).practice_feedback(PracticeFeedbackRequest.model_validate(practice_payload()))
        assert fault2.value.code == 'provider_not_configured'
    assert calls == []


@pytest.mark.asyncio
async def test_practice_feedback_invalid_model_output_rejected():
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: model_response({'nope': True}))) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(), client).practice_feedback(PracticeFeedbackRequest.model_validate(practice_payload()))
    assert fault.value.code == 'invalid_output'


def test_practice_feedback_api_route_and_auth():
    with TestClient(create_app(settings(), httpx.MockTransport(lambda req: model_response(practice_output())))) as client:
        assert client.post('/api/practice-feedback', json=practice_payload()).status_code == 401
        response = client.post('/api/practice-feedback', headers={'Authorization': 'Bearer ' + TOKEN}, json=practice_payload())
        assert response.status_code == 200
        body = response.json()
        assert body['origin'] == 'ai' and body['requestId']


# ---------- 数据源：可选 API key ----------

@pytest.mark.asyncio
async def test_optional_api_keys_sent_only_when_configured(tmp_path):
    seen = []
    def handler(req):
        seen.append(req)
        url = str(req.url)
        if 'semanticscholar.org' in url:
            return httpx.Response(200, json={'data': [{'title': 'Communication paper', 'url': 'https://example.com/p', 'abstract': 'x', 'publicationDate': '2026-12-01'}]})
        if 'openalex.org' in url:
            return httpx.Response(200, json={'results': [{'title': 'Communication work', 'doi': 'https://doi.org/10.1/x', 'publication_date': '2026-12-01'}]})
        if 'gitee.com' in url:
            return httpx.Response(200, json=[{'full_name': 'demo/comm', 'html_url': 'https://gitee.com/demo/comm', 'description': '沟通', 'updated_at': '2026-12-12'}])
        return httpx.Response(404, json={})
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        store = SourceStore(settings(sources_cache_file=str(tmp_path / 'c1.json'), s2_api_key='s2-secret', openalex_api_key='oa-secret', gitee_access_token='gitee-secret'), client)
        for platform_id in ('semanticscholar', 'openalex', 'gitee'):
            result = await store.refresh(source_id=platform_id, force=True)
            assert result['results'][0]['status'] == 'ok', result
    by_host = {req.url.host: req for req in seen}
    assert by_host['api.semanticscholar.org'].headers.get('x-api-key') == 's2-secret'
    assert 'api_key=oa-secret' in str(by_host['api.openalex.org'].url)
    assert 'access_token=gitee-secret' in str(by_host['gitee.com'].url)

    seen.clear()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        store = SourceStore(settings(sources_cache_file=str(tmp_path / 'c2.json')), client)
        await store.refresh(source_id='semanticscholar', force=True)
        await store.refresh(source_id='openalex', force=True)
    by_host = {req.url.host: req for req in seen}
    assert 'x-api-key' not in by_host['api.semanticscholar.org'].headers
    assert 'api_key=' not in str(by_host['api.openalex.org'].url)


# ---------- 数据源：RSSHub 多实例回退与上次成功 ----------

FEED = '<rss><channel><item><title>沟通素材（合成）</title><link>https://example.com/a</link><description>x</description></item></channel></rss>'


@pytest.mark.asyncio
async def test_rsshub_fallback_instance_and_last_success(tmp_path):
    def handler(req):
        host = req.url.host
        if host == 'primary.example.com':
            return httpx.Response(503, text='down')
        return httpx.Response(200, text=FEED)
    cfg = settings(sources_cache_file=str(tmp_path / 'c.json'), rsshub_base_url='https://primary.example.com', rsshub_fallback_base_urls='https://fallback.example.com')
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        store = SourceStore(cfg, client)
        result = await store.refresh(source_id='tieba', force=True)
    assert result['results'][0]['status'] == 'ok'
    state = store.state['tieba']
    assert state['rsshubInstance'] == 'https://fallback.example.com'
    assert state['lastSuccessAt'] and state['lastSuccessItemCount'] == 1
    entry = next(p for p in store.catalog()['platforms'] if p['id'] == 'tieba')
    assert entry['lastSuccessAt'] == state['lastSuccessAt'] and entry['rsshubInstance'] == 'https://fallback.example.com'

    def failing(req):
        return httpx.Response(503, text='down')
    async with httpx.AsyncClient(transport=httpx.MockTransport(failing)) as client:
        store2 = SourceStore(cfg, client)
        store2.state['tieba']['items'] = state['items']
        store2.state['tieba']['itemCount'] = 1
        store2.state['tieba']['lastSuccessAt'] = state['lastSuccessAt']
        store2.state['tieba']['lastSuccessItemCount'] = 1
        result2 = await store2.refresh(source_id='tieba', force=True)
    assert result2['results'][0]['status'] == 'degraded'
    assert store2.state['tieba']['lastSuccessAt'] == state['lastSuccessAt']  # 失败保留上次成功
    assert '全部实例失败' in store2.state['tieba']['error']


# ---------- 知乎免登录 A 层 ----------

def test_zhihu_is_a_tier_guest_and_search_is_b_tier():
    assert BY_ID['zhihu']['tier'] == 'A' and BY_ID['zhihu']['kind'] == 'rsshub'
    assert BY_ID['zhihu']['routes'] == ['zhihu/hot', 'zhihu/daily']
    assert BY_ID['zhihu-search']['tier'] == 'B' and BY_ID['zhihu-search']['adapter'] == 'cn-scraper'


@pytest.mark.asyncio
async def test_zhihu_guest_refresh_filters_sensitive(tmp_path):
    hot = ('<rss><channel>'
           '<item><title>如何提高面试沟通表达</title><link>https://www.zhihu.com/question/1</link><description>合成</description></item>'
           '<item><title>某地选举抗议新闻</title><link>https://www.zhihu.com/question/2</link><description>合成</description></item>'
           '</channel></rss>')
    def handler(req):
        assert 'zhihu/hot' in str(req.url) or 'zhihu/daily' in str(req.url)
        return httpx.Response(200, text=hot)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        store = SourceStore(settings(sources_cache_file=str(tmp_path / 'c.json')), client)
        result = await store.refresh(source_id='zhihu', force=True)
    assert result['results'][0]['status'] == 'ok'
    titles = [item['title'] for item in store.state['zhihu']['items']]
    assert titles == ['如何提高面试沟通表达']  # 敏感条目被管线过滤，去重后剩 1 条


# ---------- 微博搜索免登录回退 ----------

MOCK_MCP_WEIBO = '''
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
        if tool == "weibo_hot_list":
            rows = [
                {"title": "明星八卦热搜", "url": "https://s.weibo.com/weibo?q=a", "num": 90000},
                {"title": "职场沟通技巧走红", "url": "https://s.weibo.com/weibo?q=b", "num": 100},
            ]
            print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": {"structuredContent": rows}}), flush=True)
        elif tool == "weibo_search":
            print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": {"structuredContent": {"error": "微博搜索需要登录 cookies（SUB token）", "hint": "guided_login"}}}), flush=True)
        else:
            print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": {"structuredContent": {"error": "需要登录", "hint": "guided_login"}}}), flush=True)
'''


@pytest.mark.asyncio
async def test_weibo_search_login_falls_back_to_hotlist_keywords(tmp_path):
    server = tmp_path / 'mock_mcp.py'
    server.write_text(MOCK_MCP_WEIBO, encoding='utf-8')
    import sys as _sys
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(404))) as client:
        adapters = AdapterStore(settings(cn_scraper_mcp_command=f'{_sys.executable} {server}'), client)
        adapters.enable('cn-scraper', acknowledged=True)
        result = await adapters.fetch('cn-scraper', query='沟通技巧')
    assert result['status'] == 'ok', result
    assert result.get('method') == 'hotlist_keyword_fallback'
    assert not any('weibo_search' in error for error in result.get('toolErrors', []))
    weibo_items = [item for item in adapters.state['cn-scraper']['items'] if item['sourceId'] == 'weibo']
    assert weibo_items and weibo_items[0]['title'] == '职场沟通技巧走红'  # 关键词命中优先于热度
    assert all(item.get('method') == 'hotlist_keyword_fallback' for item in weibo_items)
