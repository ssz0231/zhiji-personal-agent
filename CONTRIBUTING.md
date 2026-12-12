# 参与贡献

「知己」是个人自托管项目（Android App + FastAPI 后端），欢迎 issue 与 PR，
但请先读隐私边界：[PRIVACY.md](PRIVACY.md)。涉及数据发送范围、同意流程、
令牌保护的改动，必须在 PR 里说明对隐私边界的影响。

## 开发

```bash
# 后端（Python ≥ 3.12）
cd services/api && pip install -e . && cp .env.example .env  # 填好 .env 后运行 run.py
pytest

# 移动应用（Expo + React Native）
cd apps/mobile && npm install
npm test && npm run typecheck
npm run web        # Web 预览（8081），先在这里验证界面
```

规格驱动开发文档在 `openspec/`，新功能先看/写规格再动手。

## 约定

- 不提交 `.env`、令牌、个人档案、真实对话数据；示例一律用虚构内容并标注「示例」。
- 用户可见文案用中文；错误提示要说清「发生了什么 + 下一步怎么办」。
- 隐私相关默认值取更保守的一侧（默认不发送、默认需同意）。
