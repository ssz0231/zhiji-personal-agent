import React, { useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Database, Download, Fingerprint, Leaf, LockKeyhole, ShieldCheck, Trash2, X } from 'lucide-react-native';
import { deletePractices, deleteRelationships, deleteSamples, deleteStyle, exportData as buildExport, type LocalData } from './coach';
import { Button, Card, Heading, Notice, Pill, c, s } from './ui';
import { AiConnection } from './AiConnection';
import type { AiModel, AiSettings } from './ai-core';

export function PrivacyScreen({ data, update, onClear, compact, aiSettings, models, onAiSettings, onModels, onClearAi, notify }: { data: LocalData; update: (data: LocalData) => void; onClear: () => void; compact: boolean; aiSettings: AiSettings; models: AiModel[]; onAiSettings: (settings: AiSettings) => void; onModels: (models: AiModel[]) => void; onClearAi: () => void; notify: (text: string) => void }) {
  const [confirm, setConfirm] = useState(false);
  const [partialConfirm, setPartialConfirm] = useState<null | 'samples' | 'practices' | 'style' | 'relationships'>(null);
  async function exportData() {
    const text = buildExport(data, new Date().toISOString());
    try {
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const anchor = document.createElement('a');
        anchor.href = url; anchor.download = 'zhiji-local-data.json'; anchor.click(); URL.revokeObjectURL(url);
        notify('本机资料已导出。请妥善保管文件，来源标签也已包含。');
      } else {
        await Clipboard.setStringAsync(text); notify('资料已复制到系统剪贴板，请注意隐私。');
      }
    } catch { notify('导出未成功，请检查浏览器或系统权限。'); }
  }
  return <View style={{ gap: 22 }}>
    <Heading eyebrow="YOUR DATA, YOUR CHOICE" title="你的分身，由你决定。" subtitle="可以少说一点，可以随时纠正，也可以让它忘记。控制权一直在你手里。" />
    <Notice icon={ShieldCheck}>当前是个人 AI 内测：真实模型通过你配置的电脑后端调用，仅在确认发送后处理资料。没有公开云账号或正式商店服务。</Notice>
    <AiConnection settings={aiSettings} models={models} onSave={onAiSettings} onModels={onModels} onClear={onClearAi} />
    <View style={{ flexDirection: compact ? 'column' : 'row', gap: 20, alignItems: 'flex-start' }}>
      <View style={{ flex: compact ? undefined : 1, width: compact ? '100%' : undefined, gap: 20 }}>
        <Card><View style={s.row}><Database size={20} color={c.green} /><Text style={s.title}>当前本机资料</Text></View><View style={s.wrap}><Pill>{data.profile.samples.length} 条本人样本</Pill><Pill>{data.practices.length} 条练习记录</Pill><Pill>{data.relationships.length} 份关系画像</Pill><Pill>无聊天正文存档</Pill></View><Text style={s.muted}>保存的是你确认的偏好、样本、练习模式、反馈计数与你手动填写的关系画像。当前聊天输入和练习回答不自动保存；关系画像是你自己的沟通备忘，不生成第三方人格档案；本人样本与已确认风格摘要保留来源，AI 连接令牌不包含在本资料导出中。</Text><View style={s.divider} /><View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}><View style={{ flex: 1, minWidth: 200 }}><Text style={s.body}>带走你的资料</Text><Text style={s.small}>保留本人样本来源，不包含其他账户数据。</Text></View><Button label={Platform.OS === 'web' ? '导出本机资料' : '复制本机资料'} icon={Download} secondary onPress={() => void exportData()} /></View></Card>
        <Card><View style={s.row}><LockKeyhole size={20} color={c.green} /><Text style={s.title}>原型的数据处理说明</Text></View>
          {[{ title: '01 / 不会自动读取其他应用', text: '只能由你粘贴片段或选择 TXT。不会读取微信、通讯录或后台持续监听。' }, { title: '02 / 脱敏不是完全匿名', text: '规则会辅助替换明显号码、邮箱和证件号，不能保证识别姓名、住址或所有敏感信息。请自行检查，优先使用合成场景。' }, { title: '03 / 网页记录只在当前标签页会话', text: '网页使用 sessionStorage，刷新可以保留，但不是加密保险箱，关闭标签页后通常清除。原生端使用设备安全存储；不要提供不必要的真实敏感信息，个人内测仍需要真机验证。' }, { title: '04 / 模型发送需要你的确认', text: '真实 AI 由电脑后端转发给当前所选供应商，发送前展示片段、本人样本和背景范围。每次都要确认，无隐式跨供应商回退。后端不保存正文，供应商留存按其条款；撤回不能收回已发送的数据。离线示例与成长练习规则反馈仍明确区分。' }, { title: '05 / 复制与导出由你发起', text: '复制会将你选定的内容放入系统剪贴板，导出会生成本机文件。这不是自动发送，请注意设备共享和剪贴板隐私。' }].map(item => <View key={item.title} style={{ gap: 7 }}><Text style={[s.body, { fontSize: 13, fontWeight: '600' }]}>{item.title}</Text><Text style={s.muted}>{item.text}</Text></View>)}
        </Card>
        <Card style={{ borderColor: '#63424F' }}><View style={s.row}><Trash2 size={19} color={c.danger} /><Text style={s.title}>让知己忘记这些资料</Text></View><Text style={s.muted}>可以按类别删除，也可以全部清除。删除样本会连带清除引用了样本的风格摘要；删除后新建议立即不再使用已删除内容。这不删除你下载的导出文件，也不是云账号注销。</Text><View style={[s.row, { flexWrap: 'wrap' }]}><Button label="删除全部样本" secondary icon={Trash2} onPress={() => setPartialConfirm('samples')} /><Button label="删除练习记录" secondary icon={Trash2} onPress={() => setPartialConfirm('practices')} /><Button label="删除风格摘要" secondary icon={Trash2} onPress={() => setPartialConfirm('style')} /><Button label="删除全部关系画像" secondary icon={Trash2} onPress={() => setPartialConfirm('relationships')} /></View><Button label="清除全部本机资料" icon={Trash2} danger onPress={() => setConfirm(true)} /></Card>
      </View>
      <View style={{ width: compact ? '100%' : 285, gap: 18 }}>
        <Card style={{ backgroundColor: '#201C33', borderColor: '#403458', padding: 24 }}><Leaf size={28} color={c.green} strokeWidth={1.4} /><Text style={{ fontSize: 23, lineHeight: 34, color: c.ink, fontWeight: '500' }}>{'不必用隐私，\n换取一段漂亮话。'}</Text><Text style={s.muted}>不提供家庭背景、不导入聊天，也可以练习真实、清楚、有边界的表达。</Text></Card>
        <Card style={{ padding: 22 }}><Text style={[s.body, { fontWeight: '600' }]}>下一步会做什么</Text><Text style={s.muted}>先通过 USB 在 Android 真机验证当前真实 AI 体验，再评审正式账号、服务器与上架；iOS 后置。</Text><View style={s.divider} /><Pill warm>穿搭与个人 IP · 后续版本</Pill><Text style={s.small}>当前没有订阅、支付、真实客服或对外发布入口，不会用不可用按钮假装已上线。</Text></Card>
      </View>
    </View>
    <Modal visible={partialConfirm !== null} transparent animationType="fade" onRequestClose={() => setPartialConfirm(null)}><View style={{ flex: 1, backgroundColor: '#172A2373', justifyContent: 'center', alignItems: 'center', padding: 24 }}><Card style={{ width: '100%', maxWidth: 420 }}><View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.title}>确认删除{partialConfirm === 'samples' ? '全部样本' : partialConfirm === 'practices' ? '练习记录' : partialConfirm === 'relationships' ? '全部关系画像' : '风格摘要'}？</Text><Pressable accessibilityRole="button" accessibilityLabel="取消分项删除" onPress={() => setPartialConfirm(null)} style={{ padding: 7 }}><X size={19} color={c.muted} /></Pressable></View><Text style={s.body}>{partialConfirm === 'samples' ? '样本删除后，引用样本的风格摘要会一并清除，不能撤销。' : partialConfirm === 'practices' ? '练习统计会归零，不能撤销。' : partialConfirm === 'relationships' ? '全部关系画像会被清除，教练与练习不再参考联系人要点；样本与练习保留。' : '已确认的风格摘要会被清除，样本保留。'}</Text><View style={s.row}><Button label="保留" secondary onPress={() => setPartialConfirm(null)} /><Button label="确认删除" danger icon={Trash2} onPress={() => { if (partialConfirm === 'samples') update(deleteSamples(data)); else if (partialConfirm === 'practices') update(deletePractices(data)); else if (partialConfirm === 'relationships') update(deleteRelationships(data)); else update(deleteStyle(data)); setPartialConfirm(null); notify('已删除，后续建议不再使用这部分内容。'); }} /></View></Card></View></Modal>
    <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)}><View style={{ flex: 1, backgroundColor: '#172A2373', justifyContent: 'center', alignItems: 'center', padding: 24 }}><Card style={{ width: '100%', maxWidth: 420 }}><View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.title}>确认让知己忘记？</Text><Pressable accessibilityRole="button" accessibilityLabel="取消清除" onPress={() => setConfirm(false)} style={{ padding: 7 }}><X size={19} color={c.muted} /></Pressable></View><Text style={s.body}>本机的画像、样本和练习记录会被清空，不能撤销。不会删除你自己的原始文件。</Text><View style={s.row}><Button label="保留资料" secondary onPress={() => setConfirm(false)} /><Button label="确认清除" danger icon={Trash2} onPress={() => { setConfirm(false); onClear(); }} /></View></Card></View></Modal>
  </View>;
}
