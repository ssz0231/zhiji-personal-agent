import React, { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle, type StyleProp } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { ArrowUpRight, type LucideIcon } from 'lucide-react-native';

export const c = {
  bg: '#0B0D16', paper: '#141824', ink: '#EFF1FC', muted: '#A3AEC6', green: '#B6A5FF', greenDark: '#33245E',
  sage: '#2D2547', light: '#211E35', line: '#2A2D40', warm: '#322938', amber: '#E8C79E', danger: '#C35D74', cyan: '#7AD9D1',
};

export const s = StyleSheet.create({
  card: { backgroundColor: c.paper, borderRadius: 20, padding: 24, borderWidth: 1, borderColor: c.line, gap: 16 },
  title: { fontSize: 20, lineHeight: 28, color: c.ink, fontWeight: '600' },
  body: { fontSize: 14, lineHeight: 23, color: c.ink },
  muted: { fontSize: 13, lineHeight: 22, color: c.muted },
  small: { fontSize: 11, lineHeight: 18, color: c.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: c.ink, backgroundColor: '#0F121E', lineHeight: 23 },
  button: { minHeight: 44, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#8C6DE6', borderWidth: 1, borderColor: '#B698FF' },
  buttonText: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
  chip: { borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 10, minHeight: 42, justifyContent: 'center', backgroundColor: '#111521' },
  chipActive: { backgroundColor: '#2B2246', borderColor: '#8F73CC' },
  pill: { backgroundColor: c.light, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7, alignSelf: 'flex-start' },
  notice: { padding: 14, borderRadius: 12, backgroundColor: c.light, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  divider: { height: 1, backgroundColor: c.line },
});

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [hovered, setHovered] = useState(false);
  return <Animated.View entering={FadeInDown.duration(360).reduceMotion(ReduceMotion.System)} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)} style={[s.card, style, hovered && { borderColor: '#625383', boxShadow: '0 12px 42px rgba(86, 55, 141, 0.12)' }]}>{children}</Animated.View>;
}

export function Button({ label, onPress, icon: Icon, secondary, disabled, danger, testID }: {
  label: string; onPress: () => void; icon?: LucideIcon; secondary?: boolean; disabled?: boolean; danger?: boolean; testID?: string;
}) {
  const [hovered, setHovered] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} testID={testID} disabled={disabled} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} onPress={onPress} style={({ pressed }) => [s.button, secondary && { backgroundColor: c.light, borderColor: c.line }, danger && { backgroundColor: '#572536', borderColor: '#834158' }, hovered && !disabled && { borderColor: c.green, boxShadow: '0 0 22px rgba(164, 125, 255, 0.2)' }, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }, disabled && { opacity: 0.4 }]}>
    {Icon && <Icon size={16} color={secondary ? c.green : '#FFFFFF'} strokeWidth={1.7} />}
    <Text style={[s.buttonText, secondary && { color: c.green }]}>{label}</Text>
  </Pressable>;
}

export function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const [hovered, setHovered] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} onPress={onPress} style={({ pressed }) => [s.chip, active && s.chipActive, hovered && { borderColor: '#685788' }, pressed && { transform: [{ scale: 0.97 }] }]}>
    <Text style={{ color: active ? '#D4C6FF' : c.muted, fontSize: 13, fontWeight: active ? '600' : '400' }}>{label}</Text>
  </Pressable>;
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const [focused, setFocused] = useState(false);
  return <View style={{ gap: 8 }}>
    <Text style={[s.body, { fontWeight: '500', fontSize: 13 }]}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor="#727E96" {...props} onFocus={event => { setFocused(true); props.onFocus?.(event); }} onBlur={event => { setFocused(false); props.onBlur?.(event); }} style={[s.input, props.multiline && { minHeight: 105, textAlignVertical: 'top' }, focused && { borderColor: '#A18BD4', boxShadow: '0 0 0 3px rgba(151, 116, 219, 0.08)' }, props.style]} />
    {!!hint && <Text style={s.small}>{hint}</Text>}
  </View>;
}

export function Pill({ children, warm = false }: { children: ReactNode; warm?: boolean }) {
  return <View style={[s.pill, warm && { backgroundColor: c.warm }]}><Text style={{ fontSize: 11, lineHeight: 17, color: warm ? c.amber : c.green }}>{children}</Text></View>;
}

export function Notice({ children, icon: Icon, warm = false }: { children: ReactNode; icon?: LucideIcon; warm?: boolean }) {
  return <View style={[s.notice, warm && { backgroundColor: '#2D2431' }]}>
    {Icon && <Icon size={16} color={warm ? c.amber : c.green} style={{ marginTop: 3 }} />}
    <Text style={[s.muted, { flex: 1, color: warm ? c.amber : '#C0B1E5' }]}>{children}</Text>
  </View>;
}

export function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.row, { paddingVertical: 7, opacity: pressed ? 0.7 : 1 }]}>
    <Text style={{ fontSize: 12, color: c.green, fontWeight: '500' }}>{label}</Text><ArrowUpRight size={14} color={c.green} />
  </Pressable>;
}

export function Heading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return <View style={{ gap: 10, marginBottom: 8 }}>
    <Text style={{ fontSize: 10, letterSpacing: 2.4, color: c.green, fontWeight: '600' }}>{eyebrow}</Text>
    <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 42, color: c.ink, fontWeight: '600' }}>{title}</Text>
    <Text style={s.muted}>{subtitle}</Text>
  </View>;
}
