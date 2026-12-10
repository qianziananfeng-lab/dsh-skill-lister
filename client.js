window.__ModuleLoader__.load({
  id: 'dsh-skill-lister',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const ROUTE = '/plugins/skill-lister/skills'
    const PANEL_ID = 'skill-lister'

    const C = {
      text: 'var(--dsw-alias-label-primary, #1b1f27)',
      text2: 'var(--dsw-alias-label-secondary, #5d6674)',
      text3: 'var(--dsw-alias-label-tertiary, #93a0b4)',
      border: 'var(--dsw-alias-border-l2, #e3e6ec)',
      card: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      hover: 'var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,0.04))',
      accent: 'var(--dsw-alias-state-business-primary, #3b6ef0)',
      danger: 'var(--dsw-alias-state-error-primary, #d93f3f)',
    }

    const mono = 'ui-monospace, SFMono-Regular, Menlo, monospace'

    function useSkills() {
      const [state, setState] = React.useState({ status: 'loading', skills: [], categories: [], error: null })
      const [tick, setTick] = React.useState(0)

      React.useEffect(() => {
        const ctrl = new AbortController()
        setState((prev) => ({ ...prev, status: 'loading', error: null }))
        fetch(ROUTE, { signal: ctrl.signal, headers: { accept: 'application/json' } })
          .then(async (res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const body = await res.json()
            if (body.error) throw new Error(body.error)
            setState({
              status: 'ready',
              skills: body.skills ?? [],
              categories: body.categories ?? [],
              error: null,
            })
          })
          .catch((error) => {
            if (ctrl.signal.aborted) return
            setState({ status: 'error', skills: [], categories: [], error: error.message ?? String(error) })
          })
        return () => ctrl.abort()
      }, [tick])

      return [state, () => setTick((n) => n + 1)]
    }

    function Badge({ children, tone }) {
      return h('span', {
        style: {
          fontSize: 11,
          lineHeight: '18px',
          padding: '0 7px',
          borderRadius: 999,
          border: `1px solid ${tone === 'accent' ? C.accent : C.border}`,
          color: tone === 'accent' ? C.accent : C.text3,
          background: 'transparent',
          whiteSpace: 'nowrap',
        },
      }, children)
    }

    function LaunchButton({ onClick }) {
      const [hover, setHover] = React.useState(false)
      return h('button', {
        onClick,
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        title: '新开一个会话，并把这个 skill 填进输入框',
        style: {
          flex: 'none',
          alignSelf: 'flex-start',
          marginTop: 2,
          padding: '5px 11px',
          fontSize: 12,
          lineHeight: 1.5,
          font: 'inherit',
          fontFamily: 'inherit',
          borderRadius: 7,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
          border: `1px solid ${hover ? C.accent : C.border}`,
          background: hover ? 'transparent' : C.card,
          color: hover ? C.accent : C.text2,
        },
      }, '用它对话')
    }

    function Row({ skill, launchSkill, onNotice }) {
      const [copied, setCopied] = React.useState(false)

      const copyable = typeof skill.path === 'string'
      const onPath = () => {
        if (!copyable) return
        navigator.clipboard.writeText(skill.path).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 900)
        }, () => {})
      }

      return h('div', {
        style: { padding: '12px 14px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 12 },
        onMouseEnter: (e) => { e.currentTarget.style.background = C.hover },
        onMouseLeave: (e) => { e.currentTarget.style.background = 'transparent' },
      },
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          h('code', { style: { fontFamily: mono, fontSize: 13, fontWeight: 600, color: C.text } }, skill.name),
          !skill.userInvocable ? h(Badge, { children: '仅模型' }) : null,
          !skill.modelInvocable ? h(Badge, { children: '仅用户' }) : null,
          h(Badge, { children: skill.source })),
        h('div', { style: { marginTop: 6, fontSize: 13, lineHeight: 1.6, color: C.text2 } },
          skill.description || '（无描述）'),
        copyable ? h('div', {
          onClick: onPath,
          title: '点击复制路径',
          style: {
            marginTop: 6, fontFamily: mono, fontSize: 11.5, color: C.text3,
            wordBreak: 'break-all', cursor: 'pointer',
          },
        }, copied ? '已复制' : skill.path) : null),
      h(LaunchButton, {
        onClick: () => {
          const result = launchSkill(skill.name)
          if (result && result.ok === false) onNotice(result.message)
        },
      }))
    }

    function Section({ title, count, children }) {
      return h('section', { style: { marginBottom: 22 } },
        h('div', {
          style: {
            display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12, fontWeight: 600,
            color: C.text3, letterSpacing: 0.2, margin: '0 0 6px 2px',
          },
        },
        h('span', null, title),
        h('span', { style: { fontWeight: 400 } }, `· ${count}`)),
        h('div', {
          style: { background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' },
        }, children))
    }

    function SkillPanel(props) {
      const launchSkill = typeof props?.launchSkill === 'function'
        ? props.launchSkill
        : () => ({ ok: false, message: '该动作不可用' })
      const [state, refresh] = useSkills()
      const [query, setQuery] = React.useState('')
      const [active, setActive] = React.useState('*')
      const [notice, setNotice] = React.useState(null)

      const notify = React.useCallback((message) => {
        setNotice(message)
        setTimeout(() => setNotice(null), 3200)
      }, [])

      const view = React.useMemo(() => {
        const q = query.trim().toLowerCase()
        const keep = state.skills.filter((s) => {
          if (active !== '*' && s.categoryId !== active) return false
          if (q.length === 0) return true
          return s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q)
        })
        const order = new Map(state.categories.map((c, i) => [c.id, i]))
        const groups = new Map()
        for (const skill of keep) {
          if (!groups.has(skill.categoryId)) {
            groups.set(skill.categoryId, { label: skill.categoryLabel, items: [] })
          }
          groups.get(skill.categoryId).items.push(skill)
        }
        const list = [...groups.entries()].sort((a, b) => {
          const ai = order.has(a[0]) ? order.get(a[0]) : 999
          const bi = order.has(b[0]) ? order.get(b[0]) : 999
          return ai - bi
        })
        return { list, total: keep.length }
      }, [state.skills, state.categories, query, active])

      const chips = [{ id: '*', label: '全部', count: state.skills.length }, ...state.categories]

      const content = h('div', {
        style: { maxWidth: 920, margin: '0 auto', padding: '28px 32px 48px', color: C.text },
      },
      h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 16, marginBottom: 18 } },
        h('div', { style: { flex: 1 } },
          h('h1', { style: { margin: 0, fontSize: 20, fontWeight: 600, lineHeight: 1.4 } }, '技能清单'),
          h('div', { style: { marginTop: 4, fontSize: 12.5, color: C.text3 } },
            state.status === 'ready'
              ? `${state.skills.length} 个 skill · ${state.categories.length} 类`
              : state.status === 'loading' ? '读取中…' : '读取失败')),
        h('button', {
          onClick: refresh,
          disabled: state.status === 'loading',
          style: {
            border: `1px solid ${C.border}`, background: 'transparent',
            color: state.status === 'loading' ? C.text3 : C.text2,
            borderRadius: 8, padding: '6px 12px', fontSize: 12.5,
            cursor: state.status === 'loading' ? 'default' : 'pointer', font: 'inherit',
          },
        }, '刷新')),

      h('input', {
        value: query,
        onChange: (e) => setQuery(e.target.value),
        placeholder: '搜索名称或用途，例如：原型、竞品、优先级',
        style: {
          width: '100%', boxSizing: 'border-box', padding: '9px 12px', fontSize: 13.5,
          color: C.text, background: C.card, border: `1px solid ${C.border}`,
          borderRadius: 9, outline: 'none', marginBottom: 14, font: 'inherit',
        },
      }),

      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 22 } },
        chips.map((c) => h('button', {
          key: c.id,
          onClick: () => setActive(c.id),
          style: {
            padding: '5px 11px', fontSize: 12.5, font: 'inherit',
            borderRadius: 999, cursor: 'pointer', whiteSpace: 'nowrap',
            border: `1px solid ${active === c.id ? C.accent : C.border}`,
            background: active === c.id ? 'transparent' : C.card,
            color: active === c.id ? C.accent : C.text2,
          },
        }, `${c.label} ${c.count}`))),

      notice ? h('div', {
        style: {
          marginBottom: 16, padding: '9px 12px', borderRadius: 8,
          border: `1px solid ${C.border}`, background: C.card, fontSize: 12.5, color: C.text2,
        },
      }, notice) : null,

      state.status === 'error'
        ? h('div', {
            style: {
              padding: '14px 16px', borderRadius: 10, border: `1px solid ${C.border}`,
              color: C.text2, fontSize: 13, lineHeight: 1.7,
            },
          },
          h('div', { style: { color: C.danger, marginBottom: 4 } }, `读取失败：${state.error}`),
          '若刚更新过插件，重启 DSH 后再试。')
        : state.status === 'loading' && state.skills.length === 0
        ? h('div', { style: { padding: '40px 0', textAlign: 'center', color: C.text3, fontSize: 13 } }, '读取中…')
        : view.total === 0
        ? h('div', { style: { padding: '40px 0', textAlign: 'center', color: C.text3, fontSize: 13 } }, '没有匹配的 skill。')
        : view.list.map(([id, group]) => h(Section, { key: id, title: group.label, count: group.items.length },
            group.items.map((skill) => h(Row, {
              key: skill.name, skill, launchSkill, onNotice: notify,
            })))),

      h('div', { style: { marginTop: 28, fontSize: 11.5, color: C.text3, lineHeight: 1.7 } },
        '点「用它对话」会新建会话并把 /技能名 填进输入框，接着写你的问题即可。',
        '「自定义目录」指 agent 预设或配置额外挂载的技能，随所选 agent 略有差异。'))

      // The centre column is a clipped flex box (`overflow:hidden`), so a page in the
      // `main` slot owns its own scrolling; without this the list is cut off at the fold.
      return h('div', {
        style: {
          height: '100%',
          minHeight: 0,
          flex: '1 1 auto',
          overflowY: 'auto',
          overflowX: 'hidden',
          boxSizing: 'border-box',
        },
      }, content)
    }

    function SidebarIcon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('path', { d: 'M4 6h10M4 11h7M4 16h9' }),
      h('circle', { cx: 16.5, cy: 15.5, r: 4 }),
      h('path', { d: 'M19.5 18.5 22 21' }))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        /**
         * Open a fresh session with `/name` pre-filled in the composer.
         * Falls back to copying the invocation when the workspace navigation
         * service is unavailable, so the action never dies silently.
         */
        function launchSkill(skillName) {
          const prompt = `/${skillName} `
          const nav = ctx.get('uiWorkspace')
          if (nav !== undefined && typeof nav.startSession === 'function') {
            try {
              nav.startSession(undefined, { prompt, whenDraftExists: 'replace' })
              return { ok: true }
            } catch (error) {
              return { ok: false, message: `新建会话失败：${error?.message ?? error}` }
            }
          }
          try {
            navigator.clipboard.writeText(prompt)
            return { ok: false, message: `未找到会话导航服务，已复制 ${prompt.trim()}，请新建会话后粘贴。` }
          } catch {
            return { ok: false, message: '未找到会话导航服务；请手动新建会话并输入 /' + skillName }
          }
        }

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 5,
          label: '技能清单',
        }, SidebarIcon))

        ctx.slots.inject('main', function* () {
          yield ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
            inject: () => ({ launchSkill }),
          }, SkillPanel)
        })
      },
    }
  },
})