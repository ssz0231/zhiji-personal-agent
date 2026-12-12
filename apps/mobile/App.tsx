import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { BookOpen, ChevronRight, Fingerprint, Flower2, Globe, Leaf, MessageCircle, Pause, Play, UserRound, X, type LucideIcon } from 'lucide-react-native';
import { ChatCoach } from './src/ChatCoach';
import { ProfileScreen } from './src/ProfileScreen';
import { PracticeScreen } from './src/PracticeScreen';
import { PrivacyScreen } from './src/PrivacyScreen';
import { SourcesScreen } from './src/SourcesScreen';
import { emptyData, type Goal, type LocalData } from './src/coach';
import { loadData, saveData } from './src/storage';
import { c, s } from './src/ui';
import { loadAiSettings, persistAiSettings } from './src/ai';
import { defaultAiSettings, sampleFingerprint, type AiModel, type AiSettings } from './src/ai-core';

type Tab = 'coach' | 'profile' | 'practice' | 'sources' | 'privacy';
const NAV: { id: Tab; label: string; en: string; icon: LucideIcon }[] = [
  { id: 'coach', label: '聊天教练', en: 'Communication coach', icon: MessageCircle },
  { id: 'profile', label: '我的分身', en: 'My personal voice', icon: Fingerprint },
  { id: 'practice', label: '成长练习', en: 'Practice & grow', icon: BookOpen },
  { id: 'sources', label: '全网数据源', en: 'Whole-web sources', icon: Globe },
  { id: 'privacy', label: '我的', en: 'Privacy & preferences', icon: UserRound },
];

function Logo({ small = false }: { small?: boolean }) {
  return <View style={[s.row, { gap: 12 }]}><LinearGradient colors={['#B39AE9', '#705CB8', '#548B9C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: small ? 34 : 42, height: small ? 34 : 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#BBA2E780' }}><Flower2 size={small ? 22 : 27} color="#F3EDFF" strokeWidth={1.4} /></LinearGradient><View style={{ gap: 3 }}><Text style={{ fontSize: small ? 20 : 24, color: c.ink, fontWeight: '600', letterSpacing: 3 }}>知己</Text>{!small && <Text style={{ fontSize: 8, color: '#8D83AA', letterSpacing: 1.7 }}>YOUR PERSONAL AGENT</Text>}</View></View>;
}

function Shell() {
  const { width } = useWindowDimensions();
  const compact = width < 1080;
  const mobile = width < 760;
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('coach');
  const [data, setData] = useState<LocalData>(emptyData);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [toast, setToast] = useState('');
  const [practiceGoal, setPracticeGoal] = useState<Goal>('decline');
  const [practiceKey, setPracticeKey] = useState(0);
  const [session, setSession] = useState(0);
  const [motion, setMotion] = useState(true);
  const [aiSettings, setAiSettings] = useState<AiSettings>(defaultAiSettings);
  const [models, setModels] = useState<AiModel[]>([]);
  const [foreground, setForeground] = useState(true);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([loadData(), loadAiSettings()]).then(([value, connection]) => { if (live) { setData(value); setAiSettings(connection); } }).catch(e => { if (live) setStorageError(e instanceof Error ? e.message : '无法读取本机存储，当前仍可体验。'); }).finally(() => { if (live) setReady(true); });
    return () => { live = false; if (toastTimer.current) clearTimeout(toastTimer.current); };
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const change = () => setForeground(!document.hidden);
      document.addEventListener('visibilitychange', change);
      change();
      return () => document.removeEventListener('visibilitychange', change);
    }
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [tab]);
  function notify(text: string) { setToast(text); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(''), 6000); }
  function update(next: LocalData) {
    if (sampleFingerprint(next.profile.samples) !== sampleFingerprint(data.profile.samples)) next = { ...next, profile: { ...next.profile, style: null } };
    setData(next);
    void saveData(next).then(() => setStorageError('')).catch(() => { setStorageError('本机保存失败，当前更改只在页面内有效。请检查存储权限。'); setToast('本机保存未成功，请不要关闭页面。'); });
  }
  function practice(goal: Goal) { setPracticeGoal(goal); setPracticeKey(value => value + 1); setTab('practice'); }
  function changeAiSettings(next: AiSettings) {
    if (next.url !== aiSettings.url || next.token !== aiSettings.token) setModels([]);
    setAiSettings(next);
    void persistAiSettings(next).catch(() => notify('AI 连接只在当前页面有效，本机保存失败。'));
  }
  function clearAi() { changeAiSettings(defaultAiSettings()); setModels([]); setSession(value => value + 1); notify('AI 连接已清除；后续不会发送模型请求。'); }
  function clearAll() { update(emptyData()); clearAi(); setPracticeKey(value => value + 1); setTab('privacy'); notify('本机资料、AI 连接和当前聊天已清空。'); }
  const name = data.profile.name || '你';

  return <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
    <StatusBar style="light" />
    {!mobile && <View style={{ width: 222, borderRightWidth: 1, borderColor: '#262336', backgroundColor: '#0E101A', paddingTop: 36 + insets.top, paddingHorizontal: 22, paddingBottom: 22, gap: 36 }}>
      <Logo />
      <View style={{ gap: 7 }}><Text style={{ fontSize: 9, color: '#756D89', letterSpacing: 2, marginBottom: 9, paddingLeft: 12 }}>YOUR DAILY COMPANION</Text>{NAV.map(({ id, label, icon: Icon }) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={`导航：${label}`} accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)} style={({ pressed }) => [{ minHeight: 49, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: tab === id ? '#4D3F66' : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: tab === id ? '#292139' : pressed ? '#1E1A2A' : 'transparent' }]}><Icon size={18} color={tab === id ? '#C9B5F5' : '#8D879F'} strokeWidth={1.7} /><Text style={{ fontSize: 14, fontWeight: tab === id ? '600' : '400', color: tab === id ? '#E2D5FF' : '#A19AAE' }}>{label}</Text>{tab === id && <View style={{ marginLeft: 'auto', width: 5, height: 5, backgroundColor: c.green, borderRadius: 3, boxShadow: '0 0 9px rgba(187,153,255,0.65)' }} />}</Pressable>)}</View>
      <View style={{ flex: 1 }} />
      <LinearGradient colors={['#242033', '#151B24']} style={{ borderRadius: 16, padding: 17, borderWidth: 1, borderColor: '#3A3149', gap: 10 }}><Leaf size={19} color="#B7A6D7" strokeWidth={1.5} /><Text style={{ color: '#D0C2E1', fontSize: 14, lineHeight: 24, fontWeight: '500' }}>{'不替你成为别人，\n陪你成为自己。'}</Text><Text style={{ fontSize: 11, color: '#9690A7', lineHeight: 19 }}>表达，是可以慢慢学会的。</Text></LinearGradient>
      <View style={{ gap: 13 }}><View style={s.divider} /><Pressable accessibilityRole="button" accessibilityLabel="打开我的资料" onPress={() => setTab('privacy')} style={s.row}><View style={{ width: 35, height: 35, borderRadius: 18, backgroundColor: '#30243E', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#524365' }}><Text style={{ color: c.green, fontWeight: '500' }}>{name.slice(0, 1)}</Text></View><View style={{ flex: 1, gap: 3 }}><Text style={{ color: c.ink, fontSize: 12 }}>{name === '你' ? '从认识自己开始' : name}</Text><Text style={s.small}>个人内测 · 无云账号</Text></View><ChevronRight size={15} color={c.muted} /></Pressable></View>
    </View>}
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={{ height: mobile ? 69 + insets.top : 80 + insets.top, paddingTop: insets.top, paddingHorizontal: mobile ? 20 : 34, borderBottomWidth: 1, borderColor: '#262336', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#10111C' }}>
        {mobile ? <Logo small /> : <View style={s.row}><Text style={s.small}>我的知己</Text><ChevronRight size={12} color="#7B718F" /><Text style={{ color: c.ink, fontSize: 13 }}>{NAV.find(item => item.id === tab)?.label}</Text></View>}
        <View style={s.row}><Pressable accessibilityRole="button" accessibilityLabel={motion ? '暂停光效' : '开启光效'} onPress={() => setMotion(!motion)} style={[s.row, { paddingHorizontal: 9, paddingVertical: 9, borderRadius: 10, backgroundColor: '#1C1929' }]}>{motion ? <Pause size={12} color="#A79AC2" /> : <Play size={12} color="#A79AC2" />}<Text style={{ color: '#A79AC2', fontSize: 10 }}>{motion ? '暂停光效' : '开启光效'}</Text></Pressable><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#39334A', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 6 }}><View style={{ width: 5, height: 5, backgroundColor: '#77BAAD', borderRadius: 3 }} /><Text style={{ color: '#8FADA8', fontSize: 10 }}>{mobile ? 'AI 内测' : 'AI 内测 · v0.4'}</Text></View></View>
      </View>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: mobile ? 16 : compact ? 25 : 36, paddingTop: mobile ? 22 : 30, paddingBottom: 32, alignItems: 'center' }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 1120, gap: 20 }}>
          {!mobile && <View style={[s.row, { justifyContent: 'space-between', marginBottom: 2 }]}><Text style={{ fontSize: 11, color: '#A297B1' }}>慢一点，先听见自己的声音。</Text><Text style={{ fontSize: 9, color: '#7E738D', letterSpacing: 1.7 }}>{NAV.find(item => item.id === tab)?.en.toUpperCase()}</Text></View>}
          {!!storageError && <View style={{ padding: 13, backgroundColor: '#33232E', borderRadius: 12 }}><Text accessibilityRole="alert" style={{ color: '#EDB4C1', fontSize: 12, lineHeight: 20 }}>{storageError}</Text></View>}
          {!ready ? <Text style={s.muted}>正在读取本机体验…</Text> : <>
            <View style={{ display: tab === 'coach' ? 'flex' : 'none' }}><ChatCoach key={`coach-${session}`} data={data} update={update} compact={compact} active={tab === 'coach' && motion && foreground} visible={tab === 'coach' && foreground} aiSettings={aiSettings} models={models} onAiSettings={changeAiSettings} onConnect={() => setTab('privacy')} onProfile={() => setTab('profile')} onPractice={practice} notify={notify} /></View>
            {tab === 'profile' && <ProfileScreen key={`profile-${session}`} data={data} update={update} compact={compact} aiSettings={aiSettings} models={models} notify={notify} />}
            {tab === 'practice' && <PracticeScreen key={`practice-${practiceKey}-${session}`} data={data} update={update} compact={compact} initialGoal={practiceGoal} notify={notify} aiSettings={aiSettings} models={models} onConnect={() => setTab('privacy')} />}
            {tab === 'sources' && <SourcesScreen key={`sources-${session}`} aiSettings={aiSettings} compact={compact} onConnect={() => setTab('privacy')} onCoach={() => setTab('coach')} notify={notify} />}
            {tab === 'privacy' && <PrivacyScreen key={`privacy-${session}`} data={data} update={update} onClear={clearAll} compact={compact} aiSettings={aiSettings} models={models} onAiSettings={changeAiSettings} onModels={setModels} onClearAi={clearAi} notify={notify} />}
          </>}
          <View style={{ paddingTop: 10, paddingBottom: 5, alignItems: 'center', gap: 6 }}><Text style={{ color: '#8B809E', fontSize: 11 }}>少一点套路，多一点你。</Text><Text style={{ color: '#6D657C', fontSize: 9 }}>真实 AI 需连接电脑后端并授权 · 个人内测 · 不自动发送消息</Text></View>
        </View>
      </ScrollView>
      {mobile && <View style={{ flexDirection: 'row', paddingBottom: Math.max(insets.bottom, 10), paddingTop: 10, borderTopWidth: 1, borderColor: '#312B41', backgroundColor: '#11111D' }}>{NAV.map(({ id, label, icon: Icon }) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={`导航：${label}`} accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)} style={{ flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', gap: 5 }}><Icon size={21} color={tab === id ? c.green : '#847993'} strokeWidth={tab === id ? 2 : 1.5} /><Text style={{ fontSize: 10, color: tab === id ? c.green : '#847993', fontWeight: tab === id ? '600' : '400' }}>{label}</Text></Pressable>)}</View>}
      {toast !== '' && <View style={{ position: 'absolute', bottom: mobile ? 88 : 24, left: mobile ? 14 : 30, right: mobile ? 14 : 30, alignItems: 'center' }} pointerEvents="box-none"><View accessibilityRole="alert" style={{ backgroundColor: '#352745', borderWidth: 1, borderColor: '#72588E', borderRadius: 12, paddingHorizontal: 17, paddingVertical: 13, maxWidth: 640, flexDirection: 'row', gap: 14, alignItems: 'center' }}><Text style={{ flexShrink: 1, color: '#F3E7FF', fontSize: 12, lineHeight: 20 }}>{toast}</Text><Pressable accessibilityRole="button" accessibilityLabel="关闭提示" onPress={() => setToast('')} style={{ padding: 4 }}><X size={15} color="#C6AEDF" /></Pressable></View></View>}
    </View>
  </View>;
}

export default function App() { return <SafeAreaProvider><Shell /></SafeAreaProvider>; }
