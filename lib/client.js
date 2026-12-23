/**
 * 客户端：监听会话状态，会话在后台结束后发送系统通知；设置页可授权与测试。
 * 单文件、无构建器；UI kit 整段内联，插件自有代码在 kit end 之后。
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-task-ping',
  factory: (require) => {
    const react = require('react')
    const createPortal = require('react-dom').createPortal
    /**
     * DSH 客户端 UI kit v5（2026-11-18）—— 整段粘进 `lib/client.js` 的 factory 里（`const react = require('react')` 之后）。
     *
     * v5 相对 v4 只改样式实现，导出 API 不变（`check-kit-drift` 的 API 比对不会报）：
     *   1. 浮层阴影 `0 12px 32px rgba(0,0,0,.45)` → `var(--dsw-elevation-prominent, 0 12px 32px rgba(0,0,0,.45))`；
     *   2. 删除 `Input` 的 `outline: 'none'`（宿主 `:focus-visible` 已接管键盘焦点环，写 none 会吞掉它）；
     *   3. 首尾加 `kit begin` / `kit end` 标记，防止整段替换时吃掉使用方的 `createUi` 与解构两行。
     * **版本口径**：版本号只在本文件头改，`ui-kit.md` 直接引用这个 vN，不再另立编号（否则会出现「文档说 v3、文件说 v4」的双轨）。
     *
     * 重贴步骤（照做，别凭印象）：
     *   1. 替换范围 = 从本文件开头的块注释起，到**文件最后一行**为止（该行是固定串 kit end 标记，
     *      别用前缀/startsWith 之类匹配——标记行是完整一行，按整行相等去切最稳；也可用 `function createUi(` 做括号配平定位）。
     *      只贴 `kit begin` 之后的内容会丢掉 `kit vN` 标记，check-kit-drift 会报「(无版本标记)」；
     *   2. 范围外那两行 `const ui = createUi(...)` 与解构属于**使用方**，不要替换掉（漏了会白屏 `Section is not defined`）；
     *   3. 替换后必须跑 client-harness 渲染两个槽位（sidebar.footer.action + settings.section），
     *      只看 check-kit-drift 不够 —— 它只比 API，注释块被写坏、组件未解构它都报绿（2026-11-18 两次踩中）。
     *
     * 为什么是"粘贴"而不是 import：插件的浏览器 bundle 由宿主按单文件 `/plugins/<id>/client.js`
     * 提供，没有打包器，`import './ui.js'` 在浏览器里跑不起来。所以公用组件以「可粘贴的片段」分发。
     *
     *   const ui = createUi(react, require('react-dom').createPortal)
     *   const { h, Card, StatusDot, Switch, TextField, Button, Section, SettingsCard, SettingRow,
     *           createStore, useStore, usePoll, placeNear, HoverCard, T, TYPE } = ui
     *
     * 约定：所有颜色/圆角走 DSH token；所有字号走 TYPE 里的档位（小字行高固定 13px，
     * 否则 baseline 行盒会被撑高，同排卡片高度就会差 3px）。
     */
    /* ===== kit begin（重贴时从这里开始替换）===== */

    function createUi(react, createPortal) {
      const h = react.createElement
      const { useState, useEffect, useCallback, useRef } = react

      /* ---------- token 与字号 ---------- */
      const T = {
        text1: 'var(--dsw-alias-label-primary)',
        text2: 'var(--dsw-alias-label-secondary)',
        text3: 'var(--dsw-alias-label-tertiary, #8b929c)',
        line: 'var(--dsw-alias-border-l3)',
        cardFill: 'var(--dsw-alias-settings-card-fill, #2c2c2e)',
        cardStroke: 'var(--dsw-alias-settings-card-stroke, #ffffff26)',
        inputFill: 'var(--dsw-alias-bg-layer-1, #1b1b1c)',
        accent: 'var(--dsw-alias-button-primary-fill, #f9fafb)',
        accentText: 'var(--dsw-alias-label-primary-foreground, #0f1115)',
        radiusMd: 'var(--dsw-radius-md, 12px)',
        radiusXl: 'var(--dsw-radius-xl, 20px)',
      }
      const CARD_BG = 'color-mix(in srgb, currentColor 6%, transparent)'
      const TYPE = {
        /* 官方设置页分区头：标题 18/600，说明 13 弱色（宿主 PluginsSettingsSection.css） */
        h1: { fontSize: 18, fontWeight: 600, lineHeight: '26px', color: T.text1 },
        h2: { fontSize: 15, fontWeight: 600, lineHeight: '20px', color: T.text1 },
        body: { fontSize: 13, lineHeight: '20px', color: T.text1 },
        secondary: { fontSize: 13, lineHeight: '20px', color: T.text2 },
        intro: { fontSize: 13, lineHeight: '20px', color: T.text3 },
        small: { fontSize: 12, lineHeight: '18px', color: T.text2 },
        micro: { fontSize: 11, lineHeight: '14px', color: T.text2 },
        num: { fontSize: 15, fontWeight: 600, lineHeight: '20px', color: T.text1, fontVariantNumeric: 'tabular-nums' },
        ellipsis: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      }

      /* ---------- 纯函数 ---------- */
      const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

      /** 浮层定位：优先右侧，放不下翻左；上下夹在视口内。pure，便于脱离 DOM 测试。 */
      function placeNear(rect, options = {}) {
        const width = options.width ?? 248
        const height = options.height ?? 120
        const gap = options.gap ?? 8
        const vw = options.viewport?.width ?? (typeof window === 'undefined' ? 1280 : window.innerWidth)
        const vh = options.viewport?.height ?? (typeof window === 'undefined' ? 800 : window.innerHeight)
        let side = 'right'
        let left = rect.right + gap
        if (left + width > vw - gap) {
          side = 'left'
          left = rect.left - gap - width
        }
        return {
          side,
          left: clamp(left, gap, Math.max(gap, vw - width - gap)),
          top: clamp(rect.top, gap, Math.max(gap, vh - height - gap)),
        }
      }

      const formatBytes = (bytes) => {
        const n = Number(bytes) || 0
        if (n < 1024) return n + ' B'
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
        if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' MB'
        return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB'
      }

      /* ---------- 本地状态：模块级 store + hook ---------- */
      /** 按设备持久化；只存差异值也安全（读取时与默认值合并）。 */
      function createStore(key, defaults = {}) {
        const read = () => {
          try {
            return { ...defaults, ...JSON.parse(localStorage.getItem(key) || '{}') }
          } catch {
            return { ...defaults }
          }
        }
        const store = {
          key,
          value: read(),
          listeners: new Set(),
          set(next) {
            store.value = typeof next === 'function' ? next(store.value) : next
            try { localStorage.setItem(key, JSON.stringify(store.value)) } catch {}
            for (const listener of store.listeners) listener(store.value)
          },
          patch(part) { store.set({ ...store.value, ...part }) },
          subscribe(listener) {
            store.listeners.add(listener)
            return () => { store.listeners.delete(listener) }
          },
        }
        return store
      }

      function useStore(store) {
        const [value, setValue] = useState(store.value)
        useEffect(() => store.subscribe(setValue), [store])
        return value
      }

      /** 轮询 + 失败保留上一帧（不要闪成空）。返回 [data, error, refresh]。 */
      function usePoll(task, intervalMs, deps = []) {
        const [state, setState] = useState({ data: null, error: false })
        const run = useCallback(async () => {
          try {
            const data = await task()
            setState({ data, error: false })
          } catch {
            setState((prev) => ({ data: prev.data, error: true }))
          }
        }, deps)
        useEffect(() => {
          run()
          const timer = setInterval(run, intervalMs)
          return () => clearInterval(timer)
        }, [run, intervalMs])
        return [state.data, state.error, run]
      }

      /* ---------- 侧栏卡片 ---------- */
      const StatusDot = ({ color, size = 6, offset = 1.5 }) => h('span', {
        style: {
          width: size,
          height: size,
          borderRadius: '50%',
          backgroundColor: color || T.text3,
          flex: '0 0 auto',
          alignSelf: 'center',
          transform: `translateY(${offset}px)`,
        },
      })

      /** 侧栏卡片：一行，圆点 + 名称 + 右侧数字。左右两组用同一 baseline。 */
      const Card = ({ children, style, ...rest }) => h('div', {
        ...rest,
        style: {
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'baseline',
          gap: 6,
          padding: '2px 12px 5px',
          borderRadius: T.radiusMd,
          background: CARD_BG,
          minWidth: 0,
          overflow: 'hidden',
          ...style,
        },
      }, children)

      /** 侧栏卡片容器：竖排 + 3px 间距 + 左右 2px 内缩（与 newSession 对齐）。 */
      const CardStack = ({ children }) => h('div', {
        style: { display: 'flex', flexDirection: 'column', gap: 3, padding: '0 2px 2px', minWidth: 0 },
      }, children)

      const CardName = ({ children }) => h('span', { style: { ...TYPE.h2, fontSize: 12, flex: '1 1 auto', ...TYPE.ellipsis } }, children)
      const CardValue = ({ children }) => h('span', {
        style: { display: 'flex', alignItems: 'baseline', gap: 4, flex: '0 0 auto', ...TYPE.num },
      }, children)

      /* ---------- 设置页 ---------- */
      /* 官方分区结构：flex column gap 12，h2 标题 + p 说明（说明 13 弱色），下面才是内容 */
      const Section = ({ title, description, children }) => h('div', {
        style: { display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 640, minWidth: 0 },
      },
      h('h2', { style: { margin: 0, ...TYPE.h1 } }, title),
      description ? h('p', { style: { margin: 0, ...TYPE.intro } }, description) : null,
      children)

      /** 设置卡片：官方那种 20px 圆角、深色填充、细描边。 */
      const SettingsCard = ({ children, style }) => h('div', {
        style: {
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          padding: '14px 16px',
          borderRadius: T.radiusXl,
          border: `.5px solid ${T.cardStroke}`,
          background: T.cardFill,
          minWidth: 0,
          ...style,
        },
      }, children)

      /** 左标签 + 右控件的一行。副标签行高与 TYPE.micro 对齐（11/14），复用行高就不会差 2px。 */
      const SettingRow = ({ label, hint, children }) => h('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minWidth: 0 },
      },
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
        h('span', { style: TYPE.body }, label),
        hint ? h('span', { style: { ...TYPE.micro, ...TYPE.ellipsis } }, hint) : null),
      children)

      /** 药丸开关：36×20，白色底 + 深色旋钮，与官方设置页一致。 */
      const Switch = ({ checked, onChange, title, disabled = false }) => h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked,
        disabled,
        onClick: onChange,
        title,
        style: {
          boxSizing: 'border-box',
          position: 'relative',
          flex: '0 0 auto',
          width: 36,
          height: 20,
          padding: 2,
          border: 0,
          borderRadius: 999,
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.5 : 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: checked ? 'flex-end' : 'flex-start',
          transition: 'background-color .12s ease',
          backgroundColor: checked ? T.accent : 'var(--dsw-alias-border-l3, #4a4a4d)',
        },
      }, h('span', {
        style: {
          display: 'block',
          width: 16,
          height: 16,
          borderRadius: '50%',
          backgroundColor: checked ? T.accentText : 'var(--dsw-alias-label-primary, #f9fafb)',
          transition: 'background-color .12s ease',
        },
      }))

      const Button = ({ children, onClick, variant = 'primary', disabled = false, type = 'button' }) => h('button', {
        type,
        onClick,
        disabled,
        style: {
          boxSizing: 'border-box',
          height: 36,
          padding: '0 16px',
          borderRadius: T.radiusMd,
          whiteSpace: 'nowrap',
          flex: 'none',
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.6 : 1,
          fontSize: 13,
          lineHeight: '20px',
          fontWeight: 500,
          ...(variant === 'primary'
            ? { border: 'none', background: T.accent, color: T.accentText }
            : { border: `.5px solid ${T.cardStroke}`, background: 'transparent', color: T.text1 }),
        },
      }, children)

      /** 文本输入：44px 高、12px 圆角，与官方设置字段一致。 */
      /** 输入框：与 Select / Button 同高（36px），支持单位后缀、禁用、错误态、回车提交。 */
      const Input = ({
        value,
        onChange,
        placeholder = '',
        type = 'text',
        width = 220,
        unit,
        disabled = false,
        invalid = false,
        min,
        max,
        step,
        autoFocus = false,
        onEnter,
      }) => {
        const [focused, setFocused] = useState(false)
        const border = invalid ? 'var(--dsw-alias-state-error-primary, #ff6262)' : focused ? T.text3 : T.cardStroke
        return h('div', {
          style: {
            width,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            height: 36,
            boxSizing: 'border-box',
            padding: '0 10px',
            borderRadius: T.radiusMd,
            border: `.5px solid ${border}`,
            background: T.inputFill,
            opacity: disabled ? 0.6 : 1,
            transition: 'border-color .12s ease',
          },
        },
          h('input', {
            type,
            value: value ?? '',
            placeholder,
            disabled,
            min,
            max,
            step,
            autoFocus,
            onChange: (event) => onChange?.(event.target.value),
            onFocus: () => setFocused(true),
            onBlur: () => setFocused(false),
            onKeyDown: (event) => { if (event.key === 'Enter') onEnter?.(event.target.value) },
            style: {
              flex: 1,
              minWidth: 0,
              border: 0,
              background: 'transparent',
              color: T.text1,
              fontSize: 13,
              lineHeight: '20px',
              padding: 0,
            },
          }),
          unit ? h('span', { style: { ...TYPE.micro, flex: 'none' } }, unit) : null,
        )
      }

      /** 带标签/说明的输入框（Input 的组合封装，保留旧 API）。 */
      const TextField = ({ label, hint, width = '100%', ...props }) => h('div', {
        style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
      },
      label ? h('span', { style: { fontSize: 12, lineHeight: '16px', color: T.text2 } }, label) : null,
      h(Input, { width, ...props }),
      hint ? h('span', { style: TYPE.micro }, hint) : null)

      /* ---------- 浮层 ---------- */
      /** 悬停详情卡：portal 到 body，先按估算高度定位，挂载后按实测高度夹取。 */
      function HoverCard({ rect, width = 248, estimated = 120, children }) {
        const ref = useRef(null)
        const [placement, setPlacement] = useState(() => placeNear(rect, { width, height: estimated }))
        useEffect(() => {
          const node = ref.current
          if (!node) return
          const measured = node.getBoundingClientRect().height || estimated
          setPlacement(placeNear(rect, { width, height: measured }))
        }, [rect, width, estimated])
        const node = h('div', {
          ref,
          style: {
            position: 'fixed',
            left: placement.left,
            top: placement.top,
            width,
            zIndex: 2147400000,
            background: T.cardFill,
            border: `.5px solid ${T.cardStroke}`,
            borderRadius: T.radiusXl,
            padding: '12px 14px',
            boxShadow: 'var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, .45))',
            color: T.text1,
          },
        }, children)
        return createPortal && typeof document !== 'undefined' ? createPortal(node, document.body) : node
      }

      /** 详情卡里的一行：左标题、右值。 */
      const InfoRow = ({ label, value }) => h('div', {
        style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, minWidth: 0 },
      },
      h('span', { style: { fontSize: 12, lineHeight: '18px', color: T.text2 } }, label),
      h('span', { style: { fontSize: 12, lineHeight: '18px', color: T.text1, fontVariantNumeric: 'tabular-nums' } }, value))

      /* ---------- 通用控件 ---------- */

      /** 下拉：触发器与设置输入框同高；浮层在触发器内绝对定位（不 portal），宽度与触发器一致。 */
      function Select({ value, options = [], onChange, width = 220, placeholder = '', disabled = false }) {
        const [open, setOpen] = useState(false)
        const [hover, setHover] = useState(-1)
        const ref = useRef(null)
        const current = options.find((option) => option.value === value)

        useEffect(() => {
          if (!open) return undefined
          const onDown = (event) => { if (ref.current && ref.current.contains(event.target)) return; setOpen(false) }
          const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
          document.addEventListener('mousedown', onDown)
          document.addEventListener('keydown', onKey)
          return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
          }
        }, [open])

        const trigger = {
          boxSizing: 'border-box',
          width: '100%',
          height: 36,
          padding: '0 8px 0 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          borderRadius: T.radiusMd,
          border: `.5px solid ${T.cardStroke}`,
          background: T.inputFill,
          color: T.text1,
          fontSize: 13,
          lineHeight: '20px',
          cursor: disabled ? 'default' : 'pointer',
          textAlign: 'left',
          opacity: disabled ? 0.55 : 1,
        }

        return h('div', { ref, style: { position: 'relative', width, minWidth: 0 } },
          h('button', {
            type: 'button',
            disabled,
            onClick: () => { if (disabled) return; setHover(-1); setOpen((previous) => !previous) },
            style: trigger,
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
          },
            h('span', { style: { ...TYPE.ellipsis, flex: 1, textAlign: 'left', color: current ? T.text1 : T.text2 } }, current ? current.label : placeholder),
            h('svg', {
              width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: T.text2,
              strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
              style: { flex: 'none', transition: 'transform .12s ease', transform: open ? 'rotate(180deg)' : 'none' },
            }, h('path', { d: 'M6 9l6 6 6-6' })),
          ),
          open && !disabled ? h('div', {
            role: 'listbox',
            style: {
              boxSizing: 'border-box',
              position: 'absolute',
              left: 0,
              top: 'calc(100% + 6px)',
              width,
              maxHeight: 320,
              overflowY: 'auto',
              padding: 4,
              zIndex: 40,
              background: T.cardFill,
              border: `.5px solid ${T.cardStroke}`,
              borderRadius: T.radiusMd,
              boxShadow: 'var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, .45))',
            },
          }, options.map((option, index) => h('div', {
            key: option.value,
            role: 'option',
            'aria-selected': option.value === value,
            onMouseEnter: () => setHover(index),
            onMouseLeave: () => setHover(-1),
            onClick: () => { onChange?.(option.value); setOpen(false) },
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              height: 32,
              padding: '0 10px',
              borderRadius: 8,
              fontSize: 13,
              lineHeight: '20px',
              color: T.text1,
              cursor: 'pointer',
              background: hover === index
                ? 'color-mix(in srgb, currentColor 8%, transparent)'
                : option.value === value ? 'color-mix(in srgb, currentColor 4%, transparent)' : 'transparent',
            },
          },
            h('span', { style: { ...TYPE.ellipsis } }, option.label),
            option.value === value ? h('svg', {
              width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: T.text1,
              strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
            }, h('path', { d: 'M5 13l4 4L19 7' })) : null,
          ))) : null,
        )
      }

      /** 分段切换（2~4 项）：选中项白底黑字，未选中透明，整组与输入框同高。 */
      function Segmented({ value, options = [], onChange }) {
        return h('div', {
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            height: 36,
            padding: 2,
            boxSizing: 'border-box',
            borderRadius: T.radiusMd,
            border: `.5px solid ${T.cardStroke}`,
            background: T.inputFill,
          },
        }, options.map((option) => {
          const active = option.value === value
          return h('button', {
            key: option.value,
            type: 'button',
            onClick: () => onChange?.(option.value),
            style: {
              height: 30,
              padding: '0 12px',
              border: 'none',
              borderRadius: 9,
              cursor: 'pointer',
              fontSize: 13,
              lineHeight: '20px',
              background: active ? T.accent : 'transparent',
              color: active ? T.accentText : T.text2,
              transition: 'background-color .12s ease, color .12s ease',
            },
          }, option.label)
        }))
      }

      /** 图标按钮：28×28，hover 有底色；用于行内删除、刷新等。 */
      const IconButton = ({ label, onClick, disabled = false, children }) => h('button', {
        type: 'button',
        title: label,
        'aria-label': label,
        onClick,
        disabled,
        style: {
          width: 28,
          height: 28,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: 0,
          borderRadius: 8,
          background: 'transparent',
          color: disabled ? T.text3 : T.text2,
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.6 : 1,
        },
      }, children)

      /** 指标块：上标签、下数值，用于面板顶部摘要。 */
      const StatTile = ({ label, value, hint }) => h('div', {
        style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 96 },
      },
      h('span', { style: TYPE.micro }, label),
      h('span', { style: { ...TYPE.num } }, value),
      hint ? h('span', { style: TYPE.micro }, hint) : null)

      /** 空态：居中提示，不占空容器。 */
      const EmptyState = ({ title, hint }) => h('div', {
        style: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, padding: '24px 12px', textAlign: 'center' },
      },
      h('span', { style: TYPE.body }, title),
      hint ? h('span', { style: TYPE.small }, hint) : null)

      return {
        h, T, TYPE, CARD_BG,
        clamp, placeNear, formatBytes,
        createStore, useStore, usePoll,
        Card, CardStack, CardName, CardValue, StatusDot,
        Section, SettingsCard, SettingRow, Switch, Button, Input, TextField,
        Select, Segmented, IconButton, StatTile, EmptyState,
        HoverCard, InfoRow,
      }
    }


    /* ===== kit end ===== */
    const ui = createUi(react, createPortal)
    const { h, Section, SettingsCard, SettingRow, Switch, Button, useStore, T, TYPE } = ui

    const STORAGE_KEY = 'dsh-task-ping.prefs'
    const PREFS_DEFAULTS = { enabled: true, sound: true }
    const END_WINDOW_MS = 8000

    /** 只把与默认值不同的字段写入 localStorage。 */
    function createPrefs() {
      const read = () => {
        try {
          const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
          const value = { ...PREFS_DEFAULTS }
          for (const name of Object.keys(PREFS_DEFAULTS)) {
            if (raw && typeof raw[name] === typeof PREFS_DEFAULTS[name]) value[name] = raw[name]
          }
          return value
        } catch {
          return { ...PREFS_DEFAULTS }
        }
      }
      const store = {
        value: read(),
        listeners: new Set(),
        set(next) {
          store.value = typeof next === 'function' ? next(store.value) : { ...PREFS_DEFAULTS, ...next }
          const diff = {}
          for (const name of Object.keys(PREFS_DEFAULTS)) {
            if (store.value[name] !== PREFS_DEFAULTS[name]) diff[name] = store.value[name]
          }
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(diff)) } catch {}
          for (const listener of store.listeners) listener(store.value)
        },
        patch(part) { store.set({ ...store.value, ...part }) },
        subscribe(listener) {
          store.listeners.add(listener)
          return () => { store.listeners.delete(listener) }
        },
      }
      return store
    }

    function createRuntime() {
      const store = {
        value: { last: null },
        listeners: new Set(),
        set(next) {
          store.value = next
          for (const listener of store.listeners) listener(store.value)
        },
        subscribe(listener) {
          store.listeners.add(listener)
          return () => { store.listeners.delete(listener) }
        },
      }
      return store
    }

    const prefs = createPrefs()
    const runtime = createRuntime()
    let sessionOpener = null

    function getNotificationCtor() {
      try { return typeof Notification === 'function' ? Notification : null } catch { return null }
    }

    function permissionState() {
      const Ctor = getNotificationCtor()
      return Ctor ? Ctor.permission : 'unsupported'
    }

    function recordLast(kind, ok, reason) {
      runtime.set({ last: { kind, ok, reason: reason || null, at: Date.now() } })
    }

    function openSession(targetSessionId) {
      if (typeof targetSessionId !== 'string' || targetSessionId.length === 0 || sessionOpener === null) return false
      try {
        sessionOpener(targetSessionId)
        return true
      } catch (error) {
        try { console.warn('[dsh-task-ping] open session failed', error) } catch {}
        return false
      }
    }

    function requestWindowRestore() {
      try {
        if (typeof fetch !== 'function' || typeof location === 'undefined') return
        const pending = fetch('/dsh-task-ping/api/focus', { method: 'POST' })
        if (pending && typeof pending.catch === 'function') pending.catch(() => {})
      } catch {}
    }

    function showSystemNotification(kind, title, body, sound, targetSessionId) {
      const Ctor = getNotificationCtor()
      if (!Ctor) {
        recordLast(kind, false, '当前环境不支持系统通知')
        return false
      }
      if (Ctor.permission !== 'granted') {
        recordLast(kind, false, Ctor.permission === 'denied' ? '通知权限已被拒绝' : '尚未授权通知')
        return false
      }
      try {
        const notification = new Ctor(title, { body, silent: !sound })
        notification.onclick = () => {
          if (targetSessionId) openSession(targetSessionId)
          try { window.focus() } catch {}
          requestWindowRestore()
          try { notification.close() } catch {}
        }
        recordLast(kind, true, null)
        try { console.info('[dsh-task-ping] notification', title) } catch {}
        return true
      } catch (error) {
        recordLast(kind, false, '发送失败：' + String(error?.message || error))
        try { console.warn('[dsh-task-ping] notification failed', error) } catch {}
        return false
      }
    }

    function shortSessionId(sessionId) {
      return String(sessionId || '').slice(0, 8) || '未知会话'
    }

    function sessionLabel(summary, sessionId) {
      return summary?.displayTitle || summary?.title || `会话 ${shortSessionId(sessionId)}`
    }

    function notifyCompletion(sessionId, status, summary) {
      const current = prefs.value
      if (!current.enabled) return
      if (summary?.origin === 'subagent') return
      const failed = status?.completionFailed === true
      const label = sessionLabel(summary, sessionId)
      const title = failed ? 'DSH · 任务失败' : 'DSH · 任务完成'
      const body = failed ? `${label} 执行失败，点击查看详情。` : `${label} 已结束，点击查看结果。`
      showSystemNotification('completion', title, body, current.sound, sessionId)
    }

    /**
     * 根据会话状态表判断一次后台结束。只在 running true→false 后、出现未读完成时提醒一次；
     * 手动标记未读不会触发；同一次结束的多次状态刷新由 notified 去重；正在查看的会话不会产生未读。
     */
    function createCompletionTracker(onComplete, now = () => Date.now()) {
      let previous = null
      const endedAt = new Map()
      const notified = new Set()
      const clone = (snapshot) => {
        const copy = new Map()
        for (const [sessionId, status] of snapshot) {
          copy.set(sessionId, { running: status.running, completionUnread: status.completionUnread === true })
        }
        return copy
      }
      return {
        observe(snapshot, sessionsById) {
          if (!(snapshot instanceof Map)) return
          if (previous === null) {
            previous = clone(snapshot)
            return
          }
          const at = now()
          for (const [sessionId, next] of snapshot) {
            const prev = previous.get(sessionId)
            if (!prev) continue
            if (next.running === true) {
              if (prev.running !== true) {
                endedAt.delete(sessionId)
                notified.delete(sessionId)
              }
              continue
            }
            if (prev.running === true) {
              endedAt.set(sessionId, at)
              notified.delete(sessionId)
            }
            const ended = endedAt.has(sessionId) && at - endedAt.get(sessionId) <= END_WINDOW_MS
            if (next.completionUnread === true && ended && !notified.has(sessionId)) {
              notified.add(sessionId)
              endedAt.delete(sessionId)
              onComplete(sessionId, next, sessionsById?.[sessionId] || null)
            }
            if (!ended) endedAt.delete(sessionId)
          }
          previous = clone(snapshot)
        },
        reset() {
          previous = null
          endedAt.clear()
          notified.clear()
        },
      }
    }

    function selectStatusMap(value) { return value }
    function selectSessionsById(value) { return value.byId }
    const EMPTY_STATUS = new Map()
    const EMPTY_SESSIONS = Object.freeze({})
    function useEmptyStatus() { return EMPTY_STATUS }
    function useEmptySessions() { return EMPTY_SESSIONS }

    /** 仅用于订阅全局 sessionStatus / sessions 钩子的无界面组件，挂在始终存在的侧栏 footer slot。 */
    function CompletionWatcher(props) {
      const status = (props.useSessionStatus || useEmptyStatus)(selectStatusMap)
      const sessionsById = (props.useSessions || useEmptySessions)(selectSessionsById)
      const trackerRef = react.useRef(null)
      if (trackerRef.current === null) trackerRef.current = createCompletionTracker(notifyCompletion)
      react.useEffect(() => {
        trackerRef.current.observe(status, sessionsById)
      }, [status, sessionsById])
      return null
    }

    function formatClock(at) {
      const date = new Date(at)
      const pad = (value) => String(value).padStart(2, '0')
      return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    }

    function permissionSummary(permission) {
      if (permission === 'granted') return '已授权'
      if (permission === 'denied') return '已拒绝'
      if (permission === 'unsupported') return '不支持'
      return '尚未授权'
    }

    function permissionHint(permission) {
      if (permission === 'granted') return '系统通知可以正常弹出'
      if (permission === 'denied') return '请在浏览器站点设置或系统通知设置中重新允许'
      if (permission === 'unsupported') return '当前环境不支持系统通知'
      return '尚未授权，点击右侧按钮开启'
    }

    function describeLast(last) {
      const kind = last.kind === 'test' ? '测试通知' : '任务通知'
      const clock = formatClock(last.at)
      if (last.ok) return `最近：已发送${kind} · ${clock}`
      return `最近：未发送${kind}（${last.reason || '未知原因'}） · ${clock}`
    }

    function Settings() {
      const current = useStore(prefs)
      const rt = useStore(runtime)
      const [permission, setPermission] = react.useState(permissionState())
      react.useEffect(() => {
        const refresh = () => setPermission(permissionState())
        refresh()
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        window.addEventListener('focus', refresh)
        return () => { window.removeEventListener('focus', refresh) }
      }, [])

      const authorize = () => {
        const Ctor = getNotificationCtor()
        if (!Ctor) { setPermission('unsupported'); return }
        try {
          const request = Ctor.requestPermission()
          if (request && typeof request.then === 'function') {
            request.then((result) => setPermission(result), () => setPermission(permissionState()))
          } else if (typeof request === 'string') {
            setPermission(request)
          }
        } catch {
          setPermission(permissionState())
        }
      }
      const toggleEnabled = () => {
        const next = !current.enabled
        prefs.patch({ enabled: next })
        if (next && permissionState() === 'default') authorize()
      }
      const sendTest = () => {
        showSystemNotification('test', 'DSH · 测试通知', '系统通知已开启，任务结束后会在这里提醒你。', current.sound)
      }

      return h(Section, {
        title: '任务结束通知',
        description: '会话在后台结束时发送系统通知，点击通知跳到对应会话。正在查看的会话不重复提醒，历史未读不会补发。',
      }, h(SettingsCard, null,
        h(SettingRow, { label: '启用系统通知', hint: '关闭后不再发送任何桌面通知' },
          h(Switch, { checked: current.enabled, onChange: toggleEnabled, title: '启用系统通知' })),
        h(SettingRow, { label: '播放通知提示音', hint: '由操作系统决定是否播放提示音' },
          h(Switch, {
            checked: current.sound,
            disabled: !current.enabled,
            onChange: () => prefs.patch({ sound: !current.sound }),
            title: '播放通知提示音',
          })),
        h(SettingRow, { label: '通知权限', hint: permissionHint(permission) },
          permission === 'default'
            ? h(Button, { onClick: authorize }, '开启系统通知')
            : h('span', { style: TYPE.small }, permissionSummary(permission))),
        h(SettingRow, { label: '测试通知', hint: '发送一条测试通知，确认系统和浏览器没有拦截' },
          h(Button, {
            variant: 'secondary',
            disabled: !current.enabled || permission !== 'granted',
            onClick: sendTest,
          }, '发送测试通知')),
        rt.last ? h('span', { style: { ...TYPE.micro, color: rt.last.ok ? T.text2 : T.text3 } }, describeLast(rt.last)) : null,
      ))
    }

    const inject = ['slots', 'uiWorkspace']
    function apply(ctx) {
      const workspace = ctx.uiWorkspace
      sessionOpener = (sessionId) => workspace.openSession(sessionId)
      ctx.effect(() => () => { sessionOpener = null })
      ctx.slots.inject('sidebar.footer.action', () =>
        ctx.slots.register({ id: 'task-ping', name: 'sidebar.footer.action' }, CompletionWatcher))
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register({ id: 'task-ping', name: 'settings.section', order: 60, label: () => '任务结束通知' }, Settings))
    }

    return {
      inject,
      apply,
      __internals: { createCompletionTracker, notifyCompletion, showSystemNotification, prefs, runtime, permissionState, openSession },
    }
  },
})
