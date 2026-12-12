import asyncio
import hmac
from collections import deque
from contextlib import asynccontextmanager
from time import monotonic
from uuid import uuid4

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from config import Settings
from engine import ApiFault, Engine
from models import CoachingRequest, ProfileRequest


def create_app(settings: Settings | None = None, transport=None) -> FastAPI:
    config = settings or Settings()
    slots = asyncio.Semaphore(2)
    calls: deque[float] = deque()

    @asynccontextmanager
    async def lifespan(application):
        async with httpx.AsyncClient(timeout=httpx.Timeout(40, connect=10), follow_redirects=False, transport=transport) as client:
            application.state.engine = Engine(config, client)
            yield

    application = FastAPI(title='知己个人内测 API', version='0.2.0', lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    application.add_middleware(CORSMiddleware, allow_origins=['http://localhost:8081', 'http://127.0.0.1:8081', 'http://localhost:4180', 'http://127.0.0.1:4180'], allow_methods=['GET', 'POST'], allow_headers=['Authorization', 'Content-Type'])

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
        return {'status': 'ok', 'version': '0.2.0'}

    @application.get('/api/models', dependencies=[Depends(authorize)])
    async def models():
        return {'models': config.catalog()}

    @application.post('/api/coaching', dependencies=[Depends(authorize)])
    async def coaching(payload: CoachingRequest, request: Request):
        return await run(request, lambda: application.state.engine.coaching(payload))

    @application.post('/api/profile/analyze', dependencies=[Depends(authorize)])
    async def profile(payload: ProfileRequest, request: Request):
        return await run(request, lambda: application.state.engine.analyze(payload))

    return application
