import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Check, ShieldCheck, X } from 'lucide-react-native';
import type { AiModel, ConsentScopes, Purpose } from './ai-core';
import { Button, Card, Notice, c, s } from './ui';

export function AiConsent({ model, purpose, children, onCancel, onAccept, scopes, onScopesChange }: { model: AiModel; purpose: Purpose; children: React.ReactNode; onCancel: () => void; onAccept: () => void; scopes?: ConsentScopes; onScopesChange?: (scopes: ConsentScopes) => void }) {
  const [agreed, setAgreed] = useState(false);
  return <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
    <View style={{ flex: 1, backgroundColor: '#070811D9', padding: 18, alignItems: 'center', justifyContent: 'center' }}>
      <Card style={{ width: '100%', maxWidth: 640, maxHeight: '90%', padding: 22 }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.title}>发送前，先确认资料范围</Text><Pressable accessibilityRole="button" accessibilityLabel="取消 AI 发送" onPress={onCancel} style={{ padding: 7 }}><X size={19} color={c.muted} /></Pressable></View>
        <Notice icon={ShieldCheck}>接收方：{model.label} · {model.region} · {model.model}{'\n'}用途：{purpose === 'coaching' ? '结合个人情境生成沟通建议' : '分析本人原话的表达风格'}。通过你配置的电脑后端转发，不自动切换供应商。</Notice>
        {scopes && onScopesChange && <View style={{ gap: 8, padding: 13, borderWidth: 1, borderColor: c.line, borderRadius: 12 }}>
          <Text style={[s.body, { fontSize: 13, fontWeight: '600' }]}>按数据类型授权（关掉的绝不发送）</Text>
          {([{ key: 'conversation', label: '对话原文', hint: '关闭则无法用 AI 教练，可改用离线示例' }, { key: 'style', label: '风格摘要与本人样本', hint: '关闭后不发送样本与风格摘要' }, { key: 'background', label: '个人背景', hint: '关闭后背景不进入任何处理阶段' }] as const).map(item => (
            <Pressable key={item.key} accessibilityRole="checkbox" accessibilityLabel={`授权${item.label}`} accessibilityState={{ checked: scopes[item.key] }} onPress={() => onScopesChange({ ...scopes, [item.key]: !scopes[item.key] })} style={[s.row, { alignItems: 'flex-start' }]}>
              <View style={{ width: 20, height: 20, borderWidth: 1, borderColor: c.green, borderRadius: 6, backgroundColor: scopes[item.key] ? '#795CB6' : 'transparent', justifyContent: 'center', alignItems: 'center', marginTop: 2 }}>{scopes[item.key] && <Check size={13} color="white" />}</View>
              <View style={{ flex: 1 }}><Text style={[s.body, { fontSize: 12 }]}>{item.label}</Text><Text style={s.small}>{item.hint}</Text></View>
            </Pressable>
          ))}
        </View>}
        <ScrollView style={{ maxHeight: 300, flexShrink: 1 }} contentContainerStyle={{ gap: 13 }}>{children}</ScrollView>
        <Text style={s.small}>电脑后端不保存正文；资料会发送到上方模型供应商，供应商留存及使用受其条款约束。脱敏不能保证完全匿名。请只提供有权使用的必要片段，避免第三方敏感资料。</Text>
        <Pressable accessibilityRole="checkbox" accessibilityLabel="同意发送到当前模型供应商" accessibilityState={{ checked: agreed }} onPress={() => setAgreed(!agreed)} style={[s.row, { alignItems: 'flex-start' }]}><View style={{ width: 21, height: 21, borderWidth: 1, borderColor: c.green, borderRadius: 6, backgroundColor: agreed ? '#795CB6' : 'transparent', justifyContent: 'center', alignItems: 'center', marginTop: 2 }}>{agreed && <Check size={14} color="white" />}</View><Text style={[s.body, { fontSize: 12, flex: 1 }]}>我确认有权使用这些资料，并明确同意将上方所选资料发送至该供应商处理。背景披露设置仅控制回复内容，不代表不发送到供应商。</Text></Pressable>
        <View style={[s.row, { justifyContent: 'flex-end', flexWrap: 'wrap' }]}><Button label="先不发送" secondary onPress={onCancel} /><Button label="同意并请求真实 AI" icon={ShieldCheck} disabled={!agreed} onPress={onAccept} /></View>
      </Card>
    </View>
  </Modal>;
}
