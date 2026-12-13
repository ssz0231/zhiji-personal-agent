import { SCENE_LIBRARY, type SceneDef } from './scenes.ts';

export { SCENE_LIBRARY, type SceneDef };
export type Goal = 'connect' | 'decline' | 'clarify' | 'pause';
export type Tone = 'natural' | 'gentle' | 'direct';
export type Disclosure = 'understand' | 'mention' | 'exclude';
export type Speaker = 'self' | 'other' | 'unknown';
export type PracticeMode = 'example' | 'complete' | 'independent';

export interface Sample {
  id: string;
  text: string;
  source: 'manual' | 'import';
  createdAt: string;
}

export interface PersonalStyle {
  summary: string;
  cues: string[];
  sourceIds: string[];
}

export interface Profile {
  name: string;
  tone: Tone;
  short: boolean;
  boundary: string;
  background: string;
  disclosure: Disclosure;
  samples: Sample[];
  style?: PersonalStyle | null;
}

export interface PracticeRecord {
  id: string;
  skill: Goal;
  mode: PracticeMode;
  independent: boolean;
  createdAt: string;
  sceneId?: string;
}

export interface RelationshipProfile {
  id: string;
  name: string;
  relationType: string;
  preferences: string;
  sensitivities: string;
  recentState: string;
  updatedAt: string;
}

export const RELATION_TYPES = ['伴侣', '家人', '朋友', '同事', '领导', '客户', '其他'] as const;
export const MAX_RELATIONSHIPS = 12;

export interface LocalData {
  version: 1;
  profile: Profile;
  practices: PracticeRecord[];
  feedback: { like: number; unlike: number };
  relationships: RelationshipProfile[];
  activeRelationshipId: string;
}

export interface Message {
  id: string;
  speaker: Speaker;
  text: string;
  selected: boolean;
}

export interface Candidate {
  id: Tone;
  label: string;
  text: string;
  reason: string;
}

export interface CoachingResult {
  action: string;
  explanation: string;
  tip: string;
  candidates: Candidate[];
  sources: string[];
  safety: boolean;
}

export const GOALS: { id: Goal; label: string; description: string }[] = [
  { id: 'connect', label: '表达兴趣', description: '真诚靠近，不急着承诺' },
  { id: 'decline', label: '礼貌拒绝', description: '照顾感受，也守住边界' },
  { id: 'clarify', label: '澄清误会', description: '先问清楚，再表达自己' },
  { id: 'pause', label: '稍后再聊', description: '给沟通留一点空间' },
];

export const TONES: { id: Tone; label: string }[] = [
  { id: 'natural', label: '自然口语' },
  { id: 'gentle', label: '温和细腻' },
  { id: 'direct', label: '简短直接' },
];

export const SCENES = ['日常', '朋友', '家庭', '职场', '恋爱'] as const;
export const MAX_INPUT = 4000;
export const MAX_FILE_BYTES = 20_000;

export const DEMOS = [
  { scene: '恋爱', goal: 'decline' as Goal, label: '想拒绝，又怕显得冷淡', text: '对方：这周六要不要一起看个展？\n我：谢谢你邀请我。\n对方：那就这么说定了？' },
  { scene: '职场', goal: 'clarify' as Goal, label: '工作里的一点小误会', text: '对方：这个方案不是说好了今天交吗？\n我：我理解的是今天先交初稿。\n对方：我以为今天能定下来了。' },
  { scene: '朋友', goal: 'pause' as Goal, label: '想给自己一点空间', text: '对方：你怎么一直没回消息？\n我：刚看到。\n对方：现在有空聊一下吗？' },
];

export function sceneById(id: string): SceneDef | undefined {
  return SCENE_LIBRARY.find(scene => scene.id === id);
}

export function defaultSceneForGoal(goal: Goal): SceneDef {
  return SCENE_LIBRARY.find(scene => scene.goal === goal) ?? SCENE_LIBRARY[0];
}

export const PRACTICES: Record<Goal, { title: string; scene: string; example: string; prompt: string; tip: string }> = {
  connect: defaultSceneForGoal('connect').practice,
  decline: defaultSceneForGoal('decline').practice,
  clarify: defaultSceneForGoal('clarify').practice,
  pause: defaultSceneForGoal('pause').practice,
};

export function practiceForScene(sceneId: string): SceneDef['practice'] {
  return (sceneById(sceneId) ?? SCENE_LIBRARY[0]).practice;
}

export function emptyData(): LocalData {
  return {
    version: 1,
    profile: { name: '', tone: 'natural', short: true, boundary: '', background: '', disclosure: 'understand', samples: [] },
    practices: [],
    feedback: { like: 0, unlike: 0 },
    relationships: [],
    activeRelationshipId: '',
  };
}

export function validateRelationship(input: RelationshipProfile): string | null {
  if (!input.name.trim()) return '给这位联系人一个称呼（昵称即可）。';
  if (input.name.length > 24) return '称呼最多 24 字。';
  if (input.relationType.length > 24) return '关系类型最多 24 字。';
  if (input.preferences.length > 240 || input.sensitivities.length > 240 || input.recentState.length > 240) return '偏好、雷区与近期状态每项最多 240 字。';
  return null;
}

export function upsertRelationship(data: LocalData, input: RelationshipProfile): LocalData {
  const cleaned: RelationshipProfile = {
    id: input.id,
    name: input.name.trim().slice(0, 24),
    relationType: input.relationType.trim().slice(0, 24),
    preferences: redact(input.preferences.trim()).slice(0, 240),
    sensitivities: redact(input.sensitivities.trim()).slice(0, 240),
    recentState: redact(input.recentState.trim()).slice(0, 240),
    updatedAt: input.updatedAt,
  };
  const existing = data.relationships.find(item => item.id === cleaned.id);
  const relationships = existing
    ? data.relationships.map(item => (item.id === cleaned.id ? cleaned : item))
    : [...data.relationships, cleaned].slice(-MAX_RELATIONSHIPS);
  return { ...data, relationships, activeRelationshipId: data.activeRelationshipId || cleaned.id };
}

export function deleteRelationship(data: LocalData, id: string): LocalData {
  const relationships = data.relationships.filter(item => item.id !== id);
  return { ...data, relationships, activeRelationshipId: data.activeRelationshipId === id ? '' : data.activeRelationshipId };
}

export function deleteRelationships(data: LocalData): LocalData {
  return { ...data, relationships: [], activeRelationshipId: '' };
}

export function activeRelationship(data: LocalData): RelationshipProfile | undefined {
  return data.relationships.find(item => item.id === data.activeRelationshipId);
}

export function relationshipSummary(relationship: RelationshipProfile): string {
  const parts = [relationship.relationType && `关系：${relationship.relationType}`, relationship.preferences && `偏好：${relationship.preferences}`, relationship.sensitivities && `在意点：${relationship.sensitivities}`, relationship.recentState && `近期状态：${relationship.recentState}`].filter(Boolean);
  return parts.join('；') || '尚未填写偏好要点';
}

export function redact(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[邮箱]')
    .replace(/(?<!\d)(?:\+?86[ -]?)?1[3-9]\d{9}(?!\d)/g, '[手机号]')
    .replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, '[证件号]');
}

export function validateInput(text: string): string | null {
  if (!text.trim()) return '先输入一段对话，或选择一个示例。';
  if (text.length > MAX_INPUT) return `一次最多 ${MAX_INPUT} 字，请只选择需要的片段。`;
  return null;
}

export function parseMessages(text: string): Message[] {
  return text.split(/\r?\n/).filter(line => line.trim()).map((line, index) => {
    const match = line.trim().match(/^(我|本人|对方|朋友|同事|家人)\s*[:：]\s*(.*)$/);
    return {
      id: `line-${index}`,
      speaker: !match ? 'unknown' : /^(我|本人)$/.test(match[1]) ? 'self' : 'other',
      text: redact(match ? match[2] : line.trim()),
      selected: true,
    };
  });
}

export function importSamples(messages: Message[], existing: Sample[], now: string): { samples: Sample[]; added: number; duplicate: number } {
  const self = messages.filter(item => item.selected && item.speaker === 'self' && item.text.trim());
  const samples = [...existing];
  let added = 0;
  let duplicate = 0;
  for (const item of self) {
    const text = redact(item.text.trim());
    if (samples.some(sample => sample.text === text)) { duplicate++; continue; }
    if (text.length > 180 || samples.length >= 8) continue;
    samples.push({ id: `sample-${now}-${added}`, text, source: 'import', createdAt: now });
    added++;
  }
  return { samples, added, duplicate };
}

export function coach(text: string, goal: Goal, profile: Profile, sceneId?: string, relationship?: RelationshipProfile): CoachingResult {
  const error = validateInput(text);
  if (error) throw new Error(error);
  const scene = (sceneId && sceneById(sceneId)) || defaultSceneForGoal(goal);
  const threats = /(威胁|勒索|杀了|打死|不来.*曝光|跟踪|强迫)/.test(text);
  const manipulation = /(让.*内疚|逼.*答应|操控|假身份|制造嫉妒|骗.*交往)/.test(text);
  const sources = [`场景：${scene.label}（本地场景库）`, `偏好：${TONES.find(item => item.id === profile.tone)?.label}`, profile.short ? '长度：偏好短句' : '长度：允许完整表达'];
  if (relationship) sources.push(`关系画像：${relationship.name}（${relationshipSummary(relationship)}；离线模板仅标注参考，不做语义理解）`);
  if (profile.samples.length) sources.push(`已有 ${profile.samples.length} 条本人样本；离线版尚不做语义风格学习`);
  else sources.push('尚无本人样本，只使用你选定的表达偏好');
  if (threats || manipulation) return {
    action: threats ? '先保护安全，不急着回复' : '不使用操控话术',
    explanation: threats ? '片段出现了可能涉及威胁或强迫的词语。规则识别不能确认真实风险，但此时不应以讨好换取安全。可联系可信的人，必要时寻求当地适当支持。' : '表达真实期待并接受对方的选择，比用内疚、欺骗或威胁更尊重双方。',
    tip: threats ? '先处理现实安全，再考虑沟通。' : '说清楚自己的需要，同时允许对方说“不”。',
    candidates: [], sources, safety: true,
  };
  const actions: Record<Goal, string> = { connect: '表达兴趣，同时保留自己的节奏', decline: '清楚拒绝，不必编造理由', clarify: '先澄清，再表达自己的理解', pause: '先暂停，不用勉强继续聊' };
  const candidates = TONES.map(tone => ({
    id: tone.id,
    label: tone.label,
    text: scene.templates[tone.id][profile.short ? 'short' : 'full'],
    reason: tone.id === 'natural' ? '更口语，保留自然的表达感。' : tone.id === 'gentle' ? '更柔和，同时把意思说清楚。' : '减少铺垫，直接表达决定与边界。',
  })).sort((a, b) => Number(b.id === profile.tone) - Number(a.id === profile.tone));
  return {
    action: actions[scene.goal as Goal] ?? actions[goal],
    explanation: `这是按场景“${scene.label}”的本地模板与表达偏好选择的固定模板，不是 AI 对聊天的语义分析。场景要点：${scene.guidance}请按真实意思修改，不能保证对方的反应。`,
    tip: scene.practice.tip,
    candidates, sources, safety: false,
  };
}

export function practiceFeedback(answer: string, goal: Goal): { title: string; detail: string; tip: string } {
  if (!answer.trim()) throw new Error('先用自己的话写一句试试。');
  if (answer.length > 600) throw new Error('练习回答最多 600 字。');
  const hurtful = /(你有病|傻[逼比]|滚蛋|废物|威胁)/.test(answer);
  if (hurtful) return { title: '先把攻击换成自己的需要', detail: '文字里出现了可能攻击对方的表达。可以说明你需要什么，不评价对方的人格。规则反馈可能遗漏其他问题。', tip: PRACTICES[goal].tip };
  const signals: Record<Goal, RegExp> = { connect: /(愿意|想|喜欢|开心|了解)/, decline: /(不参加|不去|拒绝|不想|不了|不方便)/, clarify: /(确认|理解|具体|哪|对齐|是不是)/, pause: /(暂停|停|时间|之后|稍后|整理|晚点)/ };
  const clear = signals[goal].test(answer);
  return {
    title: clear ? '你已经尝试把意思说清楚了' : '再补一句更明确的意思',
    detail: clear ? '本地规则找到了与当前技能相关的表达。接下来检查：这句话符合你的真实意思吗？有没有替自己做不想做的承诺？' : '本地规则还没有识别到当前目标的明确表达。可以更具体地说出自己的决定或需要；这不是人格或情商评分。',
    tip: PRACTICES[goal].tip,
  };
}

export function isIndependent(answer: string, goal: Goal, mode: PracticeMode, viewedExample: boolean): boolean {
  return mode === 'independent' && !viewedExample && answer.trim() !== PRACTICES[goal].example;
}

export function sanitizeLocalData(value: unknown): LocalData {
  const fresh = emptyData();
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1) return fresh;
  const raw = value as Partial<LocalData>;
  const p = raw.profile;
  if (p && typeof p === 'object') {
    fresh.profile.name = typeof p.name === 'string' ? p.name.slice(0, 16) : '';
    fresh.profile.tone = TONES.some(t => t.id === p.tone) ? p.tone : 'natural';
    fresh.profile.short = p.short !== false;
    fresh.profile.boundary = typeof p.boundary === 'string' ? p.boundary.slice(0, 120) : '';
    fresh.profile.background = typeof p.background === 'string' ? p.background.slice(0, 120) : '';
    fresh.profile.disclosure = ['understand', 'mention', 'exclude'].includes(p.disclosure) ? p.disclosure : 'understand';
    if (Array.isArray(p.samples)) fresh.profile.samples = p.samples.filter(s => s && typeof s.text === 'string' && s.text.length <= 180 && typeof s.id === 'string' && (s.source === 'manual' || s.source === 'import') && typeof s.createdAt === 'string').slice(0, 8).map(s => ({ ...s, text: redact(s.text) }));
  }
  const style = p?.style;
  if (style && typeof style.summary === 'string' && style.summary.length <= 120 && Array.isArray(style.cues) && style.cues.length <= 6 && style.cues.every(cue => typeof cue === 'string' && cue.length <= 80) && Array.isArray(style.sourceIds) && style.sourceIds.length > 0 && style.sourceIds.every(id => fresh.profile.samples.some(sample => sample.id === id))) fresh.profile.style = style;
  if (Array.isArray(raw.practices)) fresh.practices = raw.practices.filter(r => r && GOALS.some(g => g.id === r.skill) && ['example', 'complete', 'independent'].includes(r.mode) && typeof r.independent === 'boolean' && typeof r.createdAt === 'string' && typeof r.id === 'string').slice(-200).map(r => ({ ...r, sceneId: typeof r.sceneId === 'string' ? r.sceneId : undefined }));
  if (raw.feedback) {
    fresh.feedback.like = Number.isSafeInteger(raw.feedback.like) && raw.feedback.like >= 0 ? raw.feedback.like : 0;
    fresh.feedback.unlike = Number.isSafeInteger(raw.feedback.unlike) && raw.feedback.unlike >= 0 ? raw.feedback.unlike : 0;
  }
  if (Array.isArray(raw.relationships)) {
    fresh.relationships = raw.relationships
      .filter(item => item && typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 64 && typeof item.name === 'string' && item.name.trim().length > 0)
      .slice(0, MAX_RELATIONSHIPS)
      .map(item => ({
        id: item.id,
        name: item.name.slice(0, 24),
        relationType: typeof item.relationType === 'string' ? item.relationType.slice(0, 24) : '',
        preferences: typeof item.preferences === 'string' ? redact(item.preferences).slice(0, 240) : '',
        sensitivities: typeof item.sensitivities === 'string' ? redact(item.sensitivities).slice(0, 240) : '',
        recentState: typeof item.recentState === 'string' ? redact(item.recentState).slice(0, 240) : '',
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt.slice(0, 80) : '',
      }));
  }
  fresh.activeRelationshipId = typeof raw.activeRelationshipId === 'string' && fresh.relationships.some(item => item.id === raw.activeRelationshipId) ? raw.activeRelationshipId : '';
  return fresh;
}

export interface SkillProgress {
  skill: Goal;
  label: string;
  independent: number;
  assisted: number;
  independentRate: number;
}

export interface PracticeProgress {
  skills: SkillProgress[];
  last7Days: { date: string; independent: number; assisted: number }[];
  weakest: SkillProgress;
  recommendation: { skill: Goal; sceneId: string; sceneLabel: string; reason: string };
  totalIndependent: number;
  totalAssisted: number;
}

export function practiceProgress(practices: PracticeRecord[], now: Date): PracticeProgress {
  const skills = GOALS.map(goal => {
    const records = practices.filter(item => item.skill === goal.id);
    const independent = records.filter(item => item.independent).length;
    const assisted = records.length - independent;
    return { skill: goal.id, label: goal.label, independent, assisted, independentRate: records.length ? independent / records.length : 0 };
  });
  const localDayKey = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  const last7Days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index));
    const key = localDayKey(day);
    const records = practices.filter(item => {
      const at = new Date(item.createdAt);
      return !Number.isNaN(at.getTime()) && localDayKey(at) === key;
    });
    return { date: key, independent: records.filter(item => item.independent).length, assisted: records.filter(item => !item.independent).length };
  });
  const weakest = [...skills].sort((a, b) => a.independent - b.independent || a.independentRate - b.independentRate)[0];
  const scene = defaultSceneForGoal(weakest.skill);
  return {
    skills,
    last7Days,
    weakest,
    recommendation: {
      skill: weakest.skill,
      sceneId: scene.id,
      sceneLabel: scene.label,
      reason: weakest.independent === 0
        ? `“${weakest.label}”还没有独立尝试记录，先从场景“${scene.label}”练一次（这是尝试记录，不是能力评分）。`
        : `“${weakest.label}”独立尝试最少（${weakest.independent} 次），建议练场景“${scene.label}”。`,
    },
    totalIndependent: skills.reduce((sum, item) => sum + item.independent, 0),
    totalAssisted: skills.reduce((sum, item) => sum + item.assisted, 0),
  };
}

export interface WeeklySkill {
  skill: Goal;
  label: string;
  thisWeek: number;
  thisWeekIndependent: number;
  thisWeekRate: number | null;
  lastWeekRate: number | null;
  rateDelta: number | null;
}

export interface WeeklyReview {
  weekStart: string;
  weekEnd: string;
  thisWeekCount: number;
  thisWeekIndependent: number;
  thisWeekRate: number | null;
  lastWeekRate: number | null;
  rateDelta: number | null;
  fastestImproving: WeeklySkill | null;
  weakest: WeeklySkill | null;
  weakestBasis: 'this-week' | 'all-time';
  streakDays: number;
  byDay: { date: string; count: number; independent: number }[];
  skills: WeeklySkill[];
}

function localDayKey(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function mondayOf(value: Date): Date {
  const day = new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const offset = (day.getDay() + 6) % 7; // 周一为一周起点
  day.setDate(day.getDate() - offset);
  return day;
}

function recordsInRange(practices: PracticeRecord[], start: Date, end: Date): PracticeRecord[] {
  return practices.filter(item => {
    const at = new Date(item.createdAt);
    return !Number.isNaN(at.getTime()) && at >= start && at < end;
  });
}

function rateOf(records: PracticeRecord[]): number | null {
  return records.length ? records.filter(item => item.independent).length / records.length : null;
}

export function weeklyReview(practices: PracticeRecord[], now: Date): WeeklyReview {
  const thisStart = mondayOf(now);
  const thisEnd = new Date(thisStart.getFullYear(), thisStart.getMonth(), thisStart.getDate() + 7);
  const lastStart = new Date(thisStart.getFullYear(), thisStart.getMonth(), thisStart.getDate() - 7);
  const thisWeek = recordsInRange(practices, thisStart, thisEnd);
  const lastWeek = recordsInRange(practices, lastStart, thisStart);
  const skills: WeeklySkill[] = GOALS.map(goal => {
    const mine = thisWeek.filter(item => item.skill === goal.id);
    const prev = lastWeek.filter(item => item.skill === goal.id);
    const thisRate = rateOf(mine);
    const lastRate = rateOf(prev);
    return {
      skill: goal.id, label: goal.label,
      thisWeek: mine.length, thisWeekIndependent: mine.filter(item => item.independent).length,
      thisWeekRate: thisRate, lastWeekRate: lastRate,
      rateDelta: thisRate !== null && lastRate !== null ? thisRate - lastRate : null,
    };
  });
  const thisRate = rateOf(thisWeek);
  const lastRate = rateOf(lastWeek);
  const improving = skills.filter(item => item.rateDelta !== null && item.rateDelta > 0);
  const fastestImproving = improving.length ? [...improving].sort((a, b) => (b.rateDelta ?? 0) - (a.rateDelta ?? 0))[0] : null;
  const thisWeekSkills = skills.filter(item => item.thisWeek > 0);
  let weakest: WeeklySkill | null = null;
  let weakestBasis: WeeklyReview['weakestBasis'] = 'this-week';
  if (thisWeekSkills.length) {
    weakest = [...thisWeekSkills].sort((a, b) => (a.thisWeekRate ?? 0) - (b.thisWeekRate ?? 0) || a.thisWeekIndependent - b.thisWeekIndependent)[0];
  } else if (practices.length) {
    weakestBasis = 'all-time';
    const all = practiceProgress(practices, now).weakest;
    weakest = skills.find(item => item.skill === all.skill) ?? null;
  }
  const practicedDays = new Set(practices.map(item => { const at = new Date(item.createdAt); return Number.isNaN(at.getTime()) ? '' : localDayKey(at); }));
  let streakDays = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!practicedDays.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1); // 今天未练则从昨天起算
  while (practicedDays.has(localDayKey(cursor))) { streakDays++; cursor.setDate(cursor.getDate() - 1); }
  const byDay = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(thisStart.getFullYear(), thisStart.getMonth(), thisStart.getDate() + index);
    const key = localDayKey(day);
    const records = thisWeek.filter(item => localDayKey(new Date(item.createdAt)) === key);
    return { date: key, count: records.length, independent: records.filter(item => item.independent).length };
  });
  return {
    weekStart: localDayKey(thisStart),
    weekEnd: localDayKey(new Date(thisEnd.getFullYear(), thisEnd.getMonth(), thisEnd.getDate() - 1)),
    thisWeekCount: thisWeek.length,
    thisWeekIndependent: thisWeek.filter(item => item.independent).length,
    thisWeekRate: thisRate, lastWeekRate: lastRate,
    rateDelta: thisRate !== null && lastRate !== null ? thisRate - lastRate : null,
    fastestImproving, weakest, weakestBasis, streakDays, byDay, skills,
  };
}

function pct(rate: number | null): string {
  return rate === null ? '样本不足' : `${Math.round(rate * 100)}%`;
}

export function weeklyReviewMarkdown(review: WeeklyReview, now: Date): string {
  const delta = review.rateDelta === null ? '样本不足（上周或本周无记录）' : `${review.rateDelta >= 0 ? '+' : ''}${Math.round(review.rateDelta * 100)} 个百分点`;
  const lines = [
    `# 知己周复盘（${review.weekStart} 至 ${review.weekEnd}）`,
    '',
    `- 本周练习：${review.thisWeekCount} 次（独立 ${review.thisWeekIndependent} 次）`,
    `- 独立率：${pct(review.thisWeekRate)}（上周 ${pct(review.lastWeekRate)}，变化 ${delta}）`,
    `- 连续练习：${review.streakDays} 天`,
    `- 进步最快：${review.fastestImproving ? `${review.fastestImproving.label}（独立率 ${pct(review.fastestImproving.lastWeekRate)} → ${pct(review.fastestImproving.thisWeekRate)}）` : '暂无（需要两周都有记录）'}`,
    `- 仍薄弱：${review.weakest ? `${review.weakest.label}${review.weakestBasis === 'all-time' ? '（按全时段记录）' : ''}` : '暂无记录'}`,
    '',
    '## 按技能',
    '',
    '| 技能 | 本周次数 | 独立 | 独立率 | 上周独立率 |',
    '| --- | --- | --- | --- | --- |',
    ...review.skills.map(item => `| ${item.label} | ${item.thisWeek} | ${item.thisWeekIndependent} | ${pct(item.thisWeekRate)} | ${pct(item.lastWeekRate)} |`),
    '',
    `## 下一周建议`,
    '',
    review.weakest ? `继续练“${review.weakest.label}”，先完成一次独立尝试；这是尝试记录的建议，不是能力评分。` : '先完成一次练习，复盘就有数据了。',
    '',
    `导出于 ${localDayKey(now)} · 知己 · 个人 AI 沟通教练（统计只描述尝试记录，不含作答正文）`,
  ];
  return lines.join('\n');
}

export function exportData(data: LocalData, now: string): string {
  return JSON.stringify({
    format: 'zhiji-local-export',
    version: 1,
    exportedAt: now,
    profile: data.profile,
    practices: data.practices,
    feedback: data.feedback,
    relationships: data.relationships,
    note: '本导出只含本机档案、样本、练习、反馈计数与关系画像（用户手动填写），不含 AI 连接令牌或后端配置。',
  }, null, 2);
}

export function deleteSamples(data: LocalData): LocalData {
  return { ...data, profile: { ...data.profile, samples: [], style: null } };
}

export function deletePractices(data: LocalData): LocalData {
  return { ...data, practices: [] };
}

export function deleteStyle(data: LocalData): LocalData {
  return { ...data, profile: { ...data.profile, style: null } };
}

export function pruneOrphanStyle(data: LocalData): LocalData {
  const style = data.profile.style;
  if (style && !style.sourceIds.every(id => data.profile.samples.some(sample => sample.id === id))) {
    return deleteStyle(data);
  }
  return data;
}
