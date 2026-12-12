import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { ArrowRight, BookOpen, Check, Leaf, Lightbulb, PencilLine, RotateCcw } from 'lucide-react-native';
import { GOALS, isIndependent, PRACTICES, practiceFeedback, type Goal, type LocalData, type PracticeMode } from './coach';
import { Button, Card, Chip, Field, Heading, Notice, Pill, c, s } from './ui';

export function PracticeScreen({ data, update, compact, initialGoal, notify }: { data: LocalData; update: (data: LocalData) => void; compact: boolean; initialGoal: Goal; notify: (text: string) => void }) {
  const [goal, setGoal] = useState(initialGoal);
  const [mode, setMode] = useState<PracticeMode>('independent');
  const [answer, setAnswer] = useState('');
  const [viewed, setViewed] = useState(false);
  const [showExample, setShowExample] = useState(false);
  const [feedback, setFeedback] = useState<ReturnType<typeof practiceFeedback> | null>(null);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const practice = PRACTICES[goal];
  const independent = data.practices.filter(item => item.independent).length;
  function reset(nextGoal = goal) { setGoal(nextGoal); setAnswer(''); setViewed(false); setShowExample(mode === 'example'); setFeedback(null); setError(''); setSubmitted(false); }
  function switchMode(next: PracticeMode) { setMode(next); setShowExample(next === 'example'); if (next === 'example') setViewed(true); }
  function submit() {
    if (submitted) return;
    try {
      const next = practiceFeedback(answer, goal);
      setFeedback(next); setError(''); setSubmitted(true);
      const own = isIndependent(answer, goal, mode, viewed || showExample);
      update({ ...data, practices: [...data.practices.slice(-19), { id: `practice-${Date.now()}`, skill: goal, mode, independent: own, createdAt: new Date().toISOString() }] });
      notify(own ? '记录了一次未查看示范的独立尝试，不代表能力评分。' : '记录了一次辅助练习，不计为独立表达。');
    } catch (e) { setError(e instanceof Error ? e.message : '暂时无法检查，请重试。'); }
  }
  return <View style={{ gap: 22 }}>
    <Heading eyebrow="GROW INTO YOUR OWN VOICE" title="这一次，试着自己说。" subtitle="从看示范，到试着补全，再到独立表达。好的教练，会让你越来越不需要代写。" />
    <View style={{ flexDirection: compact ? 'column' : 'row', gap: 20, alignItems: 'flex-start' }}>
      <View style={{ flex: compact ? undefined : 1, width: compact ? '100%' : undefined, gap: 20 }}>
        <Card>
          <View style={s.row}><BookOpen size={20} color={c.green} /><Text style={s.title}>一次只练一个小技能</Text></View>
          <View style={s.wrap}>{GOALS.map(item => <Chip key={item.id} label={item.label} active={goal === item.id} onPress={() => reset(item.id)} />)}</View>
          <View style={{ gap: 10 }}><Text style={[s.body, { fontSize: 12, fontWeight: '500' }]}>选择你需要的帮助程度</Text><View style={s.wrap}>{[{ id: 'example', label: '看示范' }, { id: 'complete', label: '试着补全' }, { id: 'independent', label: '独立表达' }].map(item => <Chip key={item.id} label={item.label} active={mode === item.id} onPress={() => switchMode(item.id as PracticeMode)} />)}</View></View>
          <View style={s.divider} />
          <Pill>合成练习场景 · 不会写入个人背景</Pill>
          <Text style={{ fontSize: 22, color: c.ink, fontWeight: '500', lineHeight: 32 }}>{practice.title}</Text>
          <Text style={s.body}>{practice.scene}</Text>
          <Notice icon={Lightbulb}>{mode === 'complete' ? `${practice.prompt} 可以从“谢谢你……”或“我的理解是……”开始。` : practice.prompt}</Notice>
          {showExample && <View style={{ padding: 17, borderRadius: 12, backgroundColor: '#2B2533', gap: 7 }}><Text style={[s.small, { color: c.amber }]}>辅助示范 · 不计为你的独立表达</Text><Text style={s.body}>{practice.example}</Text></View>}
          <Field label="用自己的话写一句" placeholder={mode === 'complete' ? '谢谢你的邀请，我想…' : '不需要完美，先说出你真实的意思…'} multiline maxLength={600} value={answer} editable={!submitted} onChangeText={value => { setAnswer(value); setError(''); }} hint={`${answer.length} / 600 字 · 仅本次页面处理，不保存回答正文`} />
          {!!error && <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 13 }}>{error}</Text>}
          <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={submitted ? '已完成这次尝试' : '看看我的表达'} icon={submitted ? Check : PencilLine} onPress={submit} disabled={submitted} />{!showExample && <Button label="我想先看个示范" secondary icon={Lightbulb} onPress={() => { setShowExample(true); setViewed(true); }} />}{submitted && <Button label="重新练一次" secondary icon={RotateCcw} onPress={() => reset()} />}</View>
          <Text style={s.small}>目前是关键词规则反馈，不是 AI 语义评价。不会给你的人格或“情商”打分。</Text>
        </Card>
        {feedback && <Card><View style={s.row}><Leaf size={20} color={c.green} /><Text style={s.title}>{feedback.title}</Text></View><Text style={s.body}>{feedback.detail}</Text><Notice icon={Lightbulb}>{feedback.tip}</Notice><Text style={s.small}>别急着追求漂亮的话，先确认这真的是你想说的。</Text></Card>}
      </View>
      <View style={{ width: compact ? '100%' : 285, gap: 18 }}>
        <Card style={{ padding: 22, backgroundColor: '#201C33', borderColor: '#403458' }}><Text style={[s.body, { fontWeight: '600' }]}>给真实的进步，留一点记录</Text><Text style={{ fontSize: 45, color: c.green, fontWeight: '500', marginVertical: 8 }}>{independent}<Text style={s.muted}> 次独立尝试</Text></Text><Text style={s.muted}>未查看完整示范的回答，和 AI 辅助完成的回答，会分开记录。这只是尝试次数，不是能力分数。</Text><View style={s.divider} /><View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.small}>辅助练习</Text><Text style={s.body}>{data.practices.length - independent} 次</Text></View></Card>
        <Card style={{ padding: 22 }}><Text style={[s.body, { fontWeight: '600' }]}>从“帮我说”到“我会说”</Text>{[{ label: '看示范', body: '理解一种表达为什么合适。' }, { label: '试着补全', body: '从一个小提示开始，用自己的词。' }, { label: '独立表达', body: '先自己写，再得到一个改善点。' }].map((item, index) => <View key={item.label} style={[s.row, { alignItems: 'flex-start' }]}><View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: c.light, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.green, fontSize: 11 }}>{index + 1}</Text></View><View style={{ flex: 1, gap: 3 }}><Text style={[s.body, { fontSize: 13, fontWeight: '500' }]}>{item.label}</Text><Text style={s.small}>{item.body}</Text></View></View>)}</Card>
        {data.practices.length > 0 && <Card style={{ padding: 20 }}><Text style={[s.body, { fontWeight: '600' }]}>最近的尝试</Text>{data.practices.slice(-4).reverse().map(item => <View key={item.id} style={[s.row, { justifyContent: 'space-between' }]}><View><Text style={[s.body, { fontSize: 12 }]}>{GOALS.find(g => g.id === item.skill)?.label}</Text><Text style={s.small}>{item.createdAt.slice(0, 10)}</Text></View><Pill>{item.independent ? '独立尝试' : '辅助完成'}</Pill></View>)}</Card>}
      </View>
    </View>
  </View>;
}
