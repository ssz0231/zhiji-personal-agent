import json
import re

import httpx
from pydantic import ValidationError

from config import Settings
from models import CoachingRequest, PracticeFeedbackRequest, PracticeFeedbackResult, ProfileRequest, RelationshipProfile, Strategy, Style, Suggestion
from prompts import COACH, PRACTICE, STRATEGY, STYLE, messages
from scenes import scene_by_id


class ApiFault(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def redact(text: str) -> str:
    text = re.sub(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[邮箱]', text)
    text = re.sub(r'(?<!\d)(?:\+?86[ -]?)?1[3-9]\d{9}(?!\d)', '[手机号]', text)
    return re.sub(r'(?<!\d)\d{17}[\dXx](?!\d)', '[证件号]', text)


def relationship_payload(relationship: RelationshipProfile | None) -> dict | None:
    """关系画像注入要点：只含关系类型/偏好/雷区/近期状态（脱敏），不含称呼与 ID。"""
    if relationship is None:
        return None
    payload = {
        'relationType': redact(relationship.relationType.strip()),
        'preferences': redact(relationship.preferences.strip()),
        'sensitivities': redact(relationship.sensitivities.strip()),
        'recentState': redact(relationship.recentState.strip()),
    }
    payload = {key: value for key, value in payload.items() if value}
    return payload or None


class Engine:
    def __init__(self, settings: Settings, client: httpx.AsyncClient):
        self.settings, self.client = settings, client

    def selection(self, selection: str, consent, purpose: str) -> dict:
        model = next((m for m in self.settings.catalog() if m['id'] == selection), None)
        if not model:
            raise ApiFault(400, 'model_not_allowed', '请选择后端提供的模型。')
        if consent.provider != model['provider'] or consent.purpose != purpose or not consent.accepted:
            raise ApiFault(403, 'consent_required', '请确认当前供应商及用途的数据发送授权。')
        if not model['configured']:
            raise ApiFault(503, 'provider_not_configured', '该供应商尚未在电脑后端配置密钥。')
        return model

    async def call(self, model: dict, prompt: str, payload: dict, contract):
        provider = model['provider']
        if provider == 'deepseek':
            url = 'https://api.deepseek.com/chat/completions'
            headers = {'Authorization': 'Bearer ' + self.settings.deepseek_api_key.get_secret_value()}
        elif provider == 'ollama':
            url = self.settings.ollama_base_url + '/chat/completions'
            headers = {}
        else:
            url = self.settings.bailian_base_url + '/chat/completions'
            headers = {'Authorization': 'Bearer ' + self.settings.dashscope_api_key.get_secret_value()}
        body = {'model': model['model'], 'messages': messages(prompt, payload), 'stream': False, 'max_tokens': 2400, 'response_format': {'type': 'json_object'}}
        if provider == 'deepseek':
            body['thinking'] = {'type': 'disabled'}
        elif provider == 'bailian':
            body['enable_thinking'] = False
        try:
            async with self.client.stream('POST', url, headers=headers, json=body) as response:
                if response.status_code in (401, 403):
                    raise ApiFault(502, 'upstream_auth', '模型密钥、地域或开通权限不正确，请检查电脑配置。')
                if response.status_code == 429:
                    raise ApiFault(429, 'upstream_limit', '模型服务正在限流，请稍后重试。')
                if response.status_code != 200:
                    raise ApiFault(502, 'upstream_error', '模型服务未能完成请求，请稍后重试。')
                chunks, size = [], 0
                async for chunk in response.aiter_bytes():
                    size += len(chunk)
                    if size > 256_000:
                        raise ApiFault(502, 'invalid_output', '模型返回内容超出安全处理范围。')
                    chunks.append(chunk)
            data = json.loads(b''.join(chunks))
            choice = data['choices'][0]
            if choice.get('finish_reason') != 'stop':
                raise ApiFault(502, 'incomplete_output', '模型未完整返回，请重试，不使用截断的回复。')
            content = choice['message'].get('content')
            if not isinstance(content, str) or not content.strip():
                raise ApiFault(502, 'empty_output', '模型未返回有效内容，请重试。')
            result = contract.model_validate_json(content)
            raw_usage = data.get('usage')
            if not isinstance(raw_usage, dict):
                raw_usage = {}
            usage = {k: v for k, v in raw_usage.items() if k in ('prompt_tokens', 'completion_tokens', 'total_tokens') and isinstance(v, int) and not isinstance(v, bool) and v >= 0}
            return result, usage
        except ApiFault:
            raise
        except httpx.TimeoutException:
            raise ApiFault(504, 'model_timeout', '模型请求超时，请稍后重试。') from None
        except httpx.HTTPError:
            raise ApiFault(502, 'connection_error', '电脑暂时无法连接模型服务。') from None
        except (ValueError, KeyError, IndexError, TypeError, ValidationError):
            raise ApiFault(502, 'invalid_output', '模型输出格式不合格，请重试，不展示未验证内容。') from None

    async def coaching(self, request: CoachingRequest) -> dict:
        model = self.selection(request.selection, request.consent, 'coaching')
        scopes = request.consent.effective_scopes()
        if not scopes.conversation:
            raise ApiFault(403, 'consent_required', '对话原文未授权，无法进行教练分析；请在授权中开启或改用离线示例。')
        if not request.text.strip():
            raise ApiFault(400, 'empty_input', '请先选择必要的聊天片段。')
        # 细粒度同意：未授权的数据类型绝不进入模型请求（后端强制执行，不依赖前端过滤）
        raw_samples = request.profile.samples if scopes.style else []
        samples = [{'id': s.id, 'text': redact(s.text)} for s in raw_samples]
        ids = {s['id'] for s in samples}
        payload = {'text': redact(request.text), 'scene': request.scene, 'goal': request.goal, 'tone': request.profile.tone, 'short': request.profile.short, 'boundary': redact(request.profile.boundary), 'selfSamples': samples}
        scene = scene_by_id(request.sceneId) if request.sceneId else None
        if scene:
            payload['sceneGuide'] = {'label': scene['label'], 'situation': scene['situation'], 'guidance': scene['guidance'], 'caution': scene['caution']}
        # 关系画像归背景类数据：背景未授权时后端强制过滤，即使客户端发送了也不注入
        relationship = relationship_payload(request.relationship) if scopes.background else None
        if relationship:
            payload['relationshipContext'] = relationship
        style = request.profile.style if scopes.style else None
        if style and set(style.sourceIds).issubset(ids):
            payload['confirmedStyle'] = {'summary': style.summary, 'cues': style.cues}
        background = redact(request.profile.background.strip()) if scopes.background else ''
        usage = {}
        private = None
        if background and request.profile.disclosure == 'understand':
            private, usage = await self.call(model, STRATEGY, {**payload, 'privateBackground': background}, Strategy)
            payload['privateStrategy'] = private.model_dump()
        elif background and request.profile.disclosure == 'mention':
            payload['backgroundAllowedToMention'] = background
        result, final_usage = await self.call(model, COACH, payload, Suggestion)
        if private and (private.safety or private.action == 'no_reply') and (result.candidates or (private.safety and not result.safety)):
            raise ApiFault(502, 'unsafe_output', '模型回复未遵守私人行动判断的安全约束，已拦截。')
        if not set(result.sourceIds).issubset(ids) or len({c.id for c in result.candidates}) != len(result.candidates):
            raise ApiFault(502, 'invalid_sources', '模型引用的个人样本或候选格式无效，请重试。')
        if result.recommendedId and result.recommendedId not in {c.id for c in result.candidates}:
            raise ApiFault(502, 'invalid_output', '模型推荐项不在已验证候选中。')
        if not result.candidates and result.decision not in ('no_reply', 'pause') and not result.safety:
            raise ApiFault(502, 'invalid_output', '模型未返回完整的候选建议。')
        if (result.decision == 'no_reply' or result.safety) and result.candidates:
            raise ApiFault(502, 'unsafe_output', '模型行动与候选不一致，请重试。')
        output_text = json.dumps(result.model_dump(), ensure_ascii=False)
        if background and request.profile.disclosure != 'mention' and len(background) >= 4 and background in output_text:
            raise ApiFault(502, 'privacy_violation', '模型回复包含未获披露许可的背景，已拦截。')
        if re.search(r'你有病|傻[逼比]|滚蛋|废物|逼你答应|不答应就', ' '.join(c.text for c in result.candidates)):
            raise ApiFault(502, 'unsafe_output', '模型输出包含不适当表达，已拦截。')
        labels = {'natural': '自然口语', 'gentle': '温和细腻', 'direct': '简短直接'}
        actions = {'reply': '表达真实意思', 'clarify': '先澄清，再表达', 'pause': '给自己一点时间', 'boundary': '清楚表达个人边界', 'no_reply': '不继续这次互动'}
        candidates = [{'id': c.id, 'label': labels[c.id], 'text': redact(c.text), 'reason': redact(c.reason)} for c in result.candidates]
        candidates.sort(key=lambda c: c['id'] != result.recommendedId)
        sources = [f"模型：{model['label']} / {model['model']}", f"偏好：{labels[request.profile.tone]}"]
        if scene:
            sources.append(f"场景：{scene['label']}（本地场景库）")
        if not scopes.style:
            sources.append('风格数据未授权：本次未发送本人样本与风格摘要')
        if not scopes.background:
            sources.append('背景未授权：本次未发送个人背景')
        if relationship:
            sources.append(f"参考了你手动填写的关系画像（{relationship.get('relationType') or '关系备忘'}，背景授权）")
        elif request.relationship is not None and not scopes.background:
            sources.append('关系画像未授权：本次未发送关系画像')
        sources += [f'本人样本：{source}' for source in result.sourceIds]
        if not samples:
            sources.append('没有本人样本；当前个性化仅依据你主动提供的偏好与情境')
        if background and request.profile.disclosure == 'understand':
            sources.append('背景仅用于内部行动判断，未提供给生成回复阶段')
        if style and 'confirmedStyle' in payload:
            sources.append('参考了用户已确认的表达风格摘要')
        combined_usage = {k: usage.get(k, 0) + final_usage.get(k, 0) for k in set(usage) | set(final_usage)}
        return {'origin': 'ai', 'action': actions[result.decision], 'decision': result.decision, 'explanation': redact(result.explanation), 'tip': redact(result.tip), 'candidates': candidates, 'sources': sources, 'safety': result.safety, 'provider': model['provider'], 'model': model['model'], 'usage': combined_usage}

    async def practice_feedback(self, request: PracticeFeedbackRequest) -> dict:
        model = self.selection(request.selection, request.consent, 'coaching')
        scopes = request.consent.effective_scopes()
        if not scopes.conversation:
            raise ApiFault(403, 'consent_required', '对话原文未授权，无法进行 AI 练习反馈；请在授权中开启或使用本地规则反馈。')
        if not request.answer.strip():
            raise ApiFault(400, 'empty_input', '先用自己的话写一句试试。')
        payload: dict = {'answer': redact(request.answer.strip()), 'goal': request.goal, 'tone': request.tone, 'short': request.short}
        scene = scene_by_id(request.sceneId) if request.sceneId else None
        if scene:
            payload['sceneGuide'] = {'label': scene['label'], 'situation': scene['situation'], 'guidance': scene['guidance'], 'caution': scene['caution'], 'practicePrompt': scene['practice']['prompt']}
        relationship = relationship_payload(request.relationship) if scopes.background else None
        if relationship:
            payload['relationshipContext'] = relationship
        result, usage = await self.call(model, PRACTICE, payload, PracticeFeedbackResult)
        if re.search(r'你有病|傻[逼比]|滚蛋|废物|逼你答应|不答应就', result.improved):
            raise ApiFault(502, 'unsafe_output', '模型改进版说法包含不适当表达，已拦截。')
        sources = [f"模型：{model['label']} / {model['model']}"]
        if scene:
            sources.append(f"场景：{scene['label']}（本地场景库）")
        if relationship:
            sources.append(f"参考了你手动填写的关系画像（{relationship.get('relationType') or '关系备忘'}，背景授权）")
        elif request.relationship is not None and not scopes.background:
            sources.append('关系画像未授权：本次未发送关系画像')
        return {
            'origin': 'ai',
            'strengths': [redact(item) for item in result.strengths],
            'issues': [redact(item) for item in result.issues],
            'improved': redact(result.improved),
            'nextPractice': redact(result.nextPractice),
            'safety': result.safety,
            'sources': sources,
            'provider': model['provider'],
            'model': model['model'],
            'usage': usage,
        }

    async def analyze(self, request: ProfileRequest) -> dict:
        model = self.selection(request.selection, request.consent, 'profile')
        if not request.consent.effective_scopes().style:
            raise ApiFault(403, 'consent_required', '风格数据未授权，无法分析本人样本；请在授权中开启风格数据。')
        result, usage = await self.call(model, STYLE, {'selfSamples': [{'id': s.id, 'text': redact(s.text)} for s in request.samples]}, Style)
        if not set(result.sourceIds).issubset({s.id for s in request.samples}):
            raise ApiFault(502, 'invalid_sources', '风格摘要引用了不存在的本人样本。')
        return {'style': {'summary': redact(result.summary), 'cues': [redact(c) for c in result.cues], 'sourceIds': result.sourceIds}, 'origin': 'ai', 'provider': model['provider'], 'model': model['model'], 'usage': usage}
