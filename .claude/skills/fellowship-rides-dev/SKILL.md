---
name: fellowship-rides-dev
description: Use when writing, changing, testing or reviewing code in the fellowship-rides repo (团契接送) — backend FastAPI/OR-Tools solver, React frontend, API types, tests, branches and PRs.
---

# fellowship-rides 开发规范

真实用户每周六、周日都在用。目标：**改动小、有测试、不破坏周末。**

## 速查

| 要做的事 | 命令 / 位置 |
|---|---|
| 后端测试 | `cd backend && uv run pytest`（约 1 分钟） |
| 前端测试 / 构建 / lint | `cd frontend && npm test && npm run build && npm run lint` |
| 本地后端（不花钱） | `cd backend && PROVIDER=fake COORDINATOR_CODE=dev uv run uvicorn app.main:app --reload` |
| 本地前端 | `cd frontend && npm run dev`（`/api` 代理到 :8000） |
| 改了后端 Pydantic 模型 | `cd frontend && npm run gen:api`，提交 `openapi.json` 和 `src/api/schema.d.ts` |
| 排车权重 | `backend/app/solver/solve.py` 顶部常量（单位：秒） |
| 设计理由 | `docs/decisions.md` |

**提交前必须跑：** 后端 `uv run pytest`、前端 `npm test && npm run build`。不要说"应该能过"，要贴出实际结果。

## 架构规则

- **`evaluate()`（`backend/app/domain/evaluate.py`）是唯一的事实来源**：时间、违规、"为什么没派车 / 没出车"的原因都由它算，求解器和界面共用。新规则先加到 evaluate，再考虑求解器里怎么约束。
- 求解器的硬规则（座位、后排同性、60 分钟底线）和 evaluate 必须一致；只在一边加规则会让推荐方案被标成违规。
- 所有外部地图调用都走 `backend/app/routing/provider.py` 的接口；`PROVIDER=fake` 必须继续可用，测试不准访问网络。
- 时间：后端用 `America/Los_Angeles`；前端用 `lib/time.ts` 的 `laIso()`，**不要用手机本地时区**。每周重置时间在后端 `domain/week.py` 的 `RESET_TIME` 和前端 `lib/time.ts` 的 `RESET_HOUR` 两处，改一处必须改另一处。
- 前端纯逻辑放 `frontend/src/lib/` 并写 vitest 测试；组件里只放界面。
- 草稿同步用乐观版本号（`lib/sync.ts`）；改草稿结构时同时写迁移（`store/plan.ts`），线上设备里存着旧格式。
- 界面文字用简体中文，写给不太懂技术的同工和学生看。

## 改排车算法时

1. 先写一个能说明问题的测试（`backend/tests/test_solve*.py`），场景用虚构数据。
2. 改权重要说明前后差别：派了几辆车、总绕路、最长单人绕路、没派上车的人数。
3. 求解器有时间上限（`Settings.solve_time_limit_s`）；测试别依赖"恰好找到最优解"。

## 分支与 PR

- 从 `dev` 拉 `feature/...` 或 `fix/...`，向 `dev` 开 PR（另一个人 approve 后 squash 合并）；`dev` → `main` 同样需要另一个人 approve（merge commit 合并）。改 CODEOWNERS 里的路径时，approve 的人必须是 code owner。规则细节见 `CONTRIBUTING.md`。
- CI 的必需检查叫 `backend` 和 `frontend`（`.github/workflows/ci.yml`），改 job 名字会让分支规则失效，要同时改规则。
- 提交信息：`feat:` / `fix:` / `docs:` / `test:` / `chore:` + 简短说明（可以用中文）。
- 一个 PR 做一件事。混在一起的重构和功能要拆开。
- **周六中午到周日中午（太平洋时间）不合并到 `main`**，除非是修线上故障。

## 测试数据

只用虚构的人名（张三、陈一……）、`555`/`000` 号段的电话、公共地址（大学学院、商场、公寓楼大门地址，不带门牌号）。现成的演示数据在 `frontend/src/lib/demoData.ts`。

## 常见错误

| 错误 | 正确做法 |
|---|---|
| 改了模型没重新生成 TS 类型，前端构建失败 | `npm run gen:api` |
| 只在求解器里加规则 | 同时加到 `evaluate()`，并在两边写测试 |
| 用 `new Date()` 的本地时间算活动日期 | 用 `lib/time.ts` 的辅助函数 |
| 测试里调用真实 Google API | 用 fake provider 或 monkeypatch |
| 往 `/api/public/*` 的响应里加字段 | 先读 `fellowship-rides-security` skill |

涉及个人数据、鉴权、密钥、CI 或部署的改动，同时遵守 `fellowship-rides-security` skill。
