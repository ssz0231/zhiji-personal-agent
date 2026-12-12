import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coach, emptyData, importSamples, isIndependent, MAX_INPUT, parseMessages, practiceFeedback, PRACTICES, redact, sanitizeLocalData, validateInput } from './coach.ts';

test('拒绝空白与超长输入，不静默截断', () => {
  assert.ok(validateInput('   '));
  assert.ok(validateInput('字'.repeat(MAX_INPUT + 1)));
  assert.equal(validateInput('对方：你好'), null);
});
test('本机替换明显标识，不泄露到结果', () => {
  const text = redact('联系我：13800138000，mail@example.com，11010519491231002X');
  assert.equal(text, '联系我：[手机号]，[邮箱]，[证件号]');
});
test('未知和对方消息不自动成为本人样本', () => {
  const messages = parseMessages('对方：我很好\n未知文本\n我：你好');
  assert.deepEqual(messages.map(m => m.speaker), ['other', 'unknown', 'self']);
  const result = importSamples(messages, [], '2026-12-12T00:00:00Z');
  assert.equal(result.added, 1);
  assert.equal(result.samples[0].text, '你好');
});
test('排除消息不保存，重复样本不累加', () => {
  const messages = parseMessages('我：你好\n我：不保存');
  messages[1].selected = false;
  const first = importSamples(messages, [], 'first');
  const second = importSamples(messages, first.samples, 'second');
  assert.equal(second.added, 0);
  assert.equal(second.duplicate, 1);
  assert.equal(second.samples.length, 1);
});
test('没有样本仍可预览，按偏好排序，不假装语义学习', () => {
  const profile = emptyData().profile;
  profile.tone = 'direct';
  const result = coach('对方：周末来吗？', 'decline', profile);
  assert.equal(result.candidates[0].id, 'direct');
  assert.equal(result.candidates.length, 3);
  assert.match(result.explanation, /固定模板/);
  assert.match(result.sources.join(' '), /尚无本人样本/);
});
test('背景和个人样本不被盲目拼入候选回复', () => {
  const profile = emptyData().profile;
  profile.background = '家庭隐私内容';
  profile.boundary = '敏感边界内容';
  profile.samples = [{ id: 's', text: '私人表达', source: 'manual', createdAt: 'now' }];
  const result = coach('对方：你好', 'connect', profile);
  for (const c of result.candidates) assert.doesNotMatch(c.text, /家庭隐私|敏感边界|私人表达/);
  assert.match(result.sources.join(' '), /尚不做语义风格学习/);
});
test('威胁和操控请求不提供讨好模板', () => {
  const profile = emptyData().profile;
  assert.equal(coach('对方威胁我', 'connect', profile).candidates.length, 0);
  assert.equal(coach('让对方内疚，逼对方答应', 'connect', profile).candidates.length, 0);
});
test('独立练习不包括看过或复制示范', () => {
  assert.equal(isIndependent('谢谢，这次不参加。', 'decline', 'independent', false), true);
  assert.equal(isIndependent(PRACTICES.decline.example, 'decline', 'independent', false), false);
  assert.equal(isIndependent('自己的答案', 'decline', 'independent', true), false);
  assert.equal(isIndependent('自己的答案', 'decline', 'complete', false), false);
});
test('训练反馈只描述规则观察，不评分人格', () => {
  assert.throws(() => practiceFeedback('', 'decline'));
  assert.match(practiceFeedback('谢谢邀请，这次我不参加。', 'decline').detail, /本地规则/);
});
test('旧版与异常本机数据有明确安全默认值', () => {
  assert.deepEqual(sanitizeLocalData({ version: 2 }), emptyData());
  const data = sanitizeLocalData({ version: 1, profile: { tone: 'invalid', disclosure: 'invalid', samples: [{ text: 123 }] }, feedback: { like: -1 } });
  assert.equal(data.profile.tone, 'natural');
  assert.equal(data.profile.disclosure, 'understand');
  assert.equal(data.profile.samples.length, 0);
  assert.equal(data.feedback.like, 0);
});
