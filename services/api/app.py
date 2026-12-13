import asyncio
import hmac
import logging
import os
from collections import deque
from contextlib import asynccontextmanager
from time import monotonic
from uuid import uuid4

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from adapters import AdapterStore
from config import Settings
from engine import ApiFault, Engine
from models import AdapterEnableRequest, AdapterFetchRequest, CoachingRequest, FetchUrlRequest, PracticeFeedbackRequest, ProfileRequest, SourceClearRequest, SourceToggleRequest
from scenes import scene_catalog
from sources import SourceStore, refresh_quietly

VERSION = '0.5.0'
logger = logging.getLogger('zhiji.api')


def sanitize_no_proxy_env() -> None:
    """httpx 无法解析 NO_PROXY 里的 IPv6 字面量条目（裸写 ::1 或带括号 [::1] 都会让客户端创建崩溃）。
    移除 IPv6 字面量条目，其余条目（主机名、IPv4、host:port）原样保留；只改本进程环境。
    代价：对 IPv6 字面量地址的请求不再绕过代理，本应用只访问域名与 127.0.0.1/localhost，无实际影响。"""
    for key in ('NO_PROXY', 'no_proxy'):
        raw = os.environ.get(key)
        if not raw:
            continue
        fixed = []
        for entry in raw.split(','):
            item = entry.strip()
            if not item:
                continue
            bare = item[1:-1] if item.startswith('[') and item.endswith(']') else item
            if bare.count(':') >= 2:
                continue
            fixed.append(item)
        os.environ[key] = ','.join(fixed)


def create_app(settings: Settings | None = None, transport=None) -> FastAPI:
    sanitize_no_proxy_env()
    config = settings or Settings()
    slots = asyncio.Semaphore(2)
    calls: deque[float] = deque()

    @asynccontextmanager
    async def lifespan(application):
        sanitize_no_proxy_env()
        async with httpx.AsyncClient(timeout=httpx.Timeout(40, connect=10), follow_redirects=False, transport=transport) as client:
            application.state.engine = Engine(config, client)
            application.state.sources = SourceStore(config, client, resolve_check=transport is None)
            application.state.adapters = AdapterStore(config, client)
            # 仅真实网络环境预热缓存；注入 mock 传输的测试环境不自动出站
            warmup = asyncio.create_task(refresh_quietly(application.state.sources)) if transport is None else None
            yield
            if warmup is not None:
                warmup.cancel()

    application = FastAPI(title='知己个人内测 API', version=VERSION, lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    application.add_middleware(CORSMiddleware, allow_origins=['http://localhost:8081', 'http://127.0.0.1:8081', 'http://localhost:4180', 'http://127.0.0.1:4180'], allow_methods=['GET', 'POST'], allow_headers=['Authorization', 'Content-Type'])

    @application.middleware('http')
    async def request_id_and_log(request: Request, call_next):
        request_id = str(uuid4())
        request.state.request_id = request_id
        started = monotonic()
        response = await call_next(request)
        response.headers['X-Request-Id'] = request_id
        # 无正文日志：只记录方法/路径/状态/耗时/请求 ID，绝不记录请求或响应内容
        logger.info('request method=%s path=%s status=%s ms=%s id=%s', request.method, request.url.path, response.status_code, round((monotonic() - started) * 1000), request_id)
        return response

    @application.middleware('http')
    async def bounded_body(request: Request, call_next):
        length = request.headers.get('content-length')
        if length and (not length.isdigit() or int(length) > 32_000):
            return JSONResponse({'code': 'body_too_large', 'message': '请求内容过大。'}, status_code=413)
        if request.method == 'POST':
            size, chunks = 0, []
            async for chunk in request.stream():
                size += len(chunk)
                if size > 32_000:
                    return JSONResponse({'code': 'body_too_large', 'message': '请求内容过大。'}, status_code=413)
                chunks.append(chunk)
            request._body = b''.join(chunks)
        response = await call_next(request)
        response.headers['Cache-Control'] = 'no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response

    @application.exception_handler(ApiFault)
    async def fault_handler(request, error):
        return JSONResponse({'code': error.code, 'message': error.message}, status_code=error.status)

    @application.exception_handler(RequestValidationError)
    async def validation_handler(request, error):
        return JSONResponse({'code': 'invalid_request', 'message': '请检查输入、样本范围和当前授权。'}, status_code=422)

    async def authorize(request: Request):
        supplied = request.headers.get('authorization', '')
        expected = 'Bearer ' + config.app_access_token.get_secret_value()
        if not hmac.compare_digest(supplied.encode(), expected.encode()):
            raise ApiFault(401, 'unauthorized', '后端访问令牌不正确，请在“我的”中配置。')

    async def run(request: Request, operation):
        now = monotonic()
        while calls and calls[0] < now - 60:
            calls.popleft()
        if len(calls) >= 10:
            raise ApiFault(429, 'rate_limit', '个人内测每分钟最多 10 次 AI 请求。')
        if slots.locked():
            raise ApiFault(429, 'busy', '已有模型请求正在处理，请稍后重试。')
        calls.append(now)
        async def disconnected():
            while not await request.is_disconnected():
                await asyncio.sleep(0.1)

        async with slots:
            work = asyncio.create_task(operation())
            watcher = asyncio.create_task(disconnected())
            try:
                done, _ = await asyncio.wait({work, watcher}, timeout=75, return_when=asyncio.FIRST_COMPLETED)
                if work not in done:
                    raise ApiFault(499 if watcher in done else 504, 'cancelled' if watcher in done else 'model_timeout', '请求已取消。' if watcher in done else '模型处理超时，请稍后重试。')
                result = await work
                return {**result, 'requestId': str(uuid4())}
            finally:
                for task in (work, watcher):
                    if not task.done():
                        task.cancel()
                await asyncio.gather(work, watcher, return_exceptions=True)

    @application.get('/health')
    async def health():
        sources_summary = application.state.sources.summary() if hasattr(application.state, 'sources') else {'enabled': 0, 'cachedItems': 0}
        return {'status': 'ok', 'version': VERSION, 'providers': config.provider_status(), 'sources': sources_summary}

    @application.get('/api/models', dependencies=[Depends(authorize)])
    async def models():
        return {'models': config.catalog()}

    @application.get('/api/scenes', dependencies=[Depends(authorize)])
    async def scenes():
        return {'scenes': scene_catalog()}

    @application.get('/api/sources', dependencies=[Depends(authorize)])
    async def sources():
        return application.state.sources.catalog(application.state.adapters)

    @application.post('/api/sources/refresh', dependencies=[Depends(authorize)])
    async def sources_refresh(request: Request):
        source_id = None
        try:
            payload = await request.json()
            if isinstance(payload, dict) and isinstance(payload.get('id'), str):
                source_id = payload['id']
        except Exception:
            source_id = None
        return await application.state.sources.refresh(source_id=source_id, force=True)

    @application.post('/api/sources/toggle', dependencies=[Depends(authorize)])
    async def sources_toggle(payload: SourceToggleRequest):
        updated = application.state.sources.toggle(payload.id, payload.enabled)
        if updated is None:
            raise ApiFault(404, 'source_not_found', '数据源不存在或该平台不走 A 层开关。')
        return {'source': updated}

    @application.post('/api/sources/clear', dependencies=[Depends(authorize)])
    async def sources_clear(payload: SourceClearRequest):
        return application.state.sources.clear(payload.id or None)

    @application.post('/api/fetch-url', dependencies=[Depends(authorize)])
    async def fetch_url(payload: FetchUrlRequest):
        try:
            return await application.state.sources.fetch_url(payload.url)
        except ValueError as error:
            raise ApiFault(400, 'invalid_url', str(error)) from None
        except RuntimeError as error:
            raise ApiFault(502, 'fetch_failed', str(error)) from None

    @application.get('/api/adapters', dependencies=[Depends(authorize)])
    async def adapters():
        return application.state.adapters.catalog()

    @application.post('/api/adapters/enable', dependencies=[Depends(authorize)])
    async def adapters_enable(payload: AdapterEnableRequest):
        try:
            return application.state.adapters.enable(payload.id, payload.acknowledged, payload.baseUrl, payload.outputDir, payload.accountsDb, payload.token)
        except KeyError:
            raise ApiFault(404, 'adapter_not_found', '适配器不存在。') from None
        except PermissionError as error:
            raise ApiFault(403, 'consent_required', str(error)) from None

    @application.post('/api/adapters/disable', dependencies=[Depends(authorize)])
    async def adapters_disable(payload: SourceToggleRequest):
        try:
            return application.state.adapters.disable(payload.id)
        except KeyError:
            raise ApiFault(404, 'adapter_not_found', '适配器不存在。') from None

    @application.post('/api/adapters/fetch', dependencies=[Depends(authorize)])
    async def adapters_fetch(payload: AdapterFetchRequest):
        try:
            return await application.state.adapters.fetch(payload.id, payload.query)
        except KeyError:
            raise ApiFault(404, 'adapter_not_found', '适配器不存在。') from None

    @application.post('/api/adapters/clear', dependencies=[Depends(authorize)])
    async def adapters_clear(payload: SourceClearRequest):
        try:
            return application.state.adapters.clear(payload.id)
        except KeyError:
            raise ApiFault(404, 'adapter_not_found', '适配器不存在。') from None

    @application.get('/api/insights', dependencies=[Depends(authorize)])
    async def insights():
        return application.state.sources.insights(application.state.adapters)

    @application.get('/api/daily-brief', dependencies=[Depends(authorize)])
    async def daily_brief(weakSkill: str = '', recentScenes: str = ''):
        recent = [scene_id.strip() for scene_id in recentScenes.split(',') if scene_id.strip()][:12]
        return application.state.sources.daily_brief(application.state.adapters, weak_skill=weakSkill.strip()[:24], recent_scenes=recent)

    @application.post('/api/coaching', dependencies=[Depends(authorize)])
    async def coaching(payload: CoachingRequest, request: Request):
        return await run(request, lambda: application.state.engine.coaching(payload))

    @application.post('/api/practice-feedback', dependencies=[Depends(authorize)])
    async def practice_feedback(payload: PracticeFeedbackRequest, request: Request):
        return await run(request, lambda: application.state.engine.practice_feedback(payload))

    @application.post('/api/profile/analyze', dependencies=[Depends(authorize)])
    async def profile(payload: ProfileRequest, request: Request):
        return await run(request, lambda: application.state.engine.analyze(payload))

    return application
