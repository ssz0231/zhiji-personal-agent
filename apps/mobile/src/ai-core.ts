import { redact, type CoachingResult, type PersonalStyle, type Profile, type RelationshipProfile, type Sample } from './coach.ts';

export interface AiModel {
  id: string;
  provider: 'deepseek' | 'bailian' | 'ollama';
  model: string;
  label: string;
  region: string;
  configured: boolean;
  consentVersion: string;
}

export interface AiSettings {
  url: string;
  token: string;
  selection: string;
}

export interface AiResult extends CoachingResult {
  origin: 'ai';
  provider: string;
  model: string;
  requestId: string;
}

export type Purpose = 'coaching' | 'profile';
export const defaultAiSettings = (): AiSettings => ({ url: 'http://localhost:8765', token: '', selection: 'deepseek:deepseek-flash' });

export function validateBackendUrl(raw: string): string {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new Error('请填写完整的后端地址。'); }
  const loopback = ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('仅允许 HTTPS 后端或 USB 调试使用的本机 localhost 地址，不允许明文局域网。');
  }
  return url.origin;
}

export function consentKey(model: AiModel, purpose: Purpose): string {
  return `${model.provider}:${model.region}:${model.consentVersion}:${purpose}`;
}

export interface ConsentScopes {
  conversation: boolean;
  style: boolean;
  background: boolean;
}

export const DEFAULT_SCOPES: ConsentScopes = { conversation: true, style: true, background: true };

export function payloadProfile(profile: Profile, scopes: ConsentScopes = DEFAULT_SCOPES): Profile {
  const samples = scopes.style ? profile.samples : [];
  const sampleIds = new Set(samples.map(sample => sample.id));
  return {
    name: '',
    tone: profile.tone,
    short: profile.short,
    disclosure: profile.disclosure,
    background: !scopes.background || profile.disclosure === 'exclude' ? '' : redact(profile.background),
    boundary: redact(profile.boundary),
    samples: samples.map(sample => ({ ...sample, text: redact(sample.text) })),
    style: scopes.style && profile.style && profile.style.sourceIds.every(id => sampleIds.has(id)) ? profile.style : null,
  };
}

export function payloadRelationship(relationship: RelationshipProfile | undefined, scopes: ConsentScopes = DEFAULT_SCOPES): RelationshipProfile | null {
  // 关系画像归背景类数据：背景未授权时前端不发送，后端还会再次强制过滤。
  if (!relationship || !scopes.background) return null;
  return {
    ...relationship,
    name: relationship.name.slice(0, 24),
    relationType: redact(relationship.relationType).slice(0, 24),
    preferences: redact(relationship.preferences).slice(0, 240),
    sensitivities: redact(relationship.sensitivities).slice(0, 240),
    recentState: redact(relationship.recentState).slice(0, 240),
  };
}

export interface PracticeFeedbackResult {
  origin: 'ai';
  strengths: string[];
  issues: string[];
  improved: string;
  nextPractice: string;
  safety: boolean;
  sources: string[];
  provider: string;
  model: string;
  requestId: string;
}

export function isPracticeFeedbackResult(value: unknown): value is PracticeFeedbackResult {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<PracticeFeedbackResult>;
  return r.origin === 'ai' && typeof r.improved === 'string' && r.improved.length > 0 && r.improved.length <= 300
    && typeof r.nextPractice === 'string' && typeof r.safety === 'boolean' && typeof r.provider === 'string' && typeof r.model === 'string' && typeof r.requestId === 'string'
    && Array.isArray(r.strengths) && r.strengths.length <= 4 && r.strengths.every(item => typeof item === 'string')
    && Array.isArray(r.issues) && r.issues.length <= 4 && r.issues.every(item => typeof item === 'string')
    && Array.isArray(r.sources) && r.sources.every(item => typeof item === 'string');
}

export function sampleFingerprint(samples: Sample[]): string {
  return JSON.stringify(samples.map(sample => [sample.id, sample.text, sample.source]));
}

export function isPersonalStyle(value: unknown): value is PersonalStyle {
  if (!value || typeof value !== 'object') return false;
  const style = value as Partial<PersonalStyle>;
  return typeof style.summary === 'string' && style.summary.length > 0 && style.summary.length <= 120
    && Array.isArray(style.cues) && style.cues.length > 0 && style.cues.length <= 6 && style.cues.every(cue => typeof cue === 'string' && cue.length <= 80)
    && Array.isArray(style.sourceIds) && style.sourceIds.length > 0 && style.sourceIds.length <= 8 && style.sourceIds.every(id => typeof id === 'string');
}

export function isAiResult(value: unknown): value is AiResult {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<AiResult>;
  return r.origin === 'ai' && typeof r.action === 'string' && typeof r.explanation === 'string' && typeof r.tip === 'string'
    && typeof r.safety === 'boolean' && typeof r.provider === 'string' && typeof r.model === 'string' && typeof r.requestId === 'string'
    && Array.isArray(r.sources) && r.sources.every(item => typeof item === 'string')
    && Array.isArray(r.candidates) && r.candidates.length <= 3 && r.candidates.every(item => item && ['natural', 'gentle', 'direct'].includes(item.id) && typeof item.label === 'string' && typeof item.text === 'string' && item.text.length <= 300 && typeof item.reason === 'string');
}


export interface PlatformEntry {
  id: string;
  platform: string;
  category: string;
  tier: 'A' | 'B' | 'C';
  tool: string;
  access: string;
  useTags: string[];
  license: string;
  enabled: boolean;
  status: string;
  lastFetchedAt: string;
  itemCount: number;
  error: string;
  manualReason: string;
  adapter: string;
  lastSuccessAt?: string;
  lastSuccessItemCount?: number;
  rsshubInstance?: string;
}

export interface SourceItem {
  sourceId: string;
  kind: string;
  title: string;
  url: string;
  summary: string;
  publishedAt: string;
  fetchedAt: string;
  tags: string[];
  sceneIds?: string[];
  useTags?: string[];
}

export interface AdapterEntry {
  id: string;
  name: string;
  platforms: string[];
  tool: string;
  repo: string;
  stars: number;
  maintenance: string;
  license: string;
  risk: string;
  userSteps: string[];
  useTags: string[];
  enabled: boolean;
  acknowledged: boolean;
  status: string;
  lastFetchedAt: string;
  itemCount: number;
  error: string;
}

export interface Insights {
  date: string;
  dailyInspiration: SourceItem | null;
  channels: Record<string, SourceItem[]>;
  sceneMaterials: Record<string, SourceItem[]>;
  jobSignals: { skill: string; count: number }[];
  totalItems: number;
  note: string;
}

export function isPlatformCatalog(value: unknown): value is { platforms: PlatformEntry[]; totalPlatforms: number } {
  if (!value || typeof value !== 'object') return false;
  const data = value as { platforms?: unknown };
  return Array.isArray(data.platforms) && data.platforms.every(item => item && typeof item.id === 'string' && typeof item.platform === 'string' && ['A', 'B', 'C'].includes(item.tier) && typeof item.status === 'string');
}

export interface DailyBrief {
  date: string;
  generatedAt: string;
  inspiration: SourceItem | null;
  weaknessMaterial: (SourceItem & { matchScore?: number }) | null;
  jobSignals: { skill: string; count: number }[];
  recommendedScene: { id: string; label: string; goal: string; reason: string };
  basis: string;
  emptyReason: string;
  note: string;
}

export function isDailyBrief(value: unknown): value is DailyBrief {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<DailyBrief>;
  return typeof data.date === 'string' && Array.isArray(data.jobSignals)
    && !!data.recommendedScene && typeof data.recommendedScene.id === 'string' && typeof data.recommendedScene.reason === 'string';
}

export function isInsights(value: unknown): value is Insights {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<Insights>;
  return typeof data.totalItems === 'number' && typeof data.channels === 'object' && data.channels !== null && Array.isArray(data.jobSignals);
}

export function statusLabel(status: string): string {
  return { ok: '已抓取', cached: '缓存可用', idle: '待刷新', disabled: '已停用', degraded: '降级（保留旧缓存）', error: '抓取失败', adapter: '适配器', manual: '手动导入', unconfigured: '未配置' }[status] ?? status;
}
