import httpx
import pytest
from fastapi.testclient import TestClient

from app import create_app
from config import Settings
from scenes import SCENES
from sources import SourceStore, assign_channels, clean_pipeline, scene_match_score

TOKEN = 'test-token-0123456789abcdef0123456789'


def settings(**values):
    return Settings(_env_file=None, app_access_token=TOKEN, **values)


def item(url, title, kind='inspiration', use_tags=None, summary='', source='v2ex', tags=None):
    return {'sourceId': source, 'kind': kind, 'title': title, 'url': url, 'summary': summary,
            'publishedAt': '', 'fetchedAt': '2026-12-13T00:00:00+00:00', 'tags': tags or [], 'useTags': use_tags or []}


def scene(scene_id):
    return next(s for s in SCENES if s['id'] == scene_id)


# ---------- 跨频道去重 ----------

def test_same_url_only_in_one_channel():
    shared = item('https://example.com/a', '沟通技巧入门', kind='material', use_tags=['表达素材', '沟通课程与文章'], tags=['沟通'])
    filler = [item(f'https://example.com/f{i}', f'表达素材{i}', use_tags=['表达素材']) for i in range(3)]
    channels = assign_channels([shared, *filler])
    placements = [name for name, items in channels.items() if any(it['url'] == shared['url'] for it in items)]
    assert len(placements) == 1
    # material 亲和 + 技能标签：沟通课程与文章胜出
    assert placements[0] == '沟通课程与文章'
    assert len(channels['表达素材']) == 3


def test_full_channel_falls_back_to_next_best_and_backfills():
    items = [item(f'https://example.com/j{i}', f'岗位{i}', kind='job', use_tags=['岗位与面试信号', '热点话题']) for i in range(12)]
    channels = assign_channels(items)
    assert len(channels['岗位与面试信号']) == 10
    assert len(channels['热点话题']) == 2
    urls = [it['url'] for items_ in channels.values() for it in items_]
    assert len(urls) == len(set(urls)) == 12


# ---------- 场景相关性评分 ----------

def test_physics_question_filtered_from_friend_pause():
    physics = item('https://segmentfault.com/q/1', '如何通过地面影子走指定圆，反推飞机的空间轨迹？',
                   summary='几何关系怎么解、轨迹怎么推，光源在空间中固定，飞机在水平面内飞行。', source='segmentfault')
    assert scene_match_score(physics, scene('friend-pause')) >= 3  # 标题命中“空间”
    from sources import matched_scenes
    assert all(s['id'] != 'friend-pause' for s, _ in matched_scenes(physics))


def test_title_hit_with_context_enters_scene():
    good = item('https://example.com/iv', '面试表达技巧：求职者如何讲好项目经历', summary='面试官最在意的是沟通表达与结构。', tags=['面试'])
    from sources import matched_scenes
    matched = dict((s['id'], score) for s, score in matched_scenes(good))
    assert matched.get('work-interview', 0) >= 3


def test_english_tag_word_boundary():
    weak = item('https://example.com/c', 'Connection pooling in databases', summary='database connection reuse')
    assert scene_match_score(weak, scene('love-connect')) == 0


def test_clean_pipeline_uses_scored_scene_ids():
    raw = [item('https://example.com/p', '如何通过地面影子走指定圆，反推飞机的空间轨迹？', summary='几何关系，光源在空间中固定。', source='segmentfault')]
    cleaned = clean_pipeline(raw, ['场景素材'])
    assert cleaned and 'friend-pause' not in cleaned[0]['sceneIds']


# ---------- 每日简报 ----------

async def make_store(tmp_path):
    transport = httpx.MockTransport(lambda req: httpx.Response(404))
    client = httpx.AsyncClient(transport=transport)
    return SourceStore(settings(sources_cache_file=str(tmp_path / 'cache.json')), client)


def seed(store):
    store.state['v2ex']['items'] = [
        item('https://example.com/iv', '面试表达技巧：求职者如何讲好项目经历', kind='material',
             use_tags=['沟通课程与文章'], summary='面试官最在意沟通表达与结构，附 STAR 示例。', tags=['面试']),
        item('https://example.com/insp', '一句好话的力量', use_tags=['表达素材'], summary='沟通中先倾听再表达。'),
    ]
    store.state['remoteok']['items'] = [
        item('https://example.com/job1', 'Support Lead @ Acme', kind='job', use_tags=['岗位与面试信号'],
             summary='communication, interview', source='remoteok', tags=['communication', 'interview']),
        item('https://example.com/job2', 'Ops @ Beta', kind='job', use_tags=['岗位与面试信号'],
             summary='interview', source='remoteok', tags=['interview']),
    ]


@pytest.mark.asyncio
async def test_daily_brief_with_weak_skill(tmp_path):
    store = await make_store(tmp_path)
    seed(store)
    brief = store.daily_brief(weak_skill='connect', recent_scenes=['work-interview'])
    assert brief['basis'] == 'weakness'
    assert brief['inspiration'] is not None
    assert brief['jobSignals'] and brief['jobSignals'][0]['skill'] == 'interview'
    # work-interview 近期练过 → 推荐同技能次选场景
    assert brief['recommendedScene']['id'] != 'work-interview'
    assert brief['recommendedScene']['goal'] == 'connect'
    assert brief['weaknessMaterial']['url'] == 'https://example.com/iv'
    assert brief['weaknessMaterial']['matchScore'] >= 3


@pytest.mark.asyncio
async def test_daily_brief_without_practice_uses_job_signal(tmp_path):
    store = await make_store(tmp_path)
    seed(store)
    brief = store.daily_brief()
    assert brief['basis'] == 'job-signal'
    assert '岗位信号' in brief['recommendedScene']['reason']


@pytest.mark.asyncio
async def test_daily_brief_empty_cache_falls_back(tmp_path):
    store = await make_store(tmp_path)
    brief = store.daily_brief()
    assert brief['inspiration'] is None
    assert brief['weaknessMaterial'] is None
    assert brief['recommendedScene']['id']
    assert brief['emptyReason']


@pytest.mark.asyncio
async def test_daily_brief_no_unrelated_material(tmp_path):
    store = await make_store(tmp_path)
    seed(store)
    brief = store.daily_brief(weak_skill='pause')
    # pause 场景无达标素材 → null，不拿面试素材充数
    assert brief['weaknessMaterial'] is None
    assert '暂无与推荐场景达标相关' in brief['note']


def test_daily_brief_endpoint(tmp_path):
    app = create_app(settings(sources_cache_file=str(tmp_path / 'cache.json')))
    with TestClient(app) as client:
        headers = {'Authorization': f'Bearer {TOKEN}'}
        resp = client.get('/api/daily-brief', headers=headers, params={'weakSkill': 'decline', 'recentScenes': 'daily-decline'})
        assert resp.status_code == 200
        body = resp.json()
        assert body['recommendedScene']['goal'] == 'decline'
        assert body['recommendedScene']['id'] != 'daily-decline'
        assert client.get('/api/daily-brief').status_code in (401, 403)


# ---------- NO_PROXY 裸 IPv6 回归 ----------

def test_bare_ipv6_no_proxy_does_not_crash_startup(monkeypatch):
    monkeypatch.setenv('NO_PROXY', 'localhost,127.0.0.1,::1,fd8b:4f84:7d32:99::1')
    monkeypatch.setenv('no_proxy', '::1')
    with TestClient(create_app(settings())) as client:
        response = client.get('/health')
    assert response.status_code == 200
    import os
    assert '::1' not in os.environ['NO_PROXY']
    assert '127.0.0.1' in os.environ['NO_PROXY']
