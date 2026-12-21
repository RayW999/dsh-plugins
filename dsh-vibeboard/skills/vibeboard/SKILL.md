---
name: vibeboard
description: 制作、转换并发布「数据看板」页面：把已有结果或新需求变成「取数脚本 + HTML 页面」，通过 window.DSH_VIBEBOARD 取数、跟随宿主明暗主题，并发布到左侧栏「数据看板」。
whenToUse: 当用户要求制作、修改、转换看板、仪表盘、报表、可视化 HTML 页面，或要求把页面发布到数据看板、给页面绑定取数脚本时使用；用户输入 /vibeboard 时必定使用。
---

# 数据看板（技能 `/vibeboard`）

「数据看板」是 DSH 左侧栏里的一个入口。一个看板 = **一张 HTML 页面** +（可选的）**一个取数脚本**。
发布后，用户在面板里打开它，点「刷新」才重新取数（打开时直接看上一次取回的数据，不查库），也可以设置定时刷新（只在用户停留在这张看板的详情页时生效）。

你负责产出这两样东西并发布：

| 东西 | 是什么 | 怎么保存 |
| --- | --- | --- |
| 取数脚本 dataset | 一个数据源连接 + 若干条**只读** SQL，每条有一个 `key` | `vibeboard_dataset_save` |
| 页面 | 单文件 HTML，从 `window.DSH_VIBEBOARD.data[key]` 读数据 | 写到工作目录，`vibeboard_publish` 发布 |

## 先判断用户要哪条流程

读完用户的话，按下面的顺序判断，不要反问已经说清楚的事情。

### 流程 A：转换已有结果（「把刚才的页面/结果做成看板」）

1. **找素材**：对话里已交付的 HTML 文件卡、工作目录里的页面、刚跑过的 SQL 与结果集。页面路径取文件卡「打开」按钮里的绝对路径，或用户给的路径。
2. **归类素材**：
   - 页面里的数据是写死的、来自 `fetch`、来自本地 JSON / CSV → 需要把它改成「取数脚本 + `DSH_VIBEBOARD.data`」。
   - 页面本来就是纯静态的展示（没有随时间变化的数据）→ 直接发布，不绑定取数脚本。
   - 用户只给了 SQL / 结果，没有页面 → 走流程 B 新建页面，SQL 直接进取数脚本。
3. **把数据需求翻成 SQL**：列出页面上每个指标、每张图、每张表各需要什么，一条需求一条查询，`key` 用有语义的名字（`sales_by_region`、`top_products`）。先用 `db_describe_schema` 确认表和列，再用 `vibeboard_dataset_run` 看真实结果。
4. **改页面**（见下面的契约）：删掉写死的数据和外部请求，换成读 `DSH_VIBEBOARD.data`；补上空数据与失败态；颜色改成主题 token。
5. **直接发布**：`vibeboard_publish`，取数脚本内联在 `dataset` 里、不写 `connectionId`。然后告诉用户在左侧栏「数据看板」里可以打开，以及你改了什么。

### 流程 B：按规范新建（「做一个 XX 看板」）

1. **弄清要看什么**：指标、维度、时间范围、刷新频率。信息不够时先看库里有什么（`db_list_connections` → `db_describe_schema`），给出一个合理方案再动手；只有数据对不上需求时才问。
2. **建取数脚本**：`vibeboard_dataset_save`，然后 `vibeboard_dataset_run` 核对列名与前几行。筛选条件要由用户在页面上给（一批编码、日期、关键词）时，写成参数化脚本（见「参数化」）。
3. **写页面**：按下面的契约与质量要求，文件放在工作目录（如 `dashboards/sales.html`）。
4. **自动发布并交付**：写完页面就调用 `vibeboard_publish`（看板名称取 `<title>`；取数脚本内联在 `dataset` 里、不写 `connectionId`；刷新间隔用户没说就用默认值），再用 `present` 把页面作为文件卡交付。不要问用户要不要发布。

### 用户用了 `/vibeboard` 但没说做什么

按上面的规则判断；实在没有素材也没有需求时，用一句话说明你能做什么（转换已有页面、从需求新建、绑定取数脚本），并给出 2～3 个基于当前数据库的具体建议。

## 发布是自动的

用这个技能做完（或改完）一张页面，**发布就是交付的一部分**：直接调用 `vibeboard_publish`，不用问用户要不要发布，也不让用户去点按钮（对话里的 HTML 产物往往不止一个，页面上没有「发布」按钮）。只有用户明确说「先不发布」时才不发布。

- **数据源自动关联**：取数脚本不写 `connectionId`，用会话里选中的数据源。会话里一个都没选、或选了多个而用哪个有歧义时，工具会返回提示——原样转告用户去「数据源」面板选一个，选完再发布。
- **配置自动定**：
  - 看板名称：页面的 `<title>`（`<title>` 要写清楚这张看板是什么）。
  - 取数脚本：第一次发布时内联在 `dataset` 里一起建好；已经存在的脚本用 `datasetId` 绑定。
  - 刷新间隔：绑定了取数脚本默认 `300` 秒，纯静态页面 `0`（手动刷新）；用户说了刷新频率就用用户的。
- **发布工具不可用时**（调用时报「没有 `vibeboard_publish` 这个工具」）：不要把取数脚本或 SQL 另存成文件交给用户自己去发布。告诉用户两件事：① 看板工具没有注册成功，原因显示在左侧栏「数据看板」面板顶部；② 在插件管理里把 dsh-vibeboard 关掉再打开（重载一次）通常就好了，然后回来说一声「发布」即可。等不及时，可以在「数据看板」面板右上角点「发布页面」手动发布（要填页面的本机绝对路径）。

## 页面是怎样运行的

- 宿主读取 HTML 文件，注入一小段运行时后，放进沙箱 iframe（`sandbox="allow-scripts"`）渲染。页面**不能**访问宿主的 DOM、cookie、localStorage，也没有可用的同源接口。
- 页面**同目录树内**的相对 js / css 引用（`./app.js`、`../shared/chart.css`）会被宿主内联；其它相对路径（图片、字体、`fetch`）在 iframe 里无法解析，不要依赖。
- 写成**单文件**：CSS 与 JS 内联，不依赖构建产物。
- 每次刷新宿主都会重新读取 HTML 文件；内容变了就重新加载页面，否则只推送新数据（页面不闪、不丢状态）。

## 运行时 `window.DSH_VIBEBOARD`

宿主注入的全局对象，在你的脚本执行前就已就绪。

| 成员 | 说明 |
| --- | --- |
| `DSH_VIBEBOARD.data[key]` | 取数脚本里每条查询的结果：`{ columns, rows, rowCount, truncated, elapsedMs }`。没有绑定取数脚本时为 `{}` |
| `DSH_VIBEBOARD.onData(cb)` | 数据到达或刷新时回调 `cb(data, state)`；**注册时会立即用当前数据回调一次**；返回取消函数 |
| `DSH_VIBEBOARD.onTheme(cb)` | 主题切换时回调 `cb(theme, mode)`；注册时立即回调一次 |
| `DSH_VIBEBOARD.themeMode` | `'light'` 或 `'dark'` |
| `DSH_VIBEBOARD.errors` | 取数失败列表 `[{ key, error }]`，页面要把失败展示出来，不能留白 |
| `DSH_VIBEBOARD.ranAt` / `elapsedMs` | 最近一次取数的时间（ISO）与耗时 |
| `DSH_VIBEBOARD.meta` | `{ vibeboardId, name, dataset: { id, name, queries, params } | null }` |
| `DSH_VIBEBOARD.params` | 当前生效的参数取值 `{ 名字: 值 }`；脚本没有参数时是 `{}` |
| `DSH_VIBEBOARD.query(params)` | 用新的参数取值重新取数，返回 `Promise<data>`；失败时 reject，页面上的数据不动。只能在面板里用，离线快照里直接 reject（见「参数化」） |
| `DSH_VIBEBOARD.assets.echarts` | 宿主内置的 ECharts 地址 `/dsh-vibeboard/echarts.min.js` |
| `DSH_VIBEBOARD.format` | `number(v, digits)`、`percent(v, digits)`、`compact(v)` |

`state` 参数形如 `{ data, errors, ranAt, elapsedMs }`。

## 主题：必须跟随宿主

宿主把当前主题的设计 token 写在 `<html>` 的内联样式上，页面直接用 CSS 变量：

```css
:root { --panel: var(--dsw-alias-bg-layer-1, #ffffff); --text: var(--dsw-alias-label-primary, #171a21); }
html[data-dsh-theme="dark"] { --panel: var(--dsw-alias-bg-layer-1, #141a29); --text: var(--dsw-alias-label-primary, #e6eaf2); }
```

常用 token：`--dsw-alias-bg-base`、`--dsw-alias-bg-layer-1/2/3`、`--dsw-alias-border-l2`、`--dsw-alias-label-primary/secondary/tertiary`、`--dsw-alias-state-success-primary`、`--dsw-alias-state-warn-primary`、`--dsw-alias-state-error-primary`。

- 每个变量都带 fallback，页面离开宿主也能看。
- 强调色与图表色用彩色 token：`--dsw-alias-state-business-primary`（蓝）、`--dsw-alias-state-done-primary`（紫）、`--dsw-alias-state-warn-primary`（橙）、`--dsw-alias-state-success-primary`（绿）、`--dsw-alias-state-error-primary`（红）、`--dsw-alias-chart-messages`（浅蓝）。`--dsw-alias-brand-primary` 在这版宿主里是黑/白单色，只适合做主按钮底色（文字配 `--dsw-alias-label-primary-foreground`），不要当强调色。
- 用了主题 token 的页面，`body` 背景也要用 token（如 `background: var(--dsw-alias-bg-base)`）。插件会给这类页面的 `<html>` 兜底一个 `--dsw-alias-bg-base` 底色，深色模式下才不会「白底浅字」；完全写死颜色的静态页面不套用这个兜底，保持白底。
- 图表颜色在 `onTheme` 回调里重新读取 `getComputedStyle(document.documentElement)` 并重绘。
- 不要写死浅色或深色背景。

## 取数脚本

取数脚本 = 一个数据源连接 + 若干条**只读**查询。数据源由「数据源」插件（dsh-datasource）提供。

- 连接：默认不写 `connectionId`，自动用会话里选中的数据源；会话里选了多个、需要指定其中一个时才写 `connectionId`（必须是会话选中的连接之一）。
- `queries: [{ key, sql }]`，`key` 需匹配 `[A-Za-z_][A-Za-z0-9_]*`；一条查询默认最多取 1000 行，可用 `maxRows` 调整。
- 只允许 `SELECT` / `WITH` / `SHOW` / `DESCRIBE` / `EXPLAIN`，不要写 INSERT / UPDATE / DELETE。
- 每条查询的结果就是一张表，键名就是列名（保持和 SQL 里的输出列名一致，别在页面里猜）。
- 条件要由用户在页面上给时用参数（见下一节），不要把条件写死在 SQL 里。

## 参数化：让用户在页面上给条件

用户想在看板里自己换条件（粘贴一批 SKU 编码、选日期、输关键词再查），不想每次回到对话里改脚本——把条件做成**参数**：脚本声明参数，SQL 里写占位符，页面收集输入后调 `DSH_VIBEBOARD.query(params)`，由宿主代为取数。页面不能自己拼 SQL，只能传参数取值。

### 声明参数

取数脚本多一个 `params` 列表（最多 16 个）：

```js
params: [
  { name: 'skus', type: 'list', label: '商品编码', default: 'A1, A2' },
  { name: 'days', type: 'number', label: '最近天数', default: '7' },
  { name: 'day', type: 'date', label: '日期' }, // 不给 default 就是空
  { name: 'kw', type: 'text', label: '关键词' },
]
```

| type | 页面传什么 | 渲染成 |
| --- | --- | --- |
| `list` | 数组，或用逗号 / 空格 / 分号 / 换行分隔的字符串（自动去空、去重，最多 2000 项） | 逗号分隔的多个字符串字面量；空列表是 `NULL` |
| `text` | 字符串（最长 2000 字符，不能含反斜杠和控制字符） | 字符串字面量（引号自动加倍） |
| `number` | 数字，或纯数字字符串 | 数字字面量 |
| `date` | `YYYY-MM-DD` 或 `YYYY-MM-DD HH:mm[:ss]` | 字符串字面量 |

- `name` 符合 `[A-Za-z_][A-Za-z0-9_]*`，与 SQL 里的占位符同名；`label` 是给页面用的显示名；`default` 是没传时的取值，**一律写成字符串**（`list` 用逗号 / 空格分隔，如 `'A1, A2'`；数字如 `'7'`）。
- 保存时会校验：SQL 里出现的每个占位符都必须有同名参数，否则报 `undeclared parameter`。
- 工具：`vibeboard_dataset_save({ …, params })` 保存声明；`vibeboard_dataset_run({ id, params: { skus: 'A1' } })` 按某组取值试跑；`vibeboard_publish` 的内联 `dataset` 也可以带 `params`。

### SQL 里写占位符

```sql
-- 占位符独占一个位置（推荐）：直接展开成字面量
select sku, count(*) n from t where sku in ({{skus}}) and created_at >= date_sub(curdate(), interval {{days}} day)
-- 整个字符串就是参数：加引号写也行，展开后保留你用的引号
select * from t where day = '{{day}}'
-- 模糊查询：占位符只是字符串的一部分，只转义、不加引号（只能是 text / date）
select * from t where name like '%{{kw}}%'
```

- 没取到值的参数渲染成 `NULL`（`= NULL` 永远不成立、`IN (NULL)` 查不到行）。想让某个条件「不填就不筛」，把它写成 `({{kw}} is null or name like '%{{kw}}%')` 这类可选条件。
- 取值只会以字面量进 SQL 并自动转义，用户输入改变不了语句结构；只读检查照常过。

### 页面怎么写

```html
<textarea id="skus" rows="4" placeholder="粘贴商品编码，换行或逗号分隔"></textarea>
<button id="run" type="button">查询</button>
<span id="tip"></span>
<script>
  (function () {
    var V = window.DSH_VIBEBOARD;
    var box = document.getElementById('skus');
    var button = document.getElementById('run');
    var tip = document.getElementById('tip');
    // 面板记着上次成功的取值：回到页面时回填
    box.value = (V.params.skus || []).join('\n');
    function render(data) { /* 用 data.by_sku 画页面；空数据与 errors 照常处理 */ }
    V.onData(function (data) { render(data); }); // 取数成功后这里会被调用，渲染只写在这一处
    button.addEventListener('click', function () {
      button.disabled = true;
      tip.textContent = '';
      V.query({ skus: box.value })
        .catch(function (error) {
          // 取值不合法或取数失败：页面上的数据不动，把原因显示出来
          tip.textContent = (error && error.message) || String(error);
        })
        .then(function () {
          button.disabled = false;
        });
    });
  })();
</script>
```

- `DSH_VIBEBOARD.query(params)` 返回 `Promise<data>`；输入框的标签、类型可以从 `DSH_VIBEBOARD.meta.dataset.params` 读，也可以直接写死在页面里。
- 一次查询没回来之前再发起，会立刻 reject（「正在刷新」）；请求期间把按钮禁用即可。
- 面板按看板记住最后一次成功的取值：回到看板、点「刷新」、下载离线快照都沿用这组取值；脚本改了参数、旧取值失效时，面板自动回到默认值。
- 下载的离线快照里不能重新取数，`query` 直接 reject——页面要能只靠初始数据展示。

## 发布

- `vibeboard_publish({ path, name?, datasetId?, dataset?, refreshSeconds? })`
  - `path`：相对会话工作目录即可；**同一个路径重复发布就是更新**（改名称、取数脚本、刷新间隔），不需要先删除。只改了页面文件时不必重新发布——看板每次打开、刷新都会重新读文件。
  - `datasetId`：要绑定的取数脚本；传 `""` 解绑。
  - `dataset`：内联 `{ name, connectionId?, queries, params?, maxRows? }`，第一次发布时顺带建取数脚本（默认做法）；不写 `connectionId` 就用会话里选中的数据源。
  - `refreshSeconds`：定时刷新间隔，可选 `30 | 60 | 300 | 900 | 1800 | 3600`；不填或 `0` 表示手动刷新。自动发布时的默认值：绑定了取数脚本用 `300`，纯静态页面用 `0`。
  - 工具返回里如果 `warnings` 提示页面没有使用 `DSH_VIBEBOARD`，说明页面读不到数据，需要按契约改写后重新发布。
- `vibeboard_list` 查看已发布的看板与取数脚本；`vibeboard_remove` 删除。
- `vibeboard_share({ id, action?, slug? })`：给某张看板开一条**公网链接**（`open`，默认）、撤销（`close`）、列出已有链接（`list`）或改链接名称（`rename`，带 `slug`）。拿到链接的人只能看这一张看板——看不到会话、其它看板和取数脚本，所以很适合「发个链接给同事看」这类要求。公网地址由「远程控制」插件提供（形如 `https://dsh.skillpie.cn/<远程码>/<链接名称>/`），没装时只有本机地址（返回里会注明）。没改过名称时用看板名称，看板改名后地址跟着变；用 `rename` 改过后名称固定，看板再改名地址也不变。改完名称后旧地址立即失效，要把新链接重新发出去。好记的地址里带着远程码：如果用户的远程 GUI 开着，拿到链接的人能顺着它打开完整 GUI——只分享看板时提醒用户先把远程 GUI 关掉。链接就是授权，开之前确认用户真的要公开这份数据。
- 发布后告诉用户：左侧栏「数据看板」里已经可以打开；想改页面或改取数脚本，直接在对话里说。
- 页面上没有「发布」按钮，发布只走工具（面板右上角的「发布页面」只是工具不可用时的手动兜底）。已经发布过的页面改了页面文件不用重新发布——看板打开或刷新时会重新读文件；要改名称、取数脚本、刷新间隔，再发布一次即可，用户也可以在看板的「设置」里改。

## 页面质量要求

- **空数据与失败态**：`data[key]` 可能缺失、`rows` 可能为空、`errors` 可能有内容——都要有可见的占位或提示，不能白屏、不能抛错。
- **自适应**：面板宽度从几百像素到全屏都有可能，用流式栅格（`auto-fit` / `minmax`），`body { margin: 0 }`，不要出现横向滚动。
- **数据即内容**：所有来自数据的文本用 `textContent` 或转义后再插入，不要把数据拼进 `innerHTML`。
- **数字**：`tabular-nums` 与千分位；大数用 `DSH_VIBEBOARD.format.compact`。
- **图表**：`<script src="/dsh-vibeboard/echarts.min.js"></script>`，并在 `window.echarts` 缺失时退回 CDN（`https://cdn.jsdelivr.net/npm/echarts@6/dist/echarts.min.js`）。监听 `resize` 调用 `chart.resize()`。
- **文字**：与用户使用的语言一致（默认中文）。
- **标题**：`<title>` 写清楚这张看板是什么，它会成为默认的看板名称。
- **脚本不能有语法错误**：页面脚本出语法错误或运行时异常时，看板页顶部会出现红色横幅「页面脚本报错：…（第 N 行）」，N 是**页面文件**里的行号（宿主注入的运行时不占行号）。发布前把页面里的内联脚本逐段过一遍 `node --check`，不要把白屏页面交给用户。
- **图表在挂载之后创建**：`echarts.init` 时元素必须已经在文档里，否则量不到宽高、图是空的；脚本写在元素之后，或放到 `DOMContentLoaded` 里。
- **KPI 卡片打标记**（建议）：卡片元素加 `data-dsh-kpi`，里面的标签节点加 `data-dsh-kpi-label`、数值节点加 `data-dsh-kpi-value`——左侧列表的卡片缩略图会带上这些数字，标签要短（如「今日订单」）。图表由宿主运行时自动导出，不用处理。

## 最小骨架

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>销售看板</title>
<script src="/dsh-vibeboard/echarts.min.js"></script>
<style>
  :root { --panel: var(--dsw-alias-bg-layer-1, #fff); --text: var(--dsw-alias-label-primary, #171a21); }
  html[data-dsh-theme="dark"] { --panel: var(--dsw-alias-bg-layer-1, #141a29); --text: var(--dsw-alias-label-primary, #e6eaf2); }
  body { margin: 0; background: var(--dsw-alias-bg-base, #f5f6fa); color: var(--text); font: 14px/1.5 var(--dsw-font-family, sans-serif); }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 14px; padding: 20px; }
  .card { background: var(--panel); border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1)); border-radius: 14px; padding: 14px 16px; }
  .chart { height: 260px; }
</style>
</head>
<body>
<div class="grid"><div class="card"><div class="chart" id="chart"></div></div></div>
<script>
(function () {
  var S = window.DSH_VIBEBOARD;
  var chart = window.echarts.init(document.getElementById('chart'));
  function render(data) {
    var table = (data && data.sales_by_region) || { columns: [], rows: [] };
    chart.setOption({
      xAxis: { type: 'category', data: table.rows.map(function (r) { return r.region; }) },
      yAxis: { type: 'value' },
      series: [{ type: 'bar', data: table.rows.map(function (r) { return r.amount; }) }]
    });
  }
  S.onData(function (data) { render(data); });
  S.onTheme(function () { render(S.data); });
  window.addEventListener('resize', function () { chart.resize(); });
})();
</script>
</body>
</html>
```
