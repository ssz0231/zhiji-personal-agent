import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentKey, isAiResult, isPersonalStyle, payloadProfile, validateBackendUrl } from './ai-core.ts';
import { emptyData, sanitizeLocalData } from './coach.ts';

test('USB 地址与 HTTPS 合法，明文远程及带凭证 URL 拒绝', () => {
  assert.equal(validateBackendUrl('http://localhost:8000'), 'http://localhost:8000');
  assert.equal(validateBackendUrl('https://example.com/'), 'https://example.com');
  for (const value of ['http://192.168.1.2:8000', 'https://user:pass@example.com', 'https://example.com/path', 'https://example.com/?token=secret']) assert.throws(() => validateBackendUrl(value));
});
test('exclude 背景不进入请求，私人昵称不上传', () => {
  const profile = { ...emptyData().profile, name: '私人昵称', background: '隐私内容', disclosure: 'exclude' as const };
  const data = payloadProfile(profile);
  assert.equal(data.name, '');
  assert.equal(data.background, '');
});
test('仅理解背景明确发送，但许可不改成允许提及', () => {
  const profile = { ...emptyData().profile, background: '合成测试背景' };
  assert.equal(payloadProfile(profile).disclosure, 'understand');
  assert.equal(payloadProfile(profile).background, '合成测试背景');
});
test('不存在来源的风格摘要无效', () => {
  const profile = { ...emptyData().profile, style: { summary: '短句', cues: ['简短'], sourceIds: ['missing'] } };
  assert.equal(payloadProfile(profile).style, null);
  assert.equal(sanitizeLocalData({ version: 1, profile }).profile.style, undefined);
});
test('授权绑定供应商地域及用途', () => {
  const model = { id: 'deepseek:deepseek-flash', model: 'deepseek-flash', label: 'DeepSeek', provider: 'deepseek' as const, region: '官方服务', configured: true, consentVersion: 'ai-v1' };
  assert.notEqual(consentKey(model, 'profile'), consentKey(model, 'coaching'));
  assert.notEqual(consentKey(model, 'coaching'), consentKey({ ...model, provider: 'bailian', region: '北京' }, 'coaching'));
});
test('无来源或过长的模型结构不会当真实 AI 返回', () => {
  assert.equal(isAiResult({ origin: 'local' }), false);
  assert.equal(isPersonalStyle({ summary: '短句', cues: ['直接'], sourceIds: ['s1'] }), true);
  assert.equal(isPersonalStyle({ summary: '短句', cues: ['直接'], sourceIds: [] }), false);
});

import { isDailyBrief, isInsights, isPlatformCatalog, isPracticeFeedbackResult, payloadProfile as scopedPayload, payloadRelationship, statusLabel } from './ai-core.ts';

test('细粒度同意：风格关闭不发送样本，背景关闭不发送背景', () => {
  const profile = { ...emptyData().profile, background: '合成背景', disclosure: 'mention' as const, samples: [{ id: 's1', text: '本人原话', source: 'manual' as const, createdAt: '2026-12-12' }], style: { summary: '短句', cues: ['直接'], sourceIds: ['s1'] } };
  const noStyle = scopedPayload(profile, { conversation: true, style: false, background: true });
  assert.equal(noStyle.samples.length, 0);
  assert.equal(noStyle.style, null);
  const noBackground = scopedPayload(profile, { conversation: true, style: true, background: false });
  assert.equal(noBackground.background, '');
  assert.equal(noBackground.samples.length, 1);
});

test('关系画像 payload：背景关闭不发送，开启时脱敏', () => {
  const relationship = { id: 'r1', name: '领导', relationType: '领导', preferences: '先结论，电话 13800138000', sensitivities: '在意迟到', recentState: '赶项目', updatedAt: '2026-12-12' };
  assert.equal(payloadRelationship(relationship, { conversation: true, style: true, background: false }), null);
  assert.equal(payloadRelationship(undefined, { conversation: true, style: true, background: true }), null);
  const sent = payloadRelationship(relationship, { conversation: true, style: true, background: true });
  assert.ok(sent);
  assert.doesNotMatch(sent.preferences, /13800138000/);
  assert.match(sent.preferences, /\[手机号\]/);
});

test('练习反馈结构校验拒绝不合格返回', () => {
  assert.equal(isPracticeFeedbackResult({ origin: 'ai', strengths: ['清楚'], issues: [], improved: '改进版', nextPractice: '再练一次', safety: false, sources: [], provider: 'deepseek', model: 'm', requestId: 'r' }), true);
  assert.equal(isPracticeFeedbackResult({ origin: 'ai', improved: '' }), false);
  assert.equal(isPracticeFeedbackResult({ origin: 'local', strengths: [], issues: [], improved: 'x', nextPractice: 'y', safety: false, sources: [], provider: 'p', model: 'm', requestId: 'r' }), false);
});

test('平台矩阵与洞察结构校验', () => {
  assert.equal(isPlatformCatalog({ platforms: [{ id: 'github', platform: 'GitHub', tier: 'A', status: 'ok' }], totalPlatforms: 1 }), true);
  assert.equal(isPlatformCatalog({ platforms: [{ id: 'x', tier: 'Z' }] }), false);
  assert.equal(isInsights({ totalItems: 3, channels: {}, jobSignals: [] }), true);
  assert.equal(isInsights({ totalItems: 'x' }), false);
  assert.equal(statusLabel('degraded'), '降级（保留旧缓存）');
});

test('每日简报结构校验', () => {
  assert.equal(isDailyBrief({ date: '2026-12-13', jobSignals: [], recommendedScene: { id: 'work-report', label: '工作汇报', goal: 'clarify', reason: '按岗位信号推荐' } }), true);
  assert.equal(isDailyBrief({ date: '2026-12-13', jobSignals: [] }), false);
  assert.equal(isDailyBrief(null), false);
});
