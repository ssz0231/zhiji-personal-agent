import getpass
import secrets
from pathlib import Path

from dotenv import dotenv_values

if __name__ == '__main__':
    path = Path(__file__).with_name('.env')
    existing = dotenv_values(path) if path.exists() else {}
    key = getpass.getpass('DeepSeek API 密钥（输入不回显，留空保留现有值）：').strip()
    if any(c in key for c in '\n\r\"\''):
        raise SystemExit('密钥格式不正确。')
    token = existing.get('APP_ACCESS_TOKEN') or secrets.token_urlsafe(36)
    values = {
        'APP_ACCESS_TOKEN': token,
        'API_PORT': existing.get('API_PORT') or '8765',
        'DEEPSEEK_API_KEY': key or existing.get('DEEPSEEK_API_KEY', ''),
        'DEEPSEEK_MODELS': existing.get('DEEPSEEK_MODELS') or 'deepseek-flash,deepseek-v4-pro',
        'DASHSCOPE_API_KEY': existing.get('DASHSCOPE_API_KEY', ''),
        'BAILIAN_BASE_URL': existing.get('BAILIAN_BASE_URL') or 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        'BAILIAN_MODELS': existing.get('BAILIAN_MODELS') or 'qwen-plus',
    }
    path.write_text('\n'.join(f'{name}={value}' for name, value in values.items()) + '\n', encoding='utf-8')
    print('已写入本机 services/api/.env，不显示密钥。请在本机编辑器复制 APP_ACCESS_TOKEN 到手机的“我的 → AI 连接”中，不要发送到聊天。')
