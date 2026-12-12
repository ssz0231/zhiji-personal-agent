from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

ShortText = Annotated[str, Field(min_length=1, max_length=180)]
Goal = Literal['connect', 'decline', 'clarify', 'pause']
Tone = Literal['natural', 'gentle', 'direct']
Action = Literal['reply', 'clarify', 'pause', 'boundary', 'no_reply']


class Contract(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Sample(Contract):
    id: str = Field(min_length=1, max_length=100)
    text: ShortText
    source: Literal['manual', 'import']
    createdAt: str = Field(max_length=80)


class Style(Contract):
    summary: str = Field(min_length=1, max_length=120)
    cues: list[Annotated[str, Field(min_length=1, max_length=80)]] = Field(min_length=1, max_length=6)
    sourceIds: list[Annotated[str, Field(min_length=1, max_length=100)]] = Field(min_length=1, max_length=8)


class Profile(Contract):
    name: str = Field(max_length=16)
    tone: Tone
    short: bool
    boundary: str = Field(max_length=120)
    background: str = Field(max_length=120)
    disclosure: Literal['understand', 'mention', 'exclude']
    samples: list[Sample] = Field(max_length=8)
    style: Style | None = None


class ConsentScopes(Contract):
    conversation: bool = True
    style: bool = True
    background: bool = True


class Consent(Contract):
    accepted: Literal[True]
    version: Literal['ai-v1', 'ai-v2']
    provider: Literal['deepseek', 'bailian', 'ollama']
    purpose: Literal['coaching', 'profile']
    scopes: ConsentScopes = ConsentScopes()

    def effective_scopes(self) -> ConsentScopes:
        # ai-v1 是全有/全无授权，兼容为全部授权；ai-v2 按数据类型细粒度授权。
        if self.version == 'ai-v1':
            return ConsentScopes()
        return self.scopes


class RelationshipProfile(Contract):
    """用户手动填写的关系备忘（非第三方人格档案）：只存本机，注入受背景同意门控。"""

    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=24)
    relationType: str = Field(default='', max_length=24)
    preferences: str = Field(default='', max_length=240)
    sensitivities: str = Field(default='', max_length=240)
    recentState: str = Field(default='', max_length=240)
    updatedAt: str = Field(default='', max_length=80)


class CoachingRequest(Contract):
    selection: str = Field(min_length=1, max_length=100)
    consent: Consent
    text: str = Field(min_length=1, max_length=4000)
    scene: Literal['日常', '朋友', '家庭', '职场', '恋爱']
    sceneId: str = Field(default='', max_length=64)
    goal: Goal
    profile: Profile
    relationship: RelationshipProfile | None = None


class PracticeFeedbackRequest(Contract):
    selection: str = Field(min_length=1, max_length=100)
    consent: Consent
    answer: str = Field(min_length=1, max_length=600)
    goal: Goal
    sceneId: str = Field(default='', max_length=64)
    tone: Tone = 'natural'
    short: bool = True
    relationship: RelationshipProfile | None = None


class PracticeFeedbackResult(Contract):
    strengths: list[Annotated[str, Field(min_length=1, max_length=120)]] = Field(max_length=4)
    issues: list[Annotated[str, Field(min_length=1, max_length=120)]] = Field(max_length=4)
    improved: str = Field(min_length=1, max_length=300)
    nextPractice: str = Field(min_length=1, max_length=180)
    safety: bool


class SourceToggleRequest(Contract):
    id: str = Field(min_length=1, max_length=40)
    enabled: bool


class SourceClearRequest(Contract):
    id: str = Field(default='', max_length=40)


class FetchUrlRequest(Contract):
    url: str = Field(min_length=8, max_length=2000)


class AdapterEnableRequest(Contract):
    id: str = Field(min_length=1, max_length=40)
    acknowledged: bool
    baseUrl: str = Field(default='', max_length=300)
    outputDir: str = Field(default='', max_length=500)
    accountsDb: str = Field(default='', max_length=500)
    token: str = Field(default='', max_length=500)


class AdapterFetchRequest(Contract):
    id: str = Field(min_length=1, max_length=40)
    query: str = Field(default='沟通技巧', max_length=80)


class ProfileRequest(Contract):
    selection: str = Field(min_length=1, max_length=100)
    consent: Consent
    samples: list[Sample] = Field(min_length=1, max_length=8)


class Strategy(Contract):
    action: Action
    safety: bool


class Candidate(Contract):
    id: Tone
    text: str = Field(min_length=1, max_length=300)
    reason: str = Field(min_length=1, max_length=150)


class Suggestion(Contract):
    decision: Action
    explanation: str = Field(min_length=1, max_length=400)
    tip: str = Field(min_length=1, max_length=180)
    candidates: list[Candidate] = Field(max_length=3)
    recommendedId: Tone | None
    safety: bool
    sourceIds: list[Annotated[str, Field(max_length=100)]] = Field(max_length=8)
