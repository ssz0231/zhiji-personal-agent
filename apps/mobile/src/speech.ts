import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

/**
 * 示范朗读封装：本机合成，不上传文本。
 * 不支持的平台（无语音引擎/调用抛错）返回 false，UI 据此隐藏按钮并明示。
 */
export function speechAvailable(): boolean {
  try {
    if (Platform.OS === 'web') {
      return typeof globalThis !== 'undefined' && 'speechSynthesis' in globalThis;
    }
    return typeof Speech.speak === 'function';
  } catch {
    return false;
  }
}

export function speakExample(text: string, onDone?: () => void): boolean {
  const clean = (text || '').trim();
  if (!clean || !speechAvailable()) return false;
  try {
    Speech.stop();
    Speech.speak(clean, {
      language: 'zh-CN',
      rate: 0.95,
      onDone: () => onDone?.(),
      onStopped: () => onDone?.(),
      onError: () => onDone?.(),
    });
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  try {
    Speech.stop();
  } catch {
    // 停止失败不影响练习流程
  }
}
