# dsh-skill-lister

Browse, search and launch the skills installed on a DeepSeek Harness profile.

Other skill UIs stop at the picker: a slash menu that lists names. This plugin answers the questions you actually have — *what is installed, what does each one do, where does it live, and can I start using it right now* — from one panel, without leaving the app.

| | |
|---|---|
| **Sidebar panel** | A 「技能清单」 entry in the left rail opens a full-page view of every installed skill. |
| **Categories** | Skills are grouped by purpose (design, requirements, office, research…) with filter chips and a live search box. |
| **`/skills` command** | Type it in the composer for a text listing; `/skills <name>` prints one skill's source, permissions, path and the first 40 lines of its body. |
| **One-click chat** | 「用它对话」 on any row opens a fresh session with `/skill-name` already in the composer, so you just type your question. |
| **Live registry** | Reads `ctx.skills`, the same registry the agent uses, so every provider shows up — user, project, bundled and plugin-registered runtime skills. |

## Install

```sh
dsh plugin --profile web add dsh-skill-lister
```

From a GitHub checkout instead:

```sh
dsh plugin --profile web add github:qianziananfeng-lab/dsh-skill-lister
```

Then restart `dsh web` (a new bundle only activates on a fresh host module generation), or use the in-app plugin manager, which reports whether the change is live.

No dependencies, no build step: the package is plain ESM plus one browser module.

## Use

- **Panel** — click 「技能清单」 in the left rail.
- **Command** — `/skills`, or `/skills alpha-design` for one entry.
- **Start a chat** — click 「用它对话」 on any row.

## Configuration

Everything is optional. Add a `config` block to the patch row (or set it in the plugin manager):

```yaml
- id: skill-lister
  name: dsh-skill-lister
  config:
    # Override a skill's category. A plain string is used as the label.
    categories:
      alpha-design: 我的最爱
      beta-solver: { label: 求解 }
    # false = show only the root skill layer (bundled skills only).
    scope: true
```

Categories are otherwise derived from each skill's name and description with an ordered keyword rule set. The built-in buckets are **设计与原型 / 计算与求解 / 需求与决策 / 办公文档 / 研发与插件**, with an 「其他」 catch-all last.

## Access control

The panel's JSON route is a plugin route, not an `/api` bridge route, so it applies the Harness admission check itself: `ctx.connection.requestRejection(req)` before reading anything. Untrusted hosts and cross-site origins get 403; a trusted host without the owner cookie gets 401. The plugin requires the `connection` service in `inject`, so a Harness without it leaves the plugin inactive rather than serving the route unguarded.

## How it reads skills

The panel's data route (`GET /plugins/skill-lister/skills`) calls `ctx.skills.list()` with a root agent's scope. That detail matters: the filesystem skill provider is mounted on agent scopes, so a scope-less lookup returns only the bundled skills and silently hides everything the user installed. Root agents are preferred over subagents, which may run a narrower preset.

The panel therefore reflects *one* agent's view. If two sessions run different presets, the 「自定义目录」 group can differ slightly between them — the panel says so rather than pretending the list is global.

## Requirements

Tested against `dsh` 0.2.1-rc.4 (the version shipping with the desktop app at the time of writing). It uses only long-standing Harness services: `commands`, `skills`, `workingDirectory`, `agents`, `webServer` on the host, and the `slots` client service plus the `sidebar.panellist` / `main` slots.

## License

MIT