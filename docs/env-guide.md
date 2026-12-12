# .env 配置说明（模板解读）

后端配置在 `services/api/.env`（由同目录 `.env.example` 复制而来）。
**`.env` 含密钥，永远不要提交到仓库**；仓库里只有 `.env.example` 模板。

| 变量 | 必填 | 说明 |
|---|---|---|
| `APP_ACCESS_TOKEN` | ✅ | 后端访问令牌。自己生成一串足够长的随机字符（如 `openssl rand -hex 32`），App 连接时填同一个。它是后端唯一的门禁，泄露等于后端被任意调用——泄露后立即更换。 |
| `API_PORT` | ✅ | 后端监听端口。App 填的地址端口必须与它一致；被占用就换一个并同步改 App。 |
| `DEEPSEEK_API_KEY` + `DEEPSEEK_MODELS` | 二选一 | 使用 DeepSeek 时填：Key 在服务商控制台创建；MODELS 为可用模型名（以服务商文档为准）。 |
| `DASHSCOPE_API_KEY` + `BAILIAN_BASE_URL` + `BAILIAN_MODELS` | 二选一 | 使用阿里云百炼（DashScope）时填：Key、服务地址、模型名三者配套。 |

说明：

- 两组模型配置选一组即可；都填时以 `services/api` 的 `config.py` /
  `configure.py` 路由逻辑为准。
- 具体变量名以仓库内 `services/api/.env.example` 与 `config.py` 为准；
  本页与代码不一致时以代码为准，并欢迎提 issue 修正本页。
- 换 Key/令牌后需重启后端；App 侧同步更新令牌。
- 自查：`git status` 里不应出现 `.env`；出现说明它被跟踪了，先
  `git rm --cached` 并轮换其中所有密钥。
