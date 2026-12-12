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
    ollama_base_url: str = 'http://localhost:11434/v1'
    ollama_models: str = ''
    sources_enabled: str = 'github,arxiv,hackernews,v2ex,rss,rsshub,bilibili,jobs,ytdlp'
    sources_cache_ttl: int = Field(default=3600, ge=60, le=86400)
    sources_rss_feeds: str = 'https://hnrss.org/frontpage'
    youtube_api_key: SecretStr = SecretStr('')
    rsshub_base_url: str = 'https://rsshub.rssforever.com'
    rsshub_fallback_base_urls: str = 'https://rsshub.app,https://rsshub.ktachibana.party'
    rsshub_routes: str = 'github/trending/daily/any,hackernews,bilibili/popular/all,weibo/search/hot'
    wewe_rss_feeds: str = ''
    ytdlp_channels: str = 'UCsT0YIqwnpJCM-mx7-gSA4Q'
    sources_cache_file: str = '.cache/sources-cache.json'
    douyin_api_base_url: str = 'http://localhost:8080'
    mediacrawler_output_dir: str = ''
    cn_scraper_mcp_command: str = 'cn-scraper-mcp'
    twscrape_accounts_db: str = ''
    openalex_api_key: SecretStr = SecretStr('')
    gitee_access_token: SecretStr = SecretStr('')
    s2_api_key: SecretStr = SecretStr('')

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

    @field_validator('ollama_base_url')
    @classmethod
    def valid_ollama_url(cls, value: str) -> str:
        url = urlsplit(value.rstrip('/'))
        loopback = url.hostname in ('localhost', '127.0.0.1')
        if url.username or url.password or url.query or url.fragment or not url.hostname:
            raise ValueError('Use a plain Ollama base URL without credentials')
        if not (url.scheme == 'https' or (url.scheme == 'http' and loopback)):
            raise ValueError('Ollama over plain HTTP is only allowed on loopback')
        return value.rstrip('/')

    @field_validator('deepseek_models', 'bailian_models', 'ollama_models')
    @classmethod
    def valid_models(cls, value: str) -> str:
        if not value.strip():
            return ''
        names = [name.strip() for name in value.split(',') if name.strip()]
        if len(names) > 10 or any(not re.fullmatch(r'[A-Za-z0-9._:/-]{1,80}', name) for name in names):
            raise ValueError('Use a bounded list of model identifiers')
        return ','.join(dict.fromkeys(names))

    @field_validator('sources_rss_feeds')
    @classmethod
    def valid_rss_feeds(cls, value: str) -> str:
        feeds = [feed.strip() for feed in value.split(',') if feed.strip()]
        if len(feeds) > 10:
            raise ValueError('At most 10 RSS feeds')
        for feed in feeds:
            url = urlsplit(feed)
            if url.scheme != 'https' or not url.hostname or url.username or url.password:
                raise ValueError('RSS feeds must be plain HTTPS URLs')
        return ','.join(feeds)

    @field_validator('rsshub_base_url', 'douyin_api_base_url')
    @classmethod
    def valid_local_service_url(cls, value: str) -> str:
        url = urlsplit(value.rstrip('/'))
        loopback = url.hostname in ('localhost', '127.0.0.1')
        if url.username or url.password or url.query or url.fragment or not url.hostname:
            raise ValueError('Use a plain service base URL without credentials')
        if not (url.scheme == 'https' or (url.scheme == 'http' and loopback)):
            raise ValueError('Plain HTTP service URLs are only allowed on loopback')
        return value.rstrip('/')

    @field_validator('rsshub_fallback_base_urls')
    @classmethod
    def valid_rsshub_fallbacks(cls, value: str) -> str:
        urls = [url.strip().rstrip('/') for url in value.split(',') if url.strip()]
        if len(urls) > 5:
            raise ValueError('At most 5 RSSHub fallback instances')
        for raw in urls:
            url = urlsplit(raw)
            loopback = url.hostname in ('localhost', '127.0.0.1')
            if url.username or url.password or url.query or url.fragment or not url.hostname:
                raise ValueError('Use plain RSSHub fallback URLs without credentials')
            if not (url.scheme == 'https' or (url.scheme == 'http' and loopback)):
                raise ValueError('Plain HTTP RSSHub URLs are only allowed on loopback')
        return ','.join(dict.fromkeys(urls))

    @field_validator('wewe_rss_feeds')
    @classmethod
    def valid_wewe_feeds(cls, value: str) -> str:
        feeds = [feed.strip() for feed in value.split(',') if feed.strip()]
        if len(feeds) > 10:
            raise ValueError('At most 10 WeWe-RSS feeds')
        for feed in feeds:
            url = urlsplit(feed)
            loopback = url.hostname in ('localhost', '127.0.0.1')
            if url.username or url.password or not url.hostname or not (url.scheme == 'https' or (url.scheme == 'http' and loopback)):
                raise ValueError('WeWe-RSS feeds must be HTTPS or loopback HTTP')
        return ','.join(feeds)

    @field_validator('ytdlp_channels')
    @classmethod
    def valid_channels(cls, value: str) -> str:
        channels = [channel.strip() for channel in value.split(',') if channel.strip()]
        if len(channels) > 10 or any(not re.fullmatch(r'[A-Za-z0-9_-]{10,40}', channel) for channel in channels):
            raise ValueError('Use bounded YouTube channel IDs')
        return ','.join(channels)

    def enabled_source_ids(self) -> list[str]:
        return [name.strip() for name in self.sources_enabled.split(',') if name.strip()]

    def rsshub_instances(self) -> list[str]:
        """RSSHub 实例列表：主实例优先，备用实例去重后依次回退。"""
        instances = [self.rsshub_base_url.rstrip('/')]
        for url in self.rsshub_fallback_base_urls.split(','):
            url = url.strip().rstrip('/')
            if url and url not in instances:
                instances.append(url)
        return instances

    def catalog(self) -> list[dict]:
        result = []
        for provider, models, configured, label, region in (
            ('deepseek', self.deepseek_models, bool(self.deepseek_api_key.get_secret_value()), 'DeepSeek 官方', '官方服务'),
            ('bailian', self.bailian_models, bool(self.dashscope_api_key.get_secret_value()), '阿里云百炼', '北京'),
            ('ollama', self.ollama_models, bool(self.ollama_models), 'Ollama 本地模型', '本机'),
        ):
            for model in models.split(','):
                if model:
                    result.append({'id': f'{provider}:{model}', 'provider': provider, 'model': model, 'label': label, 'region': region, 'configured': configured, 'consentVersion': 'ai-v2'})
        if not self.ollama_models:
            result.append({'id': 'ollama:unconfigured', 'provider': 'ollama', 'model': '未配置', 'label': 'Ollama 本地模型', 'region': '本机', 'configured': False, 'consentVersion': 'ai-v2'})
        return result

    def provider_status(self) -> dict:
        return {
            'deepseek': {'configured': bool(self.deepseek_api_key.get_secret_value())},
            'bailian': {'configured': bool(self.dashscope_api_key.get_secret_value())},
            'ollama': {'configured': bool(self.ollama_models)},
        }
