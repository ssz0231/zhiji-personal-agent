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
