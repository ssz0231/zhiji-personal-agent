import React, { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, Switch, Text, View } from 'react-native';
import { Check, Database, Globe, Leaf, Link2, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react-native';
import { statusLabel, type AdapterEntry, type AiSettings, type Insights, type PlatformEntry, type SourceItem } from './ai-core';
import { clearAdapterData, clearPlatformData, disableAdapter, enableAdapter, fetchAdapter, fetchPublicUrl, getInsights, listAdapters, listPlatforms, refreshPlatforms, togglePlatform } from './ai';
import { Button, Card, Chip, Field, Heading, Link, Notice, Pill, c, s } from './ui';

const CATEGORY_ORDER = ['中文社交/社区', '中文视频', '全球社交/社区', '全球视频', '岗位/职场', '代码/工具/模型', '论文/知识', '课程', '资讯RSS'];

function ItemRow({ item }: { item: SourceItem }) {
  return <Pressable accessibilityRole="link" accessibilityLabel={`打开来源：${item.title}`} onPress={() => void Linking.openURL(item.url)} style={{ padding: 12, borderWidth: 1, borderColor: c.line, borderRadius: 12, gap: 5 }}>
    <Text style={[s.body, { fontSize: 13, fontWeight: '500' }]}>{item.title}</Text>
    {!!item.summary && <Text style={s.small}>{item.summary}</Text>}
    <Text style={s.small}>来源：{item.sourceId} · 抓取于 {item.fetchedAt.slice(0, 16).replace('T', ' ')}{item.publishedAt ? ` · 发布 ${item.publishedAt.slice(0, 10)}` : ''}</Text>
  </Pressable>;
}

export function SourcesScreen({ aiSettings, compact, onConnect, onCoach, notify }: { aiSettings: AiSettings; compact: boolean; onConnect: () => void; onCoach: () => void; notify: (text: string) => void }) {
  const [platforms, setPlatforms] = useState<PlatformEntry[]>([]);
  const [adapters, setAdapters] = useState<AdapterEntry[]>([]);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [channel, setChannel] = useState('热点话题');
  const [url, setUrl] = useState('');
  const [fetched, setFetched] = useState<{ title: string; summary: string; engine: string } | null>(null);
  const [xhsUrl, setXhsUrl] = useState('');
  const [adapterDraft, setAdapterDraft] = useState<AdapterEntry | null>(null);
  const [ack, setAck] = useState(false);
  const [baseUrl, setBaseUrl] = useState('');
  const [outputDir, setOutputDir] = useState('');
  const [accountsDb, setAccountsDb] = useState('');

  async function reload() {
    if (!aiSettings.token) { setError('先在“我的 → AI 连接”连接电脑后端，数据源由后端抓取公开平台数据。'); return; }
    try {
      const [nextPlatforms, nextAdapters, nextInsights] = await Promise.all([listPlatforms(aiSettings), listAdapters(aiSettings), getInsights(aiSettings)]);
      setPlatforms(nextPlatforms); setAdapters(nextAdapters); setInsights(nextInsights); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : '数据源加载失败，请确认后端已启动。'); }
  }
  useEffect(() => { void reload(); }, [aiSettings]);

  async function run(key: string, action: () => Promise<unknown>, done: string) {
    setBusy(key); setError('');
    try { await action(); await reload(); notify(done); }
    catch (e) { setError(e instanceof Error ? e.message : '操作失败，请重试。'); }
    finally { setBusy(''); }
  }

  const adapterById = new Map(adapters.map(adapter => [adapter.id, adapter]));

  return <View style={{ gap: 22 }}>
    <Heading eyebrow="WHOLE-WEB DATA SOURCES" title="全网素材，喂给你的表达。" subtitle="覆盖矩阵里的每个平台都有抓取路线：A 层直连公开接口，B 层是你本机部署的开源工具适配器，C 层手动导入。抓取只拉公开数据，绝不发送你的个人资料。" />
    <Notice icon={ShieldCheck}>不登录也能用：微博热搜、豆瓣、知乎热榜/日报免登录抓取；登录只解锁知乎/小红书/微博的关键词搜索深度，完全可选。刷新数据源 = 后端向公开平台拉取公开元数据与摘要（带来源链接），不发送你的档案、样本或聊天。热点已过滤政治/敏感话题。每个平台可停用、可删除已抓数据。</Notice>
    {!aiSettings.token && <Card><Text style={s.body}>尚未连接电脑后端。</Text><Text style={s.muted}>数据源抓取在后端完成：先连接后端，再回来刷新全网素材。</Text><Button label="去连接后端" icon={Link2} onPress={onConnect} /></Card>}
    {!!error && <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 13 }}>{error}</Text>}

    {insights && <Card>
      <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><View style={s.row}><Leaf size={19} color={c.green} /><Text style={s.title}>今日素材与洞察</Text></View><Pill>共 {insights.totalItems} 条 · {insights.date}</Pill></View>
      {insights.dailyInspiration ? <View style={{ gap: 7 }}><Text style={[s.body, { fontSize: 13, fontWeight: '600' }]}>每日沟通灵感</Text><ItemRow item={insights.dailyInspiration} /></View> : <Text style={s.muted}>{insights.note}</Text>}
      {!!insights.jobSignals.length && <View style={{ gap: 7 }}><Text style={[s.body, { fontSize: 13, fontWeight: '600' }]}>岗位技能信号（面试准备参考）</Text><View style={s.wrap}>{insights.jobSignals.slice(0, 10).map(signal => <Pill key={signal.skill}>{signal.skill} ×{signal.count}</Pill>)}</View></View>}
      <View style={s.wrap}>{Object.keys(insights.channels).map(name => <Chip key={name} label={name} active={channel === name} onPress={() => setChannel(name)} />)}</View>
      <View style={{ gap: 9 }}>{(insights.channels[channel] ?? []).slice(0, 6).map(item => <ItemRow key={`${item.sourceId}-${item.url}`} item={item} />)}{!(insights.channels[channel]?.length) && <Text style={s.muted}>该频道暂无素材，刷新数据源后再看。</Text>}</View>
      <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={busy === 'all' ? '抓取中…' : '刷新全部 A 层平台'} icon={RefreshCw} disabled={busy !== ''} onPress={() => void run('all', () => refreshPlatforms(aiSettings), 'A 层平台已刷新，状态见下方矩阵。')} /><Button label="删除全部已抓数据" secondary icon={Trash2} disabled={busy !== ''} onPress={() => void run('clear-all', () => clearPlatformData(aiSettings), '已抓数据已删除。')} /></View>
    </Card>}

    <Card>
      <View style={s.row}><Link2 size={19} color={c.green} /><Text style={s.title}>手动兜底：粘贴 URL 抓公开正文</Text></View>
      <Text style={s.muted}>C 层平台或任意公开网页：粘贴链接，后端用 trafilatura 抽取公开正文（失败降级内置解析），结果可作为场景素材参考。只抓公开页，不绕登录墙。</Text>
      <Field label="公开网页 URL" placeholder="https://example.com/article" value={url} onChangeText={setUrl} autoCapitalize="none" />
      <View style={[s.row, { flexWrap: 'wrap' }]}><Button label={busy === 'fetch' ? '抓取中…' : '抓取正文'} icon={Globe} disabled={busy !== '' || !url.trim()} onPress={() => void run('fetch', async () => { const page = await fetchPublicUrl(aiSettings, url.trim()); setFetched(page); }, '公开正文已抓取。')} /><Link label="或去教练粘贴文本/TXT 导入" onPress={onCoach} /></View>
      {fetched && <View style={{ padding: 13, borderWidth: 1, borderColor: c.line, borderRadius: 12, gap: 6 }}><Text style={[s.body, { fontWeight: '600' }]}>{fetched.title}</Text><Text style={s.muted}>{fetched.summary}</Text><Text style={s.small}>抽取引擎：{fetched.engine === 'trafilatura' ? 'trafilatura' : '内置解析（降级）'}</Text></View>}
    </Card>

    {CATEGORY_ORDER.map(category => {
      const group = platforms.filter(platform => platform.category === category);
      if (!group.length) return null;
      return <View key={category} style={{ gap: 12 }}>
        <Text style={[s.body, { fontSize: 16, fontWeight: '600' }]}>{category}（{group.length} 个平台）</Text>
        {group.map(platform => {
          const adapter = platform.tier === 'B' ? adapterById.get(platform.adapter) : undefined;
          return <Card key={platform.id} style={{ padding: 18 }}>
            <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
              <View style={[s.row, { flexWrap: 'wrap' }]}><Text style={[s.body, { fontWeight: '600' }]}>{platform.platform}</Text><Pill>{platform.tier} 层</Pill><Pill warm={platform.status === 'error'}>{statusLabel(platform.status)}</Pill>{platform.itemCount > 0 && <Pill>{platform.itemCount} 条</Pill>}</View>
              {platform.tier === 'A' && <Switch accessibilityLabel={`启用${platform.platform}`} value={platform.enabled} onValueChange={value => void run(`toggle-${platform.id}`, () => togglePlatform(aiSettings, platform.id, value), value ? '已启用。' : '已停用，后续不再抓取。')} trackColor={{ false: '#3F4357', true: '#8E70D8' }} thumbColor="#FFFFFF" />}
            </View>
            <Text style={s.small}>工具：{platform.tool} · 接入：{platform.access}</Text>
            <View style={s.wrap}>{platform.useTags.map(tag => <Pill key={tag}>{tag}</Pill>)}</View>
            {!!(platform.lastSuccessAt || platform.lastFetchedAt) && <Text style={s.small}>上次成功抓取：{(platform.lastSuccessAt || platform.lastFetchedAt).slice(0, 16).replace('T', ' ')} · {platform.lastSuccessItemCount ?? platform.itemCount} 条{platform.rsshubInstance ? ` · RSSHub 实例 ${platform.rsshubInstance.replace('https://', '')}` : ''}</Text>}
            {!!platform.error && <Text style={{ color: c.amber, fontSize: 12 }}>{platform.error}</Text>}
            {platform.tier === 'A' && <View style={[s.row, { flexWrap: 'wrap' }]}><Button label="刷新此平台" secondary icon={RefreshCw} disabled={busy !== '' || !platform.enabled} onPress={() => void run(`refresh-${platform.id}`, () => refreshPlatforms(aiSettings, platform.id), '已刷新。')} /><Button label="删除已抓数据" secondary icon={Trash2} disabled={busy !== ''} onPress={() => void run(`clear-${platform.id}`, () => clearPlatformData(aiSettings, platform.id), '已删除该平台已抓数据。')} /></View>}
            {platform.tier === 'C' && <Text style={s.muted}>手动导入兜底：{platform.manualReason}可用上方 URL 抓取或教练页粘贴文本/TXT。</Text>}
            {platform.tier === 'B' && adapter && <View style={{ gap: 9 }}>
              <Text style={s.small}>适配器：{adapter.tool}（★{adapter.stars || '—'}，{adapter.maintenance}，许可：{adapter.license}）</Text>
              <Text style={{ color: c.amber, fontSize: 12, lineHeight: 19 }}>风险：{adapter.risk}</Text>
              {(platform.id === 'xiaohongshu' || platform.id === 'xhs-video') && <View style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: c.line, borderRadius: 12 }}>
                <Text style={[s.body, { fontSize: 13, fontWeight: '600' }]}>登录可选：不登录也能补充小红书内容</Text>
                <Text style={s.small}>小红书没有公共免登录搜索路线。不登录时，粘贴公开笔记链接即可抓取正文作为素材；登录只解锁关键词搜索。</Text>
                <Field label="小红书公开笔记 URL" placeholder="https://www.xiaohongshu.com/explore/…" value={xhsUrl} onChangeText={setXhsUrl} autoCapitalize="none" />
                <Button label={busy === 'xhs-fetch' ? '抓取中…' : '手动导入这条笔记'} secondary icon={Globe} disabled={busy !== '' || !xhsUrl.trim()} onPress={() => void run('xhs-fetch', async () => { const page = await fetchPublicUrl(aiSettings, xhsUrl.trim()); setFetched(page); }, '小红书公开笔记已抓取，结果见上方手动兜底区。')} />
              </View>}
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {!adapter.enabled && <Button label="启用适配器（需确认风险）" icon={ShieldCheck} onPress={() => { setAdapterDraft(adapter); setAck(false); setBaseUrl(''); setOutputDir(''); setAccountsDb(''); }} />}
                {adapter.enabled && <><Button label={busy === `adapter-${adapter.id}` ? '抓取中…' : '抓取公开内容'} icon={RefreshCw} disabled={busy !== ''} onPress={() => void run(`adapter-${adapter.id}`, () => fetchAdapter(aiSettings, adapter.id), '适配器抓取完成，素材已并入洞察。')} /><Button label="停用" secondary onPress={() => void run(`disable-${adapter.id}`, () => disableAdapter(aiSettings, adapter.id), '适配器已停用。')} /><Button label="删除已抓数据" secondary icon={Trash2} onPress={() => void run(`aclear-${adapter.id}`, () => clearAdapterData(aiSettings, adapter.id), '适配器已抓数据已删除。')} /></>}
              </View>
            </View>}
          </Card>;
        })}
      </View>;
    })}

    <Modal visible={adapterDraft !== null} transparent animationType="fade" onRequestClose={() => setAdapterDraft(null)}>
      <View style={{ flex: 1, backgroundColor: '#070811D9', padding: 18, alignItems: 'center', justifyContent: 'center' }}>
        <Card style={{ width: '100%', maxWidth: 620, padding: 22 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.title}>启用 {adapterDraft?.name}</Text><Pressable accessibilityRole="button" accessibilityLabel="取消启用适配器" onPress={() => setAdapterDraft(null)} style={{ padding: 7 }}><X size={19} color={c.muted} /></Pressable></View>
          <Notice icon={ShieldCheck}>{adapterDraft?.risk}</Notice>
          <Text style={[s.body, { fontSize: 13, fontWeight: '600' }]}>你需要先在本机完成：</Text>
          {adapterDraft?.userSteps.map((step, index) => <Text key={step} style={s.small}>{index + 1}. {step}</Text>)}
          {adapterDraft?.id === 'douyin' && <Field label="适配器地址" placeholder="http://localhost:8080" value={baseUrl} onChangeText={setBaseUrl} autoCapitalize="none" />}
          {(adapterDraft?.id === 'mediacrawler' || adapterDraft?.id === 'boss') && <Field label="抓取输出目录" placeholder="/path/to/output" value={outputDir} onChangeText={setOutputDir} autoCapitalize="none" />}
          {adapterDraft?.id === 'twscrape' && <Field label="twscrape accounts.db 路径" placeholder="/path/to/accounts.db" value={accountsDb} onChangeText={setAccountsDb} autoCapitalize="none" />}
          <Pressable accessibilityRole="checkbox" accessibilityLabel="确认适配器风险" accessibilityState={{ checked: ack }} onPress={() => setAck(!ack)} style={[s.row, { alignItems: 'flex-start' }]}>
            <View style={{ width: 21, height: 21, borderWidth: 1, borderColor: c.green, borderRadius: 6, backgroundColor: ack ? '#795CB6' : 'transparent', justifyContent: 'center', alignItems: 'center', marginTop: 2 }}>{ack && <Check size={14} color="white" />}</View>
            <Text style={[s.body, { fontSize: 12, flex: 1 }]}>我已阅读风险说明：只抓公开内容、遵守平台条款与限速，账号风险由我承担。未确认前知己不会发出任何请求。</Text>
          </Pressable>
          <View style={[s.row, { justifyContent: 'flex-end', flexWrap: 'wrap' }]}>
            <Button label="先不启用" secondary onPress={() => setAdapterDraft(null)} />
            <Button label="确认风险并启用" icon={Database} disabled={!ack} onPress={() => { if (!adapterDraft) return; const draft = adapterDraft; setAdapterDraft(null); void run(`enable-${draft.id}`, () => enableAdapter(aiSettings, { id: draft.id, acknowledged: true, baseUrl, outputDir, accountsDb }), '适配器已启用，可抓取公开内容。'); }} />
          </View>
        </Card>
      </View>
    </Modal>
  </View>;
}
