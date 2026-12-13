import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coach, emptyData, importSamples, isIndependent, MAX_INPUT, parseMessages, practiceFeedback, PRACTICES, redact, sanitizeLocalData, validateInput, weeklyReview, weeklyReviewMarkdown } from './coach.ts';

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

import { SCENE_LIBRARY, coach as sceneCoach, deletePractices, deleteRelationship, deleteRelationships, deleteSamples, deleteStyle, exportData, practiceProgress, relationshipSummary, sanitizeLocalData as sanitizeAgain, sceneById, upsertRelationship, validateRelationship } from './coach.ts';

test('场景库覆盖高频职场场景且离线模板来自场景定义', () => {
  const ids = SCENE_LIBRARY.map(scene => scene.id);
  for (const required of ['work-report', 'work-interview', 'work-negotiate', 'work-apologize', 'work-followup', 'work-overtime', 'work-cross-team']) assert.ok(ids.includes(required), required);
  const result = sceneCoach('对方：请介绍一下你自己。', 'connect', emptyData().profile, 'work-interview');
  assert.match(result.sources.join(' '), /场景：面试表达/);
  assert.equal(result.candidates[0].text, sceneById('work-interview')?.templates.natural.short);
});

test('练习进度：空数据、跨天与辅助不计独立', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const empty = practiceProgress([], now);
  assert.equal(empty.last7Days.length, 7);
  assert.equal(empty.totalIndependent, 0);
  const progress = practiceProgress([
    { id: '1', skill: 'decline', mode: 'independent', independent: true, createdAt: '2026-12-12T01:00:00Z' },
    { id: '2', skill: 'decline', mode: 'example', independent: false, createdAt: '2026-12-12T02:00:00Z' },
    { id: '3', skill: 'connect', mode: 'independent', independent: true, createdAt: '2026-12-08T02:00:00Z' },
  ], now);
  const decline = progress.skills.find(item => item.skill === 'decline');
  assert.equal(decline?.independent, 1);
  assert.equal(decline?.assisted, 1);
  assert.equal(progress.last7Days[6].independent, 1);
  assert.equal(progress.last7Days[2].independent, 1);
  assert.ok(progress.recommendation.sceneId);
  assert.match(progress.recommendation.reason, /不是能力评分|独立尝试最少/);
});

test('周复盘：跨周边界、空数据、连续断裂与上周无数据', () => {
  const rec = (id: string, skill: 'decline' | 'connect', independent: boolean, createdAt: string) => ({ id, skill, mode: independent ? 'independent' as const : 'example' as const, independent, createdAt });
  // 2026-12-13 是周日（本周 12-07 周一至 12-13 周日）；用本地时间构造避免时区漂移
  const now = new Date(2026, 11, 13, 12, 0, 0);
  const empty = weeklyReview([], now);
  assert.equal(empty.thisWeekCount, 0);
  assert.equal(empty.rateDelta, null);
  assert.equal(empty.streakDays, 0);
  assert.equal(empty.byDay.length, 7);
  assert.equal(empty.weekStart, '2026-12-07');
  assert.equal(empty.weekEnd, '2026-12-13');

  const review = weeklyReview([
    rec('a', 'decline', true, new Date(2026, 11, 7, 0, 30).toISOString()), // 周一 00:30 → 本周
    rec('b', 'decline', false, new Date(2026, 11, 6, 23, 30).toISOString()), // 周日深夜 → 上周
    rec('c', 'decline', true, new Date(2026, 11, 13, 9, 0).toISOString()),
    rec('d', 'connect', false, new Date(2026, 11, 12, 9, 0).toISOString()),
    rec('e', 'connect', true, new Date(2026, 11, 11, 9, 0).toISOString()),
    rec('f', 'connect', false, new Date(2026, 11, 2, 9, 0).toISOString()), // 上周
  ], now);
  assert.equal(review.thisWeekCount, 4);
  assert.equal(review.thisWeekIndependent, 3);
  assert.equal(review.streakDays, 3); // 12-11、12-12、12-13 连续
  assert.ok(review.rateDelta !== null && review.rateDelta > 0);
  assert.equal(review.fastestImproving?.skill, 'decline');
  const md = weeklyReviewMarkdown(review, now);
  assert.match(md, /知己周复盘/);
  assert.match(md, /连续练习：3 天/);
  assert.doesNotMatch(md, /作答正文.*[a-f]/);

  const broken = weeklyReview([
    rec('x', 'decline', true, new Date(2026, 11, 10, 9, 0).toISOString()),
    rec('y', 'decline', true, new Date(2026, 11, 13, 9, 0).toISOString()), // 断了 12-11、12-12
  ], now);
  assert.equal(broken.streakDays, 1);
  assert.equal(broken.rateDelta, null); // 上周无记录
  assert.equal(broken.fastestImproving, null);
});

test('关系画像：校验、增删改、清洗与离线教练标注', () => {
  const base = { id: 'r1', name: '直属领导', relationType: '领导', preferences: '先结论后过程', sensitivities: '在意迟到', recentState: '赶项目', updatedAt: '2026-12-12' };
  assert.equal(validateRelationship(base), null);
  assert.ok(validateRelationship({ ...base, name: '  ' }));
  assert.ok(validateRelationship({ ...base, preferences: '字'.repeat(241) }));
  let data = upsertRelationship(emptyData(), base);
  assert.equal(data.relationships.length, 1);
  assert.equal(data.activeRelationshipId, 'r1');
  data = upsertRelationship(data, { ...base, preferences: '先结论，电话 13800138000' });
  assert.equal(data.relationships.length, 1);
  assert.doesNotMatch(data.relationships[0].preferences, /13800138000/);
  assert.match(relationshipSummary(data.relationships[0]), /关系：领导/);
  const result = sceneCoach('对方：方案再改改。', 'clarify', data.profile, 'work-report', data.relationships[0]);
  assert.match(result.sources.join(' '), /关系画像：直属领导/);
  const cleaned = sanitizeAgain({ version: 1, relationships: [base, { id: '', name: '坏数据' }, { id: 'r2', name: 123 }], activeRelationshipId: 'missing' });
  assert.equal(cleaned.relationships.length, 1);
  assert.equal(cleaned.activeRelationshipId, '');
  assert.equal(deleteRelationship(data, 'r1').relationships.length, 0);
  assert.equal(deleteRelationships(data).activeRelationshipId, '');
});

test('导出含版本与时间且不含令牌，分项删除互不影响', () => {
  const data = emptyData();
  data.profile.samples = [{ id: 's1', text: '好呀', source: 'manual', createdAt: '2026-12-12' }];
  data.profile.style = { summary: '短句', cues: ['直接'], sourceIds: ['s1'] };
  data.practices = [{ id: 'p1', skill: 'decline', mode: 'independent', independent: true, createdAt: '2026-12-12' }];
  data.relationships = [{ id: 'r1', name: '领导', relationType: '领导', preferences: '先结论', sensitivities: '', recentState: '', updatedAt: '2026-12-12' }];
  const exported = JSON.parse(exportData(data, '2026-12-12T00:00:00Z'));
  assert.equal(exported.relationships.length, 1);
  assert.equal(deleteRelationships(data).profile.samples.length, 1);
  assert.equal(exported.version, 1);
  assert.equal(exported.exportedAt, '2026-12-12T00:00:00Z');
  assert.doesNotMatch(JSON.stringify(exported), /APP_ACCESS_TOKEN|Bearer/);
  const noSamples = deleteSamples(data);
  assert.equal(noSamples.profile.samples.length, 0);
  assert.equal(noSamples.profile.style, null);
  assert.equal(noSamples.practices.length, 1);
  assert.equal(deletePractices(data).practices.length, 0);
  assert.equal(deletePractices(data).profile.samples.length, 1);
  assert.equal(deleteStyle(data).profile.samples.length, 1);
});
