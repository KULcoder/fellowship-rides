# 贡献指南

谢谢你愿意帮忙！这个工具每周六、周日都有人实际在用，而且存着学生的个人信息，所以流程比较"轻量但认真"。

## 流程

```
feature/xxx ──PR──▶ dev ──自动部署──▶ nonprod（假数据，团队共用测试 key）
                      │
                      └──PR（需要 review）──▶ main ──自动部署──▶ 生产
```

1. 从 `dev` 拉分支：`feature/<简短描述>` 或 `fix/<简短描述>`。
2. 小步提交，提交信息用 `feat: ...` / `fix: ...` / `docs: ...` / `chore: ...` / `test: ...`。
3. 向 **`dev`** 开 PR。CI 的 `backend` 和 `frontend` 两项检查必须通过，并且**另一个人** approve，然后用 **Squash and merge** 合并（PR 标题就是 dev 上的提交信息）。
4. 合并到 `dev` 后自动部署到 nonprod，在那里用真实地图验证。
5. 维护者定期开 `dev` → `main` 的 PR，需要**另一个人** approve，用 **Create a merge commit** 合并（保持 `dev` 和 `main` 历史一致），然后自动上线。

### 分支规则（GitHub 强制执行）

| | `dev` | `main` |
|---|---|---|
| 直接 push / force push / 删除 | 禁止 | 禁止 |
| CI（`backend`、`frontend`）通过 | 必须 | 必须 |
| Approve | 至少 1 人（不能是 PR 作者） | 至少 1 人（不能是 PR 作者） |
| 改到 `.github/CODEOWNERS` 里的路径 | 那 1 人必须是 code owner | 那 1 人必须是 code owner |
| 推了新提交 | 之前的 approve 失效，要重新 review | 同左 |
| 合并方式 | Squash | Merge commit |

维护者在紧急情况下可以绕过 review 合并 PR（仍然要走 PR，留下记录）。

**部署冻结：** 周六中午到周日中午（太平洋时间）不自动上线生产，攒到之后再部署。

## PR 要求

- 前后端测试都通过；新逻辑要有测试（`frontend/src/lib/` 的纯逻辑、后端 `domain/` 和 `solver/` 尤其如此）。
- 改了后端模型就运行 `npm run gen:api`，把生成的类型一起提交。
- 界面文字用中文，面向不太懂技术的同工和学生。
- **不要在代码、测试、截图、Issue、PR 里放任何真实的人名、电话、地址。** 测试数据用虚构的名字和公共地址（校园、商场等）。
- 改了 `.github/workflows/` 或部署相关文件，要由维护者 review。

## 本地开发

见 [README](README.md#本地开发)。不需要 Google key：`PROVIDER=fake` 就能跑全部测试和大部分界面。需要真实地图时，用团队的 nonprod 环境（核心成员可访问），或者自己申请 key 并按 [SECURITY.md](SECURITY.md) 限制好。

## 用 AI 编程助手？

`.claude/skills/` 里有开发规范和安全规范，Claude Code 会自动读取；用其他工具的话，请让它先读这两个文件。

## Issue

- Bug / 功能建议用对应的 Issue 模板。
- 用户（协调员、司机、学生）的反馈来自 Google 表单，维护者整理成 Issue 时**删掉所有个人信息**。
- 安全问题不要开公开 Issue，见 [SECURITY.md](SECURITY.md)。
