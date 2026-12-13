import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { ArrowRight, BookOpen, Check, Copy, Leaf, Lightbulb, PencilLine, RotateCcw, Sparkles, Square, Volume2 } from 'lucide-react-native';
import { GOALS, SCENE_LIBRARY, defaultSceneForGoal, isIndependent, practiceFeedback, practiceProgress, redact, relationshipSummary, weeklyReview, weeklyReviewMarkdown, type Goal, type LocalData, type PracticeMode } from './coach';
import { speakExample, speechAvailable, stopSpeaking } from './speech';
import { Button, Card, Chip, Field, Heading, Link, Notice, Pill, c, s } from './ui';
import { AiConsent } from './AiConsent';
import { consent, requestPracticeFeedback } from './ai';
import { DEFAULT_SCOPES, payloadRelationship, type AiModel, type AiSettings, type ConsentScopes, type PracticeFeedbackResult } from './ai-core';

type FeedbackState =
  | { kind: 'local'; title: string; detail: string; tip: string; fallbackNote: string }
  | { kind: 'ai'; result: PracticeFeedbackResult };

export function PracticeScreen({ data, update, compact, initialGoal, notify, aiSettings, models, onConnect }: { data: LocalData; update: (data: LocalData) => void; compact: boolean; initialGoal: Goal; notify: (text: string) => void; aiSettings: AiSettings; models: AiModel[]; onConnect: () => void }) {
  const [sceneId, setSceneId] = useState(defaultSceneForGoal(initialGoal).id);
  const sceneDef = SCENE_LIBRARY.find(item => item.id === sceneId) ?? SCENE_LIBRARY[0];
  const goal = sceneDef.goal as Goal;
  const progress = practiceProgress(data.practices, new Date());
  const [mode, setMode] = useState<PracticeMode>('independent');
  const [answer, setAnswer] = useState('');
  const [viewed, setViewed] = useState(false);
  const [showExample, setShowExample] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [scopes, setScopes] = useState<ConsentScopes>(DEFAULT_SCOPES);
  const [relationshipId, setRelationshipId] = useState<string>(data.activeRelationshipId);
  const relationship = data.relationships.find(item => item.id === relationshipId);
  const [aiDraft, setAiDraft] = useState<{ answer: string; model: AiModel } | null>(null);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState('');
  const canSpeak = speechAvailable();
  const review = weeklyReview(data.practices, new Date());
  useEffect(() => () => stopSpeaking(), []);
  function toggleSpeak(key: string, text: string) {
    if (speaking === key) { stopSpeaking(); setSpeaking(''); return; }
    if (speakExample(text, () => setSpeaking(''))) setSpeaking(key);
    else notify('当前平台不支持朗读。');
  }
  async function copyReview() {
    try { await Clipboard.setStringAsync(weeklyReviewMarkdown(review, new Date())); notify('周复盘报告已复制，可粘贴到周报或发给朋友。'); }
    catch { notify('浏览器未允许复制，请手动选择文字复制。'); }
  }
  const selectedModel = models.find(model => model.id === aiSettings.selection);
  const aiReady = Boolean(aiSettings.token && selectedModel?.configured);
  const practice = sceneDef.practice;
  const independent = progress.totalIndependent;
  function reset(nextSceneId = sceneId) { stopSpeaking(); setSpeaking(''); setSceneId(nextSceneId); setAnswer(''); setViewed(false); setShowExample(mode === 'example'); setFeedback(null); setError(''); setSubmitted(false); setAiDraft(null); }
  function switchMode(next: PracticeMode) { setMode(next); setShowExample(next === 'example'); if (next === 'example') setViewed(true); }
  function localFeedback(fallbackNote: string) {
    const next = practiceFeedback(answer, goal);
    setFeedback({ kind: 'local', ...next, fallbackNote });
  }
  function submit() {
    if (submitted || busy) return;
    try {
      practiceFeedback(answer, goal); // 先做本地校验（空/超长直接报错，不记录）
    } catch (e) { setError(e instanceof Error ? e.message : '暂时无法检查，请重试。'); return; }
    setError(''); setSubmitted(true);
    const own = isIndependent(answer, goal, mode, viewed || showExample);
    update({ ...data, practices: [...data.practices.slice(-199), { id: `practice-${Date.now()}`, skill: goal, mode, independent: own, createdAt: new Date().toISOString(), sceneId }] });
    notify(own ? '记录了一次未查看示范的独立尝试，不代表能力评分。' : '记录了一次辅助练习，不计为独立表达。');
    if (aiReady && selectedModel) {
      if (!scopes.conversation) { localFeedback('对话原文授权已关闭，已使用本地规则反馈；开启授权后可获得 AI 结构化反馈。'); return; }
      setAiDraft({ answer: redact(answer.trim()), model: selectedModel });
    } else {
      localFeedback(aiSettings.token ? '当前模型未配置密钥，已使用本地规则反馈；在电脑后端配置后可获得 AI 结构化反馈。' : '尚未连接 AI 后端，已使用本地规则反馈；连接后可获得 AI 结构化反馈。');
    }
  }
  async function sendToAi() {
    if (!aiDraft) return;
    const draft = aiDraft;
    setAiDraft(null); setBusy(true);
    try {
      const result = await requestPracticeFeedback(aiSettings, { selection: draft.model.id, consent: consent(draft.model, 'coaching', scopes), answer: draft.answer, goal, sceneId, tone: data.profile.tone, short: data.profile.short, relationship: payloadRelationship(relationship, scopes) });
      if (result.provider !== draft.model.provider || result.model !== draft.model.model) throw new Error('返回的模型与授权不一致，未展示反馈。');
      setFeedback({ kind: 'ai', result });
    } catch (e) {
      localFeedback(`AI 请求未成功（${e instanceof Error ? e.message : '请重试'}），已回退本地规则反馈。`);
    } finally { setBusy(false); }
  }
  return <View style={{ gap: 22 }}>
    <Heading eyebrow="GROW INTO YOUR OWN VOICE" title="这一次，试着自己说。" subtitle="从看示范，到试着补全，再到独立表达。好的教练，会让你越来越不需要代写。" />
    <View style={{ flexDirection: compact ? 'column' : 'row', gap: 20, alignItems: 'flex-start' }}>
      <View style={{ flex: compact ? undefined : 1, width: compact ? '100%' : undefined, gap: 20 }}>
        <Card>
          <View style={s.row}><BookOpen size={20} color={c.green} /><Text style={s.title}>一次只练一个小技能</Text></View>
          <View style={s.wrap}>{SCENE_LIBRARY.map(item => <Chip key={item.id} label={item.label} active={sceneId === item.id} onPress={() => reset(item.id)} />)}</View><Text style={s.small}>当前技能：{GOALS.find(item => item.id === goal)?.label} · 场景要点：{sceneDef.guidance}</Text>
          <View style={{ gap: 10 }}><Text style={[s.body, { fontSize: 12, fontWeight: '500' }]}>选择你需要的帮助程度</Text><View style={s.wrap}>{[{ id: 'example', label: '看示范' }, { id: 'complete', label: '试着补全' }, { id: 'independent', label: '独立表达' }].map(item => <Chip key={item.id} label={item.label} active={mode === item.id} onPress={() => switchMode(item.id as PracticeMode)} />)}</View></View>
          <View style={s.divider} />
          <Pill>合成练习场景 · 不会写入个人背景</Pill>
          <Text style={{ fontSize: 22, color: c.ink, fontWeight: '500', lineHeight: 32 }}>{practice.title}</Text>
          <Text style={s.body}>{practice.scene}</Text>
          <Notice icon={Lightbulb}>{mode === 'complete' ? `${practice.prompt} 可以从“谢谢你……”或“我的理解是……”开始。` : practice.prompt}</Notice>
          {showExample && <View style={{ padding: 17, borderRadius: 12, backgroundColor: '#2B2533', gap: 7 }}><Text style={[s.small, { color: c.amber }]}>辅助示范 · 不计为你的独立表达</Text><Text style={s.body}>{practice.example}</Text>{canSpeak ? <Button label={speaking === 'example' ? '停止朗读' : '朗读示范'} secondary icon={speaking === 'example' ? Square : Volume2} onPress={() => toggleSpeak('example', practice.example)} /> : <Text style={s.small}>当前平台不支持朗读。</Text>}</View>}
          <View style={{ gap: 8 }}><Text style={[s.body, { fontSize: 12, fontWeight: '500' }]}>这次练习是说给谁听（关系画像，可选）</Text><View style={s.wrap}><Chip label="不使用画像" active={!relationship} onPress={() => setRelationshipId('')} />{data.relationships.map(item => <Chip key={item.id} label={`${item.name}${item.relationType ? ` · ${item.relationType}` : ''}`} active={relationshipId === item.id} onPress={() => setRelationshipId(item.id)} />)}</View>{relationship && <Text style={s.small}>AI 反馈将在背景授权开启时参考：{relationshipSummary(relationship)}</Text>}</View>
          <Field label="用自己的话写一句" placeholder={mode === 'complete' ? '谢谢你的邀请，我想…' : '不需要完美，先说出你真实的意思…'} multiline maxLength={600} value={answer} editable={!submitted} onChangeText={value => { setAnswer(value); setError(''); }} hint={`${answer.length} / 600 字 · 不保存回答正文；AI 反馈时经你确认后发送`} />
          {canSpeak && !!answer.trim() && <View style={s.row}><Button label={speaking === 'answer' ? '停止朗读' : '朗读我的作答'} secondary icon={speaking === 'answer' ? Square : Volume2} onPress={() => toggleSpeak('answer', answer)} /></View>}
          {!!error && <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 13 }}>{error}</Text>}
          <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={busy ? 'AI 正在反馈…' : submitted ? '已完成这次尝试' : aiReady ? '看看我的表达（AI 反馈）' : '看看我的表达'} icon={busy ? Sparkles : submitted ? Check : PencilLine} onPress={submit} disabled={submitted || busy} />{!showExample && <Button label="我想先看个示范" secondary icon={Lightbulb} onPress={() => { setShowExample(true); setViewed(true); }} />}{submitted && !busy && <Button label="重新练一次" secondary icon={RotateCcw} onPress={() => reset()} />}{!aiReady && <Link label="连接 AI 获得结构化反馈" onPress={onConnect} />}</View>
          <Text style={s.small}>{aiReady ? `将使用真实 AI（${selectedModel?.label} / ${selectedModel?.model}）给出亮点、问题与改进版说法，发送前需你确认资料范围。` : '当前将使用本地规则反馈（关键词观察），不是 AI 语义评价。'}不会给你的人格或“情商”打分。</Text>
        </Card>
        {feedback?.kind === 'local' && <Card><View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><View style={s.row}><Leaf size={20} color={c.green} /><Text style={s.title}>{feedback.title}</Text></View><Pill warm>本地规则反馈</Pill></View><Text style={s.body}>{feedback.detail}</Text><Notice icon={Lightbulb}>{feedback.tip}</Notice><Text style={s.small}>{feedback.fallbackNote}别急着追求漂亮的话，先确认这真的是你想说的。</Text></Card>}
        {feedback?.kind === 'ai' && <Card><View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><View style={s.row}><Sparkles size={20} color={c.green} /><Text style={s.title}>AI 练习反馈</Text></View><Pill>真实 AI · {feedback.result.model}</Pill></View>
          {!!feedback.result.strengths.length && <View style={{ gap: 6 }}><Text style={[s.body, { fontWeight: '600' }]}>亮点</Text>{feedback.result.strengths.map(item => <Text key={item} style={s.body}>· {item}</Text>)}</View>}
          {!!feedback.result.issues.length && <View style={{ gap: 6 }}><Text style={[s.body, { fontWeight: '600' }]}>可以改进</Text>{feedback.result.issues.map(item => <Text key={item} style={s.body}>· {item}</Text>)}</View>}
          <View style={{ gap: 6 }}><Text style={[s.body, { fontWeight: '600' }]}>改进版说法（保留你的真实意思，可改）</Text><Text style={[s.body, { backgroundColor: c.light, padding: 13, borderRadius: 12 }]}>{feedback.result.improved}</Text>{canSpeak ? <Button label={speaking === 'improved' ? '停止朗读' : '朗读改进版'} secondary icon={speaking === 'improved' ? Square : Volume2} onPress={() => toggleSpeak('improved', feedback.result.improved)} /> : <Text style={s.small}>当前平台不支持朗读。</Text>}</View>
          <Notice icon={Lightbulb}>下一练：{feedback.result.nextPractice}</Notice>
          <View style={{ gap: 5 }}>{feedback.result.sources.map(source => <Text key={source} style={s.small}>· {source}</Text>)}</View>
          <Text style={s.small}>这是对这句表达的反馈，不是人格或能力评分。先确认改进版仍是你想说的话。</Text></Card>}
      </View>
      <View style={{ width: compact ? '100%' : 285, gap: 18 }}>
        <Card style={{ padding: 22 }}>
          <Text style={[s.body, { fontWeight: '600' }]}>我的进步（按技能）</Text>
          {progress.skills.map(skill => <View key={skill.skill} style={{ gap: 5 }}><View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.small}>{skill.label}</Text><Text style={s.small}>独立 {skill.independent} · 辅助 {skill.assisted} · 独立率 {Math.round(skill.independentRate * 100)}%</Text></View><View style={{ height: 7, borderRadius: 4, backgroundColor: c.light, overflow: 'hidden' }}><View style={{ height: 7, width: `${Math.round(skill.independentRate * 100)}%`, backgroundColor: c.green, borderRadius: 4 }} /></View></View>)}
          <Text style={[s.small, { fontWeight: '600' }]}>最近 7 天独立尝试</Text>
          <View style={[s.row, { alignItems: 'flex-end', height: 54, gap: 7 }]}>{progress.last7Days.map(day => <View key={day.date} style={{ flex: 1, alignItems: 'center', gap: 4 }}><View style={{ width: '100%', height: Math.max(4, Math.min(40, day.independent * 12)), backgroundColor: day.independent ? c.green : c.light, borderRadius: 4 }} /><Text style={{ fontSize: 8, color: c.muted }}>{day.date.slice(5)}</Text></View>)}</View>
          <Notice icon={Leaf}>{progress.recommendation.reason}</Notice>
          <Button label={`练“${progress.recommendation.sceneLabel}”`} secondary icon={ArrowRight} onPress={() => reset(progress.recommendation.sceneId)} />
        </Card>
        <Card style={{ padding: 22 }}>
          <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><Text style={[s.body, { fontWeight: '600' }]}>周复盘</Text><Pill>{review.weekStart} 至 {review.weekEnd}</Pill></View>
          {review.thisWeekCount ? <View style={{ gap: 7 }}>
            <Text style={s.body}>本周练习 {review.thisWeekCount} 次（独立 {review.thisWeekIndependent} 次）· 连续 {review.streakDays} 天</Text>
            <Text style={s.small}>独立率 {review.thisWeekRate === null ? '样本不足' : `${Math.round(review.thisWeekRate * 100)}%`}{review.rateDelta === null ? '（上周无记录，暂不比较）' : `，比上周 ${review.rateDelta >= 0 ? '+' : ''}${Math.round(review.rateDelta * 100)} 个百分点`}</Text>
            <Text style={s.small}>进步最快：{review.fastestImproving ? `${review.fastestImproving.label}（${Math.round((review.fastestImproving.lastWeekRate ?? 0) * 100)}% → ${Math.round((review.fastestImproving.thisWeekRate ?? 0) * 100)}%）` : '暂无（需要两周都有记录）'}</Text>
            <Text style={s.small}>仍薄弱：{review.weakest ? `${review.weakest.label}${review.weakestBasis === 'all-time' ? '（按全时段记录）' : ''}` : '暂无'}</Text>
            <View style={[s.row, { alignItems: 'flex-end', height: 44, gap: 6 }]}>{review.byDay.map(day => <View key={day.date} style={{ flex: 1, alignItems: 'center', gap: 3 }}><View style={{ width: '100%', height: Math.max(4, Math.min(32, day.count * 10)), backgroundColor: day.count ? c.green : c.light, borderRadius: 4 }} /><Text style={{ fontSize: 8, color: c.muted }}>{day.date.slice(5)}</Text></View>)}</View>
            <Button label="复制复盘报告（Markdown）" secondary icon={Copy} onPress={() => void copyReview()} />
            <Text style={s.small}>统计只描述尝试记录，不含作答正文，也不是能力评分。</Text>
          </View> : <Text style={s.muted}>本周还没有练习记录。先完成一次练习，周复盘就会有数据；连续练习天数也会从今天开始算。</Text>}
        </Card>
        <Card style={{ padding: 22, backgroundColor: '#201C33', borderColor: '#403458' }}><Text style={[s.body, { fontWeight: '600' }]}>给真实的进步，留一点记录</Text><Text style={{ fontSize: 45, color: c.green, fontWeight: '500', marginVertical: 8 }}>{independent}<Text style={s.muted}> 次独立尝试</Text></Text><Text style={s.muted}>未查看完整示范的回答，和 AI 辅助完成的回答，会分开记录。这只是尝试次数，不是能力分数。</Text><View style={s.divider} /><View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.small}>辅助练习</Text><Text style={s.body}>{data.practices.length - independent} 次</Text></View></Card>
        <Card style={{ padding: 22 }}><Text style={[s.body, { fontWeight: '600' }]}>从“帮我说”到“我会说”</Text>{[{ label: '看示范', body: '理解一种表达为什么合适。' }, { label: '试着补全', body: '从一个小提示开始，用自己的词。' }, { label: '独立表达', body: '先自己写，再得到一个改善点。' }].map((item, index) => <View key={item.label} style={[s.row, { alignItems: 'flex-start' }]}><View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: c.light, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.green, fontSize: 11 }}>{index + 1}</Text></View><View style={{ flex: 1, gap: 3 }}><Text style={[s.body, { fontSize: 13, fontWeight: '500' }]}>{item.label}</Text><Text style={s.small}>{item.body}</Text></View></View>)}</Card>
        {data.practices.length > 0 && <Card style={{ padding: 20 }}><Text style={[s.body, { fontWeight: '600' }]}>最近的尝试</Text>{data.practices.slice(-4).reverse().map(item => <View key={item.id} style={[s.row, { justifyContent: 'space-between' }]}><View><Text style={[s.body, { fontSize: 12 }]}>{GOALS.find(g => g.id === item.skill)?.label}</Text><Text style={s.small}>{item.createdAt.slice(0, 10)}</Text></View><Pill>{item.independent ? '独立尝试' : '辅助完成'}</Pill></View>)}</Card>}
      </View>
    </View>
    {aiDraft && <AiConsent model={aiDraft.model} purpose="coaching" scopes={scopes} onScopesChange={setScopes} onCancel={() => { setAiDraft(null); localFeedback('你取消了 AI 发送，已使用本地规则反馈。'); }} onAccept={() => void sendToAi()}>
      <Text style={[s.body, { fontWeight: '600' }]}>练习作答（已辅助脱敏）</Text>
      <Text style={s.body}>{scopes.conversation ? aiDraft.answer : '（对话原文授权已关闭，不会发送，将使用本地规则反馈）'}</Text>
      <Text style={s.small}>场景：{sceneDef.label}；技能：{GOALS.find(item => item.id === goal)?.label}；语气偏好：{data.profile.tone}。</Text>
      <Text style={s.small}>关系画像：{relationship ? (scopes.background ? `将发送要点（${relationshipSummary(relationship)}）` : '背景未授权，不发送') : '未选择，不发送'}。</Text>
    </AiConsent>}
  </View>;
}
