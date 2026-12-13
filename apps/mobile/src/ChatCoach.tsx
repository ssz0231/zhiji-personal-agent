import React, { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ArrowRight, Check, CheckCheck, Copy, FileText, Leaf, MessageCircle, Send, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp, Upload, X } from 'lucide-react-native';
import { coach, DEMOS, GOALS, importSamples, MAX_FILE_BYTES, MAX_INPUT, parseMessages, practiceProgress, relationshipSummary, SCENE_LIBRARY, sceneById, validateInput, type CoachingResult, type Goal, type LocalData, type Message, type Speaker } from './coach';
import { Button, Card, Chip, Link, Notice, Pill, c, s } from './ui';
import { VoiceHero } from './VoiceHero';
import { AiConsent } from './AiConsent';
import { consent, getDailyBrief, requestCoaching } from './ai';
import { DEFAULT_SCOPES, payloadProfile, payloadRelationship, type AiModel, type AiSettings, type AiResult, type ConsentScopes, type DailyBrief, type SourceItem } from './ai-core';
import { redact, type Profile } from './coach';

export function ChatCoach({ data, update, compact, active, visible, aiSettings, models, onAiSettings, onProfile, onPractice, onConnect, notify }: {
  data: LocalData; update: (next: LocalData) => void; compact: boolean; active: boolean; visible: boolean; aiSettings: AiSettings; models: AiModel[]; onAiSettings: (next: AiSettings) => void; onProfile: () => void; onPractice: (goal: Goal) => void; onConnect: () => void; notify: (text: string) => void;
}) {
  const [text, setText] = useState('');
  const [relationshipId, setRelationshipId] = useState<string>(data.activeRelationshipId);
  const relationship = data.relationships.find(item => item.id === relationshipId);
  const [sceneId, setSceneId] = useState<string>('daily-decline');
  const [scopes, setScopes] = useState<ConsentScopes>(DEFAULT_SCOPES);
  const scene = sceneById(sceneId) ?? SCENE_LIBRARY[0];
  const [goal, setGoal] = useState<Goal>('decline');
  const [error, setError] = useState('');
  const [result, setResult] = useState<CoachingResult | AiResult | null>(null);
  const [mode, setMode] = useState<'ai' | 'local'>('ai');
  const [busy, setBusy] = useState(false);
  const [cloudDraft, setCloudDraft] = useState<{ text: string; model: AiModel } | null>(null);
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const selectedModel = models.find(model => model.id === aiSettings.selection);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [voted, setVoted] = useState(false);
  const [preview, setPreview] = useState<Message[] | null>(null);
  const [ownership, setOwnership] = useState(false);
  const [saveSamples, setSaveSamples] = useState(false);
  const [importError, setImportError] = useState('');
  const [brief, setBrief] = useState<DailyBrief | null>(null);
  const [briefBusy, setBriefBusy] = useState(false);
  const [briefError, setBriefError] = useState('');
  const localProgress = practiceProgress(data.practices, new Date());
  async function loadBrief() {
    if (!aiSettings.token) { setBriefError('后端未连接'); return; }
    setBriefBusy(true); setBriefError('');
    try {
      const recentScenes = [...new Set(data.practices.slice(-8).map(item => item.sceneId).filter((id): id is string => !!id))];
      const weakSkill = data.practices.length ? localProgress.weakest.skill : '';
      setBrief(await getDailyBrief(aiSettings, weakSkill, recentScenes));
    } catch (e) { setBriefError(e instanceof Error ? e.message : '简报加载失败'); }
    finally { setBriefBusy(false); }
  }
  useEffect(() => { if (visible) void loadBrief(); }, [visible, aiSettings.token]);
  function briefItem(item: SourceItem, label: string) {
    return <Pressable accessibilityRole="link" accessibilityLabel={`打开出处：${item.title}`} onPress={() => void Linking.openURL(item.url)} style={{ padding: 12, borderWidth: 1, borderColor: c.line, borderRadius: 12, gap: 4 }}>
      <Text style={[s.small, { fontWeight: '600' }]}>{label}</Text>
      <Text style={[s.body, { fontSize: 13, fontWeight: '500' }]}>{item.title}</Text>
      {!!item.summary && <Text style={s.small}>{item.summary}</Text>}
      <Text style={s.small}>来源：{item.sourceId} · 点开看原文</Text>
    </Pressable>;
  }
  function invalidate() { requestId.current++; controller.current?.abort(); controller.current = null; setBusy(false); setCloudDraft(null); setResult(null); }
  useEffect(() => { invalidate(); }, [data.profile, aiSettings, visible]);
  useEffect(() => () => { requestId.current++; controller.current?.abort(); }, []);

  function changeText(next: string) { invalidate(); setText(next); setError(''); }
  function changeGoal(next: Goal) { invalidate(); setGoal(next); }
  function startPreview(value: string) {
    const validation = validateInput(value);
    if (validation) { setError(validation); return; }
    setPreview(parseMessages(value)); setOwnership(false); setSaveSamples(false); setImportError('');
  }
  async function chooseFile() {
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: 'text/plain', copyToCacheDirectory: true });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      const cached = Platform.OS === 'web' ? null : new File(asset.uri);
      try {
        if (!asset.name.toLowerCase().endsWith('.txt')) throw new Error('当前仅支持 TXT 文件，也可以直接粘贴。');
        if ((asset.size ?? cached?.size ?? 0) > MAX_FILE_BYTES) throw new Error('文件最多 20 KB，请只选取需要的片段。');
        const fileText = Platform.OS === 'web' ? await asset.file?.text() : await cached!.text();
        if (typeof fileText !== 'string') throw new Error('无法读取文件，请改用粘贴。');
        if (new TextEncoder().encode(fileText).byteLength > MAX_FILE_BYTES) throw new Error('文件最多 20 KB，请缩小片段。');
        startPreview(fileText);
      } finally { if (cached?.exists) cached.delete(); }
    } catch (e) { setError(e instanceof Error ? e.message : '文件读取失败，请改用粘贴。'); }
  }
  function confirmImport() {
    if (!preview || !ownership) { setImportError('请先确认你有权使用这些片段。'); return; }
    const selected = preview.filter(item => item.selected);
    if (!selected.length) { setImportError('至少选择一条消息。'); return; }
    if (saveSamples && selected.some(item => item.speaker === 'unknown')) { setImportError('保存样本前，请确认所选消息的说话者。'); return; }
    const nextText = selected.map(item => `${item.speaker === 'self' ? '我' : item.speaker === 'other' ? '对方' : '未知'}：${item.text}`).join('\n');
    const validation = validateInput(nextText);
    if (validation) { setImportError(validation); return; }
    if (saveSamples) {
      const added = importSamples(preview, data.profile.samples, new Date().toISOString());
      update({ ...data, profile: { ...data.profile, samples: added.samples } });
      notify(`加入 ${added.added} 条本人样本${added.duplicate ? `，跳过 ${added.duplicate} 条重复` : ''}；超过 180 字或 8 条上限的样本不保存。`);
    }
    changeText(nextText);
    setPreview(null);
  }
  function displayResult(next: CoachingResult | AiResult) { setResult(next); setEdits(Object.fromEntries(next.candidates.map(item => [item.id, item.text]))); setVoted(false); }
  function generate() {
    const validation = validateInput(text);
    if (validation) { setError(validation); return; }
    setError('');
    if (mode === 'local') { displayResult(coach(text, goal, data.profile, sceneId, relationship)); return; }
    if (!scopes.conversation) { setError('对话原文授权已关闭，AI 教练无法分析；请在授权中开启，或改用离线示例。'); return; }
    if (!selectedModel || !aiSettings.token) { setError('请先到“我的 → AI 连接”连接电脑后端并获取模型列表。'); return; }
    if (!selectedModel.configured) { setError('当前供应商未配置密钥，请在电脑后端配置后重新检查模型。'); return; }
    setCloudDraft({ text: redact(text), model: selectedModel });
  }
  async function sendToAi() {
    if (!cloudDraft) return;
    const draft = cloudDraft;
    setCloudDraft(null); setResult(null); setBusy(true); setError('');
    const current = ++requestId.current;
    controller.current = new AbortController();
    try {
      const next = await requestCoaching(aiSettings, { selection: draft.model.id, consent: consent(draft.model, 'coaching', scopes), text: draft.text, scene: scene.category, sceneId, goal, profile: payloadProfile(data.profile, scopes), relationship: payloadRelationship(relationship, scopes) }, controller.current.signal);
      if (requestId.current !== current) return;
      if (next.provider !== draft.model.provider || next.model !== draft.model.model) throw new Error('返回的模型与授权不一致，未展示回复。');
      displayResult(next);
    } catch (e) { if (requestId.current === current) setError(e instanceof Error ? e.message : 'AI 请求失败，请重试。'); }
    finally { if (requestId.current === current) { setBusy(false); controller.current = null; } }
  }
  async function copy(value: string) {
    try { await Clipboard.setStringAsync(value); notify('已复制，请自行检查并发送；复制不代表发送。'); }
    catch { notify('浏览器未允许复制，你可以直接选择文字手动复制。'); }
  }

  return <View style={{ gap: 24 }}>
    <VoiceHero compact={compact} active={active} profile={data.profile} onProfile={onProfile} />

    <Card>
      <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><View style={s.row}><Sparkles size={19} color={c.green} /><Text style={s.title}>今日简报</Text></View><Pill>{brief ? brief.date : '本地推荐'}</Pill></View>
      {brief ? <View style={{ gap: 10 }}>
        {brief.inspiration && briefItem(brief.inspiration, '今日沟通灵感')}
        {brief.weaknessMaterial ? briefItem(brief.weaknessMaterial, `与你弱项相关的素材（匹配分 ${brief.weaknessMaterial.matchScore ?? '-'}）`) : <Text style={s.muted}>{brief.emptyReason || '当前缓存里暂无与推荐场景达标相关的素材，刷新数据源后再看。'}</Text>}
        {!!brief.jobSignals.length && <View style={{ gap: 6 }}><Text style={[s.body, { fontSize: 13, fontWeight: '600' }]}>岗位技能信号 top3</Text><View style={s.wrap}>{brief.jobSignals.map(signal => <Pill key={signal.skill}>{signal.skill} ×{signal.count}</Pill>)}</View></View>}
        <Notice icon={Leaf}>今日推荐练习：{brief.recommendedScene.label}。{brief.recommendedScene.reason}</Notice>
        <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={`去练“${brief.recommendedScene.label}”`} icon={ArrowRight} onPress={() => onPractice(brief.recommendedScene.goal as Goal)} /><Button label={briefBusy ? '刷新中…' : '刷新简报'} secondary onPress={() => void loadBrief()} disabled={briefBusy} /></View>
        <Text style={s.small}>{brief.note}</Text>
      </View> : <View style={{ gap: 10 }}>
        <Notice icon={Leaf}>今日推荐练习：{localProgress.recommendation.sceneLabel}。{localProgress.recommendation.reason}</Notice>
        <Text style={s.muted}>{aiSettings.token ? `简报暂未加载${briefError ? `（${briefError}）` : ''}，先按本地练习记录推荐；连接后端后可看到灵感、弱项素材与岗位信号。` : '后端未连接：先按本地练习记录推荐。连接电脑后端后，这里会显示今日灵感、与弱项相关的真实素材和岗位信号。'}</Text>
        <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={`去练“${localProgress.recommendation.sceneLabel}”`} icon={ArrowRight} onPress={() => onPractice(localProgress.recommendation.skill)} />{aiSettings.token ? <Button label={briefBusy ? '刷新中…' : '刷新简报'} secondary onPress={() => void loadBrief()} disabled={briefBusy} /> : <Link label="连接后端看完整简报" onPress={onConnect} />}</View>
      </View>}
    </Card>

    <View style={{ gap: 12 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={[s.body, { fontWeight: '600' }]}>不知道从哪里开始？</Text><Text style={s.small}>试试一个真实感的合成场景</Text></View>
      <View style={{ flexDirection: compact ? 'column' : 'row', gap: 10 }}>
        {DEMOS.map((demo, index) => <Pressable key={demo.label} accessibilityRole="button" accessibilityLabel={demo.label} onPress={() => { changeText(demo.text); const match = SCENE_LIBRARY.find(item => item.category === demo.scene && item.goal === demo.goal) ?? SCENE_LIBRARY[0]; setSceneId(match.id); setGoal(demo.goal); }} style={({ pressed }) => [{ flex: compact ? undefined : 1, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.paper, borderWidth: 1, borderColor: pressed ? '#A4B59D' : c.line, borderRadius: 14, padding: 15 }]}>
          <View style={{ width: 31, height: 31, borderRadius: 10, backgroundColor: index === 1 ? '#2A2430' : c.light, justifyContent: 'center', alignItems: 'center' }}><MessageCircle size={15} color={index === 1 ? c.amber : c.green} /></View>
          <View style={{ flex: 1 }}><Text style={{ fontSize: 12, color: c.ink }}>{demo.label}</Text><Text style={[s.small, { marginTop: 3 }]}>{demo.scene} · 合成示例</Text></View><ArrowRight size={13} color={c.muted} />
        </Pressable>)}
      </View>
    </View>

    <View style={{ flexDirection: compact ? 'column' : 'row', alignItems: 'flex-start', gap: 20 }}>
      <View style={{ flex: compact ? undefined : 1, width: compact ? '100%' : undefined, gap: 20 }}>
        <Card>
          <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><View style={s.row}><MessageCircle size={19} color={c.green} /><Text style={s.title}>把这段对话交给知己</Text></View><Pill warm={mode === 'local'}>{mode === 'local' ? '离线示例' : '真实 AI · 个人内测'}</Pill></View>
          <Text style={s.muted}>先说说你真正想表达什么，而不是“怎样让对方满意”。</Text>
          <View style={s.wrap}><Chip label="真实 AI" active={mode === 'ai'} onPress={() => { invalidate(); setMode('ai'); }} /><Chip label="离线示例" active={mode === 'local'} onPress={() => { invalidate(); setMode('local'); }} /><Link label="配置电脑后端" onPress={onConnect} /></View>
          {mode === 'ai' && <View style={{ gap: 8 }}><Text style={s.small}>选择已配置的模型；切换供应商会要求重新确认发送。</Text><View style={s.wrap}>{models.length ? models.map(model => <Chip key={model.id} label={`${model.label} / ${model.model}${model.configured ? '' : ' · 未配置'}`} active={model.id === aiSettings.selection} onPress={() => onAiSettings({ ...aiSettings, selection: model.id })} />) : <Text style={s.small}>尚未连接后端，不会生成假 AI 回复。</Text>}</View></View>}
          <View style={{ gap: 9 }}><Text style={[s.body, { fontSize: 12, fontWeight: '500' }]}>01 / 这次的沟通场景（场景库 {SCENE_LIBRARY.length} 个）</Text><View style={s.wrap}>{SCENE_LIBRARY.map(value => <Chip key={value.id} label={value.label} active={sceneId === value.id} onPress={() => { invalidate(); setSceneId(value.id); setGoal(value.goal as Goal); }} />)}</View><Text style={s.small}>{scene.situation}要点：{scene.guidance}</Text></View>
          <View style={{ gap: 9 }}><Text style={[s.body, { fontSize: 12, fontWeight: '500' }]}>02 / 我想表达的真实意思</Text><View style={s.wrap}>{GOALS.map(value => <Chip key={value.id} label={value.label} active={goal === value.id} onPress={() => changeGoal(value.id)} />)}</View></View>
          <View style={{ gap: 9 }}><Text style={[s.body, { fontSize: 12, fontWeight: '500' }]}>这次是和谁沟通（关系画像，可选）</Text><View style={s.wrap}><Chip label="不使用画像" active={!relationship} onPress={() => { invalidate(); setRelationshipId(''); }} />{data.relationships.map(item => <Chip key={item.id} label={`${item.name}${item.relationType ? ` · ${item.relationType}` : ''}`} active={relationshipId === item.id} onPress={() => { invalidate(); setRelationshipId(item.id); }} />)}</View>{relationship ? <Text style={s.small}>将参考你手动填写的要点：{relationshipSummary(relationship)}。真实 AI 仅在背景授权开启时发送这些要点。</Text> : <Text style={s.small}>还没有画像时建议更通用。在“我的分身”页花一分钟记下对方的沟通偏好，汇报、拒绝、道歉都会更贴合。</Text>}</View>
          <View style={{ gap: 9 }}>
            <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={[s.body, { fontSize: 12, fontWeight: '500' }]}>03 / 当前聊天片段</Text><Pressable accessibilityRole="button" accessibilityLabel="清空聊天片段" onPress={() => changeText('')}><Text style={s.small}>清空</Text></Pressable></View>
            <TextInput accessibilityLabel="当前聊天片段" placeholder={'在这里粘贴一小段对话…\n\n我：谢谢你的邀请。\n对方：周末要不要一起看个展？'} placeholderTextColor="#707B92" multiline value={text} onChangeText={changeText} style={[s.input, { minHeight: 163, textAlignVertical: 'top', backgroundColor: '#0F121E' }]} />
            <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><Text style={s.small}>只选必要片段 · 不会自动发送</Text><Text style={[s.small, text.length > MAX_INPUT && { color: c.danger }]}>{text.length} / {MAX_INPUT}</Text></View>
          </View>
          {error ? <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 13 }}>{error}</Text> : null}
          <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={busy ? 'AI 正在处理…' : mode === 'ai' ? '检查并请求 AI 建议' : '查看离线示例'} icon={Sparkles} disabled={busy} onPress={generate} />{busy && <Button label="取消 AI 请求" secondary onPress={invalidate} />}<Button label="脱敏预览" icon={ShieldCheck} secondary onPress={() => startPreview(text)} /><Pressable accessibilityRole="button" accessibilityLabel="选择 TXT 文件" onPress={() => void chooseFile()} style={[s.row, { paddingVertical: 10 }]}><Upload size={14} color={c.muted} /><Text style={s.small}>导入 TXT</Text></Pressable></View>
          <Text style={s.small}>{mode === 'local' ? '离线模式使用固定模板，不理解聊天语义。' : '真实 AI 会通过电脑后端处理你确认的片段与画像。失败不会偷偷切换模型或退回模板。'} 请只发送有权使用的必要资料。</Text>
        </Card>

        {result && <Card>
          <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.title}>先选行动，再选表达</Text><Pill>{result.safety ? '安全优先' : 'origin' in result ? `真实 AI · ${result.model}` : '本地规则示例'}</Pill></View>
          <Notice icon={result.safety ? ShieldCheck : CheckCheck} warm={result.safety}>{result.action}</Notice>
          <Text style={s.muted}>{result.explanation}</Text>
          {result.candidates.map((item, index) => <View key={item.id} style={{ borderWidth: 1, borderColor: index === 0 ? '#6E5698' : c.line, borderRadius: 14, padding: 16, gap: 10, backgroundColor: index === 0 ? '#201C31' : c.paper }}>
            <View style={[s.row, { justifyContent: 'space-between' }]}><View style={s.row}><Text style={{ fontWeight: '600', color: c.ink, fontSize: 13 }}>{item.label}</Text>{index === 0 && <Pill>{'origin' in result ? 'AI 推荐' : '按你的偏好排序'}</Pill>}</View><Pressable accessibilityRole="button" accessibilityLabel={`复制${item.label}回复`} onPress={() => void copy(edits[item.id] ?? item.text)} style={{ padding: 7 }}><Copy size={15} color={c.green} /></Pressable></View>
            <TextInput accessibilityLabel={`编辑${item.label}回复`} multiline value={edits[item.id] ?? item.text} onChangeText={value => setEdits({ ...edits, [item.id]: value })} style={[s.input, { minHeight: 65, backgroundColor: 'transparent', borderColor: '#3A314B' }]} />
            <Text style={s.small}>{item.reason} · 修改不会自动改变你的画像。</Text>
          </View>)}
          <View style={{ gap: 8 }}><Text style={[s.body, { fontWeight: '500', fontSize: 12 }]}>这次参考了什么</Text>{result.sources.map(source => <Text key={source} style={s.small}>· {source}</Text>)}</View>
          <Notice icon={Leaf}>{result.tip}</Notice>
          <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
            <View style={s.row}><Text style={s.small}>{voted ? '反馈已记录，仅在本机' : '这个表达适合你吗？'}</Text>{!voted && <>{[{ icon: ThumbsUp, value: 'like' as const, label: '适合我' }, { icon: ThumbsDown, value: 'unlike' as const, label: '不适合我' }].map(({ icon: Icon, value, label }) => <Pressable key={value} accessibilityRole="button" accessibilityLabel={label} onPress={() => { update({ ...data, feedback: { ...data.feedback, [value]: data.feedback[value] + 1 } }); setVoted(true); }} style={{ padding: 8 }}><Icon size={15} color={c.green} /></Pressable>)}</>}</View>
            {!result.safety && <Link label="用自己的话练一次" onPress={() => onPractice(goal)} />}
          </View>
        </Card>}
      </View>

      <View style={{ width: compact ? '100%' : 280, gap: 16 }}>
        <Card style={{ padding: 20 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={[s.body, { fontWeight: '600' }]}>属于你的表达底色</Text><Leaf size={17} color={c.green} /></View>
          <View style={s.wrap}><Pill>{data.profile.tone === 'natural' ? '自然口语' : data.profile.tone === 'gentle' ? '温和细腻' : '简短直接'}</Pill><Pill>{data.profile.short ? '偏好短句' : '完整表达'}</Pill></View>
          <Text style={s.muted}>{data.profile.boundary ? '你已记录自己的边界，真实 AI 会在授权后参考；最终发送前仍要自行检查。' : '先从一点点偏好开始。不上传历史聊天，也可以体验。'}</Text>
          <View style={s.divider} /><View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.small}>本人表达样本</Text><Text style={{ color: c.green, fontSize: 18, fontWeight: '500' }}>{data.profile.samples.length}<Text style={s.small}> / 8</Text></Text></View><Link label="完善我的分身" onPress={onProfile} />
        </Card>
        <Card style={{ padding: 20, backgroundColor: '#211D2B', borderColor: '#3B3247' }}><View style={s.row}><Leaf size={17} color={c.amber} /><Text style={[s.body, { fontWeight: '600' }]}>今天的一点沟通灵感</Text></View><Text style={{ fontSize: 17, lineHeight: 29, color: '#DCC4AE' }}>{'“温柔不是答应一切，\n而是把拒绝也说清楚。”'}</Text><Text style={s.small}>说出自己的需要，和尊重对方，可以同时做到。</Text><Link label="练习礼貌拒绝" onPress={() => onPractice('decline')} /></Card>
        <View style={{ paddingHorizontal: 8, gap: 8 }}><View style={s.row}><ShieldCheck size={15} color={c.muted} /><Text style={s.small}>你的对话，不是我们的训练素材</Text></View><Text style={[s.small, { lineHeight: 20 }]}>真实 AI 只在你确认后通过电脑发送必要资料。电脑后端不保存正文，供应商留存以其条款为准。</Text></View>
      </View>
    </View>

    <Card style={{ padding: 20 }}><View style={[s.row, { flexWrap: 'wrap', justifyContent: 'space-between' }]}><View style={{ flex: 1, minWidth: 200, gap: 5 }}><Text style={[s.body, { fontWeight: '600' }]}>关系画像：先看行为，不急着贴标签</Text><Text style={s.muted}>{relationship ? `当前参考“${relationship.name}”：${relationshipSummary(relationship)}。画像是你的观察备忘，是否尊重拒绝、履行约定仍要看实际行为。` : '把对方的沟通偏好、在意点和近期状态记下来，教练建议会更贴合。是否尊重拒绝、履行约定，比一句话或回复速度更有参考价值。'}</Text></View>{relationship ? <Pill>画像已启用</Pill> : <Link label="去填写关系画像" onPress={onProfile} />}</View></Card>

    {cloudDraft && <AiConsent model={cloudDraft.model} purpose="coaching" scopes={scopes} onScopesChange={setScopes} onCancel={() => setCloudDraft(null)} onAccept={() => void sendToAi()}>{(() => { const previewProfile = payloadProfile(data.profile, scopes); return <><Text style={[s.body, { fontWeight: '600' }]}>当前选中片段（已辅助脱敏）</Text><Text style={s.body}>{scopes.conversation ? cloudDraft.text : '（对话原文授权已关闭，不会发送）'}</Text><Text style={s.small}>场景：{scene.label}；本人样本：{previewProfile.samples.length} 条；偏好：{previewProfile.tone}；个人边界：{previewProfile.boundary || '未提供'}。</Text><Text style={s.small}>背景：{!scopes.background ? '未授权，不发送' : previewProfile.disclosure === 'exclude' ? '不发送' : previewProfile.disclosure === 'understand' ? '只用于内部行动判断，不提供给生成回复阶段' : '允许在回复中提及'}。{previewProfile.background || '无背景内容'}</Text><Text style={s.small}>关系画像：{relationship ? (scopes.background ? `将发送要点（${relationshipSummary(relationship)}），不发送称呼原文以外的标识` : '背景未授权，不发送') : '未选择，不发送'}。</Text>{previewProfile.samples.map(sample => <Text key={sample.id} style={s.small}>本人样本：{sample.text}</Text>)}</>; })()}</AiConsent>}

    <Modal visible={preview !== null} animationType="fade" transparent onRequestClose={() => setPreview(null)}>
      <View style={{ flex: 1, backgroundColor: '#172A2373', justifyContent: 'center', alignItems: 'center', padding: compact ? 14 : 32 }}>
        <View style={{ width: '100%', maxWidth: 650, maxHeight: '90%', backgroundColor: c.paper, borderRadius: 22, padding: compact ? 18 : 26, gap: 15 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.title}>先检查，再使用片段</Text><Pressable accessibilityRole="button" accessibilityLabel="关闭导入预览" onPress={() => setPreview(null)} style={{ padding: 7 }}><X size={20} color={c.muted} /></Pressable></View>
          <Notice icon={ShieldCheck}>手机号、邮箱和证件号已辅助替换，但不保证完全匿名。请自行检查姓名、地址等遗漏。当前仅在本机处理。</Notice>
          <ScrollView style={{ flexShrink: 1, maxHeight: 320 }} contentContainerStyle={{ gap: 10 }}>
            {preview?.map(item => <View key={item.id} style={{ padding: 13, borderWidth: 1, borderColor: c.line, borderRadius: 12, gap: 10, opacity: item.selected ? 1 : 0.5 }}>
              <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><Pressable accessibilityRole="checkbox" accessibilityLabel={`选择片段 ${item.text.slice(0, 18)}`} accessibilityState={{ checked: item.selected }} onPress={() => setPreview(preview.map(m => m.id === item.id ? { ...m, selected: !m.selected } : m))} style={s.row}><View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 1, borderColor: item.selected ? c.green : c.line, backgroundColor: item.selected ? c.green : 'transparent', justifyContent: 'center', alignItems: 'center' }}>{item.selected && <Check size={14} color="white" />}</View><Text style={s.small}>使用这条</Text></Pressable>
                <View style={s.wrap}>{[{ id: 'self', label: '我' }, { id: 'other', label: '对方' }, { id: 'unknown', label: '未知' }].map(v => <Chip key={v.id} label={v.label} active={item.speaker === v.id} onPress={() => setPreview(preview.map(m => m.id === item.id ? { ...m, speaker: v.id as Speaker } : m))} />)}</View>
              </View>
              <TextInput accessibilityLabel={`修改脱敏片段 ${item.id}`} multiline value={item.text} onChangeText={value => setPreview(preview.map(m => m.id === item.id ? { ...m, text: value } : m))} style={[s.input, { minHeight: 56 }]} />
            </View>)}
          </ScrollView>
          <Pressable accessibilityRole="checkbox" accessibilityLabel="确认有权使用所选片段" accessibilityState={{ checked: ownership }} onPress={() => setOwnership(!ownership)} style={s.row}><View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 1, borderColor: c.green, backgroundColor: ownership ? c.green : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{ownership && <Check size={13} color="white" />}</View><Text style={[s.small, { flex: 1 }]}>我有权使用这些片段，已移除不必要的第三方资料。</Text></Pressable>
          <Pressable accessibilityRole="checkbox" accessibilityLabel="将本人消息保存为表达样本" accessibilityState={{ checked: saveSamples }} onPress={() => setSaveSamples(!saveSamples)} style={s.row}><View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 1, borderColor: c.green, backgroundColor: saveSamples ? c.green : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{saveSamples && <Check size={13} color="white" />}</View><Text style={[s.small, { flex: 1 }]}>将所选“我”的消息存为本机表达样本（可选，最多 8 条）。</Text></Pressable>
          <Text style={s.small}>此确认不代表已经满足所有法律义务。未知说话者和对方消息不会自动成为你的样本。</Text>
          {importError ? <Text accessibilityRole="alert" style={{ fontSize: 13, color: c.danger }}>{importError}</Text> : null}
          <View style={[s.row, { justifyContent: 'flex-end' }]}><Button label="取消" secondary onPress={() => setPreview(null)} /><Button label="使用选中片段" icon={FileText} onPress={confirmImport} /></View>
        </View>
      </View>
    </Modal>
  </View>;
}
