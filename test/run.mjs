/**
 * 自测：不联网、不碰真实 ~/.dsh。覆盖身份、偏好持久化、完成/未读状态机与系统通知调用。
 * 用法：npm test
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const code = fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8')

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log('  PASS  ' + name)
}
async function testAsync(name, fn) {
  await fn()
  passed += 1
  console.log('  PASS  ' + name)
}

/* ---------- 最小浏览器环境 ---------- */
const storage = new Map()
globalThis.localStorage = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
}

const notifications = []
class FakeNotification {
  static permission = 'granted'
  static requestPermission = async () => 'granted'
  constructor(title, options) {
    this.title = title
    this.options = options
    this.closed = false
    notifications.push(this)
  }
  close() { this.closed = true }
}
globalThis.Notification = FakeNotification

let focused = 0
const openedSessions = []
let captured = null
const fakeWindow = {
  __ModuleLoader__: { load: (mod) => { captured = mod } },
  focus() { focused += 1 },
  addEventListener() {},
  removeEventListener() {},
}
new Function('window', code)(fakeWindow)
assert.ok(captured, 'client.js 必须调用 window.__ModuleLoader__.load')

const reactStub = {
  createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
  Fragment: Symbol('Fragment'),
  useState: () => [undefined, () => {}],
  useEffect: () => {},
  useLayoutEffect: () => {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: (initial) => ({ current: initial }),
  useReducer: (reducer, initial) => [initial, () => {}],
  useId: () => 'test',
}
const reactDomStub = { createPortal: (node) => node }
const exportsObj = captured.factory((name) => (name === 'react' ? reactStub : reactDomStub))
const internals = exportsObj.__internals
assert.ok(internals, '需要 __internals 注入以做无浏览器状态机测试')

const host = await import(new URL('../lib/index.js', import.meta.url).href)

test('发布身份：host package / client module id 一致前缀，client 导出注入与 apply', () => {
  assert.equal(pkg.name, '@local/dsh-task-ping')
  assert.equal(captured.id, pkg.name)
  assert.equal(host.name, 'task-ping')
  assert.equal(typeof host.apply, 'function')
  assert.deepEqual(exportsObj.inject, ['slots', 'uiWorkspace'])
  assert.equal(typeof exportsObj.apply, 'function')
})

test('两个 slot 都注册，且 id 一致', () => {
  const registered = new Map()
  let disposePlugin = null
  exportsObj.apply({
    uiWorkspace: { openSession: (sessionId) => { openedSessions.push(sessionId) } },
    effect: (fn) => { disposePlugin = fn() },
    slots: {
      inject: (_name, callback) => callback(),
      register: (spec, component) => { registered.set(spec.name, { spec, component }) },
    },
  })
  assert.deepEqual([...registered.keys()].sort(), ['settings.section', 'sidebar.footer.action'])
  assert.equal(registered.get('sidebar.footer.action').spec.id, 'task-ping')
  assert.equal(registered.get('settings.section').spec.order, 60)
  assert.equal(registered.get('settings.section').spec.label(), '任务结束通知')
  assert.equal(typeof disposePlugin, 'function')
})

test('偏好：默认启用+提示音，仅持久化非默认值', () => {
  const { prefs } = internals
  prefs.set({ enabled: true, sound: true })
  assert.deepEqual(prefs.value, { enabled: true, sound: true })
  assert.equal(storage.get('dsh-task-ping.prefs'), '{}')
  prefs.patch({ enabled: false })
  assert.deepEqual(JSON.parse(storage.get('dsh-task-ping.prefs')), { enabled: false })
  prefs.patch({ sound: false })
  assert.deepEqual(JSON.parse(storage.get('dsh-task-ping.prefs')), { enabled: false, sound: false })
  prefs.patch({ enabled: true, sound: true })
  assert.equal(storage.get('dsh-task-ping.prefs'), '{}')
})

const sessions = {
  a: { id: 'a', displayTitle: '测试会话' },
  sub: { id: 'sub', displayTitle: '子代理', origin: 'subagent' },
}
const status = (running, unread, extra = {}) => new Map([['a', { running, completionUnread: unread, ...extra }]])
const makeTracker = (nowRef, completed) => internals.createCompletionTracker((id, st, summary) => completed.push({ id, st, summary }), () => nowRef.value)

test('状态机：基线不通知；running true→false 后出现未读只通知一次', () => {
  const nowRef = { value: 1000 }
  const completed = []
  const tracker = makeTracker(nowRef, completed)
  tracker.observe(status(true, false), sessions)
  assert.equal(completed.length, 0, '首次基线不补发')
  nowRef.value = 1100
  tracker.observe(status(false, false), sessions)
  assert.equal(completed.length, 0, '结束但尚未标记未读时不通知')
  nowRef.value = 1200
  tracker.observe(status(false, true), sessions)
  assert.equal(completed.length, 1, '未读出现后通知')
  assert.equal(completed[0].id, 'a')
  assert.equal(completed[0].summary.displayTitle, '测试会话')
  nowRef.value = 1300
  tracker.observe(status(false, true), sessions)
  assert.equal(completed.length, 1, '同一结束的重复状态不重复通知')
})

test('状态机：同一会话上一轮仍未读，新一轮结束时仍能通知', () => {
  const nowRef = { value: 2000 }
  const completed = []
  const tracker = makeTracker(nowRef, completed)
  tracker.observe(status(true, false), sessions)
  nowRef.value = 2100
  tracker.observe(status(false, true), sessions)
  assert.equal(completed.length, 1)
  nowRef.value = 2200
  tracker.observe(status(true, true), sessions) // 新版开始新一轮时旧未读可以保留
  nowRef.value = 3000
  tracker.observe(status(false, true), sessions)
  assert.equal(completed.length, 2, '新一轮 true→false 必须再通知')
})

test('状态机：手动标记未读、读过之后的迟到未读都不触发', () => {
  const nowRef = { value: 4000 }
  const completed = []
  const tracker = makeTracker(nowRef, completed)
  tracker.observe(status(false, false), sessions)
  nowRef.value = 4100
  tracker.observe(status(false, true), sessions)
  assert.equal(completed.length, 0, '手动 unread 不当作任务结束')
  nowRef.value = 4200
  tracker.observe(status(true, false), sessions)
  nowRef.value = 4300
  tracker.observe(status(false, false), sessions) // 正在查看的会话不会产生 unread
  nowRef.value = 13000
  tracker.observe(status(false, true), sessions)
  assert.equal(completed.length, 0, '结束窗口过期后不补发')
})

test('状态机：running 保持 true 的 goal 多轮只在最终结束发一次', () => {
  const nowRef = { value: 5000 }
  const completed = []
  const tracker = makeTracker(nowRef, completed)
  tracker.observe(status(true, false), sessions)
  nowRef.value = 5200
  tracker.observe(status(true, true), sessions) // 中间状态出现未读也不应在运行中提醒
  assert.equal(completed.length, 0)
  nowRef.value = 5500
  tracker.observe(status(false, true), sessions)
  assert.equal(completed.length, 1)
})

test('系统通知：权限未授予不发；点击任务通知跳到对应会话', () => {
  const { prefs, runtime, notifyCompletion } = internals
  prefs.set({ enabled: true, sound: true })
  notifications.length = 0
  FakeNotification.permission = 'default'
  assert.equal(internals.showSystemNotification('completion', 'T', 'B', true), false)
  assert.equal(runtime.value.last.ok, false)
  FakeNotification.permission = 'granted'
  assert.equal(internals.showSystemNotification('completion', 'T', 'B', true), true)
  assert.equal(notifications.length, 1)
  assert.equal(notifications[0].title, 'T')
  assert.equal(notifications[0].options.body, 'B')
  assert.equal(notifications[0].options.silent, false)
  notifications[0].onclick()
  assert.equal(focused, 1)
  assert.equal(notifications[0].closed, true)
  assert.deepEqual(openedSessions, [], '没有会话 id 的测试通知不应跳转')

  notifyCompletion('a', { completionUnread: true, completionFailed: true }, { displayTitle: '测试会话' })
  assert.equal(notifications.length, 2)
  assert.equal(notifications[1].title, 'DSH · 任务失败')
  assert.match(notifications[1].options.body, /测试会话.*执行失败/)
  assert.equal(notifications[1].options.silent, false)
  notifications[1].onclick()
  assert.deepEqual(openedSessions, ['a'], '点击任务通知必须带原会话 id 调用 uiWorkspace.openSession')
  assert.equal(focused, 2)
  assert.equal(notifications[1].closed, true)

  prefs.patch({ sound: false })
  notifyCompletion('a', { completionUnread: true, completionFailed: false }, { displayTitle: '测试会话' })
  assert.equal(notifications[2].title, 'DSH · 任务完成')
  assert.equal(notifications[2].options.silent, true)
})

test('系统通知：开关关闭、子代理、无摘要或旧版无 completionFailed 都安全降级', () => {
  const { prefs, notifyCompletion } = internals
  notifications.length = 0
  prefs.set({ enabled: true, sound: true })
  notifyCompletion('sub', { completionUnread: true }, { displayTitle: '子代理', origin: 'subagent' })
  assert.equal(notifications.length, 0)
  prefs.patch({ enabled: false })
  notifyCompletion('a', { completionUnread: true }, { displayTitle: '测试会话' })
  assert.equal(notifications.length, 0)
  prefs.patch({ enabled: true })
  notifyCompletion('a', { completionUnread: true }, null)
  assert.equal(notifications.length, 1)
  assert.equal(notifications[0].title, 'DSH · 任务完成')
  assert.match(notifications[0].options.body, /会话 a/)
})

test('权限摘要与请求权限容错', async () => {
  const { permissionState } = internals
  FakeNotification.permission = 'default'
  assert.equal(permissionState(), 'default')
  FakeNotification.permission = 'granted'
  assert.equal(permissionState(), 'granted')
  FakeNotification.permission = 'denied'
  assert.equal(permissionState(), 'denied')
  const saved = globalThis.Notification
  globalThis.Notification = undefined
  assert.equal(permissionState(), 'unsupported')
  globalThis.Notification = saved
})

console.log(`\n结果: ${passed} 通过 / 0 失败`)
