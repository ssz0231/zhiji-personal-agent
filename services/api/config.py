import re
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=Path(__file__).with_name('.env'), extra='ignore')
    app_access_token: SecretStr
    api_port: int = Field(default=8765, ge=1024, le=65535)
    deepseek_api_key: SecretStr = SecretStr('')
    deepseek_models: str = 'deepseek-flash,deepseek-v4-pro'
    dashscope_api_key: SecretStr = SecretStr('')
    bailian_base_url: str = 'https://dashscope.aliyuncs.com/compatible-mode/v1'
    bailian_models: str = 'qwen-plus'

    @field_validator('app_access_token')
    @classmethod
    def valid_token(cls, value: SecretStr) -> SecretStr:
        token = value.get_secret_value()
        if len(token) < 32 or not re.fullmatch(r'[A-Za-z0-9_-]+', token):
            raise ValueError('APP_ACCESS_TOKEN must be at least 32 URL-safe characters')
        return value

    @field_validator('bailian_base_url')
    @classmethod
    def valid_bailian_url(cls, value: str) -> str:
        url = urlsplit(value.rstrip('/'))
        allowed = url.hostname == 'dashscope.aliyuncs.com' or bool(re.fullmatch(r'[a-zA-Z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com', url.hostname or ''))
        if not allowed or url.scheme != 'https' or url.port not in (None, 443) or url.username or url.password or url.query or url.fragment or url.path != '/compatible-mode/v1':
            raise ValueError('Use an official Beijing Model Studio HTTPS endpoint')
        return value.rstrip('/')

    @field_validator('deepseek_models', 'bailian_models')
    @classmethod
    def valid_models(cls, value: str) -> str:
        names = [name.strip() for name in value.split(',')]
        if not names or len(names) > 10 or any(not re.fullmatch(r'[A-Za-z0-9._/-]{1,80}', name) for name in names):
            raise ValueError('Use a bounded list of model identifiers')
        return ','.join(dict.fromkeys(names))

    def catalog(self) -> list[dict]:
        result = []
        for provider, models, key, label, region in (
            ('deepseek', self.deepseek_models, self.deepseek_api_key, 'DeepSeek 官方', '官方服务'),
            ('bailian', self.bailian_models, self.dashscope_api_key, '阿里云百炼', '北京'),
        ):
            for model in models.split(','):
                result.append({'id': f'{provider}:{model}', 'provider': provider, 'model': model, 'label': label, 'region': region, 'configured': bool(key.get_secret_value()), 'consentVersion': 'ai-v1'})
        return result
