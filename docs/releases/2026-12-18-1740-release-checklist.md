# 发版清单 · 2026-12-18 17:40

> 本文件记录 2026-12-18 的发布项。同一天有多次发布时续写本文件；不同日期请新建文件。
>
> 状态：**✅ 已发布 2026-12-18 17:59（服务端 + 管理后台）**
>
> 发布记录（2026-12-18 17:59，服务器 124.221.162.65）：
> - 代码提交/推送 `9517a67`，服务器 `git pull` 后 `bash server.sh` 部署完成
> - 部署前快照成功，12 项探活全过，`pm2` 状态 online，部署后验收通过
> - 生产接口实测：`GET /api/admin/stats/trends?days=7` HTTP 200，返回 7 个 `newBabies` 数据点；最后一天 `2026-12-18: 0`，与 `todayBabies: 0` 一致
> - 管理后台生产静态包已确认包含「每日新增宝宝」
> - 部署与验收完成后已执行 `exit`，SSH 会话已关闭

## 改动内容

1. **管理端趋势接口补齐新增宝宝日序列**（`apps/server/src/modules/admin/admin-stats.service.ts`）
   - `GET /admin/stats/trends` 新增 `newBabies` 字段，按 `babies.created_at` 统计每日新建宝宝数量
   - 沿用用户趋势的日期轴口径，所选区间内无数据的日期补 `0`
2. **管理后台看板新增「每日新增宝宝」折线图**（`apps/admin/src/pages/Dashboard.tsx`）
   - 与「每日新增用户」并列展示，支持近 7 / 30 / 90 天切换
   - 两张新增趋势图补充明确标题，避免曲线口径混淆
   - 影响范围：仅管理后台看板；小程序无交互与接口变化

## 1. 推送代码

```bash
git add apps/admin/src/pages/Dashboard.tsx apps/admin/src/types.ts apps/server/src/modules/admin/admin-stats.service.ts docs/releases/2026-12-18-1740-release-checklist.md
git commit -m "feat(admin): 补充新增宝宝趋势图"
git push
```

## 2. 生产 SQL / .env

**均无新增**。未修改实体或表结构，不需要执行 SQL；未新增或改名环境变量。

## 3. 部署步骤与顺序

服务器仓库根目录执行（`server.sh` 会同时构建管理后台和服务端）：

```bash
bash server.sh
```

部署后管理后台浏览器强刷一次。仅管理后台与服务端有改动，小程序无需发版。

## 4. 部署后验证

登录管理后台后打开首页看板，确认：

- [ ] 「趋势」卡片中同时显示「每日新增用户」「每日新增宝宝」「每日新增记录 / 每日活跃用户」三张图，宽屏并排、窄屏自动换行
- [ ] 「每日新增宝宝」为青色折线，悬浮提示显示日期与当日新增宝宝数
- [ ] 切换近 7 / 30 / 90 天，三张图日期轴同步更新；无新增的日期显示 0，不出现断轴或错位
- [ ] 「每日新增宝宝」最后一个数据点与上方「今日新增宝宝」KPI 数字一致
- [ ] 管理后台原有 KPI、记录类型分布、宝宝性别分布均正常

## 5. 已完成验证（本地，2026-12-18）

- `npm run build:admin` 通过
- `npm run build:server` 通过
- 服务端编译产物打桩通过：`newBabies` 返回完整 7 天序列，今日计数正确映射，缺失日期补 0，SQL 按 `babies.created_at >= ?` 聚合
- `git diff --check` 通过

## 6. 已完成验证（生产，2026-12-18 17:59）

- [x] 生产服务端版本为 `9517a67`，PM2 服务 online
- [x] 生产趋势接口返回 `newBabies` 7 天序列，最后一天计数与「今日新增宝宝」KPI 一致
- [x] 管理后台生产静态包包含「每日新增宝宝」图表文案
- [x] 部署验收后 SSH 会话已正常退出
