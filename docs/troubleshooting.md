# 故障排查

按「先查最常见」排序。先确认后端在跑、App 填的地址与令牌和后端一致——
九成连接问题出在这里。

## App 连不上后端

1. 后端进程在跑吗？在 `services/api` 目录确认 `run.py` 已启动且无报错，
   监听端口与 `.env` 的 `API_PORT` 一致。
2. App 里填的后端地址对吗？手机与后端不在同一台机器时，`localhost`
   指的是手机自己——要填后端机器的局域网 IP（如 `http://192.168.1.10:端口`），
   且手机与后端在同一 Wi-Fi。
3. 令牌一致吗？App 填的令牌必须与后端 `.env` 的 `APP_ACCESS_TOKEN`
   完全一致（注意首尾空格）。不一致时后端会拒绝请求（401 类错误）。
4. 防火墙：后端机器的防火墙是否放行了 `API_PORT`？

## 后端启动报错

- **缺依赖**：在 `services/api` 执行 `pip install -e .`（Python ≥ 3.12），
  或按 `pyproject.toml` 用你的环境管理工具安装。
- **缺配置**：确认已 `cp .env.example .env` 并填写 `APP_ACCESS_TOKEN`、
  `API_PORT` 与至少一组模型配置（`DEEPSEEK_API_KEY`+`DEEPSEEK_MODELS`
  或 `DASHSCOPE_API_KEY`+`BAILIAN_BASE_URL`+`BAILIAN_MODELS`）。
  变量含义见 [env-guide.md](env-guide.md)。
- **端口占用**：换一个 `API_PORT`，并同步改 App 里的地址。

## 模型调用失败 / 无回复

1. API Key 是否有效、额度是否充足（去模型服务商控制台确认）。
2. 模型名是否写对：`DEEPSEEK_MODELS` / `BAILIAN_MODELS` 里的名称需与
   服务商文档一致。
3. 后端日志里看上游返回的状态码：401/403 多为 Key 问题，429 为限流，
   超时多为网络问题。
4. ⚠️ 已知限制：真实模型服务的 live 联调尚未完成（0.2.0），个别服务商的
   参数细节可能还需在真机联调时微调——遇到问题欢迎带日志提 issue
   （**日志里先抹掉 Key 与令牌**）。

## Android / Expo 问题

- `npm run android` 找不到设备：确认模拟器已启动或真机已开 USB 调试，
  `adb devices` 能看到设备。
- 依赖装不上：删除 `node_modules` 后重跑 `npm install`；确认 Node 版本
  与 Expo 要求匹配（见 `apps/mobile/package.json` 的 engines，如有）。
- 先用 Web 预览验证界面：`npm run web`（8081 端口），把「界面问题」和
  「真机问题」分开排查。

## 提 issue 时请带上

版本（0.2.0）、后端启动方式、报错原文（抹掉密钥/令牌/个人内容）、
复现步骤。不要把 `.env` 或个人档案贴进 issue。
