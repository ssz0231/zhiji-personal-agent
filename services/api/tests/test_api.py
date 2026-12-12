import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import create_app
from config import Settings
from engine import ApiFault, Engine
from models import CoachingRequest, ProfileRequest

TOKEN = 'test_access_token_' + 'a' * 32
KEY = 'synthetic_provider_key'
SAMPLE = {'id': 'sample1', 'text': '好呀，我们慢慢来。', 'source': 'manual', 'createdAt': '2026-12-12'}


def settings(**values):
    return Settings(_env_file=None, app_access_token=TOKEN, deepseek_api_key=KEY, **values)


def request(disclosure='exclude', background='', provider='deepseek'):
    return {'selection': f'{provider}:deepseek-flash' if provider == 'deepseek' else 'bailian:qwen-plus', 'consent': {'accepted': True, 'version': 'ai-v1', 'provider': provider, 'purpose': 'coaching'}, 'text': '对方：周末要不要看展？\n我：谢谢你邀请我。', 'scene': '朋友', 'goal': 'decline', 'profile': {'name': '', 'tone': 'natural', 'short': True, 'boundary': '不答应不想做的事', 'background': background, 'disclosure': disclosure, 'samples': [SAMPLE]}}


def valid_output(**values):
    return {'decision': 'boundary', 'explanation': '感谢邀请，同时清楚表达这次不参加。', 'tip': '感谢加明确决定，不必编造理由。', 'candidates': [{'id': 'natural', 'text': '谢谢邀请，这次我不参加啦。', 'reason': '直接且尊重。'}], 'recommendedId': 'natural', 'safety': False, 'sourceIds': ['sample1'], **values}


def response(content=None, finish='stop', status=200):
    return httpx.Response(status, json={'choices': [{'finish_reason': finish, 'message': {'content': json.dumps(content or valid_output(), ensure_ascii=False)}}], 'usage': {'prompt_tokens': 10, 'completion_tokens': 20, 'total_tokens': 30}})


@pytest.mark.asyncio
async def test_deepseek_protocol_personal_context_and_no_raw_identifiers():
    sent = []
    def handler(req):
        sent.append(json.loads(req.content))
        assert req.url == 'https://api.deepseek.com/chat/completions'
        assert req.headers['authorization'] == 'Bearer ' + KEY
        return response()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        payload = request()
        payload['text'] += '13800138000'
        result = await Engine(settings(), client).coaching(CoachingRequest.model_validate(payload))
    assert result['origin'] == 'ai'
    assert result['model'] == 'deepseek-flash'
    assert sent[0]['thinking'] == {'type': 'disabled'}
    assert sent[0]['response_format'] == {'type': 'json_object'}
    assert '13800138000' not in json.dumps(sent)
    assert 'selfSamples' in sent[0]['messages'][1]['content']
    assert result['usage']['total_tokens'] == 30


@pytest.mark.asyncio
async def test_bailian_protocol_and_region():
    sent = []
    def handler(req):
        assert str(req.url) == 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'
        sent.append(json.loads(req.content))
        return response()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await Engine(settings(dashscope_api_key='synthetic_bailian_key'), client).coaching(CoachingRequest.model_validate(request(provider='bailian')))
    assert result['provider'] == 'bailian'
    assert sent[0]['enable_thinking'] is False
    assert 'thinking' not in sent[0]


@pytest.mark.asyncio
@pytest.mark.parametrize('disclosure', ['exclude', 'mention', 'understand'])
async def test_background_separation(disclosure):
    sent = []
    def handler(req):
        data = json.loads(req.content)
        sent.append(data)
        if len(sent) == 1 and disclosure == 'understand':
            return response({'action': 'boundary', 'safety': False})
        return response()
    background = '不应透露的合成家庭背景'
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        await Engine(settings(), client).coaching(CoachingRequest.model_validate(request(disclosure, background)))
    if disclosure == 'exclude':
        assert background not in json.dumps(sent, ensure_ascii=False)
    elif disclosure == 'mention':
        assert background in sent[0]['messages'][1]['content']
    else:
        assert len(sent) == 2
        assert background in sent[0]['messages'][1]['content']
        assert background not in json.dumps(sent[1], ensure_ascii=False)
        assert json.loads(sent[1]['messages'][1]['content'])['privateStrategy'] == {'action': 'boundary', 'safety': False}


@pytest.mark.asyncio
async def test_private_strategy_cannot_carry_free_text():
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: response({'action': 'boundary', 'safety': False, 'background': '隐私'}))) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(), client).coaching(CoachingRequest.model_validate(request('understand', '隐私')))
    assert fault.value.code == 'invalid_output'


@pytest.mark.asyncio
async def test_private_safety_decision_cannot_be_overridden_by_reply_stage():
    count = 0
    def handler(req):
        nonlocal count
        count += 1
        return response({'action': 'no_reply', 'safety': True}) if count == 1 else response()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(), client).coaching(CoachingRequest.model_validate(request('understand', '合成风险背景')))
    assert fault.value.code == 'unsafe_output'


@pytest.mark.asyncio
async def test_timeout_does_not_retry_or_change_provider():
    calls = []
    def handler(req):
        calls.append(str(req.url))
        raise httpx.ReadTimeout('synthetic timeout', request=req)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(), client).coaching(CoachingRequest.model_validate(request()))
    assert fault.value.status == 504
    assert len(calls) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize('status, code', [(401, 'upstream_auth'), (403, 'upstream_auth'), (429, 'upstream_limit'), (500, 'upstream_error')])
async def test_upstream_failure_never_falls_back(status, code):
    calls = []
    def handler(req):
        calls.append(str(req.url))
        return response(status=status)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(dashscope_api_key='other'), client).coaching(CoachingRequest.model_validate(request()))
    assert fault.value.code == code
    assert calls == ['https://api.deepseek.com/chat/completions']


@pytest.mark.asyncio
@pytest.mark.parametrize('body', [
    {'choices': [{'finish_reason': 'stop', 'message': {'content': '   '}}]},
    {'choices': [{'finish_reason': 'length', 'message': {'content': '{}'}}]},
    {'choices': [{'finish_reason': 'stop', 'message': {'content': 'not JSON'}}]},
    {'choices': [{'finish_reason': 'stop', 'message': {'content': '{}'}}]},
])
async def test_invalid_outputs_rejected(body):
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(200, json=body))) as client:
        with pytest.raises(ApiFault):
            await Engine(settings(), client).coaching(CoachingRequest.model_validate(request()))


@pytest.mark.asyncio
async def test_missing_provider_or_invalid_model_no_network():
    calls = []
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: calls.append(req))) as client:
        engine = Engine(settings(), client)
        for payload in [request(provider='bailian'), {**request(), 'selection': 'deepseek:arbitrary'}]:
            with pytest.raises(ApiFault):
                await engine.coaching(CoachingRequest.model_validate(payload))
    assert calls == []


@pytest.mark.asyncio
async def test_fabricated_sample_source_rejected():
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: response(valid_output(sourceIds=['someone-else'])))) as client:
        with pytest.raises(ApiFault) as fault:
            await Engine(settings(), client).coaching(CoachingRequest.model_validate(request()))
    assert fault.value.code == 'invalid_sources'


@pytest.mark.asyncio
async def test_profile_analyzes_only_self_samples():
    sent = []
    def handler(req):
        sent.append(json.loads(req.content))
        return response({'summary': '偏好短句和口语表达', 'cues': ['表达直接', '语气自然'], 'sourceIds': ['sample1']})
    payload = {'selection': 'deepseek:deepseek-flash', 'consent': {'accepted': True, 'version': 'ai-v1', 'provider': 'deepseek', 'purpose': 'profile'}, 'samples': [SAMPLE]}
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await Engine(settings(), client).analyze(ProfileRequest.model_validate(payload))
    assert result['style']['sourceIds'] == ['sample1']
    assert set(json.loads(sent[0]['messages'][1]['content'])) == {'selfSamples'}


def test_api_auth_consent_and_safe_validation_errors():
    calls = []
    def handler(req):
        calls.append(req)
        return response()
    with TestClient(create_app(settings(), httpx.MockTransport(handler))) as client:
        assert client.get('/health').status_code == 200
        assert client.get('/api/models').status_code == 401
        headers = {'Authorization': 'Bearer ' + TOKEN}
        catalog = client.get('/api/models', headers=headers)
        assert catalog.status_code == 200
        assert KEY not in catalog.text and TOKEN not in catalog.text
        payload = request()
        payload['consent']['accepted'] = False
        payload['text'] = '用户的秘密测试正文'
        result = client.post('/api/coaching', headers=headers, json=payload)
        assert result.status_code == 422
        assert '秘密测试正文' not in result.text
        assert calls == []
        result = client.post('/api/coaching', headers=headers, json=request())
        assert result.status_code == 200
        assert result.json()['origin'] == 'ai'
        assert result.headers['cache-control'] == 'no-store'


def test_api_limits_body_and_requests():
    with TestClient(create_app(settings(), httpx.MockTransport(lambda req: response()))) as client:
        headers = {'Authorization': 'Bearer ' + TOKEN}
        assert client.post('/api/coaching', headers=headers, content='x' * 32001).status_code == 413
        for _ in range(10):
            assert client.post('/api/coaching', headers=headers, json=request()).status_code == 200
        assert client.post('/api/coaching', headers=headers, json=request()).status_code == 429


def test_server_bailian_url_rejects_arbitrary_receivers():
    for url in ['http://dashscope.aliyuncs.com/compatible-mode/v1', 'https://example.com/compatible-mode/v1', 'https://user:pass@dashscope.aliyuncs.com/compatible-mode/v1']:
        with pytest.raises(ValueError):
            settings(bailian_base_url=url)
    assert settings(bailian_base_url='https://workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1').bailian_base_url.startswith('https://workspace.')
