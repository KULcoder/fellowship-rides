# 团契接送协调（fellowship-rides）

给教会团契用的接送协调工具：协调同工录入（或从报名表导入）本周要接送的学生和司机，系统推荐接送方案，在手机上看地图微调，然后发布只读链接，导出发群文字 / 图片 / CSV。

目前为一个团契的周六查经、周日主日接送而写（中文界面，时区 America/Los_Angeles）。欢迎其他团契试用和贡献，见 [贡献指南](CONTRIBUTING.md)。

## 功能

| 功能 | 说明 |
|---|---|
| 按周的场次 | 一周 = 周六查经 + 周日主日；每周日 18:00（当地时间）自动重置，名单和方案清空，设置保留 |
| 名单 | 手动添加 / 粘贴（`，` `|` Tab 或逗号分隔）/ 从 Google Form 报名表导入本周报名；地址用 Google 查询，不精确的标黄，在地图上确认 |
| 推荐方案 | OR-Tools：先保证所有人都有车；座位数、后排三人同性为硬规则；只算司机绕路（司机本来就去教会）；"舒适绕路"默认 20 分钟，超过部分 ×4 计；单人绕路硬底线 60 分钟；每多派一辆车计 10 分钟；每站等候 3 分钟；避免司机单独载一位异性 |
| 两天一起排 | 一键生成周六 + 周日，尽量让司机轮休（同一人两天都出车计 60 分钟成本） |
| 调整 | 地图 + 车辆卡片；点学生改派（显示每辆车 +N 分钟）、调顺序、锁定后"重排其余"、撤销；没出车的司机会显示原因 |
| 多设备同步 | 草稿存服务器（SQLite），各设备自动同步；同时修改时提示选择 |
| 发布与导出 | 只读链接（只有姓名、时间、约 300 m 精度的位置）；发群文字；给每位司机的私发文字 + Google 导航链接；PNG 图片（真实道路路线）；CSV |

**数据：** 服务器保存协调草稿（含学生姓名、电话、地址）、去标识的已发布方案（活动后 2 天删除）、行车时间和路线缓存（30 天）。详见 [安全策略](SECURITY.md)。

## 本地开发

需要 Python 3.12 + [uv](https://docs.astral.sh/uv/)，Node 22。**不需要 Google key**：`PROVIDER=fake` 用假的地址和行车时间。

```bash
cp .env.example backend/.env        # 本地可只填 COORDINATOR_CODE=dev、PROVIDER=fake

cd backend
uv run pytest                        # 后端测试（约 1 分钟，求解器有时间上限）
PROVIDER=fake COORDINATOR_CODE=dev uv run uvicorn app.main:app --reload   # :8000

cd frontend
npm install
npm run dev                          # :5173，/api 代理到 :8000
npm test                             # 前端测试
npm run gen:api                      # 改了后端模型后，重新生成 TS 类型
```

前端的 `VITE_*` 变量本地放在 `frontend/.env`（例如 `VITE_TEST_TOOLS=1` 打开演示数据按钮）。没有浏览器 key 时地图不显示，其余功能可用。需要真实地图的测试请用团队的 nonprod 环境（见 [贡献指南](CONTRIBUTING.md)）。

## 部署

一个 Docker 镜像同时提供 API 和前端：

```bash
cp .env.example .env    # 填真实的 key 和访问码，chmod 600
docker network create edge   # 只需一次；给反向代理 / Cloudflare Tunnel 用
docker compose up -d --build
curl -fsS http://127.0.0.1:8090/api/health
```

容器只绑定 `127.0.0.1:8090`，对外请经反向代理或 Cloudflare Tunnel 提供 HTTPS。Google key 的限制方式见 [安全策略](SECURITY.md)。

## 代码地图

| 路径 | 内容 |
|---|---|
| `backend/app/domain/` | 模型、座位规则、评估器（时间 / 违规 / 原因，算法和界面共用）、计划周 |
| `backend/app/solver/` | 单天求解（`solve.py`，权重常量在文件顶部）、两天联合（`week.py`） |
| `backend/app/routing/` | Google 地址 / 行车矩阵 / 路线，以及测试用的假数据 |
| `backend/app/signups.py` | 报名表解析 |
| `backend/app/public.py` | 只读链接的去标识数据 |
| `backend/app/api/routes.py` | 全部 HTTP 接口（除 `/api/health`、`/api/public/*` 外都需访问码） |
| `frontend/src/store/plan.ts` | 草稿状态、撤销、按周滚动、持久化迁移 |
| `frontend/src/lib/` | 同步、导出、时间、名单解析等纯逻辑（都有测试） |
| `docs/decisions.md` | 主要设计决策及理由 |
| `.claude/skills/` | 开发和安全规范（给人和 AI 编程助手看） |

## 路线图（视反馈而定）

- 地址、活动时间、时区、界面语言改成配置，方便其他团契直接部署
- 一个月出车记录 + 按近期出车次数做公平性加权
- 司机名册与个人链接；学生按报名邮箱领取专属链接
- 访问码限流 / 换成正式登录

## 许可证

[MIT](LICENSE)
