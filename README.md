# 知己 · 个人 AI 沟通教练

**个人 AI 沟通教练：Android 应用配合受保护的本地模型后端，在明确同意与披露边界下，提供个性化表达建议。**

> 公网展示页：https://xiyangsuna.github.io/zhiji-personal-agent/（静态介绍页；应用与后端仍为个人自托管）

## 是什么

「知己」是一个帮你把话说得更好的个人教练：它结合你的表达风格与具体场景，给出回复建议、练习反馈和风格分析。设计上把隐私放在前面——AI 连接需要你明确同意，哪些内容会发给模型、发给谁，在界面里说清楚；模型后端跑在你自己控制的环境里，并用访问令牌保护。

## 组成

```
apps/mobile/    Expo + React Native 移动应用（Android 为主，可跑 Web 预览）
services/api/   FastAPI 模型后端（提示词、模型路由、访问令牌保护）
openspec/       规格驱动开发文档
```

移动应用主要模块：

- **ChatCoach**：对话式沟通教练，给出表达建议
- **PracticeScreen**：沟通练习场景
- **StyleAnalysis**：个人表达风格分析
- **ProfileScreen**：个人档案与偏好
- **AiConsent / PrivacyScreen**：AI 使用同意与隐私边界说明
- **AiConnection**：后端连接配置与状态

后端（`services/api`，Python ≥3.12，FastAPI + uvicorn）：负责提示词组装、模型调用与路由，接口用 `APP_ACCESS_TOKEN` 保护，避免本地服务被随意调用。

## 快速开始

### 1. 启动后端

```bash
cd services/api
# 安装依赖（fastapi / uvicorn / httpx / pydantic-settings，见 pyproject.toml）
pip install -e .   # 或按你的环境管理方式安装 pyproject.toml 中的依赖
cp .env.example .env
```

编辑 `.env`，至少设置：

- `APP_ACCESS_TOKEN`：后端访问令牌，自己生成一串随机字符，App 连接时要填同一个
- `API_PORT`：后端监听端口
- 模型服务配置（按需选一个）：`DEEPSEEK_API_KEY` + `DEEPSEEK_MODELS`，或 `DASHSCOPE_API_KEY` + `BAILIAN_BASE_URL` + `BAILIAN_MODELS`

然后运行后端入口 `run.py`（具体参数见 `configure.py` / `config.py`）。

⚠️ `.env` 含密钥，不要提交到仓库；仓库里只有 `.env.example` 模板。

### 2. 启动移动应用

```bash
cd apps/mobile
npm install
npm run android     # 在 Android 设备/模拟器上运行
# 或 npm start      # Expo 开发服务
# 或 npm run web    # Web 预览（8081 端口）
```

首次使用时在 App 里完成 AI 同意确认，并填入后端地址与访问令牌。

打包与真机调试：

```bash
npm run build:apk     # 构建 Android APK
npm run debug:usb     # USB 真机调试
npm run install:usb   # USB 安装到真机
```

## 测试

```bash
# 移动应用
cd apps/mobile && npm test && npm run typecheck

# 后端
cd services/api && pytest
```

## 隐私与同意边界

- AI 功能启用前需要明确同意；隐私说明在 App 内可随时查看
- 模型调用经由你自己部署的后端转发，后端用访问令牌保护；密钥只存在后端 `.env`，不进 App、不进仓库
- 个人档案与风格数据以本地使用为前提设计；接入云端模型时，发送内容以你同意的范围为准
- 完整说明与启用云端模型前的自查清单：[PRIVACY.md](PRIVACY.md)

## 文档

- [PRIVACY.md](PRIVACY.md) — 隐私与同意边界、数据流向、启用前自查清单
- [docs/examples.md](docs/examples.md) — 示例对话（虚构标注）：教练建议长什么样
- [docs/env-guide.md](docs/env-guide.md) — `.env` 每个变量填什么、令牌怎么生成
- [docs/troubleshooting.md](docs/troubleshooting.md) — 连不上后端/模型无回复/真机问题排查
- [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md)

## 路线（P2 候选，按「真的好用」排序）

- [ ] 真实模型 live 联调 + Android 真机完整验证（当前最大缺口）
- [ ] 本地模型一键接入（如 Ollama）：数据完全不出设备，对标隐私优先教练
- [ ] 练习进度与风格变化趋势：进步可视化，而不只是单次反馈
- [ ] 场景库扩充：汇报、面试、谈判、拒绝、道歉等高频场景模板
- [ ] 同意范围细粒度开关：按数据类型（风格摘要/对话原文）分别授权
- [ ] 数据导出与一键删除：档案可带走、可彻底清除

## 现状与限制

- 当前版本 0.2.0，仍在开发中
- **真实模型服务的 live 联调与 Android 真机完整验证尚未完成**，部分流程可能需要在真机上再调
- 后端为个人自托管设计，不是多用户公网服务；不要把带令牌的后端直接暴露到公网
- 仓库公开的是代码与文档；个人档案、密钥与 .env 不进仓库，接入云端模型前请复查提示词与发送范围
