# backend-hardening Specification

## Purpose

补强后端可观测性与本地模型选项：健康状态可见、请求可追踪、Ollama 本地供应商可选接入，且不泄露任何密钥。

## Requirements

### Requirement: 健康接口返回配置状态

系统 SHALL 在健康接口返回版本与各供应商是否已配置、数据源启用与缓存概况，MUST NOT 返回密钥、令牌或其片段。

#### Scenario: 查询健康状态
- **WHEN** 客户端请求健康接口
- **THEN** 响应包含版本与供应商 configured 布尔值，不包含任何密钥内容

### Requirement: 请求 ID 贯穿

系统 SHALL 为每个请求生成请求 ID 并写入响应头，日志 MUST 只记录方法、路径、状态、耗时与请求 ID，不得记录请求或响应正文。

#### Scenario: 排查一次失败请求
- **WHEN** 某请求失败
- **THEN** 可凭响应头中的请求 ID 在无正文日志中定位该请求

### Requirement: Ollama 本地供应商

系统 SHALL 支持 Ollama 本地模型供应商（loopback OpenAI 兼容接口）；未配置模型时 catalog MUST 显示未配置，选中调用 MUST 返回明确的未配置错误，且不影响其他供应商。

#### Scenario: 未配置 Ollama 时选中
- **WHEN** 用户选择未配置的 Ollama 模型
- **THEN** 系统返回供应商未配置错误，不发起外部请求
