# Tasks

用户已批准 v0.5.0 优化。任务只凭代码与测试证据勾选；不推送 GitHub（推送等用户批准）；workflow 文件只入仓库并写补传步骤，不用连接器推。

## 1. 洞察质量修复

- [x] 1.1 跨频道去重：亲和度评分 + 贪心分配（同 URL 至多一个频道、满员试次高、次优补位）；验收为后端测试证明同一 URL 不跨频道重复且频道可补位，并用真实缓存跑修复前后对比（重复投放数 12→0）。
- [x] 1.2 场景相关性评分：标题/摘要加权、英文词边界、阈值 3 过滤、matchScore 标注与降序；clean_pipeline 同步口径；验收为测试覆盖弱命中过滤（如物理题“空间”单命中不入选）与标题命中入选，真实缓存对比留证。

## 2. 每日简报

- [x] 2.1 后端 `GET /api/daily-brief`：灵感+弱项素材+岗位信号 top3+推荐场景（含理由），weakSkill/recentScenes 参数、无练习数据按岗位信号、空缓存回退；验收为后端测试覆盖四种组合场景。
- [x] 2.2 移动端教练页今日简报卡片：挂载请求、可刷新、素材点开出处、推荐场景跳练习、后端不可达本地回退；验收为 typecheck 与简报结构校验测试通过。

## 3. 周复盘

- [x] 3.1 `weeklyReview` 与 Markdown 导出纯函数：本周次数/独立率变化/进步最快/薄弱/连续天数/每日计数；验收为单元测试覆盖跨周边界、空数据、连续断裂、上周无数据 delta=null。
- [x] 3.2 练习页周复盘卡片与“复制复盘报告”；验收为 typecheck 通过且空数据有引导文案。

## 4. 示范朗读

- [x] 4.1 安装 expo-speech（SDK 58 兼容版本）并封装 speech.ts（可用性检测、朗读/停止、zh-CN）；验收为依赖写入 package.json/lock 且 typecheck 通过。
- [x] 4.2 练习页朗读按钮：示范与 AI 改进版可朗读/停止、切换场景自动停止、用户作答仅主动点击朗读、不支持平台隐藏并明示；验收为 typecheck 通过且逻辑可测部分有测试。

## 5. CI 准备

- [x] 5.1 `.github/workflows/tests.yml`（后端 pytest + 移动端 npm test/typecheck，push/PR 触发）；本地逐条执行 workflow 命令验证全绿，YAML 语法校验；验收为本地命令输出留证。
- [x] 5.2 docs 写清 workflow 网页补传步骤（GitHub App 无 Workflows 权限）；验收为 docs 章节落地。

## 6. 收尾

- [x] 6.1 版本 0.5.0 同步（package.json/app.json/lock/后端 version/CHANGELOG/README），README 写清新功能真实使用场景。
- [x] 6.2 全量验收：后端 pytest、移动端 npm test 与 typecheck、openspec validate --all --strict；归档变更；本地 git 提交（不推送）。
