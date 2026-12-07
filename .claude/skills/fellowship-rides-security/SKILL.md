---
name: fellowship-rides-security
description: Use when a fellowship-rides change touches personal data (names, phones, addresses, coordinates), the public plan link, the coordinator access code, API keys or .env, logging, dependencies, GitHub Actions workflows, Docker/compose, or deployment.
---

# fellowship-rides 安全规范

这个仓库是**公开的**，服务器上存着**学生的姓名、电话和住址**。任何改动都要守住下面的边界。

## 数据分级

| 等级 | 数据 | 可以出现在 |
|---|---|---|
| 个人信息 | 电话、微信号、住址、精确坐标（≥4 位小数）、报名表链接 | 只在服务器 SQLite 草稿和持有访问码的协调端界面 |
| 有限公开 | 姓名、时间、约 300 m 取整的位置（`public.fuzz`） | 只读发布链接 `/api/public/*` |
| 公开 | 教会地址、活动时间、代码 | 任何地方 |

**任何地方都不准出现真实的个人信息**：代码、测试、fixtures、截图、日志、Issue、PR、提交信息。

## 硬规则

1. **鉴权**：`/api/health` 和 `/api/public/*` 之外的接口都挂在 `routes.py` 的 `private` router 上（依赖 `require_code`）。新接口默认放 `private`；放 `public` 要在 PR 里说明为什么。比较访问码只用 `secrets.compare_digest`。
2. **公开链接**：`PublicPlan` 只能有姓名、时间、取整后的坐标。加字段前先问："陌生人拿到链接，这个字段会不会泄露别人住在哪、怎么联系？"会的话就不能加。`backend/tests/test_public.py` 必须覆盖新字段。
3. **服务器端的秘密不进浏览器**：`GOOGLE_SERVER_KEY`、`COORDINATOR_CODE`、`SIGNUP_SHEET_URL` 只在后端读取。只有 `VITE_*` 变量会被打进前端 JS，**不要把任何秘密命名成 `VITE_*`**。
4. **密钥**：只放在服务器 `.env`（600 权限）。不进 git、不进 GitHub Secrets 以外的地方、不贴进 Issue。万一提交了：立即在 Google Cloud 轮换（作废）这把 key，只删提交是不够的。
5. **日志**：不记录请求体、电话、地址。错误信息给出类型和 ID 就够。
6. **随机数**：token 和 ID 用 `secrets`，不用 `random`。
7. **数据保留**：已发布方案 2 天后删除，缓存 30 天，草稿每周重置。延长保留期需要维护者同意。

## GitHub Actions（公开仓库）

| 规则 | 原因 |
|---|---|
| PR 只用 `pull_request` 触发，**永远不用 `pull_request_target`** | 后者会让 fork 的代码拿到写权限和 secrets |
| 顶层 `permissions: contents: read`；只在发布镜像的 job 里加 `packages: write` | 最小权限 |
| 第三方 Action 锁定到完整 commit SHA（后面注释版本号） | 防止标签被替换投毒 |
| 不使用 self-hosted runner | 公开仓库里任何人的 PR 都可能在 runner 上执行代码 |
| 不在 `run:` 里直接插入 `${{ github.event.* }}` 的标题 / 分支名，先赋给 `env:` | 防止脚本注入 |
| 改 `.github/workflows/`、`Dockerfile`、`compose.yaml` 需要维护者 review | 这些文件决定了线上跑什么 |

部署方式：GitHub 构建镜像推到 GHCR，服务器主动拉取。**服务器不执行仓库里的任何脚本**，compose 和 `.env` 由服务器保管。

## 容器与部署

- 端口只绑定 `127.0.0.1`（Docker 发布端口会绕过主机防火墙）；对外只经反向代理 / Cloudflare Tunnel。
- 容器以非 root（`user: "1000:1000"`）运行，只挂载自己的数据目录。
- uvicorn 用了 `--forwarded-allow-ips "*"`：只有在端口不对外暴露时才安全。不要因为某个功能去信任 `X-Forwarded-For` 做鉴权或限流。
- nonprod 只放假数据，不准把生产数据库复制过去。

## 依赖

- 提交 lockfile（`uv.lock`、`package-lock.json`）；构建用 `uv sync --frozen` / `npm ci`。
- 新增依赖要在 PR 里说明用途；优先用现有依赖或标准库。
- Dependabot 的 PR 也要看 changelog，不要盲目合并。

## 已知缺口（欢迎修）

- 访问码没有失败次数限流，只能靠长随机码和前置的 Cloudflare Access。
- 所有协调同工共用一个访问码，无法区分是谁改的、也无法单独撤销。

## 审查清单

- [ ] 新接口在 `private` router 上，或在 PR 里说明了公开的理由
- [ ] 公开响应里没有电话、地址、精确坐标（有测试）
- [ ] 没有新的 `VITE_*` 秘密；没有把 `.env` 或 key 写进任何文件
- [ ] 测试和截图里没有真实个人信息
- [ ] workflow 改动符合上面的 Actions 表格
- [ ] 日志里没有个人信息

发现漏洞：按 `SECURITY.md` 私下报告，不开公开 Issue。
