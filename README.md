# dsh-task-ping

DSH 任务结束系统通知。会话在后台结束后弹出系统通知，不再需要盯着窗口。

## 功能

- 监听 DSH 的会话状态：`running` 从 `true` 变为 `false` 且出现未读完成时，发送系统通知；完成与执行失败的标题、正文不同。
- 点击任务通知会调用 DSH 的 `uiWorkspace.openSession` 跳到对应会话；DSH Desktop 进程仍在托盘运行时，会通过宿主本地路由重新显示并聚焦主窗口。
- 只提醒后台结束：当前正在查看的会话不重复提醒，历史未读不补发，手动「标记未读」不触发。
- `goal` 多轮期间 `running` 持续为 `true` 时不提醒，最终结束后只提醒一次。
- 设置页（设置 → 任务结束通知）提供：启用开关、通知提示音开关、通知权限引导、发送测试通知、最近一次发送结果。
- 纯 Web 客户端插件：不注册宿主路由，不读写 DSH 会话、模型请求或凭据；偏好仅保存在当前浏览器的 `localStorage`。

## 使用

1. 安装并启用插件后刷新 DSH 页面（Desktop 版按 DSH 提示重启或刷新）。
2. 打开「设置 → 任务结束通知」，点击「开启系统通知」并允许浏览器/系统通知权限。
3. 点击「发送测试通知」确认系统通知可见；若系统开启了勿扰模式，通知可能被静音或收起。

## 兼容性

- 要求 DSH `>=0.2.1-rc.2`，在带 Web 客户端的 profile 中运行。
- 仅支持提供 `useSessionStatus` / `useSessions` 全局槽位钩子的 Web 客户端；纯 CLI / SDK profile 不会加载它。
- 依赖浏览器 `Notification` API；当前 DSH 页面/客户端需保持运行且通知权限为已允许。没有任何已连接客户端时不会发送提醒；DSH 进程完全退出后不会补发通知，也无法从通知重新拉起。
- 提示音由浏览器与操作系统决定，「播放通知提示音」关闭时会向系统通知传入 `silent: true`。
- 执行失败标识 `completionFailed` 在新版 DSH 可用；旧版没有该字段时统一显示为「任务完成」。

## 测试

```powershell
npm test
# 组件槽位渲染（插件开发规范）
node C:\Users\Lenovo\.dsh\skills\dsh-plugin-dev\scripts\client-harness.mjs .\lib\client.js --slot settings.section --html temp\settings.html
node C:\Users\Lenovo\.dsh\skills\dsh-plugin-dev\scripts\client-harness.mjs .\lib\client.js --slot sidebar.footer.action
```

## 文件

| 文件 | 说明 |
|---|---|
| `lib/index.js` | 宿主侧空实现（客户端插件） |
| `lib/client.js` | 内联 UI kit 的客户端 bundle：状态监听、系统通知与设置页 |
| `cordis.patch.yml` | 注册 `task-ping` bundle 行 |
| `icon.svg` | 36×36 渐变铃铛图标 |
| `test/run.mjs` | 状态机、通知调用、偏好持久化自测 |
