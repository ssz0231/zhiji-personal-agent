import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { emptyData, sanitizeLocalData, type LocalData } from './coach';

const KEY = 'zhiji-prototype-v1';
let pending = Promise.resolve();

export async function loadData(): Promise<LocalData> {
  const raw = Platform.OS === 'web'
    ? globalThis.sessionStorage.getItem(KEY)
    : await SecureStore.getItemAsync(KEY);
  if (!raw) return emptyData();
  try { return sanitizeLocalData(JSON.parse(raw)); }
  catch { throw new Error('本机记录无法读取，请在“我的”中清除后重新开始。'); }
}

export function saveData(data: LocalData): Promise<void> {
  const raw = JSON.stringify(data);
  pending = pending.catch(() => undefined).then(async () => {
    if (Platform.OS === 'web') globalThis.sessionStorage.setItem(KEY, raw);
    else await SecureStore.setItemAsync(KEY, raw);
  });
  return pending;
}
