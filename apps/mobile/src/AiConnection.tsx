import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Cable, Check, Link2, ShieldCheck, Unplug } from 'lucide-react-native';
import { listModels } from './ai';
import { defaultAiSettings, validateBackendUrl, type AiModel, type AiSettings } from './ai-core';
import { Button, Card, Field, Notice, Pill, c, s } from './ui';

export function AiConnection({ settings, models, onSave, onModels, onClear }: { settings: AiSettings; models: AiModel[]; onSave: (next: AiSettings) => void; onModels: (models: AiModel[]) => void; onClear: () => void }) {
  const [url, setUrl] = useState(settings.url);
  const [token, setToken] = useState(settings.token);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const epoch = useRef(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { epoch.current++; request.current?.abort(); }, []);
  function invalidate() { epoch.current++; request.current?.abort(); request.current = null; setBusy(false); setConnected(false); }
  async function connect() {
    setError(''); setBusy(true); setConnected(false);
    const current = ++epoch.current;
    request.current?.abort();
    request.current = new AbortController();
    try {
      const next = { ...settings, url: validateBackendUrl(url), token: token.trim() };
      if (!/^[A-Za-z0-9_-]{32,}$/.test(next.token)) throw new Error('访问令牌至少 32 个字符，从电脑后端 APP_ACCESS_TOKEN 获取。不要填写 DeepSeek 密钥。');
      const available = await listModels(next, request.current.signal);
      if (epoch.current !== current) return;
      if (!available.some(m => m.id === next.selection)) next.selection = available[0]?.id ?? defaultAiSettings().selection;
      onSave(next); onModels(available); setConnected(true);
    } catch (e) { if (epoch.current === current) setError(e instanceof Error ? e.message : '连接失败。'); }
    finally { if (epoch.current === current) { setBusy(false); request.current = null; } }
  }
  return <Card>
    <View style={[s.row, { justifyContent: 'space-between' }]}><View style={s.row}><Link2 size={20} color={c.green} /><Text style={s.title}>AI 连接 · 个人真机内测</Text></View><Pill>{models.length ? '已获取模型列表' : '待连接电脑'}</Pill></View>
    <Notice icon={ShieldCheck}>模型 API 密钥只保存在电脑后端。手机填写的是你自己的后端访问令牌，不能用来直接调用模型服务。</Notice>
    <Field label="电脑后端地址" value={url} onChangeText={value => { invalidate(); setUrl(value); }} placeholder="http://localhost:8765" autoCapitalize="none" autoCorrect={false} hint="USB 调试使用 localhost；远程后端必须使用 HTTPS。" />
    <Field label="私人后端访问令牌" value={token} onChangeText={value => { invalidate(); setToken(value); }} placeholder="电脑 .env 中的 APP_ACCESS_TOKEN" secureTextEntry autoCapitalize="none" autoCorrect={false} />
    {!!error && <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 13, lineHeight: 22 }}>{error}</Text>}
    <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={busy ? '正在连接…' : connected ? '连接成功，重新检查' : '连接并检查模型'} icon={connected ? Check : Link2} disabled={busy} onPress={() => void connect()} /><Button label="清除 AI 连接与授权" icon={Unplug} secondary onPress={() => { invalidate(); onClear(); setToken(''); }} /></View>
    <Notice icon={Cable}>手机开启 USB 调试、连接电脑并授权后，通过 ADB 转发电脑后端 8765 端口。仅电脑本机服务，不需要公网服务器。</Notice>
    {models.map(model => <View key={model.id} style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><Text style={s.body}>{model.label} / {model.model}</Text><Pill warm={!model.configured}>{model.region} · {model.configured ? '后端已配置密钥' : '尚未配置密钥'}</Pill></View>)}
    <Text style={s.small}>“已配置”只表示电脑存在密钥，不代表模型权限、余额或调用已验证。清除连接会撤回本机授权，已经发送到供应商的数据无法撤回；留存以供应商条款为准。</Text>
  </Card>;
}
