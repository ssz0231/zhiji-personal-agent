# Design

## 洞察质量修复

### 跨频道去重

现状：`insights()` 把每条素材按其全部 `useTags` 塞进每个匹配频道，再各截前 10，导致同一 URL 多频道重复。

新算法（`sources.py` 内纯函数，可测）：

1. 保留现有“按来源轮转混排”得到 `diversified` 顺序（保证 B 层条目不被挤出）。
2. 为每条素材计算对每个候选频道（其 `useTags` ∩ 已知频道）的亲和度分数：
   - kind 亲和：`job`→岗位与面试信号 +6；`material`→沟通课程与文章 +4、工具动态 +2；`inspiration`→表达素材 +4、热点话题 +3。
   - 标签亲和：条目 tags 含技能词（沟通/面试/谈判等）时沟通课程与文章 +2；tags 含 interview/communication 时岗位与面试信号 +2。
   - 来源亲和：工具类来源（github/huggingface/openrouter/mcp-registry/gitlab/gitee）→工具动态 +3；热榜类来源（zhihu/weibo/v2ex/bilibili）→热点话题 +2。
   - 场景亲和：条目有高分场景匹配（见下）时场景素材 +3。
3. 按 diversified 顺序贪心分配：每条素材进其亲和度最高且未满（上限 10）的频道；最高频道已满则试次高；全部候选频道已满则该条不进频道（仍计入 totalItems）。同分时按频道固定优先级打破平局，保证确定性。
4. 结果：同一 URL 至多出现在一个频道；频道条数不足 10 时由后续次优条目自然补位。

### 场景素材相关性评分

新评分函数 `scene_match_score(item, scene) -> int`：

- 场景标签命中标题：每个 +3；命中摘要：每个 +1；标签同时出现在条目 tags 中再 +1。
- 英文标签按词边界匹配（避免 "connect" 命中 "connection" 类误报需权衡：用正则 `\b` 边界）；中文标签子串匹配。
- 阈值：`SCENE_MATCH_THRESHOLD = 3`。即至少一个标题命中，或三个摘要命中，或组合达到 3。仅摘要单命中（如物理题的“空间”）得 1 分被过滤。
- `insights()` 的 `sceneMaterials` 改为按评分降序取前 3，仅保留 ≥ 阈值者，每条附 `matchScore`；无达标条目时该场景不出现在 sceneMaterials（宁缺毋滥，前端已有空态文案）。
- `clean_pipeline` 的 `sceneIds` 同步改为评分达标才写入（保持入库打标与洞察口径一致）；旧缓存条目在 `insights()` 时按评分重算，不依赖旧 sceneIds。

验证：用真实缓存（349 条）跑修复前后对比脚本：跨频道重复投放数、每场景命中条目与分数，留证于汇报。

## 每日简报

后端 `GET /api/daily-brief`，查询参数（均可选）：

- `weakSkill`：移动端按本地练习记录算出的薄弱技能 goal id（如 `interview`）；缺省或非法时后端按岗位信号推导。
- `recentScenes`：逗号分隔的近期已练场景 id，推荐时避开。

组合逻辑（`SourceStore.daily_brief(weak_skill, recent_scenes)`，纯组合可测）：

1. `inspiration`：与 insights 的 dailyInspiration 同源（按日期确定性选取）；无素材时为 null 并给 `emptyReason`。
2. `weaknessMaterial`：在 weakSkill 对应场景的达标素材（评分≥阈值）中取最高分一条；weakSkill 缺省时取岗位信号 top1 技能映射到的场景素材；仍无则 null + 说明。
3. `jobSignals`：岗位信号 top3（复用 insights 的统计）。
4. `recommendedScene`：weakSkill 的默认场景（避开 recentScenes 中最近一个，必要时换同技能次选场景）；无 weakSkill 时按岗位信号 top1 映射；给出 `reason` 文案说明依据（弱项/岗位信号），不宣称能力评分。
5. 响应含 `date`、`generatedAt`、`note`（空数据回退说明）。

技能→场景映射：场景定义已有 `goal` 字段，按 goal 分组取首个为默认；岗位信号技能词映射表（interview/面试→interview 技能，communication/沟通→按场景标签命中选，negotiation/谈判→negotiate 等）在后端常量中定义，映射不到时回退 inspiration 所在场景或首个场景。

移动端：教练页顶部“今日简报”卡片；挂载时用本地 `practiceProgress` 算 weakest.skill 与最近场景请求简报；可手动刷新；素材行可点开出处（Linking 打开 URL）；后端未连接/请求失败时卡片显示本地回退（本地推荐场景 + 说明），不空白。

## 周复盘

`coach.ts` 纯函数 `weeklyReview(practices, now)`：

- 周定义：本地时区周一 00:00 至周日 24:00；本周 = now 所在周，上周 = 前一周。
- 输出：`weekStart`、`weekEnd`、`thisWeekCount`、`thisWeekIndependent`、`thisWeekRate`、`lastWeekRate`、`rateDelta`（百分点，任一周无记录时为 null 并标注样本不足）、`fastestImproving`（两周均有记录且独立率增幅最大者；无则 null）、`weakest`（本周独立率最低且有记录者；本周无记录时回退全时段 weakest 并标注）、`streakDays`（连续有练习的天数：从今天往前数，今天没练则从昨天起算，断裂即停）、`byDay`（本周 7 天每日计数）。
- `weeklyReviewMarkdown(review, now)`：生成 Markdown 报告（标题、区间、核心数字、技能表、下周建议一句），供复制/分享。
- UI：练习页右侧栏新增周复盘卡片 + “复制复盘报告”按钮（expo-clipboard 已有依赖）；空数据时显示引导文案（“本周还没有练习记录，先练一次”）。
- 测试：跨周边界（周一/周日归属）、空数据、连续天数断裂、上周无数据时 delta 为 null。

## 示范朗读

- 依赖：`expo-speech`，用 `npx expo install expo-speech` 取 SDK 58 兼容版本（预期 ~58.0.x），写入 package.json 与 lock。
- `speech.ts` 封装：`speakExample(text)`、`stopSpeaking()`、`speechAvailable()`；内部 try/catch，web 平台 expo-speech 走 speechSynthesis；不可用时返回 false，UI 隐藏按钮并在示范区下方明示“当前平台不支持朗读”。
- UI：练习页示范区（practice.example）与 AI 反馈“改进版说法”旁加朗读/停止按钮；本地反馈 tip 不朗读（避免读规则文案）。用户作答区加“朗读我的作答”小按钮，仅用户主动点击时朗读其输入（本地合成，不上传）。
- 朗读语言 zh-CN，语速 0.95；切换场景/模式时自动停止。

## CI

`.github/workflows/tests.yml`：

- 触发：push 与 pull_request 到 main。
- backend job：ubuntu-latest，Python 3.12，pip install 依赖（与 pyproject 对齐：fastapi/uvicorn/httpx/pydantic-settings/trafilatura/yt-dlp/twscrape + pytest/pytest-asyncio），`cd services/api && python -m pytest -q`，env 设 `NO_PROXY=127.0.0.1,localhost`（避免裸 IPv6 条目让 httpx 崩溃，本地实测问题）。
- mobile job：Node 20，`cd apps/mobile && npm ci && npm test && npm run typecheck`。
- 本地验证：逐条执行 workflow 中的命令（同版本工具链）确认全绿；YAML 用 python yaml 解析校验语法（act 不可用时以此替代并在汇报注明）。
- docs 新增 CI 章节：说明 workflow 文件因 GitHub App 无 Workflows 权限需用户在 GitHub 网页端手动创建/补传，给出确切步骤（仓库页 Add file → Create new file → 路径 `.github/workflows/tests.yml` → 粘贴内容 → Commit），内容即仓库内文件原文。

## 版本与文档

0.5.0 同步：apps/mobile/package.json、app.json、package-lock（expo install 会更新）、后端 app.py version、CHANGELOG 新增 0.5.0 条目、README 新增 v0.5 功能与使用场景（每日简报的早晨场景、周复盘的周五场景、朗读的跟读场景、洞察去重的翻频道场景）。
