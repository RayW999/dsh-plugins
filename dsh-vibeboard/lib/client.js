window.__ModuleLoader__.load({
  id: "dsh-vibeboard",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require("react");
    var ReactDOM = null;
    try { ReactDOM = require("react-dom"); } catch (error) { ReactDOM = null; }
    var h = React.createElement;
    var NS = "dsh-vibeboard";
    var API = "/dsh-vibeboard/api";
    var PANEL = "vibeboard";
    var VIEW_STORAGE = "dsh-vibeboard:view";
    var READY_MESSAGE = "dsh-vibeboard:ready";
    var ACK_MESSAGE = "dsh-vibeboard:ack";
    var REPAINT_MESSAGE = "dsh-vibeboard:repaint";
    var ERROR_MESSAGE = "dsh-vibeboard:error";
    var PREVIEW_MESSAGE = "dsh-vibeboard:preview";
    var QUERY_MESSAGE = "dsh-vibeboard:query";
    var KPIS_MESSAGE = "dsh-vibeboard:kpis";
    var HEALTH_MESSAGE = "dsh-vibeboard:health";
    // 点「AI 解读」时现向页面要一次 KPI 读数，最多等这么久：页面没回话（旧页面、脚本坏了）就不带指标照常解读。
    var KPIS_WAIT_MS = 500;
    // 页面提交过的参数取值按看板记在本机：回来还是上次查的那一批，面板上的刷新与定时刷新也沿用。
    var PARAMS_STORAGE = "dsh-vibeboard:params";
    // 推完数据和主题后，等图表的入场动画走完再「拍照」；同一页面、同一主题在这个时限内不重复拍。
    var PREVIEW_DELAY = 1500;
    var PREVIEW_TTL = 5 * 60 * 1000;
    // 页面看门狗：页面交给 iframe 后这么久还没喊 ready、iframe load 完这么久还没喊、推了数据这么久还没回执，都当这片页面没起来，重建 iframe。
    // 等 ready 放得宽（桌面端可能要新起一个渲染进程）；自动重建的次数有上限，到顶就换成带「重试」的失败态，不无限转圈。
    var HEALTH_DELAY = 1200;
    var HEALTH_SETTLE = 150;
    // iframe 加载完（页面脚本都跑过了、监听也注册了）再等这么久请它重画一次：ready 时页面才刚解析到 <head>，那时发重画没人听。
    var REPAINT_DELAY = 150;
    var READY_TIMEOUT_MS = 6000;
    var LOAD_TIMEOUT_MS = 2000;
    var ACK_TIMEOUT_MS = 5000;
    var MAX_AUTO_RELOAD = 2;
    // 缩略图缓存：key = 看板:主题:拍摄时间。总览每 20 秒轮询一次，靠它避免反复取图。
    var previewCache = new Map();

    // ── copy ────────────────────────────────────────────────────────────
    // 约定：值里用 {name} 这样的占位符传参。
    var zh = {
      sidebarLabel: "数据看板",
      panelTitle: "数据看板",
      panelSubtitle: "对话里的报表，留下来常驻刷新",
      viewCards: "卡片",
      viewList: "列表",
      manageDatasets: "取数脚本",
      vibeboardCount: "{count} 个看板",
      emptyTitle: "还没有看板",
      emptyBody: "在对话里让助手生成 HTML 页面，然后点文件卡上的「发布」；也可以输入 /vibeboard 让助手按规范制作。",
      createDemo: "创建示例看板",
      loading: "加载中…",
      retry: "重试",
      openVibeboard: "打开「{name}」",
      staticPage: "静态页面",
      livePage: "绑定取数",
      queriesCount: "{count} 条查询",
      refreshNow: "刷新",
      autoRefresh: "定时刷新",
      intervalManual: "手动刷新",
      intervalSeconds: "每 {seconds} 秒",
      intervalMinutes: "每 {minutes} 分钟",
      intervalHours: "每 {hours} 小时",
      lastRefreshed: "数据时间 {time}",
      neverRefreshed: "尚未刷新",
      backToList: "返回列表",
      rename: "重命名",
      download: "下载",
      downloadHint: "把当前页面连同数据存成可离线打开的 HTML",
      downloadSaved: "已保存：{path}",
      downloadStarted: "已交给浏览器下载，保存位置由浏览器决定",
      downloadFailed: "下载失败：{error}",
      revealInFinder: "在 Finder 中显示",
      revealInFolder: "在文件夹中显示",
      insight: "AI 解读",
      insightHint: "让模型读一遍这张看板当前的数据，给出要点和需要留意的异常",
      insightTitle: "AI 解读",
      insightLoading: "正在读取这张看板的数据…",
      insightFailed: "解读失败：{error}",
      insightEmpty: "模型没有返回内容，请重试",
      insightRetry: "重新解读",
      insightCopy: "复制解读",
      insightNote: "解读由模型根据当前数据生成，可能出错；数字请以页面为准。数据时间：{time}",
      insightNoData: "这张看板没有绑定取数脚本，解读只能依据页面内容。",
      settings: "设置",
      vibeboardLoadFailed: "看板打开失败：{error}",
      refreshFailed: "刷新失败：{error}",
      retry: "重试",
      reloadPage: "重新加载页面",
      pageReloaded: "页面刚才没有响应（{reason}），已自动重新加载 {count} 次",
      pageUnhealthy: "看板页面可能没有画出来（{reason}）。视口 {viewport}，文字 {text} 字，元素 {nodes} 个，图表 {charts} 尺寸过小，半秒 {frames} 帧。点「重新加载」再试；仍不行请把这行提示发给开发者。",
      "pageUnhealthy.hidden": "页面处于后台或被隐藏",
      "pageUnhealthy.viewport": "页面尺寸接近 0",
      "pageUnhealthy.empty": "页面脚本没有渲染出内容",
      "pageUnhealthy.charts": "图表容器尺寸为 0",
      "pageUnhealthy.frozen": "页面半秒内一帧都没走",
      pageUnresponsive: "页面没有响应（{reason}），已自动重新加载 {count} 次仍未恢复",
      "pageUnresponsive.ready": "页面脚本没有启动",
      "pageUnresponsive.ack": "页面没有收到数据",
      "pageUnresponsive.health": "页面没有画出来",
      pageError: "页面脚本报错：{error}",
      pageErrorAt: "（第 {line} 行）",
      dismiss: "关闭提示",
      queryFailed: "「{key}」取数失败：{error}",
      dependencyMissing: "没有「数据源」插件（dsh-datasource），取数脚本暂时不可用；静态页面不受影响。",
      datasetMissing: "绑定的取数脚本已被删除，请在设置里重新绑定。",
      iframeTitle: "看板页面「{name}」",
      settingsTitle: "看板设置",
      nameLabel: "名称",
      pageFileLabel: "页面文件",
      datasetLabel: "取数脚本",
      datasetNone: "不绑定（静态页面）",
      datasetCreate: "新建取数脚本…",
      unpublish: "取消发布",
      save: "保存",
      cancel: "取消",
      close: "关闭",
      publishTitle: "发布到数据看板",
      publishBody: "同一个页面文件再次发布就是更新，名称、取数脚本和刷新间隔都会保留。",
      pageMissingBody: "找不到页面文件：{path}",
      noRuntimeHint: "这个页面还没有接入 window.DSH_VIBEBOARD，读不到取数脚本的数据。可以直接发布为静态页面；要展示最新数据，请在对话里让助手按 /vibeboard 规范改造。",
      runtimeNoDataHint: "页面接入了 DSH_VIBEBOARD，但没有绑定取数脚本，DSH_VIBEBOARD.data 会是空对象。",
      queryParamMismatch: "页面用 DSH_VIBEBOARD.query 发起查询（参数：{names}），但取数脚本「{dataset}」没有声明这些参数：页面上点「查询」会报「未知参数」。可以照常发布，发布后记得补上参数。",
      datasetTitle: "取数脚本",
      datasetBody: "每条查询是一条只读 SQL，结果按「数据键」放进 DSH_VIBEBOARD.data。",
      newDataset: "新建取数脚本",
      editDataset: "编辑取数脚本",
      datasetSummary: "数据源 {connection} · {queries} 条查询",
      noDatasets: "还没有取数脚本。",
      datasetNameLabel: "脚本名称",
      datasetNamePlaceholder: "未命名取数脚本",
      connectionLabel: "数据源",
      chooseConnection: "请选择数据源",
      queriesLabel: "查询",
      queryKeyLabel: "数据键",
      querySqlLabel: "SQL（只读）",
      addQuery: "添加查询",
      removeQuery: "移除这条查询",
      paramsLabel: "参数",
      addParam: "添加参数",
      missingParamsHint: "SQL 里有没声明参数的占位符，保存和试运行都会被拦下。点一下补上：",
      addAllParams: "全部添加",
      paramsHint: "SQL 里写 {{参数名}} 占位，页面用 DSH_VIBEBOARD.query({ 参数名: 取值 }) 传值；没传的参数用默认值，默认值为空时渲染成 NULL",
      paramNameLabel: "参数名",
      paramTypeLabel: "类型",
      paramLabelLabel: "显示名",
      paramLabelPlaceholder: "显示名（可选）",
      paramDefaultLabel: "默认值",
      paramDefaultPlaceholder: "默认值（可空）",
      removeParam: "移除这个参数",
      needParamName: "参数名只能包含字母、数字、下划线，且不能以数字开头",
      paramTypeList: "一组值",
      paramTypeText: "文本",
      paramTypeNumber: "数字",
      paramTypeDate: "日期",
      paramsCount: "{count} 个参数",
      busyQuery: "正在刷新，请稍后再试 / a refresh is already running, try again shortly",
      maxRowsLabel: "每个结果最多行数",
      testRun: "试运行",
      saveDataset: "保存脚本",
      runOk: "全部查询成功，耗时 {ms} ms",
      runFailed: "有 {count} 条查询失败",
      runRow: "{rows} 行 · {ms} ms",
      runTruncated: "已截断",
      delete: "删除",
      confirmDelete: "确认删除",
      usedBy: "用于：{names}",
      unused: "尚未被看板使用",
      unpublishAsk: "取消发布「{name}」？",
      unpublishBody: "只是从数据看板里移除，不会删除页面文件和取数脚本。",
      keep: "保留",
      publicLink: "公网链接",
      publicLinkHint: "拿到链接的人只能看到这张看板：看不到会话、其它看板和取数脚本。",
      publicLinkEnable: "开启公网链接",
      publicLinkSyncTheme: "同步当前主题",
      publicLinkRevoke: "撤销链接",
      publicLinkRevokeAsk: "撤销后这个链接立即失效，确定？",
      publicLinkConfirmRevoke: "确认撤销",
      publicLinkCopy: "复制",
      publicLinkCopied: "已复制",
      publicLinkOpen: "打开",
      publicLinkLocal: "本机链接",
      publicLinkHits: "{count} 次访问",
      publicLinkLastAccess: "上次访问 {when}",
      publicLinkNoAccess: "还没有人访问过",
      publicLinkThemeHint: "分享页用开启时的明暗主题；切换主题后点「同步当前主题」更新。",
      publicLinkRename: "编辑链接名称",
      publicLinkSlugLabel: "链接名称",
      publicLinkSlugPlaceholder: "地址最后一段，如 my-board",
      publicLinkSlugHint: "链接名称就是公网地址的最后一段（/<远程码>/<链接名称>/）：中文、字母、数字和 - _ . ~ 可用，空白与其它符号会换成 -，最长 64 个字符；不能和同一宿主上别的公网链接重名。改完后这段名称固定不变，看板改名也不会再改它，旧链接随之失效。",
      publicLinkFailed: "公网链接操作失败：{error}",
      shareState_online: "公网可访问",
      shareState_offline: "等待公网通道连上中转，连上后自动上线",
      shareState_unsupported: "中转站版本过旧，不支持公网挂载，需要升级服务端",
      shareState_disabled: "公网通道没有启动，请在「远程控制」面板里检查",
      shareState_error: "中转站拒绝了这条挂载",
      shareState_none: "没有安装 dsh-remote-relay，目前只有本机地址",
      filePublish: "发布",
      fileUpdate: "更新",
      publishButton: "发布页面",
      pagePathPlaceholder: "HTML 文件的本机绝对路径",
      pagePathHint: "填入页面文件的本机路径后自动检查；同一个文件再次发布就是更新。",
      toolsNotRegistered: "助手的看板工具没有注册成功（{error}），技能没法自动发布：可以先在这里点「发布页面」手动发布，再重载一次 dsh-vibeboard 插件。",
      loadFailed: "数据看板加载失败：{error}",
      justNow: "刚刚",
      secondsAgo: "{count} 秒前",
      minutesAgo: "{count} 分钟前",
      hoursAgo: "{count} 小时前",
      daysAgo: "{count} 天前",
      updatedAt: "更新于 {time}",
    };

    var en = {
      sidebarLabel: "Data Dashboards",
      panelTitle: "Data Dashboards",
      panelSubtitle: "Reports from your chats, kept here and always fresh",
      viewCards: "Cards",
      viewList: "List",
      manageDatasets: "Query scripts",
      vibeboardCount: "{count} dashboards",
      emptyTitle: "No data dashboards yet",
      emptyBody: "Ask the assistant in a conversation to build an HTML page, then press Publish on its file card — or type /vibeboard to have one built to spec.",
      createDemo: "Create sample dashboard",
      loading: "Loading…",
      retry: "Retry",
      openVibeboard: "Open “{name}”",
      staticPage: "Static page",
      livePage: "Bound to data",
      queriesCount: "{count} queries",
      refreshNow: "Refresh",
      autoRefresh: "Auto refresh",
      intervalManual: "Manual",
      intervalSeconds: "Every {seconds}s",
      intervalMinutes: "Every {minutes} min",
      intervalHours: "Every {hours} h",
      lastRefreshed: "Data as of {time}",
      neverRefreshed: "Not refreshed yet",
      backToList: "Back to list",
      rename: "Rename",
      download: "Download",
      downloadHint: "Save this page with its data as an HTML file that opens offline",
      downloadSaved: "Saved to {path}",
      downloadStarted: "Handed to your browser; it decides where the file goes",
      downloadFailed: "Download failed: {error}",
      revealInFinder: "Show in Finder",
      revealInFolder: "Show in folder",
      insight: "AI insight",
      insightHint: "Have the model read this dashboard's current data and call out the key points and anything unusual",
      insightTitle: "AI insight",
      insightLoading: "Reading this dashboard's data…",
      insightFailed: "Insight failed: {error}",
      insightEmpty: "The model returned nothing; please try again",
      insightRetry: "Regenerate",
      insightCopy: "Copy insight",
      insightNote: "Generated by a model from the current data and may be wrong; trust the page for numbers. Data as of {time}",
      insightNoData: "This dashboard has no query script, so the insight is based on the page alone.",
      settings: "Settings",
      vibeboardLoadFailed: "Could not open the dashboard: {error}",
      refreshFailed: "Refresh failed: {error}",
      retry: "Retry",
      reloadPage: "Reload page",
      pageReloaded: "The page stopped responding ({reason}) and was reloaded automatically {count} time(s)",
      pageUnhealthy: "The board may not be painted ({reason}). Viewport {viewport}, {text} characters, {nodes} elements, {charts} charts too small, {frames} frames in half a second. Click Reload page; if it persists, send this notice to the developer.",
      "pageUnhealthy.hidden": "the page is hidden or in the background",
      "pageUnhealthy.viewport": "the page has almost no size",
      "pageUnhealthy.empty": "the page script rendered nothing",
      "pageUnhealthy.charts": "chart containers have no size",
      "pageUnhealthy.frozen": "no frame was drawn in half a second",
      pageUnresponsive: "The page is not responding ({reason}); reloaded it {count} time(s) without recovery",
      "pageUnresponsive.ready": "the page script never started",
      "pageUnresponsive.ack": "the page never received its data",
      "pageUnresponsive.health": "the page did not paint",
      pageError: "Page script error: {error}",
      pageErrorAt: " (line {line})",
      dismiss: "Dismiss",
      queryFailed: "“{key}” failed: {error}",
      dependencyMissing: "The DataSource plugin (dsh-datasource) is missing, so query scripts are unavailable. Static dashboards still work.",
      datasetMissing: "The bound query script was deleted. Rebind one in Settings.",
      iframeTitle: "Dashboard page “{name}”",
      settingsTitle: "Dashboard settings",
      nameLabel: "Name",
      pageFileLabel: "Page file",
      datasetLabel: "Query script",
      datasetNone: "None (static page)",
      datasetCreate: "New query script…",
      unpublish: "Unpublish",
      save: "Save",
      cancel: "Cancel",
      close: "Close",
      publishTitle: "Publish to Data Dashboards",
      publishBody: "Publishing the same page file again updates it; the name, query script and refresh interval are kept.",
      pageMissingBody: "Page file not found: {path}",
      noRuntimeHint: "This page does not use window.DSH_VIBEBOARD, so it cannot read query-script data. You can still publish it as a static page; for live data, ask the assistant in the conversation to follow the /vibeboard spec.",
      runtimeNoDataHint: "The page uses DSH_VIBEBOARD but no query script is bound, so DSH_VIBEBOARD.data will be empty.",
      queryParamMismatch: "The page calls DSH_VIBEBOARD.query with these parameters: {names}. The query script \u201c{dataset}\u201d does not declare them, so clicking \u201cQuery\u201d on the page will fail with \u201cunknown parameter\u201d. You can still publish \u2014 add the parameters afterwards.",
      datasetTitle: "Query scripts",
      datasetBody: "Each query is a single read-only SQL statement; its result lands in DSH_VIBEBOARD.data under its key.",
      newDataset: "New query script",
      editDataset: "Edit query script",
      datasetSummary: "Source {connection} · {queries} queries",
      noDatasets: "No query scripts yet.",
      datasetNameLabel: "Script name",
      datasetNamePlaceholder: "Untitled query script",
      connectionLabel: "Data source",
      chooseConnection: "Choose a data source",
      queriesLabel: "Queries",
      queryKeyLabel: "Data key",
      querySqlLabel: "SQL (read-only)",
      addQuery: "Add query",
      removeQuery: "Remove this query",
      paramsLabel: "Parameters",
      addParam: "Add parameter",
      missingParamsHint: "Some {{name}} placeholders in the SQL have no matching parameter, so saving and test runs will fail. Click to add:",
      addAllParams: "Add all",
      paramsHint: "Write {{name}} in the SQL; pages pass values with DSH_VIBEBOARD.query({ name: value }). Missing values fall back to the default, and an empty value renders as NULL",
      paramNameLabel: "Name",
      paramTypeLabel: "Type",
      paramLabelLabel: "Label",
      paramLabelPlaceholder: "Label (optional)",
      paramDefaultLabel: "Default",
      paramDefaultPlaceholder: "Default (optional)",
      removeParam: "Remove this parameter",
      needParamName: "Parameter names may only contain letters, digits and underscores, and cannot start with a digit",
      paramTypeList: "List",
      paramTypeText: "Text",
      paramTypeNumber: "Number",
      paramTypeDate: "Date",
      paramsCount: "{count} parameters",
      busyQuery: "A refresh is already running, try again shortly / 正在刷新，请稍后再试",
      maxRowsLabel: "Max rows per result",
      testRun: "Test run",
      saveDataset: "Save script",
      runOk: "All queries succeeded in {ms} ms",
      runFailed: "{count} queries failed",
      runRow: "{rows} rows · {ms} ms",
      runTruncated: "truncated",
      delete: "Delete",
      confirmDelete: "Confirm delete",
      usedBy: "Used by: {names}",
      unused: "Not used by any dashboard",
      unpublishAsk: "Unpublish “{name}”?",
      unpublishBody: "It is only removed from Data Vibeboards. The page file and query scripts are kept.",
      keep: "Keep",
      publicLink: "Public link",
      publicLinkHint: "Anyone with the link sees only this dashboard: no sessions, other dashboards, or query scripts.",
      publicLinkEnable: "Enable public link",
      publicLinkSyncTheme: "Sync current theme",
      publicLinkRevoke: "Revoke link",
      publicLinkRevokeAsk: "The link stops working immediately. Revoke it?",
      publicLinkConfirmRevoke: "Revoke",
      publicLinkCopy: "Copy",
      publicLinkCopied: "Copied",
      publicLinkOpen: "Open",
      publicLinkLocal: "Local URL",
      publicLinkHits: "{count} views",
      publicLinkLastAccess: "Last viewed {when}",
      publicLinkNoAccess: "No views yet",
      publicLinkThemeHint: "The shared page keeps the theme captured when the link was enabled; use Sync current theme after switching.",
      publicLinkRename: "Edit link name",
      publicLinkSlugLabel: "Link name",
      publicLinkSlugPlaceholder: "Last segment of the URL, e.g. my-board",
      publicLinkSlugHint: "The link name is the last segment of the public URL (/<remote code>/<link name>/): letters, digits, Chinese and - _ . ~ are allowed; spaces and other symbols become -, up to 64 characters. It must not match another public link on this host. Once changed the name stays fixed even if the dashboard is renamed, and the old link stops working.",
      publicLinkFailed: "Public link action failed: {error}",
      shareState_online: "Live on the public link",
      shareState_offline: "Waiting for the relay link; goes live automatically",
      shareState_unsupported: "The relay server is too old to support public mounts; it needs an upgrade",
      shareState_disabled: "The relay link is not running; check the Remote panel",
      shareState_error: "The relay server rejected this mount",
      shareState_none: "dsh-remote-relay is not installed; only the local URL is available",
      filePublish: "Publish",
      fileUpdate: "Update",
      publishButton: "Publish page",
      pagePathPlaceholder: "Absolute path of the HTML file on this computer",
      pagePathHint: "Enter the local path of the page file and it is checked automatically; publishing the same file again updates it.",
      toolsNotRegistered: "The assistant's vibeboard tools did not register ({error}), so the skill cannot publish automatically. Use Publish page here, then reload the dsh-vibeboard plugin.",
      loadFailed: "Could not load Data Dashboards: {error}",
      justNow: "just now",
      secondsAgo: "{count}s ago",
      minutesAgo: "{count} min ago",
      hoursAgo: "{count} h ago",
      daysAgo: "{count} d ago",
      updatedAt: "Updated {time}",
    };

    // ── small helpers ──────────────────────────────────────────────────
    function messageOf(error) {
      return error && error.message ? error.message : String(error);
    }

    /**
     * 把 iframe 文档行号换算成页面文件行号。lineOffsets 是宿主随页面下发的注入段位置表（见 store.js lineOffsetsOf）；
     * 页面作者看的是自己的文件，报错位置得是文件里的行号。落在注入段里换算不出时返回 0。
     */
    function pageLine(table, line) {
      var target = Number(line) || 0;
      if (target <= 0) return 0;
      var offset = 0;
      (Array.isArray(table) ? table : []).forEach(function (item) {
        if (!item || !(item.lines > 0)) return;
        if (item.before < target && target < item.before + item.lines) offset = target; // 落在注入段里：归 0
        else if (item.before < target) offset += item.lines;
      });
      return Math.max(target - offset, 0);
    }

    function interpolate(text, params) {
      if (!params) return text;
      return String(text).replace(/\{(\w+)\}/g, function (whole, key) {
        return params[key] === undefined ? whole : String(params[key]);
      });
    }

    var APP_CTX = null;
    var T = function (key) { return key; };
    function t(key, params) {
      return interpolate(T(key), params);
    }

    function formatNumber(value) {
      var number = Number(value);
      return Number.isFinite(number) ? number.toLocaleString() : String(value);
    }

    function intervalText(seconds) {
      if (!seconds) return t("intervalManual");
      if (seconds % 3600 === 0) return t("intervalHours", { hours: formatNumber(seconds / 3600) });
      if (seconds % 60 === 0) return t("intervalMinutes", { minutes: formatNumber(seconds / 60) });
      return t("intervalSeconds", { seconds: formatNumber(seconds) });
    }

    function clockTime(stamp) {
      var date = new Date(stamp);
      return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    }

    function relativeTime(iso) {
      var stamp = new Date(iso).getTime();
      if (!Number.isFinite(stamp)) return "";
      var seconds = Math.max(0, Math.round((Date.now() - stamp) / 1000));
      if (seconds < 10) return t("justNow");
      if (seconds < 60) return t("secondsAgo", { count: seconds });
      if (seconds < 3600) return t("minutesAgo", { count: Math.round(seconds / 60) });
      if (seconds < 86400) return t("hoursAgo", { count: Math.round(seconds / 3600) });
      return t("daysAgo", { count: Math.round(seconds / 86400) });
    }

    function splitPath(path) {
      var text = String(path || "");
      var cut = Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\"));
      return cut >= 0 ? { directory: text.slice(0, cut + 1), file: text.slice(cut + 1) } : { directory: "", file: text };
    }

    function pick(source, keys) {
      var out = {};
      keys.forEach(function (key) {
        if (source[key] !== undefined) out[key] = source[key];
      });
      return out;
    }

    function find(list, id) {
      for (var index = 0; index < (list || []).length; index++) {
        if (list[index].id === id) return list[index];
      }
      return null;
    }

    // ── styles ─────────────────────────────────────────────────────────
    // 只引用主题 token（--dsw-alias-*），跟随宿主明暗主题。
    var css = `
/* 顶部不留白：侧栏可见时窗口红绿灯落在侧栏上方，主面板再让出 --dsh-frame-top-clearance 就是一片空白。
   侧栏收起（宿主给 frame 打 data-sidebar-collapsed）或收成抽屉（data-sidebar-drawer）时红绿灯会压到页头左上角：
   跟宿主聊天头行一样往右让、不下移——只让页头行，iframe 区仍满宽。内容起点 = 面板左缘 + leading-clearance
   （macOS 即 160px），和宿主聊天头行的内容起点完全一致（宿主是容器偏移 20px + 内边距 leading - 20px）：红绿灯止于约 70px，
   收起/抽屉后「打开侧边栏」按钮浮在窗口左上角 88px 起（点击区约到 128px），160 能整段避开且留白与宿主自家页头相同；
   macOS 上收起与抽屉两种状态的左上角占用一样，所以用同一个公式。
   --dsh-frame-leading-clearance 只在 macOS 上有定义，其它平台（收起后是 56px 图标栏、面板在栏后）退回原内边距 */
.dsc-page{height:100%;min-height:0;display:flex;flex-direction:column;box-sizing:border-box;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
[data-sidebar-collapsed] .dsc-header,
[data-sidebar-drawer] .dsc-header{padding-inline-start:max(20px, var(--dsh-frame-leading-clearance, 0px))}
[data-sidebar-collapsed] .dsc-viewbar,
[data-sidebar-drawer] .dsc-viewbar{padding-inline-start:max(8px, var(--dsh-frame-leading-clearance, 0px))}
.dsc-header{display:flex;align-items:center;gap:12px;padding:14px 20px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto}
.dsc-headactions{display:flex;align-items:center;gap:8px;margin-left:auto}
.dsc-titlemark{width:32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);flex:0 0 auto}
.dsc-headings{flex:1 1 auto;min-width:0}
.dsc-title{font-size:16px;font-weight:600;line-height:1.3}
.dsc-subtitle{font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsc-body{flex:1 1 auto;min-height:0;overflow:auto;padding:20px;box-sizing:border-box}
.dsc-body-focus{padding:0;overflow:hidden;display:flex}

.dsc-btn{appearance:none;font:inherit;font-size:13px;font-weight:500;line-height:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,color .15s ease}
.dsc-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsc-btn:focus-visible,.dsc-iconbtn:focus-visible,.dsc-seg-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsc-btn:disabled{opacity:.5;cursor:default}
.dsc-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff)}
.dsc-btn-primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);filter:brightness(1.06)}
.dsc-btn-ghost{border-color:transparent}
.dsc-btn-danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l2))}
.dsc-btn-sm{height:26px;padding:0 9px;border-radius:7px;font-size:12px}
.dsc-btn-icon{display:inline-flex;flex:0 0 auto}
.dsc-iconbtn{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);width:30px;height:30px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto;transition:background .15s ease,color .15s ease}
.dsc-iconbtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsc-iconbtn:disabled{opacity:.5;cursor:default}

.dsc-seg{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.dsc-seg-tab{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:500;height:26px;padding:0 9px;border-radius:8px;display:inline-flex;align-items:center;gap:5px;cursor:pointer;transition:background .15s ease,color .15s ease}
.dsc-seg-tab:hover{color:var(--dsw-alias-label-primary)}
.dsc-seg-tab[aria-selected="true"]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1px var(--dsw-alias-border-l2),0 1px 2px rgba(0,0,0,.08)}

.dsc-select{appearance:none;font:inherit;font-size:12.5px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;height:30px;padding:0 26px 0 10px;cursor:pointer;max-width:100%;background-image:linear-gradient(45deg,transparent 50%,var(--dsw-alias-label-tertiary) 50%),linear-gradient(135deg,var(--dsw-alias-label-tertiary) 50%,transparent 50%);background-position:right 14px center,right 9px center;background-size:5px 5px,5px 5px;background-repeat:no-repeat}
.dsc-select:focus-visible,.dsc-input:focus-visible,.dsc-textarea:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.dsc-select:disabled{opacity:.6;cursor:default}
.dsc-input,.dsc-textarea{appearance:none;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:7px 10px;box-sizing:border-box;width:100%}
.dsc-input::placeholder,.dsc-textarea::placeholder{color:var(--dsw-alias-label-caption)}
.dsc-textarea{font-family:var(--dsw-font-family-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12px;line-height:1.5;resize:vertical;min-height:64px}
.dsc-field{display:flex;flex-direction:column;gap:6px;margin-bottom:14px}
.dsc-datasetpick{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dsc-datasetpick .dsc-select{flex:1 1 200px;min-width:0}
.dsc-datasetmeta{margin-top:-8px;margin-bottom:12px}
.dsc-fieldlabel{font-size:12px;font-weight:550;color:var(--dsw-alias-label-secondary)}
.dsc-fieldhint{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dsc-mono{font-family:var(--dsw-font-family-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12px;word-break:break-all}

.dsc-badge{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:600;line-height:1.3;padding:2px 6px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);border:1px solid var(--dsw-alias-border-l2);white-space:nowrap}
.dsc-badge-brand{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent)}
.dsc-badge-warn{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent)}

.dsc-spinner{width:16px;height:16px;border-radius:50%;border:2px solid var(--dsw-alias-border-l3);border-top-color:var(--dsw-alias-brand-primary);display:inline-block;animation:dsc-spin .8s linear infinite;flex:0 0 auto}
@keyframes dsc-spin{to{transform:rotate(360deg)}}

.dsc-toolbar{display:flex;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.dsc-toolbar-meta{font-size:12.5px;color:var(--dsw-alias-label-secondary);flex:1 1 auto}
.dsc-toolbar-actions{display:flex;align-items:center;gap:8px}
.dsc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}
.dsc-card{appearance:none;font:inherit;text-align:left;color:inherit;display:flex;flex-direction:column;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1);cursor:pointer;overflow:hidden;transition:border-color .15s ease,box-shadow .15s ease,transform .15s ease}
.dsc-card:hover{border-color:var(--dsw-alias-border-selected,var(--dsw-alias-brand-primary));box-shadow:0 6px 18px rgba(0,0,0,.08);transform:translateY(-1px)}
.dsc-card:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsc-cardart{height:148px;position:relative;overflow:hidden;background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-state-business-primary,#4176e6) 10%,var(--dsw-alias-bg-layer-2)),var(--dsw-alias-bg-layer-2) 70%);border-bottom:1px solid var(--dsw-alias-border-l1)}
.dsc-thumb-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary);opacity:.6}
.dsc-poster{position:absolute;inset:0;display:flex;flex-direction:column;gap:6px;padding:9px 10px 8px}
.dsc-poster-kpis{display:flex;gap:6px;min-height:30px;overflow:hidden}
.dsc-poster-kpi{flex:1 1 0;min-width:0;padding:3px 7px;border-radius:8px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);overflow:hidden}
.dsc-poster-value{font-size:12px;line-height:1.25;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.dsc-poster-label{font-size:9px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-tertiary)}
.dsc-poster-charts{flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center;gap:10px;overflow:hidden}
.dsc-poster-chart{height:100%;width:auto;max-width:48%;object-fit:contain;flex:0 0 auto;filter:drop-shadow(0 1px 1px rgba(0,0,0,.06))}
.dsc-poster-charts-single .dsc-poster-chart{max-width:94%}
.dsc-cardbody{display:flex;flex-direction:column;gap:8px;padding:14px 16px 14px;min-width:0}
.dsc-cardname{font-size:14px;font-weight:600;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsc-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.dsc-row{appearance:none;font:inherit;text-align:left;color:inherit;display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1.3fr) minmax(0,1fr) auto auto;align-items:center;gap:14px;padding:11px 16px;background:transparent;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);cursor:pointer;transition:background .15s ease}
.dsc-row:last-child{border-bottom:0}
.dsc-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsc-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.dsc-rowname{font-size:13.5px;font-weight:600;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsc-rowpath{font-size:11.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.dsc-rowmeta{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsc-rowtime{font-size:12px;color:var(--dsw-alias-label-caption);white-space:nowrap}
@media (max-width:860px){.dsc-row{grid-template-columns:minmax(0,1fr) auto auto}.dsc-rowmeta{display:none}}

.dsc-state{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:56px 24px;color:var(--dsw-alias-label-secondary)}
.dsc-state-title{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dsc-state-body{font-size:13px;line-height:1.6;max-width:420px;color:var(--dsw-alias-label-secondary)}
.dsc-state-actions{display:flex;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap;justify-content:center}
.dsc-state-art{width:132px;height:92px;border-radius:12px;border:1.5px solid var(--dsw-alias-border-l3);padding:12px 12px 0;display:flex;align-items:flex-end;gap:8px;box-sizing:border-box;margin-bottom:8px;background:var(--dsw-alias-bg-layer-1)}
.dsc-state-bar{flex:1 1 0;border-radius:4px 4px 0 0;background:var(--dsw-alias-bg-skeleton)}
.dsc-banner{display:flex;align-items:flex-start;gap:8px;padding:9px 12px;border-radius:10px;font-size:12.5px;line-height:1.55;margin-bottom:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.dsc-banner-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,transparent)}
.dsc-banner-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,transparent)}
.dsc-banner-icon{display:inline-flex;flex:0 0 auto;margin-top:1px;color:var(--dsw-alias-label-tertiary)}
.dsc-banner-warn .dsc-banner-icon{color:var(--dsw-alias-state-warn-primary)}
.dsc-banner-error .dsc-banner-icon{color:var(--dsw-alias-state-error-primary)}
.dsc-banner-ok{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 8%,transparent)}
.dsc-banner-ok .dsc-banner-icon{color:var(--dsw-alias-state-success-primary)}
.dsc-banner .dsc-btn{flex:0 0 auto;align-self:center}.dsc-banner-actions{display:inline-flex;flex:0 0 auto;flex-wrap:wrap;gap:6px;align-self:center}
.dsc-banner-text{flex:1 1 auto;min-width:0;word-break:break-word}

.dsc-view{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.dsc-viewbar{display:flex;align-items:center;gap:10px;padding:10px 16px 10px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto;flex-wrap:wrap}
.dsc-viewtitle{flex:1 1 auto;min-width:160px}
.dsc-viewname{font-size:16px;font-weight:600;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsc-viewname-row{display:flex;align-items:center;gap:2px;min-width:0}
.dsc-viewname-row .dsc-viewname{min-width:0}
.dsc-iconbtn-sm{width:22px;height:22px;border-radius:6px}
.dsc-nameinput{width:min(100%,360px);max-width:360px;font-size:16px;font-weight:600;padding:2px 8px;height:28px}
.dsc-viewmeta{font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.4;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsc-viewactions{display:flex;align-items:center;gap:8px;flex:0 0 auto}
.dsc-stage{flex:1 1 auto;min-height:0;position:relative;background:var(--dsw-alias-bg-layer-1)}
.dsc-stage iframe{display:block;width:100%;height:100%;border:0;background:#fff;transform:translateZ(0);will-change:transform}
.dsc-overlay-center{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:8px;padding:0 24px;font-size:13px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1)}
.dsc-overlay-text{max-width:72ch;line-height:1.6;text-align:center}
.dsc-notices{position:static;flex:0 0 auto;padding:8px 14px 0}

.dsc-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:rgba(18,20,26,.4);backdrop-filter:blur(3px);animation:dsc-fade .15s ease}
@keyframes dsc-fade{from{opacity:0}to{opacity:1}}
.dsc-dialog{width:min(520px,100%);max-height:calc(100vh - 48px);display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:16px;box-shadow:var(--dsw-elevation-prominent,0 18px 48px rgba(0,0,0,.28));animation:dsc-rise .18s ease}
.dsc-dialog-wide{width:min(680px,100%)}
@keyframes dsc-rise{from{transform:translateY(6px);opacity:0}to{transform:none;opacity:1}}
.dsc-dialoghead{display:flex;align-items:center;gap:8px;padding:16px 16px 0 20px}
.dsc-dialogtitle{flex:1 1 auto;font-size:15px;font-weight:600;line-height:1.3}
.dsc-dialogdesc{padding:6px 20px 14px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dsc-dialogbody{flex:1 1 auto;min-height:0;overflow:auto;padding:4px 20px 16px}
.dsc-dialogfoot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:12px 20px 16px;border-top:1px solid var(--dsw-alias-border-l1)}
.dsc-dialogfoot-start{margin-right:auto}
.dsc-insight{font-size:13px;line-height:1.7;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dsc-insight h1,.dsc-insight h2,.dsc-insight h3,.dsc-insight h4{margin:14px 0 6px;font-size:14px;font-weight:600;line-height:1.4}
.dsc-insight h1{font-size:15px}.dsc-insight h3,.dsc-insight h4{font-size:13px}
.dsc-insight>*:first-child{margin-top:2px}
.dsc-insight p{margin:6px 0}
.dsc-insight ul,.dsc-insight ol{margin:6px 0;padding-left:22px;display:grid;gap:3px}
.dsc-insight li::marker{color:var(--dsw-alias-label-tertiary)}
.dsc-insight strong{font-weight:600}
.dsc-insight hr{border:0;border-top:1px solid var(--dsw-alias-border-l1);margin:12px 0}
.dsc-insight blockquote{margin:8px 0;padding:2px 12px;border-left:2px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary)}
.dsc-insight table{width:100%;margin:8px 0 4px;border-collapse:collapse;font-size:12.5px}
.dsc-insight th,.dsc-insight td{padding:5px 10px;border:1px solid var(--dsw-alias-border-l1);text-align:left;vertical-align:top}
.dsc-insight th{background:var(--dsw-alias-bg-sunken);font-weight:600}
.dsc-insight pre{margin:8px 0;padding:10px 12px;overflow:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-sunken)}
.dsc-insight code{font-family:var(--dsw-font-family-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12px}
.dsc-insight p code,.dsc-insight li code,.dsc-insight td code{padding:1px 5px;border-radius:5px;background:var(--dsw-alias-bg-sunken)}
.dsc-insight-status{display:flex;flex-direction:column;align-items:center;gap:12px;padding:36px 12px;color:var(--dsw-alias-label-secondary);font-size:13px}
.dsc-insight-note{margin-top:14px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1);font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dsc-notices-top{padding:0 0 10px}

.dsc-query{display:grid;grid-template-columns:112px minmax(0,1fr) 30px;align-items:start;gap:8px;margin-bottom:8px}
.dsc-query-index{font-size:11px;color:var(--dsw-alias-label-caption)}
.dsc-param{display:grid;grid-template-columns:minmax(0,1fr) 104px minmax(0,1fr) minmax(0,1.2fr) 30px;align-items:start;gap:8px;margin-bottom:8px}
.dsc-paramhead{margin-top:14px}
.dsc-paramhint{margin:-2px 0 8px}
.dsc-queryhead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:2px 0 6px}
.dsc-runresult{margin-top:12px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);font-size:12.5px;line-height:1.6}
.dsc-runrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dsc-runrow + .dsc-runrow{margin-top:4px}
.dsc-formerror{display:flex;gap:8px;align-items:flex-start;padding:9px 12px;border-radius:10px;font-size:12.5px;line-height:1.55;margin-top:12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,transparent);color:var(--dsw-alias-label-primary)}
.dsc-formerror-icon{display:inline-flex;flex:0 0 auto;color:var(--dsw-alias-state-error-primary);margin-top:2px}
.dsc-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px}
.dsc-datasetrow{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dsc-datasetrow:last-child{border-bottom:0}
.dsc-datasetmain{flex:1 1 auto;min-width:0}
.dsc-datasetname{font-size:13px;font-weight:600;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsc-datasetmeta{font-size:11.5px;color:var(--dsw-alias-label-tertiary);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsc-datasetactions{display:flex;align-items:center;gap:4px;flex:0 0 auto}
.dsc-rowchev{display:inline-flex;color:var(--dsw-alias-label-caption)}
.dsc-flip{transform:scaleX(-1)}
.dsc-badge-icon{display:inline-flex;align-items:center}
`;

    function installStyles(ctx) {
      ctx.effect(function () {
        var style = document.createElement("style");
        style.setAttribute("data-plugin-css", "dsh-vibeboard/client.css");
        style.textContent = css;
        document.head.appendChild(style);
        return function () {
          style.remove();
        };
      }, "dsh-vibeboard: styles");
    }

    // ── icons ──────────────────────────────────────────────────────────
    // 纯 path 描边图标：跟随 currentColor，不需要主题类名。
    function icon(paths) {
      return function Icon(props) {
        var size = (props && props.size) || 18;
        return h(
          "svg",
          {
            width: size,
            height: size,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: 1.8,
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": "true",
            className: props && props.className,
          },
          paths.map(function (d, index) {
            return h("path", { key: index, d: d });
          })
        );
      };
    }
    var VibeboardIcon = icon(["M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16V6A1.5 1.5 0 0 1 4 4.5z", "M8 21h8", "M12 17.5V21", "M7.5 13v-2.5", "M12 13V8.5", "M16.5 13v-1.5"]);
    var CardsIcon = icon(["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"]);
    var ListIcon = icon(["M9 6h11", "M9 12h11", "M9 18h11", "M4 6h.01", "M4 12h.01", "M4 18h.01"]);
    var RefreshIcon = icon(["M20 12a8 8 0 1 1-2.3-5.7", "M20 4v5h-5"]);
    var SettingsIcon = icon(["M4 7h8", "M18.5 7H20", "M4 17h2.5", "M13 17h7", "M18 7a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0z", "M11 17a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0z"]);
    var BackIcon = icon(["M14.5 5.5L8 12l6.5 6.5"]);
    var CloseIcon = icon(["M6 6l12 12", "M18 6L6 18"]);
    var PlusIcon = icon(["M12 5v14", "M5 12h14"]);
    var TrashIcon = icon(["M4 7h16", "M9.5 7V4.5h5V7", "M6.5 7l1 12.5h9l1-12.5", "M10 11v5", "M14 11v5"]);
    var PublishIcon = icon(["M12 15V4.5", "M7.5 9L12 4.5L16.5 9", "M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15"]);
    var PlayIcon = icon(["M8 5.5v13", "M8 5.5l11 6.5l-11 6.5"]);
    var DatabaseIcon = icon(["M4.5 5.5a7.5 3 0 1 0 15 0a7.5 3 0 1 0-15 0", "M4.5 5.5v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13", "M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"]);
    var WarningIcon = icon(["M12 4.5l9 15.5H3z", "M12 10.5v4", "M12 17.2h.01"]);
    var EditIcon = icon(["M4.5 19.5h4L19.5 8.5l-4-4L4.5 15.5z", "M12.5 7.5l4 4"]);
    var DownloadIcon = icon(["M12 4.5v10", "M7.5 10.5L12 15l4.5-4.5", "M5 19.5h14"]);
    var CheckIcon = icon(["M5 12.5l4.5 4.5L19 7.5"]);
    var LinkIcon = icon(["M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"]);
    var CopyIcon = icon(["M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1", "M9 21h9a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2z"]);
    // 星芒：与「生成 / 模型」类入口的通用记号同形。
    var InsightIcon = icon(["M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z", "M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"]);

    // ── controls ───────────────────────────────────────────────────────
    // 不引入宿主的 primitives 包（插件间禁止跨包 require），控件按宿主观感自写。
    var DOM_PROPS = ["onClick", "onKeyDown", "disabled", "title", "autoFocus", "id", "style", "aria-label"];

    function Button(props) {
      var className = "dsc-btn" + (props.variant ? " dsc-btn-" + props.variant : "") + (props.size ? " dsc-btn-" + props.size : "");
      return h(
        "button",
        Object.assign({ type: "button", className: className }, pick(props, DOM_PROPS)),
        props.icon ? h("span", { className: "dsc-btn-icon" }, props.icon) : null,
        props.children
      );
    }

    function IconButton(props) {
      return h(
        "button",
        Object.assign(
          { type: "button", className: props.small ? "dsc-iconbtn dsc-iconbtn-sm" : "dsc-iconbtn", "aria-label": props.label, title: props.label },
          pick(props, DOM_PROPS)
        ),
        props.children
      );
    }

    /** 卡片 / 列表切换：分段控件（role=tablist），只用于切换展示方式。 */
    function Segmented(props) {
      return h(
        "div",
        { className: "dsc-seg", role: "tablist", "aria-label": props.label },
        (props.options || []).map(function (option) {
          var selected = option.value === props.value;
          return h(
            "button",
            {
              key: option.value,
              type: "button",
              role: "tab",
              "aria-selected": selected,
              className: "dsc-seg-tab",
              onClick: function () {
                if (!selected) props.onChange(option.value);
              },
            },
            option.icon,
            h("span", null, option.label)
          );
        })
      );
    }

    function Select(props) {
      return h(
        "select",
        Object.assign(
          {
            className: "dsc-select",
            value: props.value,
            disabled: props.disabled,
            "aria-label": props.label,
            onChange: function (event) {
              props.onChange(event.target.value);
            },
          },
          pick(props, ["id", "autoFocus"])
        ),
        props.children
      );
    }

    function TextField(props) {
      return h(
        "input",
        Object.assign(
          {
            className: "dsc-input",
            type: props.type || "text",
            value: props.value,
            placeholder: props.placeholder,
            disabled: props.disabled,
            "aria-label": props.label,
            onChange: function (event) {
              props.onChange(props.type === "number" ? Number(event.target.value) : event.target.value);
            },
          },
          pick(props, ["id", "autoFocus", "onKeyDown", "spellCheck", "min", "max", "step"])
        )
      );
    }

    function TextArea(props) {
      return h(
        "textarea",
        Object.assign(
          {
            className: "dsc-textarea",
            value: props.value,
            rows: props.rows || 3,
            placeholder: props.placeholder,
            spellCheck: false,
            "aria-label": props.label,
            onChange: function (event) {
              props.onChange(event.target.value);
            },
          },
          pick(props, ["id", "autoFocus", "onKeyDown"])
        )
      );
    }

    function Field(props) {
      return h(
        "label",
        { className: "dsc-field" },
        h("span", { className: "dsc-fieldlabel" }, props.label),
        props.children,
        props.hint ? h("span", { className: "dsc-fieldhint" }, props.hint) : null
      );
    }

    function Badge(props) {
      return h(
        "span",
        { className: "dsc-badge" + (props.tone ? " dsc-badge-" + props.tone : "") },
        props.icon ? h("span", { className: "dsc-badge-icon" }, props.icon) : null,
        props.children
      );
    }

    function Banner(props) {
      return h(
        "div",
        { className: "dsc-banner dsc-banner-" + (props.tone || "info"), role: props.tone === "error" ? "alert" : undefined },
        props.icon === null ? null : h("span", { className: "dsc-banner-icon" }, props.icon || h(WarningIcon, { size: 15 })),
        h("div", { className: "dsc-banner-text" }, props.children),
        props.action || null,
        props.onDismiss
          ? h(IconButton, { label: t("dismiss"), onClick: props.onDismiss }, h(CloseIcon, { size: 14 }))
          : null
      );
    }

    function ErrorNote(props) {
      return h(
        "div",
        { className: "dsc-formerror", role: "alert" },
        h("span", { className: "dsc-formerror-icon" }, h(WarningIcon, { size: 15 })),
        h("div", null, props.children)
      );
    }

    function Dialog(props) {
      React.useEffect(
        function () {
          if (!props.open) return undefined;
          var onKey = function (event) {
            if (event.key === "Escape" && !event.defaultPrevented) {
              event.preventDefault();
              props.onClose();
            }
          };
          window.addEventListener("keydown", onKey, true);
          return function () {
            window.removeEventListener("keydown", onKey, true);
          };
        },
        [props.open, props.onClose]
      );
      if (!props.open || !ReactDOM || typeof document === "undefined") return null;
      return ReactDOM.createPortal(
        h(
          "div",
          {
            className: "dsc-overlay",
            onMouseDown: function (event) {
              if (event.target === event.currentTarget && !props.busy) props.onClose();
            },
          },
          h(
            "div",
            {
              className: "dsc-dialog" + (props.wide ? " dsc-dialog-wide" : ""),
              role: "dialog",
              "aria-modal": "true",
              "aria-label": props.title,
            },
            h(
              "div",
              { className: "dsc-dialoghead" },
              h("div", { className: "dsc-dialogtitle" }, props.title),
              h(IconButton, { label: t("close"), onClick: props.onClose, disabled: props.busy }, h(CloseIcon, { size: 16 }))
            ),
            props.description ? h("div", { className: "dsc-dialogdesc" }, props.description) : null,
            h("div", { className: "dsc-dialogbody" }, props.children),
            props.footer ? h("div", { className: "dsc-dialogfoot" }, props.footer) : null
          )
        ),
        document.body
      );
    }

    // ── AI 解读 ────────────────────────────────────────────────────────

    /**
     * 模型返回的 Markdown 里，一行的行内记号（**粗体**、`代码`）转成 React 节点。
     * 不走 innerHTML：解读文本是模型生成的，按纯文本建节点最稳妥。
     */
    function inlineMarkdown(text, keyPrefix) {
      var nodes = [];
      var pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
      var last = 0;
      var match;
      var index = 0;
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) nodes.push(text.slice(last, match.index));
        var token = match[0];
        if (token.charCodeAt(0) === 96) {
          nodes.push(h("code", { key: keyPrefix + "-c" + index }, token.slice(1, -1)));
        } else {
          nodes.push(h("strong", { key: keyPrefix + "-b" + index }, token.slice(2, -2)));
        }
        index += 1;
        last = match.index + token.length;
      }
      if (last < text.length) nodes.push(text.slice(last));
      return nodes.length === 0 ? String(text) : nodes;
    }

    var TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
    function tableCells(line) {
      var body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
      return body.split("|").map(function (cell) { return cell.trim(); });
    }

    /**
     * 解读文本（Markdown）→ React 节点。只认常见结构：标题、列表、表格、分割线、引用、代码块、段落。
     * 认不出的写法原样当文字，不会丢内容。
     */
    function renderMarkdown(markdown) {
      var lines = String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
      var blocks = [];
      var list = null;
      var table = null;
      var code = null;
      var paragraph = [];
      var key = 0;
      var flushParagraph = function () {
        if (paragraph.length === 0) return;
        blocks.push(h("p", { key: "p" + key++ }, inlineMarkdown(paragraph.join(" "), "p" + key)));
        paragraph = [];
      };
      var flushList = function () {
        if (!list) return;
        blocks.push(h(list.ordered ? "ol" : "ul", { key: "l" + key++ }, list.items));
        list = null;
      };
      var flushTable = function () {
        if (!table) return;
        var head = table.rows[0];
        var body = table.rows.slice(1);
        blocks.push(
          h("table", { key: "t" + key++ },
            head ? h("thead", null, h("tr", null, head.map(function (cell, at) { return h("th", { key: at }, inlineMarkdown(cell, "th" + at)); }))) : null,
            h("tbody", null, body.map(function (row, at) {
              return h("tr", { key: at }, row.map(function (cell, col) { return h("td", { key: col }, inlineMarkdown(cell, "td" + at + "-" + col)); }));
            }))
          )
        );
        table = null;
      };
      for (var n = 0; n < lines.length; n++) {
        var line = lines[n];
        var trimmed = line.trim();
        // 代码块：围栏之间的内容原样保留，不解析里面的记号
        if (code) {
          if (/^(```|~~~)/.test(trimmed)) {
            blocks.push(h("pre", { key: "c" + key++ }, h("code", null, code.lines.join("\n"))));
            code = null;
          } else code.lines.push(line);
          continue;
        }
        if (/^(```|~~~)/.test(trimmed)) {
          flushParagraph();
          flushList();
          flushTable();
          code = { lines: [] };
          continue;
        }
        var heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
        var item = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line);
        // 表格：表头行后紧跟分隔行才算开始；之后的分隔行直接跳过，数据行续在当前表上
        var separator = TABLE_SEPARATOR.test(trimmed);
        var isRow = !separator && trimmed.includes("|") && trimmed.split("|").length >= 2 && (table !== null || n + 1 < lines.length && TABLE_SEPARATOR.test(lines[n + 1]));
        if (separator && table) continue;
        if (heading) {
          flushParagraph();
          flushList();
          flushTable();
          blocks.push(h("h" + heading[1].length, { key: "h" + key++ }, inlineMarkdown(heading[2], "h" + key)));
        } else if (item && !isRow) {
          flushParagraph();
          flushTable();
          var ordered = /^\d/.test(item[1]);
          if (!list || list.ordered !== ordered) {
            flushList();
            list = { ordered: ordered, items: [] };
          }
          list.items.push(h("li", { key: list.items.length }, inlineMarkdown(item[2], "li" + key + "-" + list.items.length)));
        } else if (isRow) {
          flushParagraph();
          flushList();
          table = table || { rows: [] };
          table.rows.push(tableCells(trimmed));
        } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
          flushParagraph();
          flushList();
          flushTable();
          blocks.push(h("hr", { key: "r" + key++ }));
        } else if (/^>/.test(trimmed)) {
          flushParagraph();
          flushList();
          flushTable();
          blocks.push(h("blockquote", { key: "q" + key++ }, inlineMarkdown(trimmed.replace(/^>\s?/, ""), "q" + key)));
        } else if (trimmed === "") {
          flushParagraph();
          flushList();
          flushTable();
        } else {
          if (table) flushTable();
          paragraph.push(trimmed);
        }
      }
      if (code) blocks.push(h("pre", { key: "c" + key++ }, h("code", null, code.lines.join("\n"))));
      flushParagraph();
      flushList();
      flushTable();
      return blocks;
    }

    /**
     * 「AI 解读」弹窗：打开即向宿主要的解读（宿主用页面当前的数据问模型），支持重试、重新解读、复制。
     * `params` / `paramsKey`：面板此刻的参数取值及其稳定键——解读的是用户正在看的那一份数据；
     * 取值变了（页面提交新查询）请求重发，键不变就不重发。
     */
    function InsightDialog(props) {
      var vibeboard = props.vibeboard;
      var pair = React.useState({ status: "loading", text: "", error: "", model: "", ranAt: null });
      var state = pair[0];
      var patch = function (partial) { pair[1](function (prev) { return Object.assign({}, prev, partial); }); };
      var attempt = React.useState(0);
      var paramsKey = props.paramsKey || "";
      // 页面此刻的 KPI 读数（面板现向页面要的，见 VibeboardView 的 readKpis）；没有就不带这个字段
      var kpis = Array.isArray(props.kpis) ? props.kpis : [];
      var copiedPair = React.useState(false);
      var copied = copiedPair[0];
      var copyTimer = React.useRef(0);
      React.useEffect(function () { return function () { clearTimeout(copyTimer.current); }; }, []);

      React.useEffect(
        function () {
          var controller = new AbortController();
          var alive = true;
          patch({ status: "loading", error: "" });
          api(Object.assign({ action: "vibeboard-insight", id: vibeboard.id }, props.params ? { params: props.params } : {}, kpis.length > 0 ? { kpis: kpis } : {}), { signal: controller.signal })
            .then(function (payload) {
              if (alive) patch({ status: "done", text: payload.text || "", model: payload.model || "", ranAt: payload.ranAt || null });
            })
            .catch(function (error) {
              // 关弹窗 / 重新解读时主动中止的请求不算失败
              if (!alive || controller.signal.aborted) return;
              patch({ status: "error", error: messageOf(error) });
            });
          return function () {
            alive = false;
            controller.abort();
          };
        },
        [vibeboard.id, attempt[0], paramsKey]
      );
      var regenerate = function () {
        attempt[1](function (n) { return n + 1; });
      };
      var copy = function () {
        copyToClipboard(state.text, function () {
          copiedPair[1](true);
          clearTimeout(copyTimer.current);
          copyTimer.current = setTimeout(function () { copiedPair[1](false); }, 1500);
        });
      };

      var empty = state.text.trim().length === 0;
      var body =
        state.status === "loading"
          ? h("div", { className: "dsc-insight-status" }, h(Spinner), h("div", null, t("insightLoading")))
          : state.status === "error"
            ? h(Banner, { tone: "error", action: h(Button, { variant: "outline", size: "sm", onClick: regenerate }, t("insightRetry")) }, t("insightFailed", { error: state.error }))
            : empty
              ? h(Banner, { tone: "warn", action: h(Button, { variant: "outline", size: "sm", onClick: regenerate }, t("insightRetry")) }, t("insightEmpty"))
              : h(
                  "div",
                  { className: "dsc-insight" },
                  renderMarkdown(state.text),
                  h("div", { className: "dsc-insight-note" }, t("insightNote", { time: state.ranAt ? clockTime(state.ranAt) : "" }))
                );

      return h(
        Dialog,
        {
          open: true,
          wide: true,
          title: t("insightTitle"),
          onClose: props.onClose,
          busy: false,
          footer: [
            h("span", { key: "model", className: "dsc-dialogfoot-start dsc-fieldhint" }, state.model || ""),
            h(Button, { key: "regenerate", disabled: state.status === "loading", onClick: regenerate }, t("insightRetry")),
            h(Button, { key: "copy", disabled: state.status !== "done" || empty, onClick: copy }, t(copied ? "publicLinkCopied" : "insightCopy")),
            h(Button, { key: "close", variant: "primary", onClick: props.onClose }, t("close")),
          ]
        },
        props.hasData === false ? h("div", { className: "dsc-notices dsc-notices-top" }, h(Banner, { tone: "info" }, t("insightNoData"))) : null,
        body
      );
    }

    // ── data ───────────────────────────────────────────────────────────
    // 把文本存成文件：优先走宿主的保存对话框（桌面端可以自己挑目录），没有宿主能力时退回浏览器的下载。
    async function saveTextFile(text, name) {
      var blob = new Blob([text], { type: "text/html;charset=utf-8" });
      var actions = optionalService("fileActions");
      if (actions && typeof actions.save === "function") {
        return await actions.save({ read: async function () { return blob; }, name: name, mediaType: "text/html" }, actions.canSaveAs ? "saveAs" : "download");
      }
      triggerDownload(blob, name);
      return { status: "requested" };
    }

    function triggerDownload(blob, name) {
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    // 可选服务按需取（不进 inject 依赖：缺了也不影响面板激活）。
    function optionalService(name) {
      try {
        return APP_CTX && typeof APP_CTX.get === "function" ? APP_CTX.get(name) : null;
      } catch (error) {
        return null;
      }
    }

    // 「在 Finder 中显示」靠宿主的 remote.session 服务；没有就不给这个入口。
    function canReveal() {
      var remote = optionalService("remote");
      return !!(remote && remote.session && typeof remote.session.openWorkspacePath === "function");
    }

    function isDarwin() {
      var root = document.documentElement;
      return !!(root && root.dataset && root.dataset.platform === "darwin");
    }

    async function revealPath(path) {
      var remote = optionalService("remote");
      var opened = await remote.session.openWorkspacePath({ path: path, action: "reveal" }, AbortSignal.timeout(5000));
      if (!opened || !opened.ok) throw new Error("reveal failed");
    }

    /** 调宿主 API。`init.signal` 给了就带上：关弹窗时中止还在路上的请求（已中止的请求 fetch 会 reject）。 */

    /** 调宿主 API。`init.signal` 给了就带上：关弹窗时中止还在路上的请求（已中止的请求 fetch 会 reject）。 */
    function api(body, init) {
      return fetch(API, Object.assign({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }, init || {}))
        .then(function (response) {
          return response.json();
        })
        .then(function (payload) {
          if (!payload || payload.ok !== true) {
            throw new Error((payload && payload.error) || "request failed: " + body.action);
          }
          return payload;
        });
    }

    function readStoredView() {
      try {
        var stored = localStorage.getItem(VIEW_STORAGE);
        return stored === "list" || stored === "cards" ? stored : "cards";
      } catch (error) {
        return "cards";
      }
    }

    /** 某张看板上次用的参数取值；没记过（或本机不让存）就是 undefined。 */
    function readStoredParams(id) {
      try {
        var all = JSON.parse(localStorage.getItem(PARAMS_STORAGE) || "{}");
        var stored = all && typeof all === "object" ? all[id] : null;
        return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : undefined;
      } catch (error) {
        return undefined;
      }
    }

    function writeStoredParams(id, params) {
      try {
        var all = JSON.parse(localStorage.getItem(PARAMS_STORAGE) || "{}");
        if (!all || typeof all !== "object") all = {};
        if (params) all[id] = params;
        else delete all[id];
        localStorage.setItem(PARAMS_STORAGE, JSON.stringify(all));
      } catch (error) {
        // 隐私模式存不下就算了：这次还能用，下次打开回到默认参数
      }
    }

    /** 服务端回来的参数取值：空对象当「没有参数」，不占记忆。 */
    function rememberableParams(params) {
      return params && typeof params === "object" && Object.keys(params).length ? params : undefined;
    }

    var state = { overview: null, loading: false, error: "", view: readStoredView(), activeId: null };
    var subscribers = new Set();
    var inflight = null;

    function setState(patch) {
      var changed = false;
      Object.keys(patch).forEach(function (key) {
        if (!Object.is(state[key], patch[key])) {
          state[key] = patch[key];
          changed = true;
        }
      });
      if (changed) subscribers.forEach(function (listener) { listener(); });
    }

    function selectOverview() { return state.overview; }
    function selectVibeboards() { return (state.overview && state.overview.vibeboards) || []; }
    function selectLoading() { return state.loading; }
    function selectError() { return state.error; }
    function selectView() { return state.view; }
    function selectActiveId() { return state.activeId; }

    function useStore(selector) {
      var pair = React.useState(function () { return selector(state); });
      var setValue = pair[1];
      React.useEffect(
        function () {
          var update = function () {
            var next = selector(state);
            setValue(function (prev) { return Object.is(prev, next) ? prev : next; });
          };
          subscribers.add(update);
          update();
          return function () { subscribers.delete(update); };
        },
        [selector]
      );
      return pair[0];
    }

    /** 拉一次总览；在途请求复用，列表页轮询与各处「改完刷新」都走这里。 */
    function loadOverview() {
      if (inflight) return inflight;
      setState({ loading: true, error: "" });
      inflight = api({ action: "overview" })
        .then(function (payload) {
          setState({ overview: payload, loading: false });
          return payload;
        })
        .catch(function (error) {
          setState({ loading: false, error: messageOf(error) });
          return null;
        })
        .then(function (result) {
          inflight = null;
          return result;
        });
      return inflight;
    }

    // ── theme bridge ───────────────────────────────────────────────────
    // 把宿主的主题 token 读出来，经 postMessage 写进沙箱 iframe 里的页面。
    var THEME_KEYS = [
      "--dsw-alias-bg-base", "--dsw-alias-bg-layer-1", "--dsw-alias-bg-layer-2", "--dsw-alias-bg-layer-3", "--dsw-alias-bg-overlay", "--dsw-alias-bg-skeleton",
      "--dsw-alias-border-l1", "--dsw-alias-border-l2", "--dsw-alias-border-l3", "--dsw-alias-border-l4",
      "--dsw-alias-label-primary", "--dsw-alias-label-secondary", "--dsw-alias-label-tertiary", "--dsw-alias-label-caption", "--dsw-alias-label-dimmed", "--dsw-alias-label-on-color",
      "--dsw-alias-brand-primary", "--dsw-alias-brand-text", "--dsw-alias-link",
      "--dsw-alias-state-success-primary", "--dsw-alias-state-warn-primary", "--dsw-alias-state-error-primary", "--dsw-alias-state-business-primary", "--dsw-alias-state-business-tertiary", "--dsw-alias-state-done-primary", "--dsw-alias-state-idle-primary",
      "--dsw-alias-chart-messages", "--dsw-alias-chart-system", "--dsw-alias-chart-tools",
      "--dsw-alias-label-primary-foreground", "--dsw-alias-label-primary-inverted", "--dsw-alias-label-primary-bluish", "--dsw-alias-label-primary-dimmed", "--dsw-alias-border-selected",
      "--dsw-alias-state-success-secondary", "--dsw-alias-state-warn-secondary", "--dsw-alias-state-error-secondary",
      "--dsw-alias-button-primary-fill", "--dsw-alias-button-primary-hover", "--dsw-alias-button-info-fill", "--dsw-alias-interactive-bg-hover", "--dsw-alias-interactive-bg-active", "--dsw-alias-card-fill", "--dsw-alias-card-fill-hover", "--dsw-alias-tooltip-bg", "--dsw-alias-tooltip-label",
      "--dsw-font-family", "--dsw-font-family-mono", "--ds-font-family-code",
    ];
    var themeSubscribers = new Set();
    var themeWatch = null;
    var themeSnapshot = null;

    function readThemeMode() {
      if (typeof document === "undefined") return "light";
      var roots = [document.documentElement, document.body].filter(Boolean);
      for (var index = 0; index < roots.length; index++) {
        var scheme = "";
        try {
          scheme = roots[index].style.colorScheme || getComputedStyle(roots[index]).colorScheme;
        } catch (error) {
          scheme = "";
        }
        if (scheme === "dark" || scheme === "light") return scheme;
      }
      return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }

    function readTheme() {
      var theme = {};
      if (typeof document !== "undefined" && typeof getComputedStyle === "function") {
        // 这版宿主把 token 定义在 <body> 上（<html> 上读不到）：先读 body、再退回 <html>，哪里有值用哪里。
        var roots = [document.documentElement, document.body].filter(Boolean);
        var styles = [];
        try {
          styles = roots.map(function (root) { return getComputedStyle(root); });
        } catch (error) {
          styles = [];
        }
        THEME_KEYS.forEach(function (key) {
          var value = "";
          for (var index = styles.length - 1; index >= 0 && !value; index--) {
            value = styles[index].getPropertyValue(key).trim();
          }
          if (value) theme[key] = value;
        });
      }
      return { theme: theme, themeMode: readThemeMode() };
    }

    function checkTheme() {
      var next = readTheme();
      var signature = JSON.stringify(next);
      if (!themeSnapshot || signature !== themeSnapshot.signature) {
        themeSnapshot = Object.assign({ signature: signature }, next);
        var snapshot = themeSnapshot;
        themeSubscribers.forEach(function (listener) { listener(snapshot); });
      }
      return themeSnapshot;
    }

    /** 订阅主题变化：属性变更 + 系统明暗切换 + 低频轮询兜底（宿主换主题不一定改属性）。 */
    function subscribeTheme(listener) {
      themeSubscribers.add(listener);
      if (!themeWatch) {
        var media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
        var onMedia = function () { checkTheme(); };
        var observer = null;
        if (typeof MutationObserver === "function" && typeof document !== "undefined") {
          observer = new MutationObserver(function () { checkTheme(); });
          [document.documentElement, document.body].filter(Boolean).forEach(function (node) {
            observer.observe(node, { attributes: true });
          });
        }
        if (media) {
          if (media.addEventListener) media.addEventListener("change", onMedia);
          else media.addListener(onMedia);
        }
        var poll = setInterval(checkTheme, 2500);
        themeWatch = {
          stop: function () {
            clearInterval(poll);
            if (observer) observer.disconnect();
            if (media) {
              if (media.removeEventListener) media.removeEventListener("change", onMedia);
              else media.removeListener(onMedia);
            }
          },
        };
      }
      listener(checkTheme());
      return function () {
        themeSubscribers.delete(listener);
        if (themeSubscribers.size === 0 && themeWatch) {
          themeWatch.stop();
          themeWatch = null;
        }
      };
    }

    function useTheme() {
      var pair = React.useState(function () { return themeSnapshot || readTheme(); });
      var setTheme = pair[1];
      React.useEffect(function () {
        return subscribeTheme(function (next) {
          setTheme(function (prev) { return prev.signature === next.signature ? prev : next; });
        });
      }, []);
      return pair[0];
    }

    function postToFrame(frame, message) {
      var target = frame && frame.contentWindow;
      if (!target) return false;
      target.postMessage(message, "*");
      return true;
    }

    /** 复制到剪贴板；没有 clipboard 权限时退回 execCommand，无论成败都回调。 */
    function copyToClipboard(text, done) {
      var fallback = function () {
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        try { document.execCommand("copy"); } catch (e) { /* noop */ }
        document.body.removeChild(area);
        done();
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    }

    function CopyButton(props) {
      var pair = React.useState(false);
      var copied = pair[0];
      return h(
        IconButton,
        {
          small: true,
          label: copied ? t("publicLinkCopied") : t("publicLinkCopy"),
          onClick: function () {
            copyToClipboard(props.text, function () {
              pair[1](true);
              setTimeout(function () { pair[1](false); }, 1500);
            });
          },
        },
        copied ? h(CheckIcon, { size: 14 }) : h(CopyIcon, { size: 14 })
      );
    }

    // 分享通道状态 → (颜色 token, 文案键)
    var SHARE_STATE_COLORS = {
      online: "var(--dsw-alias-state-success-primary)",
      offline: "var(--dsw-alias-state-warn-primary)",
      unsupported: "var(--dsw-alias-state-warn-primary)",
      disabled: "var(--dsw-alias-label-tertiary)",
      error: "var(--dsw-alias-state-error-primary)",
      none: "var(--dsw-alias-label-tertiary)",
    };

    /**
     * 看板设置里的「公网链接」区：开/关一条分享，展示链接与通道状态。
     * 分享本身存在宿主半（shares.json），公网地址由 dsh-remote-relay 的 publicMount 服务给出；
     * 没装它时只展示本机地址。带 hooks，必须 h(PublicLinkSection, props) 渲染。
     */
    function PublicLinkSection(props) {
      var vibeboard = props.vibeboard;
      var overview = props.overview;
      var theme = useTheme();
      var shares = overview && Array.isArray(overview.shares) ? overview.shares : [];
      var share = null;
      for (var i = 0; i < shares.length; i++) if (shares[i].vibeboardId === vibeboard.id) { share = shares[i]; break; }
      var pair = React.useState({ busy: false, error: "", confirmRevoke: false, editing: false, slug: "" });
      var state = pair[0];
      var patch = function (partial) { pair[1](function (prev) { return Object.assign({}, prev, partial); }); };

      var run = function (body) {
        patch({ busy: true, error: "" });
        api(body)
          .then(function () { return loadOverview(); })
          .then(function () { patch({ busy: false, confirmRevoke: false }); })
          .catch(function (error) { patch({ busy: false, error: messageOf(error) }); });
      };
      // 开启与「同步当前主题」是同一个幂等动作：已存在则只更新主题。
      var capture = function () {
        run({ action: "share-create", id: vibeboard.id, theme: theme.theme, themeMode: theme.themeMode });
      };
      // 改公网链接的最后一段名称：服务端先查重再挂，成功后才退出编辑；失败把原因留在弹窗里。
      var saveSlug = function () {
        if (!share) return;
        patch({ busy: true, error: "" });
        api({ action: "share-rename", id: share.id, slug: state.slug })
          .then(function () { return loadOverview(); })
          .then(function () { patch({ busy: false, editing: false, slug: "" }); })
          .catch(function (error) { patch({ busy: false, error: messageOf(error) }); });
      };

      if (!share) {
        return h("div", { className: "dsc-field" },
          h("span", { className: "dsc-fieldlabel" }, t("publicLink")),
          h("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } },
            h("span", { className: "dsc-fieldhint" }, t("publicLinkHint")),
            h(Button, { size: "small", icon: h(LinkIcon, { size: 14 }), disabled: state.busy, onClick: capture }, state.busy ? h(Spinner) : null, t("publicLinkEnable"))
          ),
          state.error ? h(ErrorNote, null, state.error) : null
        );
      }

      var linkState = share.state || "none";
      var url = share.url || share.localUrl || "";
      var isLocal = !share.url && !!share.localUrl;
      var muted = { fontSize: 12, color: "var(--dsw-alias-label-secondary)", lineHeight: 1.5 };
      return h("div", { className: "dsc-field" },
        h("span", { className: "dsc-fieldlabel" }, t("publicLink")),
        h("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" } },
          h("span", { style: { flex: "none", width: 8, height: 8, borderRadius: 4, background: SHARE_STATE_COLORS[linkState] || SHARE_STATE_COLORS.none } }),
          h("span", { title: share.reason || "", style: { fontSize: 12, fontWeight: 550 } }, t("shareState_" + linkState)),
          h("span", { style: { flex: 1 } }),
          // 没带主题的分享（助手开的链接）也能在这里补上当前主题
          h(Button, { size: "small", variant: "ghost", disabled: state.busy, onClick: capture }, t("publicLinkSyncTheme")),
          h(Button, { size: "small", variant: "ghost", disabled: state.busy, onClick: function () { patch({ confirmRevoke: true, error: "" }); } }, t("publicLinkRevoke"))
        ),
        h("div", { style: { display: "flex", alignItems: "center", gap: 6, marginTop: 4 } },
          isLocal ? h("span", { style: muted }, t("publicLinkLocal") + "：") : null,
          h("code", { className: "dsc-mono", title: url, style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, url),
          h(CopyButton, { text: url }),
          h(Button, { size: "small", variant: "ghost", disabled: !url, onClick: function () { window.open(url, "_blank", "noopener"); } }, t("publicLinkOpen")),
          // 只改最后一段：编辑时把地址前半截留在输入框前面，保存前看清完整地址
          h(Button, { size: "small", variant: "ghost", disabled: state.busy, onClick: function () { patch({ editing: !state.editing, error: "", slug: share.slug || "" }); } }, t("publicLinkRename"))
        ),
        state.editing
          ? h("div", { style: { marginTop: 6 } },
              h("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" } },
                share.urlBase
                  ? h("code", { className: "dsc-mono", title: share.urlBase, style: { flex: "0 1 auto", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, share.urlBase)
                  : null,
                h("div", { style: { flex: "1 1 200px", minWidth: 160 } },
                  h(TextField, {
                    value: state.slug,
                    label: t("publicLinkSlugLabel"),
                    placeholder: t("publicLinkSlugPlaceholder"),
                    disabled: state.busy,
                    autoFocus: true,
                    onChange: function (value) { patch({ slug: value }); },
                    onKeyDown: function (event) { if (event.key === "Enter") { event.preventDefault(); saveSlug(); } },
                  })),
                h(Button, { size: "small", disabled: state.busy || !String(state.slug || "").trim(), onClick: saveSlug }, t("save")),
                h(Button, { size: "small", variant: "ghost", disabled: state.busy, onClick: function () { patch({ editing: false, error: "", slug: "" }); } }, t("cancel"))
              ),
              h("div", { style: Object.assign({}, muted, { marginTop: 4 }) }, t("publicLinkSlugHint"))
            )
          : null,
        h("div", { style: Object.assign({}, muted, { marginTop: 4 }) },
          t("publicLinkHits", { count: share.hits || 0 }),
          " · ",
          share.lastAccessAt ? t("publicLinkLastAccess", { when: relativeTime(share.lastAccessAt) }) : t("publicLinkNoAccess")
        ),
        h("div", { style: Object.assign({}, muted, { marginTop: 2 }) }, t("publicLinkThemeHint")),
        state.confirmRevoke
          ? h(Banner, {
              tone: "warn",
              action: h("div", { style: { display: "flex", gap: 6 } },
                h(Button, { size: "small", variant: "ghost", disabled: state.busy, onClick: function () { patch({ confirmRevoke: false }); } }, t("keep")),
                h(Button, { size: "small", variant: "danger", disabled: state.busy, autoFocus: true, onClick: function () { run({ action: "share-revoke", id: share.id }); } }, t("publicLinkConfirmRevoke"))
              ),
            }, t("publicLinkRevokeAsk"))
          : null,
        state.error ? h(ErrorNote, null, state.error) : null
      );
    }

    // ── shared pieces ──────────────────────────────────────────────────
    function DatasetOptions(props) {
      var overview = props.overview;
      return h(
        Select,
        { value: props.value, label: props.label, onChange: props.onChange, disabled: props.disabled, id: props.id },
        h("option", { value: "" }, t("datasetNone")),
        (overview.datasets || []).map(function (dataset) {
          return h("option", { key: dataset.id, value: dataset.id }, dataset.name);
        }),
        h("option", { value: "__new" }, t("datasetCreate"))
      );
    }

    function IntervalOptions(props) {
      return h(
        Select,
        { value: String(props.value), label: props.label, onChange: function (value) { props.onChange(Number(value)); }, disabled: props.disabled, id: props.id },
        (props.intervals || [0]).map(function (seconds) {
          return h("option", { key: seconds, value: String(seconds) }, intervalText(seconds));
        })
      );
    }

    /** 试运行结果摘要：每个数据键一行，失败的单独列出。 */
    function RunSummary(props) {
      var result = props.result;
      var errors = result.errors || [];
      var keys = Object.keys(result.data || {});
      return h(
        "div",
        { className: "dsc-runresult" },
        h(Badge, { tone: errors.length ? "warn" : "brand" },
          errors.length ? t("runFailed", { count: errors.length }) : t("runOk", { ms: result.elapsedMs })),
        keys.map(function (key) {
          var table = result.data[key];
          return h(
            "div",
            { className: "dsc-runrow", key: key },
            h(Badge, null, key),
            h("span", null, t("runRow", { rows: formatNumber(table.rowCount), ms: table.elapsedMs })),
            table.truncated ? h("span", { className: "dsc-fieldhint" }, t("runTruncated")) : null
          );
        }),
        errors.map(function (item) {
          return h("div", { className: "dsc-runrow", key: "error-" + item.key }, h(Badge, null, item.key), h("span", null, messageOf(item.error)));
        })
      );
    }

    /** 取数脚本编辑器：名称 + 数据源 + 若干条只读 SQL。保存后把记录交给 onSaved。 */
    // 编辑器里的轻量扫描：去掉注释后找 {{名}}，只用来即时提示；保存和试运行以服务端校验为准
    function placeholdersInSql(sql) {
      var text = String(sql || "")
        .replace(/\/\*[\s\S]*?\*\//g, " ")
        .replace(/--[^\n]*/g, " ")
        .replace(/(^|\n)[ \t]*#[^\n]*/g, "$1");
      var out = [];
      var pattern = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
      var match;
      while ((match = pattern.exec(text))) if (out.indexOf(match[1]) === -1) out.push(match[1]);
      return out;
    }

    function DatasetEditor(props) {
      var overview = props.overview;
      var initial = props.initial || null;
      var pair = React.useState(function () {
        var queries = initial && initial.queries.length
          ? initial.queries.map(function (item) { return { key: item.key, sql: item.sql }; })
          : [{ key: "q1", sql: "" }];
        return {
          name: initial ? initial.name : "",
          connectionId: initial ? initial.connectionId : overview.connections.length === 1 ? overview.connections[0].id : "",
          queries: queries,
          params: initial && initial.params
            ? initial.params.map(function (item) {
                return {
                  name: item.name,
                  type: item.type,
                  label: item.label || "",
                  defaultValue: Array.isArray(item.default) ? item.default.join(", ") : item.default === undefined || item.default === null ? "" : String(item.default),
                };
              })
            : [],
          maxRows: initial ? initial.maxRows : 1000,
          busy: "",
          error: "",
          result: null,
        };
      });
      var form = pair[0];
      var setForm = pair[1];
      var patch = function (partial) {
        setForm(function (prev) { return Object.assign({}, prev, partial); });
      };
      var updateQuery = function (index, key, value) {
        patch({
          queries: form.queries.map(function (item, at) { return at === index ? Object.assign({}, item, { [key]: value }) : item; }),
          result: null,
        });
      };
      var updateParam = function (index, key, value) {
        patch({
          params: form.params.map(function (item, at) { return at === index ? Object.assign({}, item, { [key]: value }) : item; }),
          result: null,
        });
      };
      var collect = function () {
        return {
          name: form.name.trim(),
          connectionId: form.connectionId,
          maxRows: form.maxRows,
          queries: form.queries
            .map(function (item) { return { key: item.key.trim(), sql: item.sql.trim() }; })
            .filter(function (item) { return item.key !== "" || item.sql !== ""; }),
          // 整行都空着的参数不算声明；默认值留空交给服务端按「空」处理。
          params: form.params
            .map(function (item) { return { name: item.name.trim(), type: item.type, label: item.label.trim(), default: item.defaultValue.trim() }; })
            .filter(function (item) { return item.name !== "" || item.label !== "" || item.default !== ""; }),
        };
      };
      var validate = function (draft) {
        if (!draft.connectionId) return t("needConnection");
        if (!draft.queries.length || draft.queries.some(function (item) { return item.key === "" || item.sql === ""; })) {
          return t("needQueries");
        }
        if (draft.params.some(function (item) { return item.name === "" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(item.name); })) {
          return t("needParamName");
        }
        return "";
      };
      // SQL 里出现了、参数表里还没有的占位符：保存和试运行都会被服务端拦下，这里先亮出来，点一下就能补
      var missingParams = (function () {
        var declared = form.params.map(function (item) {
          return item.name.trim();
        });
        var out = [];
        form.queries.forEach(function (item) {
          placeholdersInSql(item.sql).forEach(function (name) {
            if (declared.indexOf(name) === -1 && out.indexOf(name) === -1) out.push(name);
          });
        });
        return out;
      })();
      // 写在 in ({{名}}) 里的多半是一组值，默认按「一组值」建，其余按文本
      var typeForParam = function (name) {
        var pattern = new RegExp("\\bin\\s*\\(\\s*'?\\{\\{\\s*" + name + "\\s*\\}\\}", "i");
        return form.queries.some(function (item) {
          return pattern.test(item.sql);
        })
          ? "list"
          : "text";
      };
      var addParams = function (names) {
        patch({
          params: form.params.concat(
            names.map(function (name) {
              return { name: name, type: typeForParam(name), label: "", defaultValue: "" };
            })
          ),
        });
      };
      var run = function () {
        var draft = collect();
        var problem = validate(draft);
        if (problem) {
          patch({ error: problem, result: null });
          return;
        }
        patch({ busy: "run", error: "" });
        api({ action: "dataset-run", dataset: draft, limit: 50 })
          .then(function (payload) { patch({ busy: "", result: payload }); })
          .catch(function (error) { patch({ busy: "", error: messageOf(error), result: null }); });
      };
      var save = function () {
        var draft = collect();
        var problem = validate(draft);
        if (problem) {
          patch({ error: problem, result: null });
          return;
        }
        patch({ busy: "save", error: "" });
        var body = {
          action: "dataset-save",
          name: draft.name || undefined,
          connectionId: draft.connectionId,
          queries: draft.queries,
          params: draft.params,
          maxRows: draft.maxRows,
        };
        if (initial) body.id = initial.id;
        if (props.sessionId) body.sessionId = props.sessionId;
        api(body)
          .then(function (payload) {
            return loadOverview().then(function () {
              patch({ busy: "" });
              props.onSaved(payload.dataset);
            });
          })
          .catch(function (error) { patch({ busy: "", error: messageOf(error) }); });
      };

      return h(
        "div",
        { className: "dsc-editor" },
        h(Field, { label: t("datasetNameLabel") },
          h(TextField, { value: form.name, placeholder: t("datasetNamePlaceholder"), label: t("datasetNameLabel"), onChange: function (value) { patch({ name: value }); } })),
        h(Field, { label: t("connectionLabel") },
          overview.connections.length
            ? h(Select, { value: form.connectionId, label: t("connectionLabel"), onChange: function (value) { patch({ connectionId: value, result: null }); } },
                // 未选时给一个占位项：原生 select 没有 value="" 的选项时会直接显示第一项（可能是生产库），看着像已选中
                h("option", { value: "", disabled: true }, t("chooseConnection")),
                overview.connections.map(function (connection) {
                  return h("option", { key: connection.id, value: connection.id }, connection.name + (connection.demo ? " · demo" : ""));
                }))
            : h("div", { className: "dsc-fieldhint" }, t("dependencyMissing"))),
        h("div", { className: "dsc-queryhead" },
          h("span", { className: "dsc-fieldlabel" }, t("queriesLabel")),
          h(Button, { size: "sm", icon: h(PlusIcon, { size: 14 }), onClick: function () { patch({ queries: form.queries.concat([{ key: "q" + (form.queries.length + 1), sql: "" }]) }); } }, t("addQuery"))),
        form.queries.map(function (item, index) {
          return h(
            "div",
            { className: "dsc-query", key: index },
            h(TextField, { value: item.key, placeholder: "key", label: t("queryKeyLabel"), disabled: form.busy === "save", onChange: function (value) { updateQuery(index, "key", value); } }),
            h(TextArea, { value: item.sql, rows: 2, placeholder: "SELECT …", label: t("querySqlLabel"), disabled: form.busy === "save", onChange: function (value) { updateQuery(index, "sql", value); } }),
            h(IconButton, { label: t("removeQuery"), disabled: form.queries.length === 1, onClick: function () { patch({ queries: form.queries.filter(function (at, at2) { return at2 !== index; }), result: null }); } }, h(TrashIcon, { size: 15 }))
          );
        }),
        h("div", { className: "dsc-queryhead dsc-paramhead" },
          h("span", { className: "dsc-fieldlabel" }, t("paramsLabel")),
          h(Button, { size: "sm", icon: h(PlusIcon, { size: 14 }), onClick: function () { patch({ params: form.params.concat([{ name: "", type: "text", label: "", defaultValue: "" }]), result: null }); } }, t("addParam"))),
        h("div", { className: "dsc-fieldhint dsc-paramhint" }, t("paramsHint")),
        missingParams.length
          ? h(
              Banner,
              { tone: "warn" },
              t("missingParamsHint"),
              h(
                "span",
                { className: "dsc-banner-actions" },
                missingParams.map(function (name) {
                  return h(Button, { key: name, size: "sm", icon: h(PlusIcon, { size: 14 }), disabled: form.busy !== "", onClick: function () { addParams([name]); } }, "+ " + name);
                }),
                missingParams.length > 1
                  ? h(Button, { key: "__all", size: "sm", disabled: form.busy !== "", onClick: function () { addParams(missingParams); } }, t("addAllParams"))
                  : null
              )
            )
          : null,
        form.params.map(function (item, index) {
          return h(
            "div",
            { className: "dsc-param", key: index },
            h(TextField, { value: item.name, placeholder: "name", label: t("paramNameLabel"), disabled: form.busy === "save", onChange: function (value) { updateParam(index, "name", value); } }),
            h(Select, { value: item.type, label: t("paramTypeLabel"), disabled: form.busy === "save", onChange: function (value) { updateParam(index, "type", value); } },
              [["list", t("paramTypeList")], ["text", t("paramTypeText")], ["number", t("paramTypeNumber")], ["date", t("paramTypeDate")]].map(function (entry) {
                return h("option", { key: entry[0], value: entry[0] }, entry[1]);
              })),
            h(TextField, { value: item.label, placeholder: t("paramLabelPlaceholder"), label: t("paramLabelLabel"), disabled: form.busy === "save", onChange: function (value) { updateParam(index, "label", value); } }),
            h(TextField, { value: item.defaultValue, placeholder: t("paramDefaultPlaceholder"), label: t("paramDefaultLabel"), disabled: form.busy === "save", onChange: function (value) { updateParam(index, "defaultValue", value); } }),
            h(IconButton, { label: t("removeParam"), disabled: form.busy === "save", onClick: function () { patch({ params: form.params.filter(function (at, at2) { return at2 !== index; }), result: null }); } }, h(TrashIcon, { size: 15 }))
          );
        }),
        h(Field, { label: t("maxRowsLabel") },
          h(TextField, { type: "number", value: form.maxRows, min: 1, label: t("maxRowsLabel"), onChange: function (value) { patch({ maxRows: value }); } })),
        form.error ? h(ErrorNote, null, form.error) : null,
        form.result ? h(RunSummary, { result: form.result }) : null,
        h("div", { className: "dsc-actions" },
          h(Button, { variant: "primary", disabled: form.busy !== "", onClick: save }, form.busy === "save" ? h(Spinner) : null, t("saveDataset")),
          h(Button, { disabled: form.busy !== "", onClick: run }, form.busy === "run" ? h(Spinner) : null, t("testRun")),
          props.onCancel ? h(Button, { variant: "ghost", disabled: form.busy !== "", onClick: props.onCancel }, t("cancel")) : null)
      );
    }

    function Spinner() {
      return h("span", { className: "dsc-spinner", role: "status", "aria-label": t("loading") });
    }

    function PublishDialog(props) {
      var request = props.request || {};
      var overview = useStore(selectOverview);
      // 页面路径在对话框里填 / 可改（面板入口不带路径）：改动后自动做发布前检查
      var pathPair = React.useState(request.path || "");
      var path = pathPair[0].trim();
      var infoPair = React.useState({ status: request.path ? "checking" : "idle", check: null, error: "" });
      var formPair = React.useState({ ready: false, busy: false, error: "", name: "", datasetId: "", refreshSeconds: 0, editingDatasetId: "" });
      var info = infoPair[0];
      var form = formPair[0];
      var patchForm = function (partial) { formPair[1](function (prev) { return Object.assign({}, prev, partial); }); };

      React.useEffect(
        function () {
          if (!path) {
            infoPair[1]({ status: "idle", check: null, error: "" });
            return;
          }
          var alive = true;
          var timer = setTimeout(function () {
            api({ action: "vibeboard-check", path: path })
              .then(function (check) { if (alive) infoPair[1]({ status: "ready", check: check, error: "" }); })
              .catch(function (error) { if (alive) infoPair[1]({ status: "failed", check: null, error: messageOf(error) }); });
          }, 250);
          infoPair[1]({ status: "checking", check: null, error: "" });
          return function () {
            alive = false;
            clearTimeout(timer);
          };
        },
        [path]
      );
      React.useEffect(function () {
        if (!overview) loadOverview();
      }, []);

      var check = info.check;
      var existing = check && check.exists && check.vibeboards && check.vibeboards.length ? check.vibeboards[0] : null;
      React.useEffect(
        function () {
          if (!check || !check.exists) return;
          formPair[1]({
            ready: true,
            busy: false,
            error: "",
            name: existing ? existing.name : check.title || splitPath(check.path).file,
            datasetId: existing && existing.datasetId ? existing.datasetId : "",
            refreshSeconds: existing ? existing.refreshSeconds : 0,
            editingDatasetId: "",
          });
        },
        [check]
      );

      // 页面上发起查询用到的参数，绑定的取数脚本里有没有同名声明；只提醒不拦（发布后补参数也来得及）
      var selectedDataset =
        form.ready && form.datasetId !== "" && form.datasetId !== "__new"
          ? find((overview || { datasets: [] }).datasets, form.datasetId)
          : null;
      var missingQueryParams =
        check && check.usesRuntime && selectedDataset
          ? (check.queryParams || []).filter(function (name) {
              return !(selectedDataset.params || []).some(function (spec) {
                return spec.name === name;
              });
            })
          : [];
      var editingDataset = form.editingDatasetId ? find((overview || { datasets: [] }).datasets, form.editingDatasetId) : null;
      var submit = function () {
        if (!form.ready || form.busy) return;
        patchForm({ busy: true, error: "" });
        var body = {
          action: "vibeboard-save",
          path: path,
          name: form.name.trim() || undefined,
          datasetId: form.datasetId === "__new" ? "" : form.datasetId,
          refreshSeconds: form.refreshSeconds,
        };
        if (existing) body.id = existing.id;
        else if (request.sessionId) body.sessionId = request.sessionId;
        api(body)
          .then(function (payload) {
            return loadOverview().then(function () { props.onDone(payload.vibeboard); });
          })
          .catch(function (error) { patchForm({ busy: false, error: messageOf(error) }); });
      };

      var pathField = h(
        Field,
        { label: t("pageFileLabel"), hint: path ? undefined : t("pagePathHint") },
        h(TextField, {
          value: pathPair[0],
          label: t("pageFileLabel"),
          placeholder: t("pagePathPlaceholder"),
          disabled: form.busy,
          autoFocus: !path,
          spellCheck: false,
          onChange: function (value) { pathPair[1](value); },
        })
      );
      var body;
      var footer;
      if (!path) {
        body = h("div", null, pathField);
        footer = [h(Button, { key: "cancel", onClick: props.onClose }, t("cancel"))];
      } else if (info.status === "idle" || info.status === "checking") {
        body = h("div", null, pathField, h("div", { className: "dsc-state" }, h(Spinner)));
      } else if (info.status === "failed") {
        body = h("div", null, pathField, h(ErrorNote, null, info.error));
        footer = [h(Button, { key: "cancel", onClick: props.onClose }, t("cancel"))];
      } else if (!check.exists) {
        body = h("div", null, pathField, h(ErrorNote, null, t("pageMissingBody", { path: check.path })));
        footer = [h(Button, { key: "cancel", onClick: props.onClose }, t("cancel"))];
      } else {
        var creating = form.datasetId === "__new";
        body = h(
          "div",
          null,
          pathField,
          check.usesRuntime
            ? form.ready && form.datasetId === "" ? h(Banner, { tone: "warn" }, t("runtimeNoDataHint")) : null
            : h(Banner, null, t("noRuntimeHint")),
          h(Field, { label: t("nameLabel") },
            h(TextField, { value: form.name, label: t("nameLabel"), disabled: form.busy, onChange: function (value) { patchForm({ name: value }); } })),
          h(Field, { label: t("datasetLabel") },
            h(DatasetOptions, { overview: overview || { datasets: [] }, value: form.datasetId, label: t("datasetLabel"), disabled: form.busy, onChange: function (value) { patchForm({ datasetId: value, error: "", editingDatasetId: "" }); } })),
          form.ready && form.datasetId !== "" && !creating && !find((overview || { datasets: [] }).datasets, form.datasetId)
            ? h(Banner, { tone: "warn" }, t("datasetMissing"))
            : null,
          missingQueryParams.length
            ? h(
                Banner,
                { tone: "warn" },
                t("queryParamMismatch", { names: missingQueryParams.join("、"), dataset: selectedDataset.name }),
                editingDataset
                  ? null
                  : h(
                      "span",
                      { className: "dsc-banner-actions" },
                      h(Button, { size: "sm", icon: h(EditIcon, { size: 14 }), onClick: function () { patchForm({ editingDatasetId: selectedDataset.id }); } }, t("editDataset"))
                    )
              )
            : null,
          editingDataset
            ? h(DatasetEditor, {
                overview: overview || { datasets: [], connections: [] },
                sessionId: request.sessionId,
                initial: editingDataset,
                onCancel: function () { patchForm({ editingDatasetId: "" }); },
                onSaved: function () { patchForm({ editingDatasetId: "" }); },
              })
            : null,
          creating
            ? h(DatasetEditor, {
                overview: overview || { datasets: [], connections: [] },
                sessionId: request.sessionId,
                onCancel: function () { patchForm({ datasetId: existing && existing.datasetId ? existing.datasetId : "" }); },
                onSaved: function (dataset) { patchForm({ datasetId: dataset.id }); },
              })
            : null,
          h(Field, { label: t("autoRefresh") },
            h(IntervalOptions, { intervals: overview ? overview.intervals : [0], value: form.refreshSeconds, label: t("autoRefresh"), disabled: form.busy, onChange: function (value) { patchForm({ refreshSeconds: value }); } })),
          form.error ? h(ErrorNote, null, form.error) : null
        );
        footer = [
          h(Button, { key: "cancel", disabled: form.busy, onClick: props.onClose }, t("cancel")),
          h(Button, { key: "publish", variant: "primary", disabled: !form.ready || form.busy || creating, onClick: submit }, form.busy ? h(Spinner) : null, existing ? t("fileUpdate") : t("filePublish")),
        ];
      }

      return h(
        Dialog,
        { open: true, wide: true, title: t("publishTitle"), description: check && check.exists ? t("publishBody") : undefined, onClose: props.onClose, busy: form.busy, footer: footer },
        body
      );
    }

    function VibeboardSettingsDialog(props) {
      var vibeboard = props.vibeboard;
      var overview = props.overview;
      var pair = React.useState({ name: vibeboard.name, datasetId: vibeboard.datasetId || "", refreshSeconds: vibeboard.refreshSeconds, busy: false, error: "", confirmLeave: false, editingId: "" });
      var form = pair[0];
      var patch = function (partial) { pair[1](function (prev) { return Object.assign({}, prev, partial); }); };
      var parts = splitPath(vibeboard.htmlPath);
      var creating = form.datasetId === "__new";
      // 取数脚本只在这份看板的设置里管：选中的那一个可以就地编辑，不再有面板级的「取数脚本」列表页。
      var selectedDataset = !creating && form.datasetId ? find(overview.datasets, form.datasetId) : null;
      var editing = selectedDataset && form.editingId === selectedDataset.id ? selectedDataset : null;

      var save = function () {
        patch({ busy: true, error: "" });
        api({ action: "vibeboard-save", id: vibeboard.id, name: form.name.trim() || undefined, datasetId: creating ? "" : form.datasetId, refreshSeconds: form.refreshSeconds })
          .then(function () { return loadOverview(); })
          .then(function () { props.onClose(); })
          .catch(function (error) { patch({ busy: false, error: messageOf(error) }); });
      };
      var unpublish = function () {
        if (!form.confirmLeave) {
          patch({ confirmLeave: true });
          return;
        }
        patch({ busy: true, error: "" });
        api({ action: "vibeboard-remove", id: vibeboard.id })
          .then(function () { return loadOverview(); })
          .then(function () { props.onClose(); })
          .catch(function (error) { patch({ busy: false, error: messageOf(error) }); });
      };
      var switching = form.busy || creating;

      return h(
        Dialog,
        {
          open: true,
          wide: true,
          title: t("settingsTitle"),
          onClose: props.onClose,
          busy: form.busy,
          footer: form.confirmLeave
            ? [
                h("span", { key: "ask", className: "dsc-dialogfoot-start dsc-fieldhint" }, t("unpublishAsk", { name: vibeboard.name })),
                h(Button, { key: "keep", disabled: form.busy, autoFocus: true, onClick: function () { patch({ confirmLeave: false }); } }, t("keep")),
                h(Button, { key: "unpublish", variant: "danger", disabled: form.busy, onClick: unpublish }, t("unpublish")),
              ]
            : [
                h(Button, { key: "unpublish", variant: "danger", disabled: form.busy, onClick: unpublish }, t("unpublish")),
                h("span", { key: "space", className: "dsc-dialogfoot-start" }),
                h(Button, { key: "cancel", disabled: form.busy, onClick: props.onClose }, t("cancel")),
                // 编辑取数脚本时先存脚本再关设置，别让两层「保存」互相打架
                h(Button, { key: "save", variant: "primary", disabled: form.busy || creating || Boolean(editing), onClick: save }, form.busy ? h(Spinner) : null, t("save")),
              ],
        },
        h("div", { className: "dsc-field" },
          h("span", { className: "dsc-fieldlabel" }, t("pageFileLabel")),
          h("div", { className: "dsc-mono" }, parts.directory, h("span", null, parts.file))),
        h(Field, { label: t("nameLabel") },
          h(TextField, { value: form.name, label: t("nameLabel"), disabled: switching || Boolean(editing), onChange: function (value) { patch({ name: value }); } })),
        h(Field, { label: t("datasetLabel") },
          h("div", { className: "dsc-datasetpick" },
            h(DatasetOptions, {
              overview: overview,
              value: form.datasetId,
              label: t("datasetLabel"),
              disabled: switching || Boolean(editing),
              onChange: function (value) { patch({ datasetId: value, error: "", editingId: "" }); },
            }),
            selectedDataset && !editing
              ? h(Button, { size: "sm", icon: h(EditIcon, { size: 14 }), "aria-label": t("editDataset"), disabled: form.busy, onClick: function () { patch({ editingId: selectedDataset.id, error: "" }); } }, t("editDataset"))
              : null)),
        form.datasetId !== "" && !creating && !find(overview.datasets, form.datasetId)
          ? h(Banner, { tone: "warn" }, t("datasetMissing"))
          : null,
        selectedDataset && !editing
          ? h("div", { className: "dsc-fieldhint dsc-datasetmeta" }, t("datasetSummary", { connection: (find(overview.connections, selectedDataset.connectionId) || {}).name || selectedDataset.connectionId, queries: selectedDataset.queries.length }))
          : null,
        editing
          ? h(DatasetEditor, {
              key: "edit-" + editing.id,
              overview: overview,
              initial: editing,
              onCancel: function () { patch({ editingId: "" }); },
              onSaved: function () { patch({ editingId: "" }); },
            })
          : creating
            ? h(DatasetEditor, {
                key: "new-dataset",
                overview: overview,
                onCancel: function () { patch({ datasetId: vibeboard.datasetId || "" }); },
                onSaved: function (dataset) { patch({ datasetId: dataset.id }); },
              })
            : null,
        h(Field, { label: t("autoRefresh") },
          h(IntervalOptions, { intervals: overview.intervals, value: form.refreshSeconds, label: t("autoRefresh"), disabled: switching || Boolean(editing), onChange: function (value) { patch({ refreshSeconds: value }); } })),
        h(PublicLinkSection, { vibeboard: vibeboard, overview: overview }),
        form.confirmLeave ? h(Banner, { tone: "warn" }, t("unpublishBody")) : null,
        form.error ? h(ErrorNote, null, form.error) : null
      );
    }

    // ── vibeboards ────────────────────────────────────────────────────────
    /** 这个主题拍过缩略图就返回主题名，否则返回空串。 */
    function shotOf(preview, mode) {
      return preview && preview[mode] && preview[mode].at ? mode : "";
    }

    /**
     * 取某个主题的缩略图：没拍过、或取图失败都返回 null（卡片退回占位图）。
     * 当前主题还没拍过时先用另一主题的照片：切换明暗后卡片不至于全变回占位图，
     * 等这张看板在新主题下打开过一次，总览里的时间变了，自然会换成新主题的照片。
     */
    function usePreview(vibeboard, mode) {
      var other = mode === "dark" ? "light" : "dark";
      var shot = shotOf(vibeboard.preview, mode) || shotOf(vibeboard.preview, other);
      var key = shot ? vibeboard.id + ":" + shot + ":" + vibeboard.preview[shot].at : "";
      var pair = React.useState({ key: "", preview: null });
      React.useEffect(
        function () {
          if (!key) {
            pair[1]({ key: "", preview: null });
            return undefined;
          }
          if (previewCache.has(key)) {
            pair[1]({ key: key, preview: previewCache.get(key) });
            return undefined;
          }
          var alive = true;
          pair[1]({ key: key, preview: null });
          api({ action: "vibeboard-preview-get", id: vibeboard.id, themeMode: shot })
            .then(function (payload) {
              previewCache.set(key, (payload && payload.preview) || null);
              if (alive) pair[1]({ key: key, preview: payload && payload.preview });
            })
            .catch(function () {
              if (alive) pair[1]({ key: key, preview: null });
            });
          return function () { alive = false; };
        },
        [key]
      );
      return pair[0].key === key ? pair[0].preview : previewCache.get(key) || null;
    }

    /**
     * 卡片上的「海报」：不还原页面布局，而是重排成 KPI 一行 + 图表一行——卡片只有两百多像素宽，
     * 整页缩小会糊成一团。放不下的部分裁掉。
     */
    function PreviewPoster(props) {
      var charts = (props.preview.charts || [])
        .slice()
        .sort(function (a, b) { return b.w * b.h - a.w * a.h; })
        .slice(0, 4);
      var kpis = (props.preview.kpis || []).slice(0, 4);
      return h(
        "div",
        { className: "dsc-poster", "aria-hidden": "true" },
        kpis.length
          ? h("div", { className: "dsc-poster-kpis" }, kpis.map(function (item, index) {
              return h("div", { key: index, className: "dsc-poster-kpi", title: [item.label, item.value].filter(Boolean).join(" ") },
                h("div", { className: "dsc-poster-value" }, item.value || "–"),
                item.label ? h("div", { className: "dsc-poster-label" }, item.label) : null);
            }))
          : null,
        charts.length
          ? h("div", { className: charts.length === 1 ? "dsc-poster-charts dsc-poster-charts-single" : "dsc-poster-charts" }, charts.map(function (chart, index) {
              return h("img", { key: index, className: "dsc-poster-chart", src: chart.image, alt: "" });
            }))
          : null
      );
    }

    function VibeboardThumb(props) {
      var theme = useTheme();
      var preview = usePreview(props.vibeboard, theme.themeMode === "dark" ? "dark" : "light");
      return h(
        "div",
        { className: "dsc-cardart", "aria-hidden": "true" },
        preview
          ? h(PreviewPoster, { preview: preview })
          : h("div", { className: "dsc-thumb-empty" }, h(VibeboardIcon, { size: 30 }))
      );
    }

    // 卡片形式只放预览和标题：路径、标签、更新时间在列表形式里看，卡片要的是一眼认出来。页面路径留在悬停提示里。
    function VibeboardCard(props) {
      var vibeboard = props.vibeboard;
      return h(
        "button",
        { type: "button", className: "dsc-card", title: vibeboard.htmlPath, "aria-label": t("openVibeboard", { name: vibeboard.name }), onClick: props.onOpen },
        h(VibeboardThumb, { vibeboard: vibeboard }),
        h("div", { className: "dsc-cardbody" }, h("div", { className: "dsc-cardname" }, vibeboard.name))
      );
    }

    function VibeboardRow(props) {
      var vibeboard = props.vibeboard;
      var overview = props.overview;
      var dataset = vibeboard.datasetId ? find(overview.datasets, vibeboard.datasetId) : null;
      var parts = splitPath(vibeboard.htmlPath);
      return h(
        "button",
        { type: "button", className: "dsc-row", title: vibeboard.htmlPath, "aria-label": t("openVibeboard", { name: vibeboard.name }), onClick: props.onOpen },
        h("div", { className: "dsc-rowmain", style: { minWidth: 0 } },
          h("div", { className: "dsc-rowname" }, vibeboard.name),
          h("div", { className: "dsc-rowpath" }, parts.directory + parts.file)),
        h("div", { className: "dsc-rowmeta" }, dataset ? dataset.name : t("staticPage")),
        h("div", { className: "dsc-rowmeta" }, intervalText(vibeboard.refreshSeconds)),
        h("div", { className: "dsc-rowtime" }, relativeTime(vibeboard.updatedAt)),
        h("span", { className: "dsc-rowchev", "aria-hidden": "true" }, h(BackIcon, { size: 15, className: "dsc-flip" }))
      );
    }

    function Overview(props) {
      if (props.error && !props.overview) {
        return h(
          "div",
          { className: "dsc-state" },
          h(WarningIcon, { size: 30 }),
          h("div", { className: "dsc-state-title" }, t("loadFailed", { error: props.error })),
          h(Button, { variant: "outline", onClick: props.onRetry }, t("retry"))
        );
      }
      if (!props.overview) {
        return h("div", { className: "dsc-state" }, h(Spinner));
      }
      var overview = props.overview;
      var vibeboards = overview.vibeboards.slice().sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0; });
      var missing = overview.dependency && overview.dependency.datasource === false;
      // 助手工具没注册成功时技能没法自动发布：把原因亮出来，并指路到面板里的手动入口
      var tools = overview.tools;
      var toolsIssue = tools && tools.state !== "registered" && tools.state !== "pending"
        ? tools.reason || (tools.errors || []).map(function (item) { return item.name + "：" + item.error; }).join("；")
        : "";
      if (!vibeboards.length) {
        return h(
          "div",
          { className: "dsc-state" },
          missing ? h(Banner, { tone: "warn" }, t("dependencyMissing")) : null,
          toolsIssue ? h(Banner, { tone: "warn" }, t("toolsNotRegistered", { error: toolsIssue })) : null,
          h("div", { className: "dsc-state-art", "aria-hidden": "true" },
            [55, 90, 70, 100].map(function (height, index) { return h("span", { key: index, className: "dsc-state-bar", style: { height: height + "%" } }); })),
          h("div", { className: "dsc-state-title" }, t("emptyTitle")),
          h("div", { className: "dsc-state-body" }, t("emptyBody")),
          h("div", { className: "dsc-state-actions" },
            h(Button, { variant: "primary", icon: props.busy ? h(Spinner) : h(VibeboardIcon, { size: 15 }), disabled: props.busy, onClick: props.onDemo }, t("createDemo")))
        );
      }
      return h(
        "div",
        { className: "dsc-overview" },
        missing ? h(Banner, { tone: "warn" }, t("dependencyMissing")) : null,
        toolsIssue ? h(Banner, { tone: "warn" }, t("toolsNotRegistered", { error: toolsIssue })) : null,
        h(
          "div",
          { className: "dsc-toolbar" },
          h("span", { className: "dsc-toolbar-meta" }, t("vibeboardCount", { count: formatNumber(vibeboards.length) })),
          h("div", { className: "dsc-toolbar-actions" },
            h(Segmented, {
              label: t("viewCards") + " / " + t("viewList"),
              value: props.view,
              onChange: props.onView,
              options: [
                { value: "cards", label: t("viewCards"), icon: h(CardsIcon, { size: 14 }) },
                { value: "list", label: t("viewList"), icon: h(ListIcon, { size: 14 }) },
              ],
            }))
        ),
        props.view === "list"
          ? h("div", { className: "dsc-list" }, vibeboards.map(function (vibeboard) { return h(VibeboardRow, { key: vibeboard.id, vibeboard: vibeboard, overview: overview, onOpen: function () { props.onOpen(vibeboard.id); } }); }))
          : h("div", { className: "dsc-grid" }, vibeboards.map(function (vibeboard) { return h(VibeboardCard, { key: vibeboard.id, vibeboard: vibeboard, overview: overview, onOpen: function () { props.onOpen(vibeboard.id); } }); }))
      );
    }

    /** 看板页：沙箱 iframe 承载用户页面；手动 / 定时刷新只重跑取数，页面文件变了才重载。 */
    function VibeboardView(props) {
      var vibeboard = props.vibeboard;
      var overview = props.overview;
      var dataset = vibeboard.datasetId ? find(overview.datasets, vibeboard.datasetId) : null;
      // 「AI 解读」此刻能不能用（宿主有没有可用的模型）；不可用时原因由服务端给出
      var llm = overview.dependency && overview.dependency.llm ? overview.dependency.llm : null;
      var theme = useTheme();
      var frameRef = React.useRef(null);
      // ready：页面喊过 ready 才值得请它拍照（旧页面卸载、新页面没起来时请求会石沉大海）。
      // params：这次（以及上次）用的参数取值。初值是本机记住的——回来还是上次查的那一批。
      // kpiWaiter：正在等页面回 KPI 读数的那一次「AI 解读」（见 readKpis）。
      // acked：页面回过最近一次数据推送的回执；pageAcks：这份页面的运行时会不会回执（ready 时带 ack 标记才算会，旧运行时不等回执）；
      // watchdog / ackTimer：等 ready、等回执的两个定时器；reloads：这一轮连续自动重建了几次。
      var live = React.useRef({ hash: null, result: null, lastAt: 0, busy: false, lineOffsets: [], ready: false, acked: false, pageAcks: false, watchdog: 0, ackTimer: 0, reloads: 0, params: readStoredParams(vibeboard.id), kpiWaiter: null }).current;
      var themeRef = React.useRef(theme);
      themeRef.current = theme;
      // frameKey：变了就换一个 iframe（= 重新加载页面）；pageNotice：自动重建过页面时挂一条提示（原因与次数），下次打开清掉。
      var pair = React.useState({ status: "loading", error: "", refreshError: "", refreshing: false, lastAt: 0, result: null, srcdoc: "", pageError: "", pageErrorAt: "", pageNotice: "", frameKey: 0, frameShown: false, downloading: false, downloadError: "", savedPath: "", downloadStarted: false });
      var view = pair[0];
      var patch = function (partial) { pair[1](function (prev) { return Object.assign({}, prev, typeof partial === "function" ? partial(prev) : partial); }); };

      // 看门狗。页面是一篇 srcdoc 交给沙箱 iframe 的，起来没起来宿主本来无从得知：页面脚本没启动、起了又卡死、
      // 渲染进程没接上，表现都是一片空白。所以每次换页面（srcdoc）后盯三件事——ready 到没到、load 后 ready 到没到、
      // 数据推过去有没有回执；哪一件超时就把 iframe 重建一次（换 key），连续几次都不行就换成带「重试」的失败态，
      // 并说明卡在哪一步。只依赖 ref 与 setState，所以各个回调都是稳定的，不进任何依赖数组。
      var reloadFrame = React.useCallback(
        function (reason) {
          clearTimeout(live.watchdog);
          clearTimeout(live.ackTimer);
          clearTimeout(live.healthTimer);
          // 手动重载不算「没响应」：重新计数、不留提示。
          var manual = reason === "manual";
          // 自动重建累加；手动重载只把计数清零（它自己是用户点的，不占自动重建的额度）。
          live.reloads = manual ? 0 : live.reloads + 1;
          var reasonText = t("pageUnresponsive." + (manual ? "ready" : reason));
          if (!manual && live.reloads > MAX_AUTO_RELOAD) {
            // 不再重建：留在失败态，等用户点「重试」（重新打开 = 重新取页面、重新计数）。
            live.reloads = 0;
            patch({ status: "error", refreshing: false, pageNotice: "", frameShown: false, error: t("pageUnresponsive", { reason: reasonText, count: MAX_AUTO_RELOAD }) });
            return;
          }
          live.ready = false;
          live.acked = false;
          live.healthDone = false; // 重建的 iframe：体检重新来
          live.healthRetry = 0;
          pair[1](function (prev) {
            return Object.assign({}, prev, { frameKey: prev.frameKey + 1, pageNotice: manual ? "" : t("pageReloaded", { reason: reasonText, count: live.reloads }) });
          });
          watch.current.arm();
        },
        []
      );
      var watch = React.useRef(null);
      if (!watch.current) watch.current = {};
      // 换了页面（srcdoc）：等页面喊 ready。
      watch.current.arm = function () {
        clearTimeout(live.watchdog);
        clearTimeout(live.ackTimer);
        live.acked = false;
        if (!aliveRef.current) return; // 面板已经卸载（请求回来前用户切走了）
        live.watchdog = setTimeout(function () {
          if (!live.ready) reloadFrame("ready");
        }, READY_TIMEOUT_MS);
      };
      // iframe load：正常情况下 ready 早就到了（运行时在 <head> 里）；文档加载完还没到，就再给一小会儿。
      watch.current.loaded = function () {
        if (!live.result || live.ready) return;
        clearTimeout(live.watchdog);
        live.watchdog = setTimeout(function () {
          if (!live.ready) reloadFrame("ready");
        }, LOAD_TIMEOUT_MS);
      };
      // 推了数据：等页面回执（回执在运行时里、通知页面监听器之前发出，页面自己的脚本再慢也不拖延）。
      watch.current.expectAck = function () {
        if (!live.ready || !live.pageAcks) return;
        clearTimeout(live.ackTimer);
        live.acked = false;
        live.ackTimer = setTimeout(function () {
          if (!live.acked) reloadFrame("ack");
        }, ACK_TIMEOUT_MS);
      };
      React.useEffect(function () {
        return function () {
          clearTimeout(live.watchdog);
          clearTimeout(live.ackTimer);
          clearTimeout(live.healthTimer);
        };
      }, []);
      // 请页面重画一次：等 iframe 加载完（页面脚本都跑过了、onTheme / resize 监听也注册了）再稍等一下发。
      // 页面 ready 时才解析到 <head>，那时发重画，页面自己的监听还没注册，消息没人听——所以挂在 load 上而不是 ready 上。
      // 成本是一次重渲染，不查库、不重建 iframe。
      var repaintTimer = React.useRef(0);
      var scheduleRepaint = React.useCallback(function () {
        clearTimeout(repaintTimer.current);
        repaintTimer.current = setTimeout(function () {
          if (!aliveRef.current || !live.ready) return;
          postToFrame(frameRef.current, { type: REPAINT_MESSAGE });
        }, REPAINT_DELAY);
      }, []);
      React.useEffect(function () { return function () { clearTimeout(repaintTimer.current); }; }, []);
      // 就地改名：null = 没在编辑；否则 { vibeboardId, value, saving }。切换到别的看板时视为没在编辑。
      var renamePair = React.useState(null);
      var renaming = renamePair[0] && renamePair[0].vibeboardId === vibeboard.id ? renamePair[0] : null;
      var renameBusy = React.useRef(false);

      // 缩略图：数据或主题推给页面后，等动画走完请页面「拍照」（ECharts 导出小图 + KPI 文字）并保存，列表卡片靠它。
      var previewTimer = React.useRef(0);
      var lastPreview = React.useRef({ key: "", at: 0 }).current;
      var schedulePreview = React.useCallback(function () {
        clearTimeout(previewTimer.current);
        previewTimer.current = setTimeout(function () {
          var frame = frameRef.current;
          if (frame) postToFrame(frame, { type: PREVIEW_MESSAGE });
        }, PREVIEW_DELAY);
      }, []);
      React.useEffect(function () { return function () { clearTimeout(previewTimer.current); }; }, []);
      // 「AI 解读」要的是用户此刻看到的指标：点按钮时现向页面要一次 KPI 读数（页面现读 data-dsh-kpi 卡片），
      // 不拿缩略图记录里的——那是上一次拍照时的读数，时刻和参数取值都可能与这次解读的数据对不上，
      // 模型会把这份「对不上」当成数据异常报出来。
      // 页面没就绪、不回话、没画 KPI 卡片：拿到多少算多少，照常解读。
      // alive：等读数的这一会儿面板可能被切走，卸载后不再弹解读窗。
      var aliveRef = React.useRef(true);
      React.useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false; }; }, []);
      var readKpis = function () {
        return new Promise(function (resolve) {
          if (!aliveRef.current || !live.ready || !postToFrame(frameRef.current, { type: KPIS_MESSAGE })) {
            resolve([]);
            return;
          }
          var done = false;
          var timer = 0;
          var finish = function (kpis) {
            if (done) return;
            done = true;
            live.kpiWaiter = null;
            clearTimeout(timer);
            resolve(kpis);
          };
          timer = setTimeout(function () { finish([]); }, KPIS_WAIT_MS);
          live.kpiWaiter = finish;
        });
      };
      // 下载离线快照：服务端按当前主题与数据生成一个能单独打开的 HTML，再交给宿主的保存对话框。
      var downloadBusy = React.useRef(false);
      var download = React.useCallback(async function () {
        if (downloadBusy.current) return;
        downloadBusy.current = true;
        patch({ downloading: true, downloadError: "", savedPath: "", downloadStarted: false });
        try {
          // 导出用面板此刻的参数取值：离线快照里是用户正在看的这一份数据。
          var payload = await api(Object.assign({ action: "vibeboard-export", id: vibeboard.id, theme: themeRef.current.theme, themeMode: themeRef.current.themeMode }, live.params ? { params: live.params } : {}));
          var saved = await saveTextFile(payload.html, payload.name);
          if (saved.status === "saved") patch({ savedPath: saved.path });
          else if (saved.status === "requested") patch({ downloadStarted: true });
        } catch (error) {
          patch({ downloadError: messageOf(error) });
        } finally {
          downloadBusy.current = false;
          patch({ downloading: false });
        }
      }, [vibeboard.id]);
      var reveal = React.useCallback(async function () {
        try {
          await revealPath(view.savedPath);
        } catch (error) {
          patch({ downloadError: t("downloadFailed", { error: messageOf(error) }) });
        }
      }, [view.savedPath]);
      var savePreview = React.useCallback(
        function (message) {
          var mode = themeRef.current.themeMode === "dark" ? "dark" : "light";
          var meta = vibeboard.preview && vibeboard.preview[mode];
          var key = vibeboard.id + ":" + mode + ":" + live.hash;
          var now = Date.now();
          // 服务端已经有这一页、这一主题的新照片（比如面板刚重新打开）：不重复拍。
          var savedAt = meta ? Date.parse(meta.at) : NaN;
          if (meta && meta.hash === live.hash && now - savedAt < PREVIEW_TTL) {
            lastPreview.key = key;
            lastPreview.at = savedAt;
            return;
          }
          if (lastPreview.key === key && now - lastPreview.at < PREVIEW_TTL) return;
          lastPreview.key = key;
          lastPreview.at = now;
          api({
            action: "vibeboard-preview",
            id: vibeboard.id,
            hash: live.hash,
            themeMode: message.themeMode,
            charts: Array.isArray(message.charts) ? message.charts : [],
            kpis: Array.isArray(message.kpis) ? message.kpis : [],
          })
            .then(function () { return loadOverview(); })
            .catch(function () {
              // 缩略图是锦上添花：页面没有图表也没有 KPI 标记时服务端会拒收，不打扰任何人。
            });
        },
        // 依赖只用原始值：vibeboard.preview 每次轮询都是新对象。
        [vibeboard.id, vibeboard.preview && vibeboard.preview.light ? vibeboard.preview.light.hash : "", vibeboard.preview && vibeboard.preview.light ? vibeboard.preview.light.at : "", vibeboard.preview && vibeboard.preview.dark ? vibeboard.preview.dark.hash : "", vibeboard.preview && vibeboard.preview.dark ? vibeboard.preview.dark.at : ""]
      );

      var pushData = React.useCallback(
        function (queryId) {
          var result = live.result;
          if (!result) return;
          postToFrame(frameRef.current, {
            type: "dsh-vibeboard:data",
            data: result.data,
            errors: result.errors,
            ranAt: result.ranAt,
            elapsedMs: result.elapsedMs,
            // 这次取数用的参数取值（规范化后）：页面发起的查询靠它知道自己提交的值生效了。
            params: result.params || {},
            // 页面发起的查询带上它的 id，运行时用它兑现那次 DSH_VIBEBOARD.query 返回的 Promise。
            queryId: queryId,
            // 与页面初始载荷里的 meta 同构（SKILL.md 契约）：dataset 是对象而不是名字，不然页面读 meta.dataset.name 会得到 undefined。
              meta: {
                vibeboardId: vibeboard.id,
                name: vibeboard.name,
                dataset: dataset ? { id: dataset.id, name: dataset.name, queries: dataset.queries.map(function (item) { return item.key; }) } : null,
              },
          });
          watch.current.expectAck();
          schedulePreview();
        },
        // 依赖只用原始值：入口每 20 秒轮询一次总览，dataset 每次都是新对象；拿对象当依赖会让下游的 refresh、定时器跟着每 20 秒重建，30 秒的定时刷新永远等不到。
        [vibeboard.id, vibeboard.name, dataset ? dataset.id : "", dataset ? dataset.name : "", dataset ? dataset.queries.map(function (item) { return item.key; }).join("\n") : "", schedulePreview]
      );
      var pushTheme = React.useCallback(function () {
        postToFrame(frameRef.current, { type: "dsh-vibeboard:theme", theme: themeRef.current.theme, themeMode: themeRef.current.themeMode });
      }, []);

      var open = React.useCallback(
        function (options) {
          var skipParams = options && options.skipParams === true;
          live.busy = true;
          clearTimeout(live.watchdog);
          clearTimeout(live.ackTimer);
          // 重新打开 = 新的一轮：上一轮自动重建留下的提示一并清掉。
          patch({ status: "loading", error: "", refreshing: true, pageError: "", pageErrorAt: "", pageNotice: "" });
          // 打开不带 force：这个取数脚本这次进程里跑过就用缓存，不查库（要新数据点「刷新」或等定时刷新）。
          // 带上本机记住的参数取值：回来还是上次查的那一批。
          var request = { action: "vibeboard-open", id: vibeboard.id, theme: themeRef.current.theme, themeMode: themeRef.current.themeMode };
          if (!skipParams && live.params) request.params = live.params;
          api(request)
            .then(function (result) {
              live.result = result;
              live.lastAt = Date.now();
              live.hash = result.html.hash;
              live.params = rememberableParams(result.params);
              writeStoredParams(vibeboard.id, live.params);
              if (result.srcdoc) {
                live.ready = false; // 换了新页面：等它再喊一次 ready
                live.reloads = 0; // 自动重建从这次换页面重新数
                live.healthDone = false; // 新页面：体检重新来
                live.healthRetry = 0;
                watch.current.arm();
              }
              if (result.lineOffsets) live.lineOffsets = result.lineOffsets;
              live.busy = false;
              // 每次拿到新页面都换一个 iframe（frameKey 递增）：不用「先在空 srcdoc 的框里起一页、再把大段 srcdoc 原地换掉」这种二次导航，
              // 新建的框在面板布局稳定后一次性交给浏览器，杜绝 Electron 里导航好了却没画到屏幕上的空白。
              patch(function (prev) {
                return { status: "ready", refreshing: false, lastAt: live.lastAt, result: result, srcdoc: result.srcdoc || "", frameKey: result.srcdoc && prev.frameShown ? prev.frameKey + 1 : prev.frameKey, frameShown: true, pageNotice: "" };
              });
            })
            .catch(function (error) {
              live.busy = false;
              if (!skipParams && live.params) {
                // 记住的取值已经不适用（脚本改了、参数删了）：清掉记忆，按默认参数重开一次。
                live.params = undefined;
                writeStoredParams(vibeboard.id, undefined);
                open({ skipParams: true });
                return;
              }
              patch({ status: "error", error: messageOf(error), refreshing: false, frameShown: false });
            });
        },
        [vibeboard.id]
      );

      var refresh = React.useCallback(
        function (options) {
          var queryId = options && options.queryId !== undefined ? options.queryId : undefined;
          if (live.busy) return Promise.resolve();
          live.busy = true;
          patch({ refreshing: true, refreshError: "" });
          // force：刷新一定要重新取数，不用缓存。参数取值：页面刚提交的（页面发起的查询）优先，否则用记住的。
          var params = options && options.params !== undefined ? options.params : live.params;
          var request = { action: "vibeboard-open", id: vibeboard.id, knownHash: live.hash, force: true, theme: themeRef.current.theme, themeMode: themeRef.current.themeMode };
          if (params) request.params = params;
          return api(request)
            .then(function (result) {
              live.result = result;
              live.lastAt = Date.now();
              live.hash = result.html.hash;
              live.params = rememberableParams(result.params);
              writeStoredParams(vibeboard.id, live.params);
              if (result.srcdoc) {
                live.ready = false; // 换了新页面：等它再喊一次 ready
                live.reloads = 0;
                live.healthDone = false; // 新页面：体检重新来
                live.healthRetry = 0;
                watch.current.arm();
              }
              if (result.lineOffsets) live.lineOffsets = result.lineOffsets;
              // 页面文件没变：不重载 iframe，只把新数据推给页面；变了：换 srcdoc，iframe load 后再推。
              patch(function (prev) {
                return result.srcdoc
                  ? { srcdoc: result.srcdoc, refreshing: false, lastAt: live.lastAt, result: result, pageError: "", pageErrorAt: "", pageNotice: "", frameKey: prev.frameKey + 1, frameShown: true }
                  : { refreshing: false, lastAt: live.lastAt, result: result, frameShown: true };
              });
              if (!result.srcdoc) {
                pushData(queryId);
                // 点「刷新」时页面没换：推完数据再请它重画一次——用户要看到的不只是数据更新，还有页面本身重新画出来。
                postToFrame(frameRef.current, { type: REPAINT_MESSAGE });
              }
            })
            .catch(function (error) {
              var message = messageOf(error);
              patch({ refreshing: false, refreshError: message });
              // 页面发起的查询失败了：把失败回给页面，让那次 DSH_VIBEBOARD.query 的 Promise 拒绝，页面上才好提示。
              if (queryId !== undefined) postToFrame(frameRef.current, { type: "dsh-vibeboard:data", queryId: queryId, error: message });
            })
            .then(function () {
              live.busy = false;
            });
        },
        [vibeboard.id, pushData]
      );

      // 首次打开；看板换了页面文件（id 不变）也走这里。
      React.useEffect(function () { open(); }, [open]);

      // 设置里绑定或更换了取数脚本：页面不用重载，但要马上把新脚本的数据推给页面，不然要等到下一次刷新才看得到。
      var boundDataset = vibeboard.datasetId || "";
      var boundDatasetRef = React.useRef(boundDataset);
      React.useEffect(
        function () {
          if (boundDatasetRef.current === boundDataset) return;
          boundDatasetRef.current = boundDataset;
          // 换了脚本，上次记的参数取值不再适用。
          live.params = undefined;
          writeStoredParams(vibeboard.id, undefined);
          refresh();
        },
        [boundDataset, refresh]
      );

      // 定时刷新只服务于「正停在这张看板的详情页」的人：组件卸载（返回列表、切到别的面板）定时器就停了，
      // 不会在后台替没人看的页面查库；窗口在后台时也不跑。
      React.useEffect(
        function () {
          var seconds = vibeboard.refreshSeconds;
          if (!seconds) return undefined;
          var timer = setInterval(function () {
            if (typeof document !== "undefined" && document.visibilityState === "visible") refresh();
          }, seconds * 1000);
          return function () { clearInterval(timer); };
        },
        [vibeboard.refreshSeconds, refresh]
      );

      // 页面发起的取数（DSH_VIBEBOARD.query）：页面只能传参数取值，SQL 还是脚本里那几条；取回来的数据照常推给页面，
      // 并带上它的查询 id 兑现那次 Promise。取值同时记下来，面板上的刷新、定时刷新、下次打开都沿用。
      var runQuery = React.useCallback(
        function (message) {
          var queryId = message.id;
          var params = message.params && typeof message.params === "object" && !Array.isArray(message.params) ? message.params : {};
          if (live.busy) {
            postToFrame(frameRef.current, { type: "dsh-vibeboard:data", queryId: queryId, error: t("busyQuery") });
            return Promise.resolve();
          }
          return refresh({ queryId: queryId, params: params });
        },
        [refresh]
      );

      // 体检。桌面端偶发「页面活着、数据也收到了，屏幕上却是一片空白」，看门狗看不出来（ready 与回执都正常），
      // 沙箱 iframe 的控制台也读不到。所以数据送达后：先把 iframe 挪 1px 再挪回来（逼外层重新排版、重新合成这一层），
      // 再请页面自己量一遍（可见性、视口、DOM 内容量、图表尺寸、半秒内走了几帧）。
      // 量出来不对就把事实写在提示条里，排障不用猜；旧运行时不认这条消息，不回就什么都不显示。
      var nudgeFrame = React.useCallback(function () {
        var frame = frameRef.current;
        if (!frame || !frame.style) return;
        frame.style.width = "calc(100% - 1px)";
        // 还原用 setTimeout：窗口在后台时 rAF 是挂起的，还原会卡在 99% 宽度上。
        setTimeout(function () { frame.style.width = ""; }, 120);
      }, []);
      var scheduleHealth = React.useCallback(function () {
        clearTimeout(live.healthTimer);
        if (live.healthDone || !live.ready || !live.pageAcks) return;
        live.healthDone = true;
        live.healthTimer = setTimeout(function () {
          if (!aliveRef.current) return;
          nudgeFrame();
          setTimeout(function () { if (aliveRef.current) postToFrame(frameRef.current, { type: HEALTH_MESSAGE }); }, HEALTH_SETTLE);
        }, HEALTH_DELAY);
      }, [nudgeFrame]);
      var onHealth = function (report) {
        if (!report || typeof report !== "object") return;
        var viewport = report.viewport || {};
        var problem = report.visibility === "hidden" ? "hidden"
          : !(viewport.width >= 50 && viewport.height >= 50) ? "viewport"
          : !(report.text > 0) && !(report.nodes > 0) ? "empty"
          : report.charts > 0 && report.smallCharts === report.charts ? "charts"
          : report.frames === 0 ? "frozen"
          : "";
        if (!problem) return;
        // 窗口在后台时页面本来就该停在那，不算毛病；回到前台时页面会收到自己的 visibilitychange 重画。
        if (problem === "hidden") return;
        // 还不对：再给一次机会（重画 + 重新量），仍不对就重建 iframe（和看门狗共用次数上限）。
        live.healthRetry = (live.healthRetry || 0) + 1;
        if (live.healthRetry <= 1) {
          nudgeFrame();
          postToFrame(frameRef.current, { type: REPAINT_MESSAGE });
          live.healthTimer = setTimeout(function () {
            if (aliveRef.current) postToFrame(frameRef.current, { type: HEALTH_MESSAGE });
          }, HEALTH_DELAY);
          return;
        }
        reloadFrame("health");
      };

      // 页面里的运行时就绪后会打招呼：这时（以及 iframe load 时）补推数据与主题。
      React.useEffect(
        function () {
          var onMessage = function (event) {
            var frame = frameRef.current;
            if (!frame || event.source !== frame.contentWindow) return;
            if (!event.data) return;
            if (event.data.type === READY_MESSAGE) {
              live.ready = true;
              clearTimeout(live.watchdog);
              // 新运行时会回执数据推送（ready 带 ack 标记）；旧运行时不等回执。
              live.pageAcks = event.data.ack === true;
              pushData();
              pushTheme();
            } else if (event.data.type === ACK_MESSAGE) {
              // 页面收到了数据：这一轮是健康的，自动重建重新计数。
              live.acked = true;
              live.reloads = 0;
              clearTimeout(live.ackTimer);
              // 页面说数据收到了，不等于屏幕上画出来了：稍后请它量一次自身状态（见 checkHealth）。
              scheduleHealth();
            } else if (event.data.type === HEALTH_MESSAGE) {
              onHealth(event.data);
            } else if (event.data.type === ERROR_MESSAGE) {
              // 页面脚本报错：沙箱 iframe 是不透明源，控制台日志也看不到，只能靠页面里的运行时转报。
              patch({
                pageError: messageOf(event.data.message || "script error"),
                pageErrorAt: pageLine(live.lineOffsets, event.data.line),
              });
            } else if (event.data.type === PREVIEW_MESSAGE) {
              savePreview(event.data);
            } else if (event.data.type === KPIS_MESSAGE) {
              // 页面回的 KPI 读数：交给正在等的那一次（等的人自己处理超时与重复回话）
              if (live.kpiWaiter) live.kpiWaiter(Array.isArray(event.data.kpis) ? event.data.kpis : []);
            } else if (event.data.type === QUERY_MESSAGE) {
              runQuery(event.data);
            }
          };
          window.addEventListener("message", onMessage);
          return function () {
            window.removeEventListener("message", onMessage);
            if (live.kpiWaiter) live.kpiWaiter([]);
          };
        },
        [pushData, pushTheme, savePreview, runQuery, scheduleHealth]
      );
      React.useEffect(function () {
        pushTheme();
        if (live.ready) schedulePreview();
      }, [theme.signature, pushTheme, schedulePreview]);

      var changeInterval = function (value) {
        var seconds = Number(value) || 0;
        api({ action: "vibeboard-save", id: vibeboard.id, refreshSeconds: seconds })
          .then(function () { return loadOverview(); })
          .then(function () { if (seconds > 0) refresh(); })
          .catch(function (error) { patch({ refreshError: messageOf(error) }); });
      };

      var startRename = function () { renamePair[1]({ vibeboardId: vibeboard.id, value: vibeboard.name, saving: false }); };
      var cancelRename = function () { renameBusy.current = false; renamePair[1](null); };
      var commitRename = function () {
        if (!renaming) return;
        var name = renaming.value.replace(/\s+/g, " ").trim();
        // 空名或没改：直接收起
        if (!name || name === vibeboard.name) { cancelRename(); return; }
        // 回车会触发保存，随后输入框被禁用又会触发失焦：用 ref 挡住第二次
        if (renameBusy.current) return;
        renameBusy.current = true;
        renamePair[1]({ vibeboardId: vibeboard.id, value: renaming.value, saving: true });
        api({ action: "vibeboard-save", id: vibeboard.id, name: name })
          .then(function () { return loadOverview(); })
          .then(function () { cancelRename(); })
          .catch(function (error) { cancelRename(); patch({ refreshError: messageOf(error) }); });
      };

      // 「数据时间」是数据真正取回来的时刻（服务端 ranAt），不是面板打开的时刻——用缓存打开时它会停在上次取数那刻。
      var ranAt = view.result && view.result.ranAt ? Date.parse(view.result.ranAt) : 0;
      var meta = (dataset ? dataset.name + " · " + t("queriesCount", { count: dataset.queries.length }) : t("staticPage")) +
        " · " + (ranAt ? t("lastRefreshed", { time: clockTime(ranAt) }) : t("neverRefreshed"));

      return h(
        "div",
        { className: "dsc-view" },
        h(
          "div",
          { className: "dsc-viewbar" },
          h(IconButton, { label: t("backToList"), onClick: props.onBack }, h(BackIcon, { size: 18 })),
          h(
            "div",
            { className: "dsc-viewtitle" },
            renaming
              ? h("input", {
                  className: "dsc-input dsc-nameinput",
                  "aria-label": t("rename"),
                  value: renaming.value,
                  disabled: renaming.saving,
                  ref: function (node) {
                    // 挂载时全选名称，直接输入就是改名
                    if (node && !node.dataset.focused) {
                      node.dataset.focused = "1";
                      try { node.focus(); node.select(); } catch (error) { /* 没有焦点 API 的环境忽略 */ }
                    }
                  },
                  onChange: function (event) { renamePair[1]({ vibeboardId: vibeboard.id, value: event.target.value, saving: false }); },
                  onBlur: commitRename,
                  onKeyDown: function (event) {
                    if (event.key === "Enter") { event.preventDefault(); commitRename(); }
                    else if (event.key === "Escape") { event.preventDefault(); cancelRename(); }
                  },
                })
              : h(
                  "div",
                  { className: "dsc-viewname-row" },
                  h("div", { className: "dsc-viewname", title: vibeboard.htmlPath }, vibeboard.name),
                  h(IconButton, { label: t("rename"), small: true, onClick: startRename }, h(EditIcon, { size: 14 }))
                ),
            // 页面路径不占一行，只放在悬停提示里
            h("div", { className: "dsc-viewmeta", title: vibeboard.htmlPath }, meta)
          ),
          h("div", { className: "dsc-viewactions" },
            view.refreshing ? h(Spinner) : null,
            // 下载左边：让模型读一遍当前这份数据。带上面板此刻的参数取值和 KPI 读数，解读的才是用户正在看的那一份。
            h(Button, {
              variant: "outline",
              icon: h(InsightIcon, { size: 15 }),
              // 宿主没有可用的模型时按钮置灰，原因放在悬停提示里
              disabled: Boolean(llm && llm.available === false),
              title: llm && llm.available === false ? llm.reason : t("insightHint"),
              onClick: function () {
                readKpis().then(function (kpis) {
                  if (!aliveRef.current) return;
                  props.onInsight(live.params, kpis);
                });
              },
            }, t("insight")),
            h(Button, { variant: "outline", icon: h(DownloadIcon, { size: 15 }), disabled: view.downloading, title: t("downloadHint"), onClick: download }, t("download")),
            h(IntervalOptions, { intervals: overview.intervals, value: vibeboard.refreshSeconds, label: t("autoRefresh"), onChange: changeInterval }),
            h(Button, { variant: "outline", icon: h(RefreshIcon, { size: 15 }), disabled: view.refreshing, onClick: refresh }, t("refreshNow")),
            h(IconButton, { label: t("settings"), onClick: props.onSettings }, h(SettingsIcon, { size: 17 })))
        ),
        view.downloadError
          ? h("div", { className: "dsc-notices" }, h(Banner, { tone: "error", onDismiss: function () { patch({ downloadError: "" }); } }, t("downloadFailed", { error: view.downloadError })))
          : null,
        view.savedPath || view.downloadStarted
          ? h("div", { className: "dsc-notices" },
              h(Banner, { tone: "ok", icon: h(CheckIcon, { size: 15 }), onDismiss: function () { patch({ savedPath: "", downloadStarted: false }); } },
                view.savedPath ? t("downloadSaved", { path: view.savedPath }) : t("downloadStarted"),
                view.savedPath && canReveal()
                  ? h(Button, { variant: "outline", size: "sm", onClick: reveal }, t(isDarwin() ? "revealInFinder" : "revealInFolder"))
                  : null
              ))
          : null,
        view.refreshError
          ? h("div", { className: "dsc-notices" }, h(Banner, { tone: "error", onDismiss: function () { patch({ refreshError: "" }); } }, t("refreshFailed", { error: view.refreshError })))
          : null,
        view.pageError
          ? h("div", { className: "dsc-notices" }, h(Banner, { tone: "error", onDismiss: function () { patch({ pageError: "", pageErrorAt: "" }); } },
            t("pageError", { error: view.pageError }) + (view.pageErrorAt ? t("pageErrorAt", { line: view.pageErrorAt }) : "")
          ))
          : null,
        // 页面刚才没起来、面板自己重建过：说出来卡在哪一步，顺手给一个手动重载的入口。
        view.pageNotice
          ? h("div", { className: "dsc-notices" }, h(Banner, { tone: "warn", onDismiss: function () { patch({ pageNotice: "" }); } },
            view.pageNotice,
            h(Button, { variant: "outline", size: "sm", onClick: function () { reloadFrame("manual"); } }, t("reloadPage"))
          ))
          : null,
        (view.result && view.result.errors && view.result.errors.length) || (dataset === null && vibeboard.datasetId)
          ? h("div", { className: "dsc-notices" },
              dataset === null && vibeboard.datasetId ? h(Banner, { tone: "warn" }, t("datasetMissing")) : null,
              overview.dependency && overview.dependency.datasource === false && vibeboard.datasetId
                ? h(Banner, { tone: "warn" }, t("dependencyMissing"))
                : null,
              (view.result && view.result.errors ? view.result.errors : []).map(function (item) {
                return h(Banner, { key: "error-" + item.key, tone: "error" }, t("queryFailed", { key: item.key || "?", error: messageOf(item.error) }));
              }))
          : null,
        h(
          "div",
          { className: "dsc-stage" },
          view.status === "error"
            ? h("div", { className: "dsc-overlay-center" },
                h(WarningIcon, { size: 18 }),
                h("span", { className: "dsc-overlay-text" }, t("vibeboardLoadFailed", { error: view.error })),
                // 失败态不能是死胡同：重试就是重新打开（重新取页面与数据）。
                h(Button, { variant: "outline", size: "sm", onClick: open }, t("retry")))
            : !view.result
              // 打开请求回来之前只有一个空舞台 + 加载遮罩，不建 iframe：不能让空 srcdoc 的框先起一次再原地换内容，那在 Electron 里可能留下永远不刷新的白屏。
              ? null
              : h("iframe", {
                // key 变了 React 就换一个新 iframe（= 重新加载页面）：新页面、看门狗重建、手动重载都靠它。
                key: "frame-" + view.frameKey,
                ref: frameRef,
                title: t("iframeTitle", { name: vibeboard.name }),
                className: "dsc-frame-el",
                sandbox: "allow-scripts",
                srcDoc: view.srcdoc,
                onLoad: function () {
                  pushData();
                  pushTheme();
                  watch.current.loaded();
                  scheduleRepaint();
                },
              }),
          view.status === "loading" ? h("div", { className: "dsc-overlay-center" }, h(Spinner), t("loading")) : null
        )
      );
    }

    function VibeboardPage() {
      var overview = useStore(selectOverview);
      var loading = useStore(selectLoading);
      var error = useStore(selectError);
      var activeId = useStore(selectActiveId);
      var view = useStore(selectView);
      var pair = React.useState({ publish: false, settings: false, insight: false, demoBusy: false });
      var dialogs = pair[0];
      var setDialogs = pair[1];
      var patchDialogs = function (partial) { setDialogs(function (prev) { return Object.assign({}, prev, partial); }); };

      React.useEffect(
        function () {
          loadOverview();
          var onVisible = function () { if (document.visibilityState === "visible") loadOverview(); };
          var timer = setInterval(function () { if (document.visibilityState === "visible") loadOverview(); }, 20000);
          document.addEventListener("visibilitychange", onVisible);
          return function () {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", onVisible);
          };
        },
        []
      );

      var vibeboard = overview && activeId ? find(overview.vibeboards, activeId) : null;
      var createDemo = function () {
        patchDialogs({ demoBusy: true });
        api({ action: "demo-create" })
          .then(function (payload) { return loadOverview().then(function () { setState({ activeId: payload.vibeboard.id }); }); })
          .catch(function (error) { setState({ error: messageOf(error) }); })
          .then(function () { patchDialogs({ demoBusy: false }); });
      };

      return h(
        "div",
        { className: "dsc-page" },
        // 详情页只有一行页头（返回 + 看板标题 + 操作，见 VibeboardView），不再叠加面板级的「数据看板」页头
        vibeboard
          ? null
          : h(
              "header",
              { className: "dsc-header" },
              h("span", { className: "dsc-titlemark" }, h(VibeboardIcon, { size: 18 })),
              h("div", { className: "dsc-headings" },
                h("div", { className: "dsc-title" }, t("panelTitle")),
                h("div", { className: "dsc-subtitle" }, t("panelSubtitle"))),
              h("div", { className: "dsc-headactions" },
                h(Button, { size: "sm", variant: "outline", icon: h(PublishIcon, { size: 14 }), onClick: function () { patchDialogs({ publish: true }); } }, t("publishButton")),
                loading ? h(Spinner) : null)
            ),
        h(
          "div",
          { className: "dsc-body" + (vibeboard ? " dsc-body-focus" : "") },
          vibeboard
            ? h(VibeboardView, {
                vibeboard: vibeboard,
                overview: overview,
                onBack: function () { setState({ activeId: null }); },
                onSettings: function () { patchDialogs({ settings: true }); },
                onInsight: function (params, kpis) {
                  patchDialogs({ insight: true, insightParams: params || null, insightParamsKey: JSON.stringify(params || null), insightKpis: Array.isArray(kpis) ? kpis : [] });
                },
              })
            : h(Overview, {
                overview: overview,
                error: error,
                view: view,
                busy: dialogs.demoBusy,
                onRetry: loadOverview,
                onView: function (next) {
                  setState({ view: next });
                  try { localStorage.setItem(VIEW_STORAGE, next); } catch (error) { /* 存不下就用默认 */ }
                },
                onOpen: function (id) { setState({ activeId: id }); },
                onDemo: createDemo,
              })
        ),
        dialogs.publish
          ? h(PublishDialog, {
              request: dialogs.publish,
              onClose: function () { patchDialogs({ publish: null }); },
              onDone: function (saved) {
                patchDialogs({ publish: false });
                setState({ activeId: saved.id });
              },
            })
          : null,
        dialogs.settings && vibeboard
          ? h(VibeboardSettingsDialog, { vibeboard: vibeboard, overview: overview, onClose: function () { patchDialogs({ settings: false }); } })
          : null,
        // 解读的是面板此刻的那份数据：参数取值与 KPI 读数从 VibeboardView 的 live 带出来（见 onInsight）。
        dialogs.insight && vibeboard
          ? h(InsightDialog, {
              vibeboard: vibeboard,
              hasData: Boolean(vibeboard.datasetId && find(overview.datasets, vibeboard.datasetId)),
              params: dialogs.insightParams || null,
              paramsKey: dialogs.insightParamsKey || "",
              kpis: dialogs.insightKpis || [],
              onClose: function () { patchDialogs({ insight: false, insightParams: null, insightParamsKey: "", insightKpis: [] }); },
            })
          : null
      );
    }

    /** Sidebar glyph（18px），与宿主侧栏图标同尺寸。 */
    function VibeboardGlyph(props) {
      return h(VibeboardIcon, { size: props.size || 18 });
    }

    exports.name = "dsh-vibeboard";
    exports.inject = ["slots", "layout", "locale"];
    exports.apply = function (ctx) {
      APP_CTX = ctx;
      installStyles(ctx);
      ctx.effect(function () {
        return ctx.locale.register(NS, { zh: zh, en: en });
      }, "dsh-vibeboard: dictionaries");
      T = ctx.locale.bind(NS);

      ctx.slots.inject("main", function () {
        return ctx.slots.register({ name: "main", key: PANEL, locale: NS }, VibeboardPage);
      });
      ctx.slots.inject("sidebar.panellist", function () {
        return ctx.slots.register({ name: "sidebar.panellist", id: PANEL, order: 21, locale: NS, label: function () { return t("sidebarLabel"); } }, VibeboardGlyph);
      });
      // 发布入口只保留面板页头的「发布页面」：对话里的 HTML 产物往往不止一个，不在文件卡 / 文档预览上加按钮，
      // 页面的发布由 vibeboard 技能在对话里自动完成。
    };

    return module.exports;
  }
});
