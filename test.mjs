// Offline harness for both halves of the plugin, before installing.
// Fixtures are synthetic: no local paths, no real skill names.
import { apply, inject, name, ROUTE } from './index.js'

const S = (over) => ({
  provider: 'skill-filesystem',
  invocation: { modelInvocable: true, userInvocable: true },
  ...over,
})

const SKILLS = [
  S({ name: 'alpha-design', description: 'Builds a clickable single-file HTML prototype from a rough idea.', source: 'user-dsh', path: '/Users/example/.dsh/skills/alpha-design/SKILL.md' }),
  S({ name: 'beta-solver', description: 'Models combinatorial optimisation problems as QUBO/Ising and solves them.', source: 'user-dsh', path: '/Users/example/.dsh/skills/beta-solver/SKILL.md' }),
  S({ name: 'gamma-demand', description: 'Turns a business idea into user stories with acceptance criteria.', source: 'user-dsh', path: '/Users/example/.dsh/skills/gamma-demand/SKILL.md' }),
  S({ name: 'delta-office', description: 'Create, read, edit and validate Word documents (.docx).', source: 'bundled' }),
  S({ name: 'epsilon-dev', description: 'Designs and reviews a cordis plugin bundle.', source: 'custom', path: '/opt/shared/skills/epsilon-dev/SKILL.md' }),
  S({ name: 'zeta-plain', description: 'A miscellaneous helper with no clear domain.', source: 'custom' }),
  S({ name: 'internal-skill', description: 'Only the model may call this one.', source: 'custom', invocation: { modelInvocable: true, userInvocable: false } }),
]

const captured = { command: undefined, route: undefined }

const ctx = {
  effect(gen) {
    const it = gen()
    while (!it.next().done) { /* drain disposers */ }
    return () => {}
  },
  commands: { register(def) { captured.command = def; return () => {} } },
  workingDirectory: { ensure: async () => '/workspace/project' },
  skills: {
    async list() { return SKILLS },
    async get(n) {
      const s = SKILLS.find((x) => x.name === n)
      return s ? { ...s, content: '# Title\nbody line' } : undefined
    },
  },
  webServer: { register(route) { captured.route = route; return () => {} } },
  agents: { roots: () => [{ id: 'root-agent' }], list: () => [{ id: 'sub-agent' }] },
  connection: {
    // 默认放行；测试里可切换成拒绝
    requestRejection: () => undefined,
  },
}

const assert = (cond, msg) => console.log(cond ? `  ok  ${msg}` : `  FAIL ${msg}`)

console.log('module:', name, '| inject:', inject.join(', '))
apply(ctx, {})

// ---- slash command ----
const run = (rawInput) => captured.command.handler({ agent: {}, rawInput })
const index = await run('')
console.log('\n----- /skills -----')
console.log(index.text.split('\n').slice(0, 6).join('\n'), '\n...')
assert(index.kind === 'success' && index.text.includes('beta-solver'), 'command lists fixtures')

const detail = await run('beta-solver')
console.log('\n----- /skills beta-solver -----')
console.log(detail.text.split('\n').slice(0, 3).join('\n'))

// ---- panel route ----
const call = async () => {
  const res = {
    code: 0, headers: {}, body: undefined,
    writeHead(code, headers = {}) { this.code = code; this.headers = headers },
    end(body) { this.body = body },
  }
  await captured.route.handler({ method: 'GET', url: ROUTE }, res)
  return res
}

const res = await call()
const payload = JSON.parse(res.body)

console.log('\n----- route -----')
console.log('status:', res.code, '| skills:', payload.skills.length, '| categories:', payload.categories.map((c) => `${c.label}(${c.count})`).join(' '))

console.log('\n分类结果:')
for (const c of payload.categories) {
  console.log(`  ${c.label.padEnd(6)} ${payload.skills.filter((s) => s.categoryId === c.id).map((s) => s.name).join(', ')}`)
}

console.log('\n断言:')
assert(payload.categories.at(-1).id === 'other', 'catch-all category ranks last')
assert(payload.skills.find((s) => s.name === 'beta-solver').categoryId === 'solver', 'solver keyword wins over engineering')
assert(payload.skills.find((s) => s.name === 'alpha-design').categoryId === 'design', 'design by name')
assert(payload.skills.find((s) => s.name === 'gamma-demand').categoryId === 'product', 'demand/story words map to product')
assert(payload.skills.find((s) => s.name === 'epsilon-dev').categoryId === 'dev', 'plugin/cordis words map to dev')
assert(payload.skills.every((s) => typeof s.categoryId === 'string'), 'every entry is categorised')
assert(!('cwd' in payload), 'payload carries no working directory')

// admission gate: unauthenticated request must not reach the data
const original = ctx.connection.requestRejection
ctx.connection.requestRejection = () => 401
const denied = await call()
assert(denied.code === 401 && denied.body === 'unauthorized', 'unadmitted request is rejected with 401')
ctx.connection.requestRejection = () => 403
const forbidden = await call()
assert(forbidden.code === 403, 'cross-origin/host mismatch is rejected with 403')
ctx.connection.requestRejection = original

// custom category override
const captured2 = {}
apply({ ...ctx, webServer: { register(route) { captured2.route = route; return () => {} } } },
  { categories: { 'zeta-plain': 'My favourites' } })
const res2 = { code: 0, body: undefined, writeHead(c) { this.code = c }, end(b) { this.body = b } }
await captured2.route.handler({ method: 'GET', url: ROUTE }, res2)
const p2 = JSON.parse(res2.body)
assert(p2.skills.find((s) => s.name === 'zeta-plain').categoryLabel === 'My favourites', 'config override applies')

// ---- client module ----
const el = (type, props, ...kids) => ({ type, props, kids })
const started = []
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: () => Promise.resolve() } }, configurable: true, writable: true })
globalThis.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      console.log('\n----- client -----')
      const React = {
        createElement: el,
        useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
        useEffect: () => {},
        useMemo: (fn) => fn(),
        useCallback: (fn) => fn,
      }
      const mod = factory((spec) => {
        if (spec === 'react') return React
        throw new Error(`unexpected require: ${spec}`)
      })
      const regs = []
      const slots = {
        inject(_key, fn) {
          const out = fn()
          if (out && typeof out.next === 'function') while (!out.next().done) { /* drain */ }
        },
        register(options, component) { regs.push({ options, component }); return () => {} },
      }
      mod.apply({ get: (svc) => svc === 'uiWorkspace' ? { startSession: (ws, opts) => started.push({ ws, opts }) } : undefined, slots })

      const main = regs.find((r) => r.options.name === 'main')
      console.log('module id:', id, '| slots:', regs.map((r) => r.options.name).join(', '))
      assert(regs[0].options.id === main.options.key, 'sidebar entry and page share one id')

      const props = main.options.inject()
      props.launchSkill('alpha-design')
      assert(started[0]?.opts.prompt === '/alpha-design ' && started[0]?.opts.whenDraftExists === 'replace', 'launch pre-fills the composer')

      const page = main.component({ launchSkill: props.launchSkill })
      assert(page.props.style.overflowY === 'auto', 'panel owns its scrolling')
    },
  },
}
await import('./client.js')
console.log('\ndone')
