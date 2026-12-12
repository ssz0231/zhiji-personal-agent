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


class Consent(Contract):
    accepted: Literal[True]
    version: Literal['ai-v1']
    provider: Literal['deepseek', 'bailian']
    purpose: Literal['coaching', 'profile']


class CoachingRequest(Contract):
    selection: str = Field(min_length=1, max_length=100)
    consent: Consent
    text: str = Field(min_length=1, max_length=4000)
    scene: Literal['日常', '朋友', '家庭', '职场', '恋爱']
    goal: Goal
    profile: Profile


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
