import { redact, type CoachingResult, type PersonalStyle, type Profile, type Sample } from './coach.ts';

export interface AiModel {
  id: string;
  provider: 'deepseek' | 'bailian';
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

export function payloadProfile(profile: Profile): Profile {
  const sampleIds = new Set(profile.samples.map(sample => sample.id));
  return {
    name: '',
    tone: profile.tone,
    short: profile.short,
    disclosure: profile.disclosure,
    background: profile.disclosure === 'exclude' ? '' : redact(profile.background),
    boundary: redact(profile.boundary),
    samples: profile.samples.map(sample => ({ ...sample, text: redact(sample.text) })),
    style: profile.style && profile.style.sourceIds.every(id => sampleIds.has(id)) ? profile.style : null,
  };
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
