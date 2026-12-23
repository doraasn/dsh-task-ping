/**
 * 宿主侧：为 Desktop 版提供「把主窗口重新显示并聚焦」的本地路由。
 * Web profile 下不执行任何操作；系统通知、会话跳转仍由客户端完成。
 */
import { spawn } from 'node:child_process'

export const name = 'task-ping'
export const inject = ['webServer']

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

/**
 * 创建聚焦窗口的处理器。Desktop 的 DSH Host 运行在 Electron 的 Node 模式下，
 * 重新启动同一个可执行文件会触发 Electron 单实例锁，由主进程的 second-instance
 * 处理器恢复并聚焦主窗口。可注入依赖便于测试。
 */
export function createFocusHandler({
  isDesktop = () => Boolean(process.versions.electron),
  spawnProcess = spawn,
  executable = () => process.env.DSH_DESKTOP_NODE_EXECUTABLE || process.execPath,
  environment = () => process.env,
} = {}) {
  return function focusHandler(req, res) {
    if ((req.method || '').toUpperCase() !== 'POST') {
      res.setHeader('allow', 'POST')
      return sendJson(res, 405, { ok: false, reason: 'method-not-allowed' })
    }
    if (!isDesktop()) return sendJson(res, 200, { ok: false, reason: 'not-desktop' })
    try {
      const env = { ...environment() }
      delete env.ELECTRON_RUN_AS_NODE
      const child = spawnProcess(executable(), ['dsh://open'], {
        env,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
      if (child && typeof child.on === 'function') child.on('error', () => {})
      if (child && typeof child.unref === 'function') child.unref()
      return sendJson(res, 200, { ok: true })
    } catch (error) {
      return sendJson(res, 500, { ok: false, reason: String(error?.message || error) })
    }
  }
}

export function apply(ctx) {
  const focusHandler = createFocusHandler()
  const handler = (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost')
      if (url.pathname === '/dsh-task-ping/api/focus') return focusHandler(req, res)
      return sendJson(res, 404, { ok: false, reason: 'not-found' })
    } catch (error) {
      return sendJson(res, 500, { ok: false, reason: String(error?.message || error) })
    }
  }
  ctx.webServer.register({ kind: 'prefix', path: '/dsh-task-ping', handler })
}
