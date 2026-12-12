import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient as SvgGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ArrowUpRight, Fingerprint, ShieldCheck, Sparkles } from 'lucide-react-native';
import { c, s } from './ui';
import { TONES, type Profile } from './coach';

export function VoiceHero({ compact, active, profile, onProfile }: { compact: boolean; active: boolean; profile: Profile; onProfile: () => void }) {
  const reduced = useReducedMotion();
  const rotation = useSharedValue(0);
  const breath = useSharedValue(0);
  const float = useSharedValue(0);
  useEffect(() => {
    if (reduced || !active) { cancelAnimation(rotation); cancelAnimation(breath); cancelAnimation(float); return; }
    rotation.value = withRepeat(withTiming(360, { duration: 28000, easing: Easing.linear }), -1, false);
    breath.value = withRepeat(withSequence(withTiming(1, { duration: 4200, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 4200, easing: Easing.inOut(Easing.sin) })), -1);
    float.value = withRepeat(withSequence(withTiming(-9, { duration: 4000, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 4000, easing: Easing.inOut(Easing.sin) })), -1);
    return () => { cancelAnimation(rotation); cancelAnimation(breath); cancelAnimation(float); };
  }, [active, reduced, rotation, breath, float]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));
  const pulse = useAnimatedStyle(() => ({ opacity: 0.7 + breath.value * 0.25, transform: [{ scale: 0.95 + breath.value * 0.07 }] }));
  const levitate = useAnimatedStyle(() => ({ transform: [{ translateY: float.value }] }));
  const aura = useAnimatedStyle(() => ({ opacity: 0.45 + breath.value * 0.2, transform: [{ translateX: float.value * 2 }, { scale: 1 + breath.value * 0.08 }] }));
  const orbSize = compact ? 200 : 280;

  return <View style={{ borderRadius: 25, borderWidth: 1, borderColor: '#4B3D69', overflow: 'hidden', backgroundColor: '#171327', minHeight: compact ? 478 : 330 }}>
    <LinearGradient colors={['#211933', '#18152B', '#121C28']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, aura]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1000 330"><Defs><RadialGradient id="aura" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor="#AB66EC" stopOpacity="0.7" /><Stop offset="1" stopColor="#AB66EC" stopOpacity="0" /></RadialGradient><RadialGradient id="cyan" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor="#37BBB8" stopOpacity="0.5" /><Stop offset="1" stopColor="#37BBB8" stopOpacity="0" /></RadialGradient></Defs><Ellipse cx="730" cy="80" rx="320" ry="240" fill="url(#aura)" /><Ellipse cx="900" cy="330" rx="370" ry="230" fill="url(#cyan)" /><G stroke="#B4A1EA" strokeOpacity="0.045">{Array.from({ length: 20 }, (_, i) => <Path key={`v${i}`} d={`M ${i * 55} 0 V 330`} />)}{Array.from({ length: 8 }, (_, i) => <Path key={`h${i}`} d={`M 0 ${i * 50} H 1000`} />)}</G></Svg>
    </Animated.View>
    <View style={{ padding: compact ? 25 : 36, flexDirection: compact ? 'column' : 'row', alignItems: compact ? 'flex-start' : 'center', gap: compact ? 12 : 16 }}>
      <View style={{ flex: compact ? undefined : 1, gap: compact ? 16 : 21, zIndex: 1 }}>
        <View style={s.row}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.cyan, boxShadow: '0 0 14px rgba(122,217,209,0.7)' }} /><Text style={{ color: '#C2B2E5', fontSize: 10, letterSpacing: 2.1 }}>YOUR PERSONAL VOICE</Text></View>
        <View style={{ gap: 1 }}><Text accessibilityRole="header" style={{ fontSize: compact ? 33 : 42, lineHeight: compact ? 46 : 57, color: '#F1ECFF', fontWeight: '600', letterSpacing: -1 }}>让每一句话，</Text><Text style={{ fontSize: compact ? 33 : 42, lineHeight: compact ? 46 : 57, color: '#BDA8FA', fontWeight: '600', letterSpacing: -1 }}>更像真实的你。</Text></View>
        <Text style={{ color: '#AEA6C3', fontSize: 13, lineHeight: 24, maxWidth: 380 }}>不是更会讨好，而是更懂自己。{!compact && '\n'}你的表达、你的边界、你的成长，都有自己的节奏。</Text>
        <View style={s.wrap}><View style={heroBadge}><Fingerprint size={13} color="#D0BCFF" /><Text style={{ color: '#D0BCFF', fontSize: 11 }}>保留表达风格</Text></View><View style={heroBadge}><ShieldCheck size={13} color="#A1E3D8" /><Text style={{ color: '#A1E3D8', fontSize: 11 }}>尊重个人边界</Text></View></View>
      </View>
      <View style={{ width: compact ? '100%' : 348, height: compact ? 205 : 258, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View pointerEvents="none" testID="voice-orb" style={[{ width: orbSize, height: orbSize, position: 'absolute' }, levitate]}>
          <Animated.View style={[StyleSheet.absoluteFill, pulse]}><Svg width="100%" height="100%" viewBox="0 0 300 300"><Defs><RadialGradient id="halo"><Stop offset="0" stopColor="#977AE5" stopOpacity="0.65" /><Stop offset="0.52" stopColor="#876DE0" stopOpacity="0.3" /><Stop offset="1" stopColor="#7951BD" stopOpacity="0" /></RadialGradient></Defs><Circle cx="150" cy="150" r="150" fill="url(#halo)" /></Svg></Animated.View>
          <Animated.View testID="orb-orbit" style={[StyleSheet.absoluteFill, spin]}><Svg width="100%" height="100%" viewBox="0 0 300 300"><Defs><SvgGradient id="orbit" x1="0%" y1="0%" x2="100%" y2="100%"><Stop offset="0" stopColor="#D4BBFF" /><Stop offset="0.5" stopColor="#B393E8" stopOpacity="0.1" /><Stop offset="1" stopColor="#69E1D1" /></SvgGradient></Defs><G transform="translate(150 150)"><Ellipse rx="117" ry="68" fill="none" stroke="url(#orbit)" strokeWidth="1.1" transform="rotate(-31)" /><Ellipse rx="120" ry="74" fill="none" stroke="url(#orbit)" strokeWidth="0.7" transform="rotate(51)" /><Circle cx="0" cy="-111" r="3" fill="#DBCAFF" /><Circle cx="99" cy="53" r="2.5" fill="#88E5D5" /></G></Svg></Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, pulse]}><Svg width="100%" height="100%" viewBox="0 0 300 300"><Defs><RadialGradient id="core" cx="35%" cy="28%" r="75%"><Stop offset="0" stopColor="#DCD2FF" /><Stop offset="0.23" stopColor="#AA8FEF" /><Stop offset="0.6" stopColor="#6650A7" /><Stop offset="0.9" stopColor="#28283F" /><Stop offset="1" stopColor="#74C6C3" /></RadialGradient><SvgGradient id="wave"><Stop offset="0" stopColor="#C9AFFF" /><Stop offset="1" stopColor="#8AE4D6" /></SvgGradient></Defs><Circle cx="150" cy="150" r="80" fill="url(#core)" stroke="#D4B9FF" strokeOpacity="0.45" /><G fill="none" stroke="url(#wave)" strokeWidth="1.5" strokeOpacity="0.5"><Path d="M76 166 C110 96 183 109 229 156" /><Path d="M77 177 C118 123 171 191 225 131" /><Path d="M86 190 C131 158 173 219 216 179" /></G><Circle cx="124" cy="124" r="22" fill="#FFFFFF" fillOpacity="0.055" /></Svg></Animated.View>
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', right: compact ? 0 : 1, top: compact ? 15 : 20, backgroundColor: '#251E37E6', borderWidth: 1, borderColor: '#625078', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, gap: 4 }, levitate]}><Text style={{ color: '#A79BB8', fontSize: 9, letterSpacing: 1 }}>VOICE PROFILE</Text><View style={s.row}><Sparkles size={12} color="#C0A5F7" /><Text style={{ color: '#E5D6FF', fontSize: 11 }}>{TONES.find(t => t.id === profile.tone)?.label}</Text></View></Animated.View>
        <Pressable accessibilityRole="button" accessibilityLabel="打开分身画像" onPress={onProfile} style={({ pressed }) => [{ position: 'absolute', left: compact ? 0 : 3, bottom: compact ? 0 : 4, backgroundColor: '#15292FE6', borderWidth: 1, borderColor: '#315D62', borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, gap: 4, transform: [{ scale: pressed ? 0.97 : 1 }] }]}><Text style={{ color: '#8CACB0', fontSize: 9, letterSpacing: 1 }}>YOUR VOICE, YOUR RULES</Text><View style={s.row}><Text style={{ color: '#BBE3DC', fontSize: 11 }}>我的分身画像</Text><ArrowUpRight size={13} color="#99D5CA" /></View></Pressable>
      </View>
    </View>
    <View style={{ height: 1, backgroundColor: '#4E426B', marginHorizontal: compact ? 25 : 36 }} />
    <View style={{ paddingHorizontal: compact ? 25 : 36, paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><Text style={{ color: '#9288A8', fontSize: 10 }}>表达辅助 → 自主练习 → 逐步成长</Text><Text style={{ color: '#6EAFAD', fontSize: 9, letterSpacing: 1 }}>PERSONAL AGENT</Text></View>
  </View>;
}

const heroBadge = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, backgroundColor: '#30264180', borderWidth: 1, borderColor: '#53416480', paddingHorizontal: 11, paddingVertical: 7, borderRadius: 8 };
