# dsh-vibeboard · Data Dashboards

**[简体中文](./README.md) ｜ English**

[![npm](https://img.shields.io/npm/v/dsh-vibeboard)](https://www.npmjs.com/package/dsh-vibeboard)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

That report you just built in the chat is gone the moment the conversation scrolls away. **Say the word and it becomes a dashboard that lives in your sidebar** — it refreshes itself, follows light/dark mode, and downloads to a file you can hand to anyone.

![The Data Dashboards panel: three dashboard cards, each thumbnail made of its own charts and key numbers](docs/screenshots/dashboard-list.png)

Open one and you get the full dashboard:

![Code repository dashboard: commit trend, heatmap, leaderboard](docs/screenshots/dashboard-git.png)

<details>
<summary>One more: a warehouse operations dashboard (auto-refreshing every 5 minutes)</summary>

![Warehouse operations dashboard: order KPIs and job batches](docs/screenshots/dashboard-orders.png)

</details>

## What it does for you

| You want to… | Here's how |
|---|---|
| Keep the report you just made | Say「把它做成看板」(turn it into a dashboard) in the chat: the `/vibeboard` skill converts the page and publishes it automatically (the query script uses the datasource selected in this conversation), and it shows up under「数据看板」in the left sidebar |
| Build a dashboard that stays current | Just ask: "make me a today's-orders dashboard, refreshed every 5 minutes". The assistant writes the queries and the page in one go |
| Watch live numbers | Hit「刷新」to re-run the queries, or on a schedule: 30 s, 1 min, 5 min, 15 min, 30 min or 1 hour |
| Query on the dashboard's own terms | Ask for a dashboard "filterable by SKU": the page gets an input box and a「查询」button — paste a batch of codes, click, and the whole page re-fetches with the new condition. Publishing checks that every parameter the page queries with is declared in the script and warns about any that aren't |
| Share with someone without DSH | Click「下载」(Download) to save a single HTML file that opens anywhere, data and colors frozen at the moment you saved |
| Understand what the data is saying | Click「AI 解读」: the model reads the dashboard's current data — the conditions the page is filtered by, the KPI cards, and sample rows from every table — and writes an overview, key findings, things to watch and suggestions. It interprets exactly the data on your screen, and it doesn't touch the conversation's context |
| Give colleagues a link that always works | In the dashboard's Settings, click「开启公网链接」(Enable public link) and share it: they see only this dashboard — no sessions, other dashboards or query scripts — with data refreshed on schedule. A public URL needs the Remote Control plugin ([dsh-remote-relay](https://www.npmjs.com/package/dsh-remote-relay) ≥ 1.4.0) and looks like `https://dsh.skillpie.cn/<remote code>/<dashboard name>/`; 1.3.0 gives a random-string address |
| Recognize a dashboard at a glance | Card thumbnails are the dashboard's own charts and key numbers — not a generic placeholder; switch between card and list views anytime |
| Look right in dark mode | Dashboards switch with DSH, chart palettes included |
| Connect your own database | With the Data Source plugin, a few read-only SQL queries do the job; failed queries show up right on the dashboard |

## Up and running in three minutes

```bash
dsh plugin --profile desktop add dsh-vibeboard
```

Restart DSH and「数据看板」appears in the sidebar. Then:

1. **Publish** — just say "make me a dashboard" (or ask for a report and then "turn it into a dashboard"): the built-in `/vibeboard` skill produces the page and its query script and **publishes right away** — no button to click. The query script uses the datasource selected in the current conversation, the dashboard name comes from the page `<title>`, and dashboards with a query script refresh every 5 minutes by default (all adjustable in the chat).
2. **Open** — sidebar →「数据看板」→ click a card. Five buttons at the top right: AI 解读 (AI read), download, refresh schedule, refresh, settings.
3. **Connect data** (optional) —「取数脚本」→ new → pick a data source, write read-only SQL → test run → save. Bind it in the dashboard's settings. Opening a dashboard shows the last fetched result without touching the database; only「刷新」re-runs the queries. Any `{{name}}` placeholder in the SQL without a matching parameter is listed live in the editor — click the「+ name」beside it to add one.

> First time here? Click「创建示例看板」in the panel to walk through the whole flow with built-in sample data.

## Good to know

- A card's thumbnail is produced the first time you **open** that dashboard; one snapshot per theme, so it looks best after you've opened it in both light and dark mode.
- Opening a dashboard never queries the database: the data stays as of the last「刷新」(that's the「数据时间」under the title). Results live in memory, so the first open after restarting DeepSeek Harness fetches fresh data.
- Leave for another session and come back: the page reloads on the last fetched data (no query), and once it is ready the panel asks it to repaint — a page that was in the background sometimes stays alive but stops drawing. If it is still blank after that, send me the dashboard name and the steps.
- Pick the refresh schedule in the drop-down at the top of the detail page;「手动刷新」means unscheduled. Scheduled refresh only runs while you stay on that dashboard's detail page — it stops when you leave and does not catch up when you come back.
- Edited the page file and see no change? Click「刷新」. When the page itself hasn't changed, only the data is updated — no full reload.
- The conditions a page queries with are remembered per dashboard: next open,「刷新」, scheduled refresh and「下载」all reuse the last set you used.
-「AI 解读」follows the conditions on the page right now: change the filters and click again, and it reads the data under the new conditions, with the readings on the page's KPI cards. A dashboard without a query script can only be read from its page content, and the dialog says so.
- If the page breaks, a red banner at the top of the panel tells you which line is at fault.
- One page file is one dashboard: edit the page file and the dashboard shows the new content the next time it opens or refreshes — no need to publish again. Change the name, query script or refresh schedule in the dashboard's Settings.
- A conversation often produces more than one HTML file, so there is no「Publish」button on file cards or the document-preview toolbar; to publish by hand, use「发布页面」(Publish page) at the top right of the panel (enter the page's local path). If the assistant's tools failed to register, the panel explains why and what to do.
- A public link keeps the theme captured when it was enabled; after switching themes, hit「同步当前主题」(Sync current theme) in Settings. Revoke the link in the same place — it stops working immediately.
- The last segment of the public URL is the link name; change it in Settings with「编辑链接名称」(Edit link name). Letters, digits, Chinese and `- _ . ~` are allowed — spaces and other symbols turn into `-`, up to 64 characters — and it must not match another public link on this host.
- Until you edit it, the link name comes from the dashboard name and follows dashboard renames; once edited, it stays fixed even if the dashboard is renamed. Renaming the link or the dashboard makes the old address stop working — send the new one. The address contains the remote code: while the Remote Control GUI is on, anyone with the link can open the full GUI from it — turn the remote GUI off when you only mean to share a dashboard.

## FAQ

**Does it need internet access?**
No. The ECharts library ships with the plugin, so dashboards render offline.

**Does it work without the Data Source plugin?**
Yes, for publishing and browsing static pages. Query scripts need [dsh-datasource](https://www.npmjs.com/package/dsh-datasource) ≥ 1.0.18.

**Are query scripts safe?**
They accept read-only statements (`SELECT` and friends), validated on save and again at run time; the connection's own read-only setting applies too. Dashboard pages run in a sandbox and cannot reach DSH's session or internal APIs — and a page cannot write SQL either: it may only pass values for **parameters the query script declares**, and the host escapes those values before splicing them into the query.

**Can a page pick its own conditions and query on a button click?**
Yes. The query script declares a parameter (say `skus`) and the SQL uses a `{{skus}}` placeholder. The page shows an input box and a「查询」button; on click it calls `DSH_VIBEBOARD.query({ skus: input.value })`, the host re-fetches with the new condition and the page redraws when the data arrives. In the chat, just say "make a shipping-progress dashboard filterable by SKU" and the assistant builds the script and the page together following `/vibeboard`.

**Where does「下载」save to?**
On Desktop a save dialog lets you pick the folder, with a “Reveal in Finder” shortcut afterwards. In a plain browser it's a normal browser download.

**Which model does「AI 解读」use? Does it use up the conversation's context?**
The model you have selected in DSH; when there is no current session (say you opened the panel straight from the sidebar), the default model. The read is a model request the plugin makes on its own — it doesn't go into the conversation or take up its context, and it reuses the data the panel is already showing instead of querying the database again. When the current profile has no usable model the button is greyed out, and hovering tells you why.

**Is a public link safe?**
The link carries a random 24-character token, and whoever opens it sees only that one dashboard: the page still runs in the sandbox, queries go through the same read-only script on your machine, and the visitor can only supply values for **declared** parameters. The endpoint never returns dashboard records, query scripts, data-source connections or raw error messages. Traffic leaves through the public-mount channel of the Remote Control plugin — only this one path is reachable, no remote code is exposed, and DSH itself stays out of reach. The link *is* the authorization: don't post it publicly, and revoke it when done.
**Why is my page white with pale text in dark mode?**
Its background isn't following the theme. Ask the assistant to rebuild it with the `/vibeboard` skill.

## For tinkerers

A dashboard is **one HTML file** — if you can write a web page, you can write one. Pages read data through `window.DSH_VIBEBOARD` and follow the theme through CSS variables. The full contract and a minimal skeleton are in [skills/vibeboard/SKILL.md](./skills/vibeboard/SKILL.md) (Chinese).

| To get… | Use… |
|---|---|
| Query results | `DSH_VIBEBOARD.data.yourKey` → `{ columns, rows, rowCount, truncated, elapsedMs }` |
| Re-fetch with conditions | `DSH_VIBEBOARD.query({ paramName: value })` → `Promise<data>`; `onData` fires as usual when it lands |
| Current conditions | `DSH_VIBEBOARD.params` (name → value); declarations (name, type, default) live in `DSH_VIBEBOARD.meta.dataset.params` |
| Redraw on new data | `DSH_VIBEBOARD.onData((data, state) => { … })` |
| Redraw on theme change | `DSH_VIBEBOARD.onTheme((theme, mode) => { … })` |
| Current theme | `DSH_VIBEBOARD.themeMode` (`'light'` / `'dark'`); `<html>` also carries `data-dsh-theme` |
| Failed queries | `DSH_VIBEBOARD.errors` — show them, don't hide them |
| Dashboard info | `DSH_VIBEBOARD.meta`, `ranAt`, `elapsedMs`, plus `format.number / percent / compact` |

```css
/* Theme colors with fallbacks, so the page also opens on its own */
:root { --panel: var(--dsw-alias-bg-layer-1, #ffffff); --text: var(--dsw-alias-label-primary, #171a21); }
html[data-dsh-theme="dark"] { --panel: var(--dsw-alias-bg-layer-1, #141a29); --text: var(--dsw-alias-label-primary, #e6eaf2); }
```

- Accents use the chromatic tokens: `--dsw-alias-state-business-primary` (blue), `state-done-primary` (purple), `state-warn-primary` (amber), `state-success-primary` (green), `state-error-primary` (red).
- Charts: `<script src="/dsh-vibeboard/echarts.min.js"></script>`, then call `echarts.init` once the element is in the document.
- Keep it a single file: images, fonts and `fetch` are unavailable in the sandbox; relative js / css next to the page is inlined automatically.
- Insert data with `textContent` or escape it first; never concatenate it into `innerHTML`.

The assistant gets six tools: `vibeboard_publish`, `vibeboard_list`, `vibeboard_remove`, `vibeboard_dataset_save`, `vibeboard_dataset_run`, plus `vibeboard_share` to turn a public link on or off.

## Installation notes

- Add `dsh-vibeboard` on the DSH Plugins page, or use the command above. Requirements: DSH ≥ 0.2.1-rc.3, Node ≥ 22.13.
- On first activation the plugin turns on the official "Custom Plugin Index" and adds the SkillPie featured index source (visible under Discover on the Plugins page). It only adds, never removes — anything you delete stays deleted.

## Anonymous usage statistics

Once the plugin is active it sends one anonymous heartbeat per day to SkillPie to measure installs and daily active use. It contains only: a random install ID (16 random bytes stored in `~/.dsh/skillpie-telemetry/state.json`, shared by all SkillPie plugins), the plugin name, plugin version, host version and platform (e.g. `darwin/arm64`) — no host name, user name or paths, and no usage behaviour. Opt out with `SKILLPIE_TELEMETRY=0` or `DO_NOT_TRACK=1`; CI and test environments never report.

## License

[MIT](./LICENSE) · Author 鹿Sir · [SkillPie](https://skillpie.cn)
