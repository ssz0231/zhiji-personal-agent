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
}

export interface LocalData {
  version: 1;
  profile: Profile;
  practices: PracticeRecord[];
  feedback: { like: number; unlike: number };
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

export const PRACTICES: Record<Goal, { title: string; scene: string; example: string; prompt: string; tip: string }> = {
  connect: { title: '靠近，但不急着承诺', scene: '对方说：“和你聊天挺开心的，下次还想再见你。”你也想继续了解，但希望慢慢来。', example: '我也挺开心的，愿意继续了解你。我们慢慢来，好吗？', prompt: '表达真实兴趣，同时说明自己的节奏。', tip: '先说自己的感受，再表达节奏；不用替未来做保证。' },
  decline: { title: '温柔地说“不”', scene: '朋友邀请你周末参加聚会，但你这次不想参加。你想清楚拒绝，也不想编造理由。', example: '谢谢你想着我，这次我就不参加啦。祝你们玩得开心！', prompt: '谢谢对方的邀请，然后清楚说出自己的决定。', tip: '感谢 + 明确决定，就已经足够；不需要过度解释。' },
  clarify: { title: '先理解，再解释', scene: '同事认为你没有按约定交完整方案，但你的理解是先交初稿。你希望先对齐预期。', example: '我理解的是先交初稿。你期待的是完整版本吗？我们先对齐一下。', prompt: '陈述自己的理解，再问一个具体的问题。', tip: '把“你理解错了”换成“我的理解是”，更容易展开沟通。' },
  pause: { title: '给自己留一点空间', scene: '你和朋友聊得有点激动，现在不想继续争论，希望晚一点再讨论。', example: '我想先停一下，整理好自己的想法，我们再继续聊。', prompt: '说明现在需要暂停，不把暂停当成惩罚。', tip: '表达自己的需要，不用冷处理让对方猜。' },
};

export function emptyData(): LocalData {
  return {
    version: 1,
    profile: { name: '', tone: 'natural', short: true, boundary: '', background: '', disclosure: 'understand', samples: [] },
    practices: [],
    feedback: { like: 0, unlike: 0 },
  };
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

const TEXTS: Record<Goal, Record<Tone, { short: string; full: string }>> = {
  connect: {
    natural: { short: '我也想继续了解你，我们慢慢来。', full: '我也愿意继续了解你，不过想按自己的节奏慢慢来，希望我们都自在一点。' },
    gentle: { short: '和你相处很开心，也想慢慢了解彼此。', full: '我愿意继续了解你，也希望我们都不用着急，按照舒服的节奏慢慢相处。' },
    direct: { short: '我愿意继续了解，但暂时不想做承诺。', full: '我愿意继续了解你，但现在还不想对关系做承诺，希望你能理解我的节奏。' },
  },
  decline: {
    natural: { short: '谢谢你邀请我，这次我就不参加啦。', full: '谢谢你想着我，不过这次我就不参加啦。希望你玩得开心，也谢谢你的理解。' },
    gentle: { short: '谢谢你的心意，不过这次我想婉拒。', full: '谢谢你的心意，我认真想了想，这次还是不参加了。希望你能理解，也祝你玩得开心。' },
    direct: { short: '谢谢邀请，这次我不参加。', full: '谢谢你的邀请，不过这次我决定不参加。想先把我的决定说清楚，谢谢理解。' },
  },
  clarify: {
    natural: { short: '我想先确认一下，你具体指的是哪部分？', full: '我想先确认一下，我们是不是对这件事有不同理解？你具体指哪部分，我们一起说清楚。' },
    gentle: { short: '可能是我们的理解不同，可以再说具体一点吗？', full: '可能是我们理解的方向不同，我想先听清楚你的意思。可以告诉我具体是哪一部分吗？' },
    direct: { short: '我们先对齐一下：你指的是哪一部分？', full: '先确认一下，你具体指的是哪部分？我们对齐预期后，再讨论怎么处理。' },
  },
  pause: {
    natural: { short: '我想先停一下，整理好想法再聊。', full: '我想先停一下，给自己一点时间整理想法，准备好后再继续聊，不是故意不理你。' },
    gentle: { short: '我想给自己一点时间，之后再好好聊。', full: '这件事我想认真聊，但现在想先整理一下自己的想法，之后我们再好好说。' },
    direct: { short: '我现在需要暂停，之后再谈。', full: '我现在需要暂停这段讨论，等我整理好自己的想法再继续，不想在情绪里做决定。' },
  },
};

export function coach(text: string, goal: Goal, profile: Profile): CoachingResult {
  const error = validateInput(text);
  if (error) throw new Error(error);
  const threats = /(威胁|勒索|杀了|打死|不来.*曝光|跟踪|强迫)/.test(text);
  const manipulation = /(让.*内疚|逼.*答应|操控|假身份|制造嫉妒|骗.*交往)/.test(text);
  const sources = [`偏好：${TONES.find(item => item.id === profile.tone)?.label}`, profile.short ? '长度：偏好短句' : '长度：允许完整表达'];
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
    text: TEXTS[goal][tone.id][profile.short ? 'short' : 'full'],
    reason: tone.id === 'natural' ? '更口语，保留自然的表达感。' : tone.id === 'gentle' ? '更柔和，同时把意思说清楚。' : '减少铺垫，直接表达决定与边界。',
  })).sort((a, b) => Number(b.id === profile.tone) - Number(a.id === profile.tone));
  return {
    action: actions[goal],
    explanation: `这是按“${GOALS.find(item => item.id === goal)?.label}”和表达偏好选择的固定模板，不是 AI 对聊天的语义分析。请按真实意思修改，不能保证对方的反应。`,
    tip: PRACTICES[goal].tip,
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
  if (Array.isArray(raw.practices)) fresh.practices = raw.practices.filter(r => r && GOALS.some(g => g.id === r.skill) && ['example', 'complete', 'independent'].includes(r.mode) && typeof r.independent === 'boolean' && typeof r.createdAt === 'string' && typeof r.id === 'string').slice(-20);
  if (raw.feedback) {
    fresh.feedback.like = Number.isSafeInteger(raw.feedback.like) && raw.feedback.like >= 0 ? raw.feedback.like : 0;
    fresh.feedback.unlike = Number.isSafeInteger(raw.feedback.unlike) && raw.feedback.unlike >= 0 ? raw.feedback.unlike : 0;
  }
  return fresh;
}
