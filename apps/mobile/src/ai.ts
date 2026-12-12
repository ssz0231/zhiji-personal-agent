import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { defaultAiSettings, isAiResult, validateBackendUrl, type AiModel, type AiSettings, type Purpose } from './ai-core';

const KEY = 'zhiji-ai-connection-v1';
let writes = Promise.resolve();

export async function loadAiSettings(): Promise<AiSettings> {
  const raw = Platform.OS === 'web' ? sessionStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  if (!raw) return defaultAiSettings();
  const data = JSON.parse(raw);
  if (typeof data?.url !== 'string' || typeof data?.token !== 'string' || typeof data?.selection !== 'string') throw new Error('AI 连接配置无法读取，请重新设置。');
  return { url: validateBackendUrl(data.url), token: data.token, selection: data.selection };
}

export function persistAiSettings(settings: AiSettings): Promise<void> {
  writes = writes.catch(() => undefined).then(async () => {
    if (!settings.token) {
      if (Platform.OS === 'web') sessionStorage.removeItem(KEY);
      else await SecureStore.deleteItemAsync(KEY);
    } else {
      const raw = JSON.stringify(settings);
      if (Platform.OS === 'web') sessionStorage.setItem(KEY, raw);
      else await SecureStore.setItemAsync(KEY, raw);
    }
  });
  return writes;
}

export async function apiRequest(settings: AiSettings, path: string, body?: unknown, signal?: AbortSignal): Promise<unknown> {
  const url = validateBackendUrl(settings.url);
  if (!settings.token) throw new Error('先在“我的 → AI 连接”填写电脑后端访问令牌，不是模型 API 密钥。');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) controller.abort();
  const timer = setTimeout(cancel, 80000);
  try {
    const response = await fetch(url + path, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data?.message === 'string' ? data.message : '后端未能完成请求。');
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error(signal?.aborted ? '请求已取消。' : '后端请求超时，请重试。');
    if (error instanceof TypeError) throw new Error('无法连接电脑后端。USB 调试请检查 ADB 端口转发和后端是否启动。');
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

export async function listModels(settings: AiSettings, signal?: AbortSignal): Promise<AiModel[]> {
  const data = await apiRequest(settings, '/api/models', undefined, signal) as { models?: AiModel[] };
  if (!Array.isArray(data.models) || !data.models.every(m => m && typeof m.id === 'string' && ['deepseek', 'bailian'].includes(m.provider) && typeof m.model === 'string' && typeof m.label === 'string' && typeof m.region === 'string' && typeof m.configured === 'boolean' && typeof m.consentVersion === 'string')) throw new Error('后端模型列表不合格。');
  return data.models;
}

export function consent(model: AiModel, purpose: Purpose) {
  return { accepted: true, version: model.consentVersion, provider: model.provider, purpose };
}

export async function requestCoaching(settings: AiSettings, body: unknown, signal?: AbortSignal) {
  const data = await apiRequest(settings, '/api/coaching', body, signal);
  if (!isAiResult(data)) throw new Error('后端结果结构不合格，未展示回复。');
  return data;
}
