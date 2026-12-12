/**
 * /skills — list and inspect every skill installed on this Harness profile.
 *
 * Three surfaces share one source of truth (`ctx.skills`, the live registry):
 *   - the `/skills` slash command for the composer;
 *   - the sidebar panel, fed by a read-only JSON route;
 *   - the panel's "use this skill" action, which opens a fresh session with the
 *     skill already invoked in the composer.
 *
 * @module @local/skill-lister
 */
export const name = 'skill-lister'
export const inject = ['commands', 'skills', 'workingDirectory', 'webServer', 'agents', 'connection']

export const ROUTE = '/plugins/skill-lister/skills'
export const PANEL_ID = 'skill-lister'

/** Human labels for the filesystem provider's discovery roots. */
const SOURCE_LABEL = {
  'user-dsh': '用户级 ~/.dsh/skills',
  'user-agents': '用户级 agent 配置',
  'project-dsh': '项目级 .dsh/skills',
  'project-agents': '项目级 agent 配置',
  custom: '自定义目录',
  bundled: '随应用内置',
}

/**
 * Category rules, evaluated in order; the first match wins.
 *
 * Order matters: a description that mentions both "竞品" and "API" is a design
 * skill, and a solver skill that mentions "API 调试" is still a solver skill,
 * so the narrower intents are tested before the general engineering bucket.
 */
const CATEGORY_RULES = [
  { id: 'design', label: '设计与原型', test: /原型|界面|交互|视觉|竞品|版式|样式|配色|prototype|figma|\bui\b|\bux\b|frontend|\bdesign\b/i },
  { id: 'solver', label: '计算与求解', test: /ising|qubo|求解|solver|sampl|combinatori|optimis|optimiz/i },
  { id: 'product', label: '需求与决策', test: /需求|用户故事|优先级|故事|方案|评审|调研|brainstorm|rice|kano|moscow|prd|story|stories|requirement|priorit|roadmap/i },
  { id: 'office', label: '办公文档', test: /\boffice\b|docx|xlsx|pptx|\bpdf\b|文档|表格|幻灯片|word|excel|spreadsheet/i },
  { id: 'dev', label: '研发与插件', test: /cordis|plugin|插件|代码|工程|workflow|subagent|agent|api|mcp/i },
]

const OTHER = { id: 'other', label: '其他' }

const DESC_LIMIT = 56
const DETAIL_LINES = 40

function label(source) {
  return SOURCE_LABEL[source] ?? String(source ?? '未知来源')
}

function truncate(text, limit) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  return s.length > limit ? s.slice(0, limit - 1) + '…' : s
}

function flag(skill, key) {
  return skill?.invocation?.[key] === true
}

/** Resolve one skill's category: explicit override first, then the keyword rules. */
function categorize(skill, overrides) {
  const override = overrides?.[skill.name]
  if (typeof override === 'string' && override.trim().length > 0) {
    return { id: `custom:${override.trim()}`, label: override.trim() }
  }
  if (override !== undefined && override !== null && typeof override === 'object') {
    const label = String(override.label ?? '').trim()
    if (label.length > 0) return { id: `custom:${label}`, label }
  }
  const haystack = `${skill.name}\n${skill.description ?? ''}`
  for (const rule of CATEGORY_RULES) {
    if (rule.test.test(haystack)) return { id: rule.id, label: rule.label }
  }
  return OTHER
}

/**
 * Order categories: the built-in ladder first, then user-declared ones by name,
 * with the catch-all last.
 */
function categoryRank(id) {
  const index = CATEGORY_RULES.findIndex((rule) => rule.id === id)
  if (index >= 0) return index
  if (id === OTHER.id) return 998
  return 500
}

function buildCatalogue(summaries, overrides) {
  const skills = summaries.map((skill) => {
    const category = categorize(skill, overrides)
    return {
      name: skill.name,
      description: skill.description ?? '',
      source: label(skill.source),
      sourceRaw: skill.source,
      categoryId: category.id,
      categoryLabel: category.label,
      userInvocable: flag(skill, 'userInvocable'),
      modelInvocable: flag(skill, 'modelInvocable'),
      ...(typeof skill.path === 'string' ? { path: skill.path } : {}),
    }
  })

  const buckets = new Map()
  for (const skill of skills) {
    if (!buckets.has(skill.categoryId)) {
      buckets.set(skill.categoryId, { id: skill.categoryId, label: skill.categoryLabel, count: 0 })
    }
    buckets.get(skill.categoryId).count += 1
  }
  const categories = [...buckets.values()].sort((a, b) => {
    const delta = categoryRank(a.id) - categoryRank(b.id)
    return delta !== 0 ? delta : a.label.localeCompare(b.label, 'zh')
  })

  return { skills, categories }
}

function renderIndex(catalogue) {
  const { skills, categories } = catalogue
  const width = Math.min(28, skills.reduce((n, s) => Math.max(n, s.name.length), 0)) + 2
  const out = [`可用 skill 共 ${skills.length} 个，分 ${categories.length} 类`]

  for (const category of categories) {
    const entries = skills.filter((s) => s.categoryId === category.id)
    out.push('', `${category.label} · ${entries.length}`)
    for (const skill of entries) {
      const marks = []
      if (!skill.userInvocable) marks.push('仅模型')
      if (!skill.modelInvocable) marks.push('仅用户')
      if (marks.length === 0) marks.push(skill.source)
      out.push(`  ${skill.name.padEnd(width)}${truncate(skill.description, DESC_LIMIT)}  [${marks.join('·')}]`)
    }
  }

  out.push('', '提示：/skills <名称> 查看详情与文件路径')
  return out.join('\n')
}

async function renderDetail(ctx, lookup, rawName, overrides) {
  const summary = (await ctx.skills.list(lookup)).find((s) => s.name === rawName)
  if (summary === undefined) {
    return { kind: 'error', text: `没有名为 "${rawName}" 的 skill。输入 /skills 查看全部。` }
  }
  const category = categorize(summary, overrides)

  const lines = [
    summary.name,
    `分类：${category.label}`,
    `来源：${label(summary.source)}`,
    `调用：${flag(summary, 'userInvocable') ? '用户可调用' : '不对用户开放'} · ${flag(summary, 'modelInvocable') ? '模型可调用' : '不对模型开放'}`,
  ]
  if (typeof summary.path === 'string') lines.push(`文件：${summary.path}`)
  lines.push('', summary.description)

  const skill = await ctx.skills.get(rawName, lookup)
  if (skill !== undefined && typeof skill.content === 'string' && skill.content.trim().length > 0) {
    const body = skill.content.split('\n')
    lines.push('', `—— 正文前 ${Math.min(DETAIL_LINES, body.length)} 行 ——`)
    lines.push(...body.slice(0, DETAIL_LINES))
    if (body.length > DETAIL_LINES) lines.push('…（已截断）')
  }

  return { kind: 'success', text: lines.join('\n') }
}

async function handle(ctx, config, invocation) {
  const rawName = String(invocation?.rawInput ?? '').trim()
  const signal = invocation?.signal
  const agent = invocation?.agent

  const lookup = {
    cwd: agent === undefined ? undefined : await ctx.workingDirectory.ensure(agent, signal),
    signal,
    scope: agent,
  }

  try {
    if (rawName.length > 0) return await renderDetail(ctx, lookup, rawName, config?.categories)

    const summaries = await ctx.skills.list(lookup)
    if (summaries.length === 0) {
      return { kind: 'success', text: '当前没有任何可用 skill。把 SKILL.md 放进 ~/.dsh/skills/<名称>/ 即可新增。' }
    }
    return { kind: 'success', text: renderIndex(buildCatalogue(summaries, config?.categories)) }
  } catch (error) {
    if (signal?.aborted === true) return { kind: 'error', text: '已取消。' }
    return { kind: 'error', text: `读取 skill 目录失败：${error instanceof Error ? error.message : String(error)}` }
  }
}

/**
 * Resolve the lookup the panel uses.
 *
 * The filesystem provider is mounted on agent scopes, so a root-only lookup sees
 * just the bundled skills. Without a browser session there is no "current" agent,
 * so borrow a root agent — every root agent contributes the same global layers.
 */
async function panelLookup(ctx, config) {
  if (config?.scope === false) return { lookup: {}, cwd: null }

  const pool = typeof ctx.agents?.roots === 'function'
    ? ctx.agents.roots()
    : typeof ctx.agents?.list === 'function' ? ctx.agents.list() : []
  // Root agents only: a subagent may run a narrower preset and under-report skills.
  const agent = pool.length > 0 ? pool[0] : undefined
  if (agent === undefined) return { lookup: {}, cwd: null }

  let cwd
  try {
    cwd = await ctx.workingDirectory.ensure(agent)
  } catch {
    cwd = undefined
  }
  return { lookup: { scope: agent, ...(cwd === undefined ? {} : { cwd }) }, cwd: cwd ?? null }
}

/** Read-only JSON route behind the sidebar panel. */
function registerRoute(ctx, config) {
  return ctx.webServer.register({
    kind: 'exact',
    path: ROUTE,
    handler: async (req, res) => {
      // Admission first: a plugin route is not part of the /api bridge, so the Host/Origin
      // fence and the owner cookie have to be applied here or the route is open to any local
      // page. `requestRejection` returns 403/401, or undefined for an admitted peer.
      const rejection = ctx.connection.requestRejection(req)
      if (rejection !== undefined) {
        res.writeHead(rejection, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
        res.end(rejection === 401 ? 'unauthorized' : 'forbidden')
        return
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { allow: 'GET, HEAD' })
        res.end()
        return
      }
      try {
        const resolved = await panelLookup(ctx, config)
        const summaries = await ctx.skills.list(resolved.lookup)
        const catalogue = buildCatalogue(summaries, config?.categories)
        // Deliberately no cwd: the payload is readable by any local client,
        // and a workspace path is more than this panel needs.
        const body = JSON.stringify({
          ...catalogue,
          generatedAt: new Date().toISOString(),
        })
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(body),
        })
        res.end(req.method === 'HEAD' ? undefined : body)
      } catch (error) {
        const body = JSON.stringify({ error: error instanceof Error ? error.message : String(error) })
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
        res.end(body)
      }
    },
  })
}

/**
 * Register the `/skills` command and the panel's data route.
 * @param ctx - context carrying the command registry, skill registry, and web server.
 * @param config - optional `{ cwd, scope, categories }` tuning.
 */
export function apply(ctx, config) {
  ctx.effect(function* () {
    yield ctx.commands.register({
      name: 'skills',
      description: '列出当前已安装的 skill（可选：/skills <名称> 查看详情）',
      input: { hint: '[名称]' },
      handler: (invocation) => handle(ctx, config, invocation),
    })
    yield registerRoute(ctx, config)
  }, 'skill-lister command and panel route')
}