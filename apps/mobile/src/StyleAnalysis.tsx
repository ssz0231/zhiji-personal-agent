import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Check, Fingerprint, Sparkles, Trash2 } from 'lucide-react-native';
import { apiRequest, consent } from './ai';
import { isPersonalStyle, sampleFingerprint, type AiModel, type AiSettings } from './ai-core';
import { redact, type PersonalStyle, type Sample } from './coach';
import { AiConsent } from './AiConsent';
import { Button, Card, Notice, c, s } from './ui';

export function StyleAnalysis({ samples, style, settings, models, onConfirm }: { samples: Sample[]; style?: PersonalStyle | null; settings: AiSettings; models: AiModel[]; onConfirm: (style: PersonalStyle | null) => void }) {
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [candidate, setCandidate] = useState<PersonalStyle | null>(null);
  const [error, setError] = useState('');
  const epoch = useRef(0);
  const request = useRef<AbortController | null>(null);
  const fingerprint = sampleFingerprint(samples);
  const model = models.find(item => item.id === settings.selection);
  useEffect(() => { epoch.current++; request.current?.abort(); setCandidate(null); setPreview(false); setBusy(false); }, [fingerprint, settings]);
  useEffect(() => () => { epoch.current++; request.current?.abort(); }, []);
  function start() {
    setError('');
    if (!samples.length) { setError('先确认一条属于你的原话样本。'); return; }
    if (!model?.configured || !settings.token) { setError('先在“我的”连接已配置密钥的模型，并在聊天教练选择它。'); return; }
    setPreview(true);
  }
  async function analyze() {
    if (!model) return;
    setPreview(false); setBusy(true); setCandidate(null); setError('');
    const current = ++epoch.current;
    request.current = new AbortController();
    try {
      const result = await apiRequest(settings, '/api/profile/analyze', { selection: model.id, consent: consent(model, 'profile'), samples: samples.map(sample => ({ ...sample, text: redact(sample.text) })) }, request.current.signal) as { style?: unknown; provider?: string; model?: string };
      if (current !== epoch.current) return;
      if (!isPersonalStyle(result.style) || result.provider !== model.provider || result.model !== model.model || !result.style.sourceIds.every(id => samples.some(sample => sample.id === id))) throw new Error('风格分析来源或结构不正确，未保存。');
      setCandidate(result.style);
    } catch (e) { if (current === epoch.current) setError(e instanceof Error ? e.message : '分析失败，请重试。'); }
    finally { if (current === epoch.current) setBusy(false); }
  }
  return <Card>
    <View style={s.row}><Fingerprint size={20} color={c.green} /><Text style={s.title}>让 AI 学习你的表达风格</Text></View>
    <Text style={s.muted}>只分析你确认的本人原话，不推断家庭、人格或真实立场。分析结果是候选，确认后才成为长期表达画像。</Text>
    {style && <View style={{ gap: 8 }}><Notice icon={Check}>{style.summary}</Notice>{style.cues.map(cue => <Text key={cue} style={s.small}>· {cue}</Text>)}<Button label="删除已确认风格摘要" secondary icon={Trash2} onPress={() => onConfirm(null)} /></View>}
    {!!error && <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 13 }}>{error}</Text>}
    <Button label={busy ? '正在分析本人原话…' : '检查样本并分析风格'} icon={Sparkles} disabled={busy} onPress={start} />
    {candidate && <View style={{ gap: 12, borderWidth: 1, borderColor: '#655184', borderRadius: 12, padding: 16 }}><Text style={[s.body, { fontWeight: '600' }]}>待你确认的表达画像</Text><Text style={s.body}>{candidate.summary}</Text>{candidate.cues.map(cue => <Text key={cue} style={s.muted}>· {cue}</Text>)}<Text style={s.small}>来源：{candidate.sourceIds.join('、')}。删除来源样本会使摘要失效。</Text><View style={s.wrap}><Button label="确认这符合我的表达" icon={Check} onPress={() => { onConfirm(candidate); setCandidate(null); }} /><Button label="不保存这次分析" secondary onPress={() => setCandidate(null)} /></View></View>}
    {preview && model && <AiConsent model={model} purpose="profile" onCancel={() => setPreview(false)} onAccept={() => void analyze()}><Text style={s.small}>只发送以下本人样本，不发送背景或当前对象聊天。</Text>{samples.map(sample => <Text key={sample.id} style={s.body}>{redact(sample.text)}</Text>)}</AiConsent>}
  </Card>;
}
