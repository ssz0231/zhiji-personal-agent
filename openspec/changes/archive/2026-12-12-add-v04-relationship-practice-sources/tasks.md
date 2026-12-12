# Tasks

用户已批准 v0.4.0 优化并追加“登录必须可选”要求。任务只凭代码与测试证据勾选；不推送 GitHub；不触碰本机扫码登录会话（9222/18080）。

## 1. 关系画像落地

- [x] 1.1 移动端关系画像数据层：类型、清洗、增删改、导出与分项删除纯函数；验收为 coach 测试覆盖清洗边界、导出含画像、分项删除互不影响。
- [x] 1.2 后端画像注入：`CoachingRequest.relationship` 可选字段，背景授权开启才注入、关闭时后端强制过滤；验收为后端测试证明开启时请求含画像要点、关闭时画像文本不进模型请求。
- [x] 1.3 移动端 UI：设置页画像编辑、教练页联系人选择与同意预览展示画像范围、离线教练标注画像参考；验收为 typecheck 与逻辑测试通过。

## 2. 练习 AI 反馈

- [x] 2.1 后端 `POST /api/practice-feedback`：结构化契约、同意管线（对话关 403 零调用、未配置 503）、输出校验与脱敏；验收为 mock provider 测试覆盖结构化解析与回退错误。
- [x] 2.2 移动端练习页接 AI 反馈：同意弹窗复用、AI 成功标注模型、失败/未配置回退本地规则并明示；验收为 typecheck 与逻辑测试通过。

## 3. 数据源补强与登录可选

- [x] 3.1 可选 API key：`S2_API_KEY` 请求头、`OPENALEX_API_KEY`/`GITEE_ACCESS_TOKEN` 参数，配置后带 key、未配置不变；验收为 mock HTTP 测试断言请求头/参数与无 key 泄露。
- [x] 3.2 RSSHub 多实例回退：主实例失败试备用、记录命中实例、全部失败才降级；验收为 mock 测试覆盖主 503 备用成功与全部失败。
- [x] 3.3 上次成功抓取时间与条数：后端记录并透出、失败保留旧值、数据源页显示；验收为后端测试与 typecheck 通过。
- [x] 3.4 知乎免登录 A 层源：`zhihu/hot`+`zhihu/daily` 入注册表走多实例回退，敏感过滤测试覆盖；实测抓一次验证条数并记录到 docs。
- [x] 3.5 微博搜索免登录回退：未登录时热搜关键词过滤、标注 `method=hotlist_keyword_fallback`、不报硬错误；验收为 mock MCP 测试覆盖。
- [x] 3.6 登录可选文案与小红书手动导入入口：数据源页与 docs 写清免登录范围，小红书条目内手动导入可见；验收为 typecheck 通过且文案落地。

## 4. 收尾

- [x] 4.1 版本 0.4.0 同步（package.json/app.json/后端 version/CHANGELOG/README），README 补 v0.4 功能与关系画像使用场景，docs/data-sources.md 更新覆盖矩阵与登录可选说明。
- [x] 4.2 全量验收：后端 pytest、移动端 npm test 与 typecheck、openspec validate --strict；归档变更；本地 git 提交（不推送）。
