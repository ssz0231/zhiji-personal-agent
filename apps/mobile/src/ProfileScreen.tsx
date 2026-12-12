import React, { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { Check, Fingerprint, Leaf, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react-native';
import { deleteRelationship, redact, relationshipSummary, RELATION_TYPES, TONES, upsertRelationship, validateRelationship, type Disclosure, type LocalData, type Profile, type RelationshipProfile } from './coach';
import { Button, Card, Chip, Field, Heading, Notice, Pill, c, s } from './ui';
import { StyleAnalysis } from './StyleAnalysis';
import type { AiModel, AiSettings } from './ai-core';

export function ProfileScreen({ data, update, compact, aiSettings, models, notify }: { data: LocalData; update: (data: LocalData) => void; compact: boolean; aiSettings: AiSettings; models: AiModel[]; notify: (text: string) => void }) {
  const [draft, setDraft] = useState<Profile>(data.profile);
  const [sample, setSample] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const blankRelationship = (): RelationshipProfile => ({ id: `rel-${Date.now()}`, name: '', relationType: '', preferences: '', sensitivities: '', recentState: '', updatedAt: new Date().toISOString() });
  const [relDraft, setRelDraft] = useState<RelationshipProfile>(blankRelationship);
  const [relError, setRelError] = useState('');
  function saveRelationship() {
    const candidate = { ...relDraft, updatedAt: new Date().toISOString() };
    const problem = validateRelationship(candidate);
    if (problem) { setRelError(problem); return; }
    if (!data.relationships.some(item => item.id === candidate.id) && data.relationships.length >= 12) { setRelError('最多保存 12 位联系人画像，请先删除一位。'); return; }
    update(upsertRelationship(data, candidate));
    setRelDraft(blankRelationship()); setRelError('');
    notify('关系画像已保存在本机。教练页选择这位联系人后，AI 会在背景授权开启时参考这些要点。');
  }
  function change(patch: Partial<Profile>) { setDraft({ ...draft, ...patch }); setSaved(false); }
  function save() { update({ ...data, profile: { ...draft, samples: data.profile.samples, style: data.profile.style } }); setSaved(true); notify('表达偏好已保存；不会替你推断性格或家庭背景。'); }
  function addSample() {
    const text = redact(sample.trim());
    if (!text) { setError('写一句你自己说过的话。'); return; }
    if (data.profile.samples.some(item => item.text === text)) { setError('这句话已经在样本里，不会重复保存。'); return; }
    if (data.profile.samples.length >= 8) { setError('原型最多保存 8 条样本，请先删除一条。'); return; }
    update({ ...data, profile: { ...data.profile, samples: [...data.profile.samples, { id: `manual-${Date.now()}`, text, source: 'manual', createdAt: new Date().toISOString() }] } });
    setSample(''); setError(''); notify('本人表达样本已加入，仅保存在本机。');
  }
  return <View style={{ gap: 23 }}>
    <Heading eyebrow="YOUR PERSONAL VOICE" title="先认识你，再理解你的表达。" subtitle="不是一套标准人设，而是你自己确认的偏好、边界和真实经历。" />
    <View style={{ flexDirection: compact ? 'column' : 'row', gap: 20, alignItems: 'flex-start' }}>
      <View style={{ flex: compact ? undefined : 1, width: compact ? '100%' : undefined, gap: 20 }}>
        <Card>
          <View style={s.row}><Fingerprint size={21} color={c.green} /><Text style={s.title}>我的表达偏好</Text></View>
          <Field label="怎么称呼你" placeholder="昵称即可，不需要真实姓名" maxLength={16} value={draft.name} onChangeText={name => change({ name })} />
          <View style={{ gap: 10 }}><Text style={[s.body, { fontSize: 13, fontWeight: '500' }]}>我喜欢的说话方式</Text><View style={s.wrap}>{TONES.map(tone => <Chip key={tone.id} label={tone.label} active={draft.tone === tone.id} onPress={() => change({ tone: tone.id })} />)}</View></View>
          <View style={[s.row, { justifyContent: 'space-between', backgroundColor: c.light, padding: 14, borderRadius: 12 }]}><View style={{ flex: 1, gap: 3 }}><Text style={s.body}>尽量简短，不说太多铺垫</Text><Text style={s.small}>真实 AI 与离线示例均会参考这个表达偏好</Text></View><Switch accessibilityLabel="偏好短句" value={draft.short} onValueChange={short => change({ short })} trackColor={{ false: '#3F4357', true: '#8E70D8' }} thumbColor="#FFFFFF" /></View>
          <Field label="我想守住的边界（可选）" placeholder="例如：不为了让别人满意，答应自己不想做的事" multiline maxLength={120} value={draft.boundary} onChangeText={boundary => change({ boundary })} hint="真实 AI 会在你确认发送后参考边界；离线模板不会理解这段文字。" />
          <View style={s.row}><Button label={saved ? '偏好已保存' : '保存表达偏好'} icon={saved ? Check : Save} onPress={save} /><Text style={s.small}>手动确认后才保存</Text></View>
        </Card>
        <Card>
          <View style={s.row}><ShieldCheck size={19} color={c.green} /><Text style={s.title}>背景，与你愿意透露的程度</Text></View>
          <Text style={s.muted}>了解你的处境，不意味着应该在回复里透露它。不填也能使用。</Text>
          <Field label="生活背景（可选）" placeholder="可填写必要处境；尽量避免不必要的敏感信息" multiline maxLength={120} value={draft.background} onChangeText={background => change({ background })} />
          <View style={s.wrap}>{[{ id: 'understand', label: '仅用于理解' }, { id: 'mention', label: '允许提及' }, { id: 'exclude', label: '不要使用' }].map(item => <Chip key={item.id} label={item.label} active={draft.disclosure === item.id} onPress={() => change({ disclosure: item.id as Disclosure })} />)}</View>
          <Notice icon={ShieldCheck}>“不要使用”不会上传背景；“仅用于理解”会授权发送背景做内部行动判断，但不向生成回复阶段提供原文；“允许提及”可用于回复。网页不是加密保险箱。</Notice>
          <Button label="保存背景设置" secondary icon={Save} onPress={save} />
        </Card>
        <Card>
          <View style={s.row}><Leaf size={19} color={c.green} /><Text style={s.title}>关系画像：对这个人怎么沟通</Text></View>
          <Text style={s.muted}>这是你自己的沟通备忘，不是给对方贴标签。例如给领导汇报前记下“先结论后过程”，给对象回消息前记下“最近工作压力大、别在深夜谈正事”。画像只存本机，AI 只在背景授权开启时参考。</Text>
          {data.relationships.map(item => <View key={item.id} style={{ borderWidth: 1, borderColor: data.activeRelationshipId === item.id ? '#6E5698' : c.line, borderRadius: 12, padding: 13, gap: 8 }}>
            <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><Text style={[s.body, { fontWeight: '600' }]}>{item.name}{item.relationType ? ` · ${item.relationType}` : ''}</Text><View style={[s.row, { flexWrap: 'wrap' }]}>{data.activeRelationshipId === item.id ? <Pill>当前使用</Pill> : <Button label="设为当前" secondary onPress={() => { update({ ...data, activeRelationshipId: item.id }); notify(`教练与练习将默认参考“${item.name}”的关系画像（背景授权开启时）。`); }} />}<Button label="编辑" secondary onPress={() => { setRelDraft(item); setRelError(''); }} /><Pressable accessibilityRole="button" accessibilityLabel={`删除关系画像 ${item.name}`} onPress={() => { update(deleteRelationship(data, item.id)); notify('关系画像已删除，后续建议不再参考。'); }} style={{ padding: 6 }}><Trash2 size={15} color={c.muted} /></Pressable></View></View>
            <Text style={s.small}>{relationshipSummary(item)}</Text>
          </View>)}
          <Field label="联系人称呼" placeholder="昵称即可，例如：直属领导、小丽" maxLength={24} value={relDraft.name} onChangeText={name => { setRelDraft({ ...relDraft, name }); setRelError(''); }} />
          <View style={{ gap: 8 }}><Text style={[s.body, { fontSize: 13, fontWeight: '500' }]}>关系类型</Text><View style={s.wrap}>{RELATION_TYPES.map(type => <Chip key={type} label={type} active={relDraft.relationType === type} onPress={() => setRelDraft({ ...relDraft, relationType: type })} />)}</View></View>
          <Field label="沟通偏好（可选）" placeholder="例如：喜欢先听结论；文字沟通比语音更舒服" multiline maxLength={240} value={relDraft.preferences} onChangeText={preferences => setRelDraft({ ...relDraft, preferences })} hint={`${relDraft.preferences.length} / 240 字`} />
          <Field label="雷区 / 在意点（可选）" placeholder="例如：在意回复速度；别拿工作开玩笑" multiline maxLength={240} value={relDraft.sensitivities} onChangeText={sensitivities => setRelDraft({ ...relDraft, sensitivities })} hint={`${relDraft.sensitivities.length} / 240 字`} />
          <Field label="近期状态（可选）" placeholder="例如：最近赶项目，晚上比较累" multiline maxLength={240} value={relDraft.recentState} onChangeText={recentState => setRelDraft({ ...relDraft, recentState })} hint={`${relDraft.recentState.length} / 240 字 · 状态会过期，记得及时更新`} />
          {!!relError && <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 12 }}>{relError}</Text>}
          <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={data.relationships.some(item => item.id === relDraft.id) ? '保存画像修改' : '添加关系画像'} icon={Save} onPress={saveRelationship} />{data.relationships.some(item => item.id === relDraft.id) && <Button label="取消编辑" secondary onPress={() => { setRelDraft(blankRelationship()); setRelError(''); }} />}</View>
          <Notice icon={ShieldCheck}>画像不会被用来推断对方心理或打分；关闭背景授权后，画像不会发送给模型。在“我的”页可导出或整组删除。</Notice>
        </Card>
      </View>
      <View style={{ width: compact ? '100%' : 330, gap: 18 }}>
        <StyleAnalysis samples={data.profile.samples} style={data.profile.style} settings={aiSettings} models={models} onConfirm={style => { update({ ...data, profile: { ...data.profile, style } }); notify(style ? '表达画像已由你确认保存。' : '表达风格摘要已删除。'); }} />
        <Card style={{ padding: 21 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={[s.body, { fontWeight: '600' }]}>我自己说过的话</Text><Pill>{data.profile.samples.length} / 8 条</Pill></View>
          <Text style={s.muted}>确认属于你的原话，再放进样本。真实 AI 会在授权后参考样本，也可以分析并由你确认表达画像。</Text>
          {data.profile.samples.length === 0 && <View style={{ padding: 22, backgroundColor: c.light, borderRadius: 12, alignItems: 'center', gap: 10 }}><MessageDot /><Text style={s.small}>还没有样本，从一句自然的表达开始。</Text></View>}
          {data.profile.samples.map(item => <View key={item.id} style={{ borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 13, gap: 10 }}><Text style={s.body}>{item.text}</Text><View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.small}>{item.source === 'manual' ? '本人手动确认' : '导入 · 已标记为本人'} · {item.createdAt.slice(0, 10)}</Text><Pressable accessibilityRole="button" accessibilityLabel={`删除样本 ${item.text.slice(0, 15)}`} onPress={() => { update({ ...data, profile: { ...data.profile, samples: data.profile.samples.filter(s => s.id !== item.id) } }); notify('样本已删除，不再作为画像依据。'); }} style={{ padding: 6 }}><Trash2 size={15} color={c.muted} /></Pressable></View></View>)}
          <Field label="新增本人原话" placeholder="例如：好呀，那我们慢慢来。" multiline maxLength={180} value={sample} onChangeText={value => { setSample(value); setError(''); }} hint="最多 180 字；不用于记录他人或复制 AI 的话。" />
          {!!error && <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 12 }}>{error}</Text>}
          <Button label="确认是我的原话并加入" icon={Plus} secondary onPress={addSample} />
        </Card>
        <View style={{ padding: 14, gap: 9 }}><View style={s.row}><Leaf size={16} color={c.green} /><Text style={[s.body, { fontSize: 13, fontWeight: '500' }]}>分身也需要随你成长</Text></View><Text style={s.muted}>过去的习惯不定义现在的你。你可以随时纠正、删除，或换一种更舒服的表达。</Text></View>
      </View>
    </View>
  </View>;
}

function MessageDot() { return <View style={{ width: 35, height: 35, backgroundColor: '#332742', borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}><Leaf size={18} color={c.green} strokeWidth={1.5} /></View>; }
