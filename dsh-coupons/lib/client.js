/**
 * dsh-coupons 客户端半：左侧栏「查券助手」面板。
 * 多租户形态：绑定（skillpie 微信登录 + ClawBot 扫码）在网页端完成，
 * 面板展示全部已绑定 bot（含绑定的 skillpie 账号）、运行状态、欢迎语和解绑入口。
 */
window.__ModuleLoader__.load({
  id: "dsh-coupons",
  factory: (require) => {
    const React = require("react");
    const h = React.createElement;
    const exports = {};
    const NS = "dsh-coupons";
    const API = "/dsh-coupons/api";
    const PANEL = "coupons";
    const POLL_MS = 3000;
    const POLL_LOGIN_MS = 1500;
    const MAX_WELCOME = 500;

    const zh = {
      sidebarLabel: "查券助手",
      title: "微小券",
      subtitle: "微信列表里的神券管家",
      heroTitle1: "微信列表里的",
      heroTitle2: "神券",
      heroTitle3: "管家",
      heroSubtitlePrefix: "微信登录后绑定你的 ",
      heroSubtitleSuffix: "，商品链接、淘口令直接查券，商品名获取全网搜索链接；下单自动攒积分，满 100 积分可兑换到微信零钱。",
      heroH1Title: "发链接/口令直接查券",
      heroH1Desc: "淘宝、京东的商品链接、淘口令直接回优惠和返利积分；发商品名则给出全网搜索链接。",
      heroH2Title: "下单自动攒积分",
      heroH2Desc: "订单自动同步，返利积分记入账户；满 100 积分（1 元）即可兑换到微信零钱。",
      heroH3Title: "官网搜商品、领优惠",
      heroH3Desc: "网页端聚合搜索淘宝、京东好物，无需登录也能搜索比价；登录后可查看订单和积分、一键复制领券链接。",
      demo2User: "https://jingfen.jd.com/detail/SF4Y9K0lkonRYta5DqgKRYta51Ctl4_327oyi5Tn5K4hsNLK1.html 帮看看有券吗",
      demo2Bot: "维达（Vinda）抽纸3层100抽 软抽面巾纸擦手纸 餐巾纸抽卫生纸 湿水不易破 细韧 3层 100抽*24包\n★【付  费】26.6园\n★【优  惠】满1减1.4\n★【约  返】14积分\nfù置口令：！K80giA4TnITgnTdE！ MF5681\n---------------------------\n打开链接进入京东领券下単，下単后自动得积分～\n兑换积分发送【兑换】",
      demo3User: "蓝牙耳机",
      demo3Bot: "为你找到「蓝牙耳机」\n点击查看→https://wecoup.skillpie.cn/search?q=%E8%93%9D%E7%89%99%E8%80%B3%E6%9C%BA",
      demo4User: "￥AbCd1234￥ 帮看看这个有券吗",
      demo4Bot: "蓝月亮洗衣液 2kg*2瓶\n★【付  费】39.9园\n★【优  惠】满50减10\n★【约  返】68积分\nfù置口令：￥XyZ98765￥\n---------------------------\n复製口令打开 tɑo寳 领券下単，下単后自动得积分～\n兑换积分发送【兑换】",
      demo4Order: "🛍️ 新订单提醒 · 已付款\n淘宝 · 蓝月亮洗衣液 2kg*2瓶\n实付：¥39.90\n获得：68 积分\n订单号：5127976045236098831",
      demo5User: "兑换",
      demo5Bot: "💰 我的积分\n\n可兑换：8888\n已付款：560\n待结算：410\n已兑换：900\n\n最近订单：https://wecoup.skillpie.cn/o.8yf8",
      phoneWechatPay: "微信支付",
      phoneOrdersTitle: "我的订单",
      phoneOrdersCount: "共 4 笔",
      phoneOrderRedeemable: "可兑换",
      phoneOrderPaid: "已付款",
      phoneOrderPending: "待结算",
      phoneOrderRedeemed: "已兑换",
      phoneOrder1: "象印保温杯 316不锈钢 480ml",
      phoneOrder2: "蓝月亮洗衣液 4斤大瓶装",
      phoneOrder3: "心相印厨房纸巾 3层75抽*6卷",
      phoneOrder4: "倍思蓝牙耳机 主动降噪款",
      phoneTagReceived: "已付款",
      phoneTagPending: "待结算",
      phoneTagSettled: "已结算",
      phoneRedeemPlaceholder: "兑换积分数（可兑 8888）",
      phoneRedeemBtn: "兑换到微信零钱",
      phoneRedeemHint: "满 100 积分（1 元）可兑换",
      phoneRedeemSubmitting: "提交中…",
      phoneRedeemToast: "🎉 提现已提交！\n88.88 元已转到微信零钱，注意查收",
      phonePayTitle: "零钱入账提醒",
      phonePaySub: "已存入微信零钱",
      phonePayDetail1: "付款方",
      phonePayDetail1Value: "微小券",
      phonePayDetail2: "入账方式",
      phonePayDetail2Value: "商家转账到零钱",
      phonePayDetail3: "到账时间",
      phonePayDetail3Value: "刚刚",
      close: "关闭",
      phoneQuickStartTitle: "快速入门",
      phoneCopyOpenTaobao: "打开淘宝领券下单",
      phoneCopyTag: "复制",
      phoneQuick1: "：发送淘口令查隐藏优惠券",
      phoneQuick2: "：发送商品名，获取全网搜索链接",
      phoneQuick3: "：发送「兑换」查看积分账单",
      phoneQuick4: "：在订单页点击「兑换到微信零钱」",
      phoneQuick5: "：兑换成功后积分自动到账微信零钱",
      phoneQuick7: "：发送京东商品链接查优惠券",
      phoneInputPlaceholder: "可按住 转文字",
      phonePreviewLabel: "微信对话示例",
      loginModalTitle: "登录微小券",
      loginCopying: "正在复制登录链接…",
      loginCopiedHint: "已尝试在浏览器中打开登录页，登录链接也已复制到剪贴板。",
      loginCopyFailedHint: "自动复制失败，请手动选择下方链接复制到浏览器打开。",
      copyLoginLink: "复制链接",
      openLoginPage: "打开登录页",
      loginModalNote: "如果浏览器没有自动打开，请点击「打开登录页」；仍不可用时可复制上面的链接到浏览器地址栏；登录后回到官网首页按提示绑定微信 ClawBot。",
      loginTitle: "登录微小券",
      loginSub: "电脑微信已登录可一键快登，新微信自动注册 SkillPie 账号",
      wxLogin: "登录微小券",
      loginStep1Title: "① 登录",
      loginStep1Desc: "微信一键授权",
      loginStep2Title: "② 绑定",
      loginStep2Desc: "微信扫码绑定机器人",
      loginStep3Title: "③ 查券",
      loginStep3Desc: "复制商品链接发给机器人",
      platformTpwd: "淘口令",
      platformSearch: "商品名查券",
      platformRedeem: "积分兑零钱",
      pointsTitle: "我的积分",
      pointsHint: "100 积分 = 1 元，在官网兑换到微信零钱",
      pointsHintShort: "100 积分 = 1 元，满 100 积分可兑换",
      submitting: "提交中…",
      ordersSync: "淘宝 / 京东订单自动同步",
      ordersEmptyHint: "通过机器人查券下单后，会自动同步到这里",
      recommendTitle: "好物推荐",
      recommendSub: "精选优惠好物",
      recommendLoading: "正在挑选好物…",
      recommendEmpty: "暂时没有推荐商品",
      recommendBoardLabel: "榜单",
      recommendBoardShishi: "实时人气",
      recommendBoardQuantian: "全天销量",
      recommendBoardXiaoshi: "两小时榜",
      recommendBoardGaoyongjin: "超高积分",
      recommendBoardJdHot: "京东热销",
      recommendBoardJdJingfen: "京粉精选",
      searchPlaceholder: "搜淘宝 / 京东商品，或粘贴链接 / 淘口令",
      searchLabel: "搜索淘宝、京东商品或粘贴链接",
      searchButton: "搜全网",
      searchTitle: "搜全网",
      searchFor: "「{q}」的搜索结果",
      searchLoading: "正在搜全网商品…",
      searchEmpty: "没找到相关优惠，换个关键词试试",
      searchFailed: "搜索失败：",
      searchBack: "← 返回好物推荐",
      searchCaseBack: "← 返回首页",
      searchCaseKicker: "微小券 · 全网优惠搜索",
      searchCaseTitle: "为你找到「蓝牙耳机」",
      searchCaseSub: "来自淘宝、京东的优惠好物，券后价和预估返利都帮你标好了",
      searchCaseCount: "共为你找到 8 件优惠好物 · 淘宝 4 / 京东 4",
      searchCaseDeal: "券后价",
      searchCaseChipDeal: "好价",
      searchCaseChipCoupon: "优惠券",
      searchCaseChipRebate: "预估返利",
      copyTpwd: "复制口令",
      copyLink: "复制链接",
      getCoupon: "立即领券",
      copied: "已复制，请发给微信 ClawBot 再下单",
      copyFailed: "复制失败，请长按选择复制",
      monthlySales: "月销 {n}",
      rebateEstimate: "约返 {n} 积分",
      pointsValue: "{n}积分",
      redeemBtn: "兑换到微信零钱",
      redeemPlaceholder: "兑换积分数（100 的整数倍）",
      redeemAll: "全部兑换",
      redeemNeedAuth: "需在微信内打开官网开启「自动到账」后，才能在这里直接兑换到微信零钱",
      redeemNeedOpenid: "未绑定微信支付，暂不能兑换",
      redeemInvalid: "请输入 100 的整数倍积分数",
      redeemTooMuch: "可兑换积分不足",
      redeemFailed: "兑换失败：",
      ptRedeemable: "可兑换",
      ptPaid: "已付款",
      ptPending: "待结算",
      ptRedeemed: "已兑换",
      pointsUnit: "积分",
      guidesTitle: "快捷指令",
      guidesIntro: "在微信里给 ClawBot 发这些消息",
      guidesIntroPrefix: "在微信里给 ",
      guidesBotName: "微信 ClawBot",
      guidesIntroSuffix: " 发这些消息",
      guidePoints: "积分",
      guidePointsDesc: "查看积分与最近账单",
      guideWithdraw: "提现",
      guideWithdrawDesc: "获取提现链接，一键兑换到微信零钱",
      guideLink: "商品链接 / 口令",
      guideLinkDesc: "自助查券，下单攒积分",
      guideSearch: "搜商品",
      guideSearchDesc: "如「纸巾」，帮你搜全网优惠商品",
      ordersTitle: "我的订单",
      platformTaobao: "淘宝",
      platformJd: "京东",
      ordersEmpty: "还没有订单记录",
      ordersCount: "共 {n} 笔",
      overviewEmpty: "加载中…",
      enterSite: "进入官网",
      logout: "退出登录",
      unbindMenu: "解绑机器人",
      unbinding: "解绑中…",
      loading: "正在连接服务端…",
      hostError: "服务端接口不可用：",
      bindTitle: "绑定新的微信 ClawBot",
      bindIntro: "在网页端完成两步：先用微信登录 SkillPie 账号，再扫码绑定 ClawBot。每个账号绑定一台机器人。",
      openBind: "打开绑定页",
      bindNote: "绑定页会先让你登录 SkillPie（新微信自动注册），登录后再出现 ClawBot 绑定二维码。",
      noBots: "还没有任何绑定的机器人。点上面的「打开绑定页」完成登录和扫码。",
      loginActive: "有账号正在网页端扫码绑定（不显示二维码，扫码在绑定页完成）",
      accountLabel: "SkillPie 账号",
      accountNone: "—",
      botId: "机器人 ID",
      boundUser: "绑定用户",
      endpoint: "接入点",
      boundAt: "绑定时间",
      monitorOn: "监听中",
      monitorPaused: "已暂停",
      monitorOff: "未运行",
      statInbound: "已收消息",
      statOutbound: "已回复",
      statPolls: "轮询次数",
      statUsers: "已欢迎用户",
      lastError: "最近错误：",
      resendWelcome: "重发欢迎语",
      unbind: "解除绑定",
      unbindConfirm: "确认解除绑定？清掉服务端登录态后该账号需要重新扫码，欢迎语会随 bot 记录删除。",
      confirmUnbind: "确认解绑",
      proactiveNote: "微信限制：机器人只能回复最近给它发过消息的用户；用户发来的第一条消息会收到欢迎语。",
      settingsTitle: "欢迎语",
      settingsIntro: "该机器人：新用户发来的第一条消息会收到这段文字；非文字消息也会收到它。",
      welcomeLabel: "欢迎语内容",
      save: "保存",
      saved: "已保存",
      logsTitle: "运行日志",
      logsEmpty: "还没有日志",
      chars: "字",
      actionFailed: "操作失败：",
      welcomeSent: "欢迎语已重发",
      welcomeQueued: "暂时发不出去：用户先给机器人发一条消息即可收到欢迎语",
    };
    const en = {
      sidebarLabel: "Coupons",
      title: "WeCoupons",
      subtitle: "Coupon butler in your WeChat list",
      heroTitle1: "Your WeChat",
      heroTitle2: "coupon",
      heroTitle3: "butler",
      heroSubtitlePrefix: "Sign in with WeChat and link your ",
      heroSubtitleSuffix: " — product links and share codes return coupons directly, while product names get an all-site search link; orders earn points, and 100 points can be redeemed to your WeChat wallet.",
      heroH1Title: "Find coupons by link or share code",
      heroH1Desc: "Taobao and JD product links and share codes return deals and rebate points directly; product names get an all-site search link.",
      heroH2Title: "Earn points automatically",
      heroH2Desc: "Orders sync automatically and rebate points land in your account; 100 points (¥1) can be redeemed to your WeChat wallet.",
      heroH3Title: "Search products on the website",
      heroH3Desc: "Search Taobao and JD deals on the web without signing in; sign in to view your orders and points and copy coupon links in one click.",
      demo2User: "https://jingfen.jd.com/detail/SF4Y9K0lkonRYta5DqgKRYta51Ctl4_327oyi5Tn5K4hsNLK1.html any coupons?",
      demo2Bot: "Vinda facial tissues, 3-ply, 100 pulls × 24 packs\n★【Price】26.6\n★【Deal】1 off 1.4\n★【Points】~14 pts\nfù置口令：！K80giA4TnITgnTdE！ MF5681\n---------------------------\nOpen the link to claim the JD coupon and order; points follow automatically~\nSend 【兑换】 to redeem points",
      demo3User: "Bluetooth earbuds",
      demo3Bot: "Found for you: 「Bluetooth earbuds」\nTap to view → https://wecoup.skillpie.cn/search?q=Bluetooth%20earbuds",
      demo4User: "￥AbCd1234￥ any coupons for this?",
      demo4Bot: "Laundry detergent 2kg * 2\n★【Price】39.9\n★【Deal】50 off 10\n★【Points】~68 pts\nCode: ￥XyZ98765￥\n---------------------------\nOpen Taobao with the code to claim the coupon and earn points~\nSend 【兑换】 to redeem points",
      demo4Order: "🛍️ New order · Paid\nTaobao · Laundry detergent 2kg * 2\nPaid: ¥39.90\nEarned: 68 pts\nOrder #: 5127976045236098831",
      demo5User: "Redeem",
      demo5Bot: "💰 My points\n\nRedeemable: 8888\nPaid: 560\nPending: 410\nRedeemed: 900\n\nRecent orders: https://wecoup.skillpie.cn/o.8yf8",
      phoneWechatPay: "WeChat Pay",
      phoneOrdersTitle: "My orders",
      phoneOrdersCount: "4 orders",
      phoneOrderRedeemable: "Redeemable",
      phoneOrderPaid: "Paid",
      phoneOrderPending: "Pending",
      phoneOrderRedeemed: "Redeemed",
      phoneOrder1: "Zojirushi insulated cup 316 480ml",
      phoneOrder2: "Blue Moon laundry detergent 2kg",
      phoneOrder3: "Hearttex kitchen tissues 6 rolls",
      phoneOrder4: "Baseus ANC Bluetooth earbuds",
      phoneTagReceived: "Paid",
      phoneTagPending: "Pending",
      phoneTagSettled: "Settled",
      phoneRedeemPlaceholder: "Points (8888 available)",
      phoneRedeemBtn: "Redeem to WeChat",
      phoneRedeemHint: "100 points (¥1) minimum",
      phoneRedeemSubmitting: "Submitting…",
      phoneRedeemToast: "🎉 Withdrawal submitted!\n¥88.88 has been sent to your WeChat wallet",
      phonePayTitle: "Wallet deposit notice",
      phonePaySub: "Deposited to WeChat wallet",
      phonePayDetail1: "From",
      phonePayDetail1Value: "WeCoupons",
      phonePayDetail2: "Method",
      phonePayDetail2Value: "Merchant transfer",
      phonePayDetail3: "Time",
      phonePayDetail3Value: "Just now",
      phoneQuickStartTitle: "Quick start",
      phoneCopyOpenTaobao: "Open Taobao to claim & order",
      phoneCopyTag: "Copy",
      phoneQuick1: ": send a Taobao share code to find hidden coupons",
      phoneQuick2: ": send a product name to get an all-site search link",
      phoneQuick3: ": send \"兑换\" to view your points bill",
      phoneQuick4: ": tap \"Redeem to WeChat\" on the orders page",
      phoneQuick5: ": redeemed points are deposited to your WeChat wallet",
      phoneQuick7: ": send a JD product link to find coupons",
      phoneInputPlaceholder: "Hold to talk",
      phonePreviewLabel: "WeChat chat preview",
      close: "Close",
      loginModalTitle: "Sign in to WeCoupons",
      loginCopying: "Copying sign-in link…",
      loginCopiedHint: "Tried to open the sign-in page in your browser; the link was also copied to the clipboard.",
      loginCopyFailedHint: "Automatic copy failed. Select the link below and copy it to your browser.",
      copyLoginLink: "Copy link",
      openLoginPage: "Open sign-in page",
      loginModalNote: "If the button does not open a window, paste the link above into your browser. After signing in, follow the prompts on the homepage to bind WeChat ClawBot.",
      loginTitle: "Sign in to WeCoupons",
      loginSub: "Use WeChat on your computer for quick sign-in; new WeChat users get a SkillPie account automatically",
      wxLogin: "Log in to Weixiaoquan",
      loginStep1Title: "① Sign in",
      loginStep1Desc: "WeChat one-click authorization",
      loginStep2Title: "② Bind",
      loginStep2Desc: "Scan to bind the bot",
      loginStep3Title: "③ Search",
      loginStep3Desc: "Send product links to the bot",
      platformTpwd: "Share codes",
      platformSearch: "Search by name",
      platformRedeem: "Points to wallet",
      pointsTitle: "My points",
      pointsHint: "100 points = ¥1, redeem to your WeChat wallet on the website",
      pointsHintShort: "100 points = ¥1 · 100+ redeemable",
      submitting: "Submitting…",
      ordersSync: "Taobao / JD orders sync automatically",
      ordersEmptyHint: "Orders placed through the bot will appear here automatically",
      recommendTitle: "Featured picks",
      recommendSub: "Coupons and deals selected for you",
      recommendLoading: "Picking deals…",
      recommendEmpty: "No recommendations yet",
      recommendBoardLabel: "Board",
      recommendBoardShishi: "Live popularity",
      recommendBoardQuantian: "Full-day sales",
      recommendBoardXiaoshi: "2-hour sales",
      recommendBoardGaoyongjin: "Top points",
      recommendBoardJdHot: "JD trending",
      recommendBoardJdJingfen: "Jingfen picks",
      searchPlaceholder: "Search Taobao / JD, or paste a link / code",
      searchLabel: "Search Taobao and JD products, or paste a link",
      searchButton: "Search",
      searchTitle: "Search",
      searchFor: "Results for “{q}”",
      searchLoading: "Searching Taobao and JD…",
      searchEmpty: "No deals found. Try another search.",
      searchFailed: "Search failed: ",
      searchBack: "← Back to featured picks",
      searchCaseBack: "← Back to home",
      searchCaseKicker: "WeCoupons · all-site deals",
      searchCaseTitle: "Found for you: 「Bluetooth earbuds」",
      searchCaseSub: "Deals from Taobao and JD, with coupon prices and estimated points already worked out",
      searchCaseCount: "8 deals found · Taobao 4 / JD 4",
      searchCaseDeal: "Coupon price",
      searchCaseChipDeal: "Deals",
      searchCaseChipCoupon: "Coupons",
      searchCaseChipRebate: "Est. points",
      copyTpwd: "Copy code",
      copyLink: "Copy link",
      getCoupon: "Get coupon",
      copied: "Copied. Send it to WeChat ClawBot before ordering.",
      copyFailed: "Copy failed, select and copy manually",
      monthlySales: "{n} sold",
      rebateEstimate: "~{n} pts back",
      pointsValue: "{n} pts",
      redeemBtn: "Redeem to WeChat wallet",
      redeemPlaceholder: "Points to redeem (multiples of 100)",
      redeemAll: "Redeem all",
      redeemNeedAuth: "Enable auto-receipt on the website inside WeChat first to redeem here",
      redeemNeedOpenid: "WeChat Pay is not bound yet, cannot redeem",
      redeemInvalid: "Enter a multiple of 100 points",
      redeemTooMuch: "Not enough redeemable points",
      redeemFailed: "Redeem failed: ",
      ptRedeemable: "Redeemable",
      ptPaid: "Paid",
      ptPending: "Pending",
      ptRedeemed: "Redeemed",
      pointsUnit: "pts",
      guidesTitle: "Quick commands",
      guidesIntro: "Send these to ClawBot in WeChat",
      guidesIntroPrefix: "Send these to ",
      guidesBotName: "WeChat ClawBot",
      guidesIntroSuffix: " in WeChat",
      guidePoints: "Points",
      guidePointsDesc: "Check points and recent bills",
      guideWithdraw: "Withdraw",
      guideWithdrawDesc: "Get a link to redeem to your WeChat wallet",
      guideLink: "Product link / code",
      guideLinkDesc: "Find coupons and earn points automatically",
      guideSearch: "Search product",
      guideSearchDesc: "e.g. \"tissue\" — find deals across shops",
      ordersTitle: "My orders",
      platformTaobao: "Taobao",
      platformJd: "JD",
      ordersEmpty: "No orders yet",
      ordersCount: "{n} orders",
      overviewEmpty: "Loading…",
      enterSite: "Open website",
      logout: "Sign out",
      unbindMenu: "Unbind bot",
      unbinding: "Unbinding…",
      loading: "Connecting to server…",
      hostError: "Server API unavailable: ",
      bindTitle: "Bind a new WeChat ClawBot",
      bindIntro: "Two steps on the web page: sign in with WeChat (SkillPie account), then scan to bind a ClawBot. One bot per account.",
      openBind: "Open binding page",
      bindNote: "The binding page first asks you to sign in to SkillPie (new WeChat users are registered automatically), then shows the ClawBot QR code.",
      noBots: "No bots bound yet. Use \"Open binding page\" above to sign in and scan.",
      loginActive: "Someone is binding on the web page right now (the QR code only shows there)",
      accountLabel: "SkillPie account",
      accountNone: "—",
      botId: "Bot ID",
      boundUser: "Bound user",
      endpoint: "Endpoint",
      boundAt: "Bound at",
      monitorOn: "Listening",
      monitorPaused: "Paused",
      monitorOff: "Stopped",
      statInbound: "Received",
      statOutbound: "Replied",
      statPolls: "Polls",
      statUsers: "Welcomed users",
      lastError: "Last error: ",
      resendWelcome: "Resend welcome",
      unbind: "Unbind",
      unbindConfirm: "Unbind this bot? Server-side credentials are cleared and the account has to scan again. The welcome text is removed with the bot record.",
      confirmUnbind: "Confirm unbind",
      proactiveNote: "WeChat restriction: the bot can only reply to users who messaged it recently. The first message from a user gets the welcome text below.",
      settingsTitle: "Welcome message",
      settingsIntro: "For this bot: sent on a user's first message; non-text messages get it too.",
      welcomeLabel: "Welcome text",
      save: "Save",
      saved: "Saved",
      logsTitle: "Logs",
      logsEmpty: "No logs yet",
      chars: " chars",
      actionFailed: "Action failed: ",
      welcomeSent: "Welcome message resent",
      welcomeQueued: "Cannot deliver right now: it will be sent once the user messages the bot",
    };

    const css = `
.cpn-page{position:relative;box-sizing:border-box;height:100%;max-height:100%;overflow:hidden;padding:0;max-width:none;display:flex;flex-direction:column;gap:0;color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--cpn-green) 4%,var(--dsw-alias-bg-base));--cpn-green:var(--dsw-alias-state-success-primary);--cpn-green-deep:color-mix(in srgb,var(--dsw-alias-state-success-primary) 80%,var(--dsw-alias-label-primary));--cpn-green-soft:color-mix(in srgb,var(--dsw-alias-state-success-primary) 9%,transparent);--cpn-card-shadow:0 12px 40px color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent)}
.cpn-bg{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none}
.cpn-bg::before{content:'';position:absolute;inset:0;background-image:linear-gradient(color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent) 1px,transparent 1px);background-size:56px 56px;-webkit-mask-image:radial-gradient(ellipse 90% 70% at 50% 0%,black 30%,transparent 75%);mask-image:radial-gradient(ellipse 90% 70% at 50% 0%,black 30%,transparent 75%)}
.cpn-orb{position:absolute;border-radius:50%;filter:blur(72px)}
.cpnOrbA{width:44rem;height:44rem;top:-16rem;left:-12rem;background:color-mix(in srgb,var(--cpn-green) 16%,transparent)}
.cpnOrbB{width:30rem;height:30rem;top:-8rem;right:-10rem;background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%,transparent)}
@media (prefers-reduced-motion: no-preference){
  .cpn-orb{animation:cpnBgDrift 16s ease-in-out infinite alternate}
  .cpnOrbB{animation-duration:22s;animation-delay:-6s}
  @keyframes cpnBgDrift{from{transform:translate(0,0)}to{transform:translate(4rem,2rem)}}
}
.cpn-head{position:relative;top:0;z-index:20;background:color-mix(in srgb,var(--dsw-alias-bg-base) 62%,transparent);-webkit-backdrop-filter:blur(14px) saturate(1.4);backdrop-filter:blur(14px) saturate(1.4);display:flex;align-items:center;gap:10px;padding:14px 20px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:0 0 auto;margin:0}
.cpn-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;position:relative;z-index:1}
[data-sidebar-drawer] .cpn-head{padding-inline-start:max(20px, var(--dsh-frame-leading-clearance, 0px))}
.cpn-headMark{display:inline-flex;flex:none;color:var(--dsw-alias-state-business-primary)}
.cpn-headTitle{font-size:15px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary);margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cpn-headSubtitle{font-size:12px;line-height:20px;color:var(--dsw-alias-label-secondary);margin:0;white-space:nowrap}
.cpn-headLogin{position:relative;overflow:hidden;margin-left:auto;flex:none;border:0;border-radius:10px;padding:7px 14px;font-size:13px;font-weight:600;line-height:20px;cursor:pointer;font-family:inherit;background:var(--cpn-green);color:var(--dsw-alias-label-primary-foreground);box-shadow:0 4px 12px color-mix(in srgb,var(--cpn-green) 24%,transparent)}
.cpn-headLogin::after{content:"";position:absolute;top:-30%;bottom:-30%;left:0;width:66%;background:linear-gradient(100deg,transparent 0%,color-mix(in srgb,white 6%,transparent) 18%,color-mix(in srgb,white 20%,transparent) 36%,color-mix(in srgb,white 40%,transparent) 50%,color-mix(in srgb,white 20%,transparent) 64%,color-mix(in srgb,white 6%,transparent) 82%,transparent 100%);filter:blur(3px);transform:translateX(-160%) skewX(-14deg);pointer-events:none;animation:cpnLoginShine 7.5s ease-in-out infinite}
@keyframes cpnLoginShine{0%,45%{transform:translateX(-160%) skewX(-14deg)}100%{transform:translateX(300%) skewX(-14deg)}}
@media (prefers-reduced-motion: reduce){.cpn-headLogin::after{animation:none;display:none}}
.cpn-headLogin:hover{background:var(--cpn-green-deep)}
.cpn-headSearch{display:flex;align-items:center;flex:1 1 auto;max-width:460px;min-width:0;margin-left:12px}
.cpn-headSearchInput{flex:1 1 auto;min-width:0;height:34px;box-sizing:border-box;padding:0 14px;border:1px solid var(--dsw-alias-border-l1);border-right:0;border-radius:999px 0 0 999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;font-family:inherit;outline:none}
.cpn-headSearchInput:focus{border-color:var(--cpn-green);box-shadow:0 0 0 2px var(--cpn-green-soft)}
.cpn-headSearchInput::placeholder{color:var(--dsw-alias-label-secondary)}
.cpn-headSearchBtn{flex:none;height:34px;padding:0 16px;border:0;border-radius:0 999px 999px 0;background:var(--cpn-green);color:var(--dsw-alias-label-primary-foreground);font-size:13px;font-weight:600;cursor:pointer;font-family:inherit}
.cpn-headSearchBtn:hover{background:var(--cpn-green-deep)}
@media (max-width:760px){.cpn-headSubtitle{display:none}.cpn-headSearch{margin-left:0;max-width:none}}
.cpn-account{margin-left:auto;position:relative;display:inline-flex;align-items:center}
.cpn-accountTrigger{display:inline-flex;align-items:center;gap:8px;max-width:180px;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer;font-family:inherit}
.cpn-accountTrigger:hover,.cpn-accountTrigger[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover)}
.cpn-avatar{width:20px;height:20px;flex:none;border-radius:50%;object-fit:cover}
.cpnAvatarFallback{display:inline-flex;align-items:center;justify-content:center;font-size:10px;line-height:1;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-3)}
.cpn-accountName{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cpn-accountChevron{flex:none;color:var(--dsw-alias-label-secondary);transition:transform .12s}
.cpn-accountTrigger[aria-expanded="true"] .cpn-accountChevron{transform:rotate(180deg)}
.cpn-menu{position:absolute;top:calc(100% + 6px);right:0;z-index:100;min-width:144px;padding:4px;display:flex;flex-direction:column;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-menu-surface-fill,var(--dsw-alias-bg-overlay));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:var(--dsw-elevation-prominent,0 0 0 .5px var(--dsw-alias-border-l1),0 4px 16px rgba(0,0,0,.08))}
.cpn-menuItem{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;padding:6px 8px;border:0;border-radius:var(--dsw-radius-md);background:transparent;cursor:pointer;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);text-align:left;font-family:inherit}
@media (hover:hover){.cpn-menuItem:hover{background:var(--dsw-alias-interactive-bg-hover)}}
.cpn-card{box-sizing:border-box;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:20px;padding:28px 24px;box-shadow:var(--cpn-card-shadow);display:flex;flex-direction:column;min-width:0}
.cpn-cardHead{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:10px;flex-wrap:wrap}
.cpn-cardTitle{margin:0;font-size:17px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-primary);white-space:nowrap}
.cpn-cardSub{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5}
.cpn-cardSub strong{font-weight:700;color:var(--dsw-alias-label-primary)}
.cpn-main{position:relative;z-index:1;width:min(100%,1348px);margin:0 auto;box-sizing:border-box;padding:16px 24px 24px;display:flex;flex-direction:column;gap:18px;container-type:inline-size;container-name:cpnMain}
.cpn-landing{width:100%;max-width:956px;margin:0 auto;display:grid;grid-template-columns:minmax(0,520px) 400px;justify-content:center;gap:36px;align-items:center;align-content:center;min-height:calc(100vh - 142px);padding:8px 0 24px}
.cpn-hero{display:grid;gap:20px;min-width:0}
.cpn-slogan{margin:0;font-size:clamp(32px,3.8vw,48px);font-weight:600;line-height:1.2;letter-spacing:.01em;color:var(--dsw-alias-label-primary)}
.cpn-slogan em{font-style:normal;color:var(--cpn-green)}
.cpn-heroSubtitle{margin:0;color:var(--dsw-alias-label-secondary);font-size:15px;line-height:1.8;max-width:34em}
.cpn-heroSubtitle strong{color:var(--cpn-green);font-weight:600}
.cpn-highlights{margin:4px 0 0;padding:0;list-style:none;display:grid;gap:18px}
.cpn-highlights li{display:flex;gap:14px;align-items:flex-start}
.cpn-hlIcon{width:40px;height:40px;flex:none;border-radius:12px;display:flex;align-items:center;justify-content:center;background:var(--cpn-green-soft);color:var(--cpn-green);font-size:16px}
.cpn-hlTitle{font-weight:600;font-size:15px;color:var(--dsw-alias-label-primary)}
.cpn-hlDesc{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6;margin-top:2px}
.cpn-phoneStage{width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-width:0}
.cpn-phone{position:relative;width:292px;max-width:100%;height:560px;box-sizing:border-box;padding:9px;border-radius:44px;background:color-mix(in srgb,black 88%,transparent);box-shadow:0 24px 54px color-mix(in srgb,black 22%,transparent),inset 0 0 0 2px color-mix(in srgb,white 18%,transparent)}
.cpn-phone::before{content:"";position:absolute;top:14px;left:50%;transform:translateX(-50%);width:88px;height:23px;border-radius:999px;background:color-mix(in srgb,black 90%,transparent);z-index:3}
.cpn-phoneScreen{width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden;border-radius:36px;background:white;color:color-mix(in srgb,black 82%,white)}
.cpn-phoneStatus{flex:none;display:flex;align-items:center;justify-content:space-between;height:38px;box-sizing:border-box;padding:12px 20px 0;font-size:11px;font-weight:700}
.cpn-phoneStatusRight{display:flex;align-items:center;gap:4px;font-size:10px;letter-spacing:.2px}
.cpn-phoneNav{flex:none;display:grid;grid-template-columns:36px 1fr 36px;align-items:center;padding:4px 10px 9px;border-bottom:1px solid color-mix(in srgb,black 7%,white)}
.cpn-phoneBack{font-size:22px;line-height:1;color:color-mix(in srgb,black 75%,white);padding-left:2px}
.cpn-phoneNavTitle{display:flex;align-items:center;justify-content:center;gap:4px;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cpn-phoneAi{flex:none;display:inline-flex;align-items:center;padding:1px 4px;border-radius:4px;background:color-mix(in srgb,black 33%,white);color:white;font-size:9px;font-weight:600;line-height:1.35}
.cpn-phoneGear{text-align:right;font-size:17px;opacity:.7}
.cpn-phoneChat{flex:1 1 auto;min-height:0;overflow:hidden;padding:0;background:color-mix(in srgb,black 3%,white)}
.cpn-demoTrack{display:flex;height:100%;transition:transform .32s ease;will-change:transform}
.cpn-demoChat{flex:0 0 100%;min-width:0;height:100%;box-sizing:border-box;padding:12px 11px 10px;display:grid;align-content:end;gap:10px;position:relative}
.cpn-phoneInput{flex:none;display:flex;align-items:center;gap:8px;padding:8px 12px 14px;background:color-mix(in srgb,black 3%,white);border-top:1px solid color-mix(in srgb,black 6%,white)}
.cpn-phoneVoice,.cpn-phoneFace,.cpn-phonePlus{width:26px;height:26px;flex:none;border-radius:50%;border:1.5px solid color-mix(in srgb,black 60%,white);display:flex;align-items:center;justify-content:center;font-size:15px;line-height:1;color:color-mix(in srgb,black 65%,white)}
.cpn-phonePlaceholder{flex:1;height:30px;border-radius:8px;background:white;display:flex;align-items:center;justify-content:center;font-size:11px;color:color-mix(in srgb,black 38%,white);white-space:nowrap}
.cpn-quickStart{margin:0;text-align:center;font-size:13px;line-height:1.65;color:var(--dsw-alias-label-secondary);max-width:320px}
.cpn-quickStart strong{color:var(--cpn-green);font-weight:600}
.cpn-demoNav{display:flex;align-items:center;justify-content:center;gap:10px}
.cpn-demoDots{display:flex;align-items:center;gap:6px}
.cpn-demoDot{width:7px;height:7px;padding:0;border:0;border-radius:999px;background:var(--dsw-alias-border-l2);cursor:pointer;transition:width .18s ease,background .18s ease}
.cpn-demoDot.active{width:18px;background:var(--cpn-green)}
.cpn-bubble{max-width:88%;padding:8px 10px;border-radius:10px;font-size:12px;line-height:1.55;position:relative;white-space:pre-line;word-break:break-word}
.cpn-bubbleUser{justify-self:end;background:color-mix(in srgb,var(--cpn-green) 34%,white);color:color-mix(in srgb,black 82%,white);border-bottom-right-radius:3px}
.cpn-bubbleBot{justify-self:start;background:white;color:color-mix(in srgb,black 82%,white);box-shadow:0 1px 2px color-mix(in srgb,black 8%,transparent);border-bottom-left-radius:3px}
.cpn-bubbleLink{color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 80%,black)}
.cpn-bubbleTextCopy{animation:cpnTextSelect 5s ease-in-out infinite;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.cpn-selHandle{position:absolute;width:2px;height:18px;background:var(--cpn-green);border-radius:2px;opacity:0;animation:cpnSelHandle 5s ease-in-out infinite;z-index:4}
.cpn-selHandle::before{content:"";position:absolute;left:-4px;width:10px;height:10px;border-radius:50%;background:var(--cpn-green)}
.cpn-selStart{left:-5px;top:-4px}
.cpn-selStart::before{top:-4px}
.cpn-selEnd{right:-5px;bottom:-4px}
.cpn-selEnd::before{bottom:-4px}
.cpn-bubbleLinkGuide .cpn-bubbleLink{padding:1px 2px;margin:0 -2px;border-radius:3px;animation:cpnLinkHighlight 5s ease-in-out infinite}
.cpn-copyGuide{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:3}
.cpn-linkFinger{position:absolute;left:82%;top:96%;font-size:24px;line-height:1;opacity:0;animation:cpnLinkFinger 5s ease-in-out infinite}
.cpn-linkRipple{position:absolute;left:56%;top:84%;width:30px;height:30px;margin:-15px;border-radius:50%;border:2px solid var(--cpn-green);opacity:0;animation:cpnLinkRipple 5s ease-out infinite}
.cpn-guideFinger{position:absolute;left:82%;top:96%;font-size:24px;line-height:1;opacity:0;animation:cpnGuideFinger 5s ease-in-out infinite}
.cpn-guideRipple{position:absolute;left:44%;top:75%;width:26px;height:26px;margin:-13px;border-radius:50%;border:2px solid var(--cpn-green);opacity:0;animation:cpnGuideRipple 5s ease-out infinite}
.cpn-guidePopup{position:absolute;left:46%;top:57%;padding:4px 12px;border-radius:7px;background:#1f2937;color:#fff;font-size:11px;font-weight:500;opacity:0;transform:translateY(4px);animation:cpnGuidePopup 5s ease-in-out infinite;box-shadow:0 2px 6px rgba(0,0,0,.2)}
.cpn-guideHint{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);padding:4px 12px;border-radius:999px;background:var(--cpn-green);color:#fff;font-size:11px;font-weight:600;white-space:nowrap;opacity:0;animation:cpnGuideHint 5s ease-in-out infinite}
@keyframes cpnGuideFinger{0%,6%{left:82%;top:96%;opacity:0;transform:scale(1)}12%{opacity:1;left:76%;top:90%}30%{left:44%;top:75%;transform:scale(1)}40%{left:42%;top:74%;transform:scale(.88)}52%{left:42%;top:74%;transform:scale(.88)}64%{left:44%;top:76%;transform:scale(1)}78%{left:62%;top:88%;opacity:1}88%,100%{left:76%;top:96%;opacity:0}}
@keyframes cpnTextSelect{0%,40%{background-color:transparent;color:inherit}44%,70%{background-color:color-mix(in srgb,var(--cpn-green) 28%,white);color:color-mix(in srgb,var(--cpn-green) 52%,#1f2937)}76%,100%{background-color:transparent;color:inherit}}
@keyframes cpnSelHandle{0%,40%{opacity:0}44%,70%{opacity:1}76%,100%{opacity:0}}
@keyframes cpnLinkFinger{0%,6%{left:82%;top:96%;opacity:0;transform:scale(1)}12%{opacity:1;left:76%;top:90%}35%{left:56%;top:84%;transform:scale(1)}44%,52%{left:55%;top:83%;transform:scale(.84)}62%{left:56%;top:84%;transform:scale(1)}76%{left:70%;top:92%;opacity:1}88%,100%{left:82%;top:96%;opacity:0}}
@keyframes cpnLinkRipple{0%,42%{opacity:0;transform:scale(.4)}48%{opacity:.8;transform:scale(.8)}64%{opacity:0;transform:scale(1.8)}100%{opacity:0}}
@keyframes cpnLinkHighlight{0%,42%{background-color:transparent}48%,66%{background-color:color-mix(in srgb,var(--cpn-green) 32%,white)}72%,100%{background-color:transparent}}
@keyframes cpnOrderFinger{0%,8%{left:76%;bottom:2%;opacity:0;transform:scale(1)}16%{left:70%;bottom:8%;opacity:1}34%{left:51%;bottom:6px;transform:scale(1)}42%,50%{left:50%;bottom:2px;transform:scale(.84)}60%{left:51%;bottom:6px;transform:scale(1)}74%{left:68%;bottom:8%;opacity:1}86%,100%{left:76%;bottom:2%;opacity:0}}
@keyframes cpnOrderRipple{0%,40%{opacity:0;transform:scale(.4)}46%{opacity:.8;transform:scale(.9)}62%{opacity:0;transform:scale(1.9)}100%{opacity:0}}
@keyframes cpnBtnPress{0%,40%{transform:scale(1)}48%{transform:scale(.95)}60%,100%{transform:scale(1)}}
@keyframes cpnOrderToast{0%,44%{opacity:0;transform:translateY(-40%) scale(.92)}52%{opacity:1;transform:translateY(-50%) scale(1)}100%{opacity:1;transform:translateY(-50%) scale(1)}}
@keyframes cpnGuideRipple{0%,30%{opacity:0;transform:scale(.4)}40%{opacity:.7;transform:scale(.8)}55%{opacity:0;transform:scale(1.6)}100%{opacity:0}}
@keyframes cpnGuidePopup{0%,38%{opacity:0;transform:translateY(4px)}44%,68%{opacity:1;transform:translateY(0)}76%,100%{opacity:0}}
@keyframes cpnGuideHint{0%,48%{opacity:0;transform:translateX(-50%) translateY(6px)}56%,86%{opacity:1;transform:translateX(-50%) translateY(0)}94%,100%{opacity:0;transform:translateX(-50%) translateY(0)}}
/* 第一个案例：查券回复后，先出现「正在输入」，再弹出新订单提醒 */
.cpn-firstSlide .cpn-bubbleTextCopy,.cpn-firstSlide .cpn-selHandle,.cpn-firstSlide .cpn-guideFinger,.cpn-firstSlide .cpn-guideRipple,.cpn-firstSlide .cpn-guidePopup,.cpn-firstSlide .cpn-guideHint{animation-iteration-count:1}
.cpn-orderTyping{justify-self:start;display:flex;align-items:center;gap:4px;padding:10px 12px;border-radius:10px;border-bottom-left-radius:3px;background:white;box-shadow:0 1px 2px color-mix(in srgb,black 8%,transparent);opacity:0;animation:cpnOrderTypingShow 10s ease both}
.cpn-orderTyping i{display:block;width:5px;height:5px;border-radius:50%;background:color-mix(in srgb,black 42%,white);animation:cpnOrderTypingDot 1.2s ease-in-out infinite}
.cpn-orderTyping i:nth-child(2){animation-delay:.16s}
.cpn-orderTyping i:nth-child(3){animation-delay:.32s}
.cpn-orderNotice{opacity:0;animation:cpnOrderNoticeIn 10s cubic-bezier(.22,.9,.32,1.08) both}
@keyframes cpnOrderTypingShow{0%,50%{opacity:0}52%,66%{opacity:1}70%,100%{opacity:0}}
@keyframes cpnOrderTypingDot{0%,60%,100%{opacity:.35;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}
@keyframes cpnOrderNoticeIn{0%,68%{opacity:0;transform:translateY(10px) scale(.97)}73%{opacity:1;transform:translateY(-2px) scale(1.01)}77%,100%{opacity:1;transform:translateY(0) scale(1)}}
.cpn-demoPage{align-content:stretch;align-items:stretch;gap:0;padding:0}
.cpn-miniPage{display:flex;flex-direction:column;height:100%;box-sizing:border-box;padding:10px 9px;gap:7px;position:relative;color:color-mix(in srgb,black 82%,white)}
.cpn-miniHead{display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:700}
.cpn-miniHead span:last-child{font-size:10px;font-weight:400;color:color-mix(in srgb,black 45%,white)}
.cpn-miniStats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.cpn-miniStat{background:white;border-radius:8px;padding:6px 1px;text-align:center;font-size:9px;line-height:1.3;color:color-mix(in srgb,black 45%,white)}
.cpn-miniStat b{display:block;font-size:12px;color:color-mix(in srgb,black 82%,white)}
.cpn-miniList{background:white;border-radius:9px;padding:2px 8px;display:grid}
.cpn-miniRow{display:flex;align-items:center;gap:5px;min-width:0;padding:5px 0;border-top:1px solid color-mix(in srgb,black 6%,white);font-size:9px}
.cpn-miniRow:first-child{border-top:0}
.cpn-miniTag{flex:none;padding:1px 4px;border-radius:4px;background:var(--cpn-green-soft);color:var(--cpn-green-deep);font-size:8px;white-space:nowrap}
.cpn-miniTitle{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
.cpn-miniPts{flex:none;font-weight:700;color:color-mix(in srgb,var(--cpn-green) 75%,black)}
.cpn-miniHint{margin-top:auto;font-size:9px;color:color-mix(in srgb,black 45%,white);text-align:center}
.cpn-miniRedeem{display:flex;align-items:center}
.cpn-miniBtn{flex:1;text-align:center;background:var(--cpn-green);color:white;border-radius:7px;padding:8px 8px;font-size:10px;font-weight:600;white-space:nowrap;position:relative;z-index:1}
.cpn-miniBtnPress{animation:cpnBtnPress 5s ease-in-out infinite}
.cpn-miniRipple{position:absolute;left:50%;bottom:25px;width:30px;height:30px;margin:0 0 -15px -15px;border-radius:50%;border:2px solid var(--cpn-green);opacity:0;animation:cpnOrderRipple 5s ease-out infinite;z-index:2}
.cpn-miniFinger{position:absolute;left:76%;bottom:2%;font-size:24px;line-height:1;opacity:0;animation:cpnOrderFinger 5s ease-in-out infinite;z-index:3}
.cpn-miniToastShow{animation:cpnOrderToast 5s ease infinite;z-index:4}
.cpn-miniToast{position:absolute;left:14px;right:14px;top:48%;transform:translateY(-50%);background:color-mix(in srgb,black 78%,transparent);color:white;border-radius:10px;padding:10px 12px;font-size:11px;line-height:1.55;text-align:center;white-space:pre-line;box-shadow:0 10px 24px color-mix(in srgb,black 25%,transparent)}
.cpn-wxPay{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;box-sizing:border-box;padding:16px 14px;text-align:center}
.cpn-wxPayBadge{width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--cpn-green);color:white;font-size:22px;font-weight:700}
.cpn-wxPayTitle{margin-top:10px;font-size:13px;font-weight:600}
.cpn-wxPayAmount{margin-top:6px;font-size:28px;font-weight:700;letter-spacing:-.02em;color:color-mix(in srgb,black 82%,white)}
.cpn-wxPaySub{margin-top:2px;font-size:11px;color:color-mix(in srgb,black 50%,white)}
.cpn-wxPayCard{width:100%;margin-top:14px;background:white;border-radius:10px;padding:8px 10px;box-sizing:border-box;display:grid;gap:6px}
.cpn-wxPayRow{display:flex;align-items:center;justify-content:space-between;font-size:10px;color:color-mix(in srgb,black 45%,white)}
.cpn-wxPayRow strong{font-weight:600;color:color-mix(in srgb,black 78%,white)}
.cpn-demoSearch{display:flex;flex-direction:column;height:100%;box-sizing:border-box;padding:9px 9px 11px;gap:6px;color:color-mix(in srgb,black 82%,white);background:linear-gradient(165deg,color-mix(in srgb,var(--cpn-green) 10%,white),white 52%)}
.cpn-demoSearchBack{align-self:flex-start;font-size:8px;line-height:1.2;color:color-mix(in srgb,black 45%,white)}
.cpn-demoSearchHero{display:flex;flex-direction:column;gap:3px;padding:8px 9px 9px;border:1px solid color-mix(in srgb,var(--cpn-green) 18%,white);border-radius:11px;background:linear-gradient(135deg,color-mix(in srgb,var(--cpn-green) 18%,white),white 72%);box-shadow:0 3px 10px color-mix(in srgb,var(--cpn-green) 10%,transparent)}
.cpn-demoSearchKicker{display:flex;align-items:center;gap:4px;font-size:7px;font-weight:700;letter-spacing:.02em;color:var(--cpn-green-deep)}
.cpn-demoSearchKicker::before{content:"";width:5px;height:5px;border-radius:50%;background:var(--cpn-green);flex:none}
.cpn-demoSearchTitle{font-size:15px;line-height:1.3;font-weight:800;letter-spacing:-.02em;color:color-mix(in srgb,black 92%,white);overflow-wrap:anywhere}
.cpn-demoSearchSub{font-size:7.5px;line-height:1.5;color:color-mix(in srgb,black 55%,white)}
.cpn-demoSearchChips{display:flex;flex-wrap:wrap;gap:3px}
.cpn-demoSearchChips span{padding:1.5px 5px;border-radius:999px;background:color-mix(in srgb,var(--cpn-green) 12%,white);color:var(--cpn-green-deep);font-size:7px;font-weight:600}
.cpn-demoSearchCount{font-size:8px;line-height:1.3;color:color-mix(in srgb,black 55%,white);margin:1px 1px 0}
.cpn-demoSearchList{display:grid;gap:5px;min-height:0;overflow:hidden}
.cpn-demoSearchItem{display:grid;grid-template-columns:41px minmax(0,1fr);gap:6px;align-items:start;padding:6px;border:1px solid color-mix(in srgb,var(--cpn-green) 10%,white);border-radius:9px;background:white;box-shadow:0 2px 7px rgba(10,40,20,.05)}
.cpn-demoSearchThumb{width:41px;height:41px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:20px;background:linear-gradient(135deg,#e8f8ee,#f9fdf9)}
.cpn-demoSearchInfo{min-width:0;display:grid;gap:2px}
.cpn-demoSearchName{font-size:8.5px;line-height:1.35;font-weight:600;color:color-mix(in srgb,black 82%,white);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cpn-demoSearchBase{display:flex;align-items:center;gap:3px;font-size:7px}
.cpn-demoSearchTag{flex:none;padding:1px 4px;border-radius:4px;font-size:6.5px;font-weight:600;background:#fff2e6;color:#bf6418}
.cpn-demoSearchTag.jd{background:#ffebeb;color:#c2403d}
.cpn-demoSearchDeal{color:#b45309;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cpn-demoSearchRow{display:flex;align-items:baseline;gap:3px;font-size:12px;line-height:1.2;font-weight:800;color:var(--cpn-green-deep)}
.cpn-demoSearchRow s{font-size:7px;font-weight:400;color:color-mix(in srgb,black 42%,white)}
.cpn-demoSearchPts{margin-left:auto;font-size:7.5px;font-weight:600;color:#07864c;white-space:nowrap}
.cpn-loginOverlay{position:fixed;inset:0;z-index:1100;padding:24px;background:color-mix(in srgb,black 45%,transparent);display:flex;align-items:center;justify-content:center}
.cpn-loginModal{position:relative;width:min(100%,460px);box-sizing:border-box;padding:24px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:20px;box-shadow:0 20px 60px color-mix(in srgb,black 30%,transparent);color:var(--dsw-alias-label-primary)}
.cpn-loginModalClose{position:absolute;top:12px;right:14px;width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:22px;line-height:1;cursor:pointer}
.cpn-loginModalClose:hover{background:var(--dsw-alias-interactive-bg-hover)}
.cpn-loginModalTitle{margin:0 0 8px;font-size:17px;font-weight:600}
.cpn-loginModalText{margin:0 0 14px;font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.cpn-loginUrl{box-sizing:border-box;width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.5;word-break:break-all;user-select:all;color:var(--dsw-alias-label-primary);margin-bottom:14px}
.cpn-loginModalActions{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}
.cpn-loginModalNote{margin:12px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.cpn-homeGrid{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:18px;align-items:stretch}
.cpn-homeRight{display:flex;flex-direction:column;gap:18px;min-width:0}
.cpn-homeRight>.cpn-card:last-child{flex:1 1 auto}
.cpn-pointsGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:10px}
.cpn-point{border:0;background:var(--cpn-green-soft);border-radius:12px;padding:10px 4px;text-align:center;display:flex;flex-direction:column;gap:2px}
.cpnPointValue{font-size:18px;font-weight:700;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;line-height:1.35}
.cpnPointLabel{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.4;white-space:nowrap}
.cpn-redeemRow{display:flex;gap:10px;align-items:center;margin-top:14px}
.cpn-redeemInput{flex:1;min-width:0;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border-radius:10px;padding:10px 12px;font-size:14px;font-family:inherit;outline:none}
.cpn-redeemInput:focus{border-color:var(--dsw-alias-state-success-primary)}
.cpn-redeemInput:disabled{opacity:.6}
.cpn-btn{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);border-radius:12px;padding:10px 14px;font-size:14px;cursor:pointer;font-family:inherit;white-space:nowrap}
.cpn-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.cpn-btn[disabled]{opacity:.5;cursor:default}
.cpnBtnPrimary{background:var(--cpn-green);border-color:transparent;color:var(--dsw-alias-label-primary-foreground);font-weight:600;box-shadow:0 6px 20px color-mix(in srgb,var(--cpn-green) 30%,transparent)}
.cpnBtnPrimary:hover{background:var(--cpn-green-deep)}
.cpnBtnPrimary[disabled]{background:var(--cpn-green-soft);color:var(--dsw-alias-label-secondary);box-shadow:none;opacity:1;cursor:not-allowed}
.cpn-cardNote{margin:8px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.cpn-guide{display:grid;grid-template-columns:1fr;gap:10px;margin-top:10px}
.cpn-guideItem{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.cpn-guideChip{flex:none;font-family:inherit;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);background:var(--cpn-green-soft);border-radius:8px;padding:4px 10px}
.cpn-orders{display:grid;align-content:start}
.cpn-order{display:flex;align-items:center;gap:8px;min-width:0;padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.cpn-order:first-child{border-top:0;padding-top:4px}
.cpn-orderTitle{flex:1;min-width:0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cpn-orderPoints{flex:none;font-size:13px;font-weight:700;color:var(--cpn-green-deep);white-space:nowrap;font-variant-numeric:tabular-nums}
.cpn-platform{flex:none;font-size:11px;padding:2px 6px;border-radius:6px;line-height:1.3;white-space:nowrap;font-weight:600;display:inline-block}
.cpnPlatform-taobao{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 82%,var(--dsw-alias-label-primary))}
.cpnPlatform-jd{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);color:var(--dsw-alias-state-error-primary)}
.cpn-stage{flex:none;font-size:11px;padding:2px 7px;border-radius:999px;display:inline-block;white-space:nowrap;line-height:1.4}
.cpnStage-ok{background:var(--cpn-green-soft);color:var(--cpn-green-deep)}
.cpnStage-wait{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent);color:var(--dsw-alias-state-warn-primary)}
.cpnStage-pending{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 12%,transparent);color:var(--dsw-alias-state-business-primary)}
.cpnStage-invalid{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary)}
.cpn-orderEmpty{padding:26px 0;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.7}
.cpn-sk{display:block;height:14px;border-radius:6px;background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2) 25%,color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,var(--dsw-alias-bg-layer-1)) 37%,var(--dsw-alias-bg-layer-2) 63%);background-size:400% 100%;animation:cpnSkShimmer 1.4s ease infinite}
@keyframes cpnSkShimmer{0%{background-position:100% 0}100%{background-position:0 0}}
.cpnSkNum{display:inline-block;width:34px;height:22px;vertical-align:middle}
.cpn-orderSk{display:flex;align-items:center;gap:8px;min-width:0;padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.cpn-orderSk:first-child{border-top:0;padding-top:4px}
.cpnSkBadge{width:36px;height:18px;flex:none}
.cpnSkStage{width:44px;height:18px;flex:none}
.cpnSkTitle{flex:1;min-width:0}
.cpnSkPoints{width:48px;flex:none}
.cpn-recommendCard{min-width:0;padding:22px 22px 18px;display:flex;flex-direction:column}
.cpn-recommendHead{align-items:center}
.cpn-recommendTitleBlock{display:flex;flex-direction:column;min-width:0}
.cpn-recommendTools{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;min-width:0}
.cpn-recommendSeg{display:inline-flex;align-items:center;gap:2px;padding:3px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-secondary);max-width:100%;overflow-x:auto;scrollbar-width:none}
.cpn-recommendSeg::-webkit-scrollbar{display:none}
.cpn-recommendSegBtn{flex:none;font:inherit;font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary);background:transparent;border:0;border-radius:999px;padding:5px 8px;cursor:pointer;white-space:nowrap}
.cpn-recommendSegBtn:hover{color:var(--dsw-alias-label-primary)}
.cpn-recommendSegBtnActive{color:#fff;background:var(--cpn-green);font-weight:600}
.cpn-recommendViewport{overflow:hidden}
.cpn-recommendTrack{display:flex;transition:transform .5s ease;will-change:transform}
.cpn-recommendSlide{flex:0 0 100%;min-width:0}
.cpn-recommendGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:stretch}
.cpn-searchCard{padding:22px}
.cpn-searchHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.cpn-searchTitleBlock{display:flex;flex-direction:column;gap:4px;min-width:0}
.cpn-searchBack{align-self:flex-start;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer;padding:0;font-family:inherit}
.cpn-searchBack:hover{color:var(--cpn-green-deep)}
.cpn-searchGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:stretch}
@container cpnMain (max-width:760px){.cpn-searchGrid{grid-template-columns:1fr}}
.cpn-recommendDots{display:flex;justify-content:center;align-items:center;gap:6px;height:18px;padding-top:8px;box-sizing:content-box}
.cpn-recommendDot{width:6px;height:6px;border:0;padding:0;border-radius:999px;background:var(--dsw-alias-border-l2);cursor:pointer;flex:none;transition:width .25s ease,background .25s ease}
.cpn-recommendDotActive{width:18px;background:var(--cpn-green)}
.cpn-promoItem{display:grid;grid-template-columns:68px minmax(0,1fr);gap:9px;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:color-mix(in srgb,var(--cpn-green) 4%,var(--dsw-alias-bg-layer-1));min-width:0}
.cpn-promoClickable{cursor:pointer}
.cpn-promoClickable:hover{border-color:color-mix(in srgb,var(--cpn-green) 40%,var(--dsw-alias-border-l1))}
.cpn-promoSide{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0}
.cpn-promoThumb{width:68px;height:68px;border-radius:10px;flex:none;object-fit:cover;background:var(--cpn-green-soft);display:flex;align-items:center;justify-content:center;font-size:22px;overflow:hidden}
img.cpn-promoThumb{cursor:zoom-in}
.cpn-promoPts{color:var(--dsw-alias-state-warn-primary);font-size:11px;text-align:center;line-height:1.2;white-space:nowrap}
.cpn-promoMain{min-width:0}
.cpn-promoTitle{font-size:13px;font-weight:600;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cpn-promoPlatform{display:inline-block;font-size:11px;font-weight:600;padding:0 4px;border-radius:4px;margin-right:4px;line-height:16px;vertical-align:1px}
.cpn-promoPrice{margin-top:5px;font-size:12px;color:var(--dsw-alias-label-secondary);display:flex;flex-wrap:wrap;gap:6px;align-items:baseline}
.cpn-promoAfter{color:var(--cpn-green-deep);font-weight:700;font-size:15px}
.cpn-promoOrig{text-decoration:line-through}
.cpn-promoTag{border-radius:6px;padding:1px 6px;background:var(--cpn-green-soft);color:var(--cpn-green-deep);font-size:11px}
.cpn-promptSales{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap}
.cpn-promoActions{display:flex;gap:6px;flex-wrap:nowrap;margin-top:7px}
.cpn-promoActions button,.cpn-promoActions a{flex:1 1 0;min-width:0;box-sizing:border-box;padding:5px 4px;border-radius:8px;font-size:12px;line-height:1.3;white-space:nowrap;text-align:center;cursor:pointer;font-family:inherit;text-decoration:none;overflow:hidden;text-overflow:ellipsis}
.cpn-promoCopy{background:var(--cpn-green);color:var(--dsw-alias-label-primary-foreground);border:0;font-weight:600}
.cpn-promoLink{border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);background:transparent;display:inline-flex;align-items:center;justify-content:center}
.cpn-promoLoading,.cpn-promoEmpty{padding:36px 0;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px}
.cpn-imgViewer{position:fixed;inset:0;z-index:1000;padding:24px;background:color-mix(in srgb,black 78%,transparent);display:flex;align-items:center;justify-content:center;cursor:zoom-out}
.cpn-imgViewerImg{max-width:min(92vw,760px);max-height:88vh;width:auto;height:auto;border-radius:12px;background:var(--dsw-alias-bg-layer-1);object-fit:contain;box-shadow:0 20px 60px color-mix(in srgb,black 35%,transparent);cursor:default}
.cpn-imgViewerClose{position:absolute;top:16px;right:20px;width:38px;height:38px;border:0;border-radius:50%;background:color-mix(in srgb,white 16%,transparent);color:white;font-size:26px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}
.cpn-empty{padding:12px;text-align:center;color:var(--dsw-alias-label-tertiary);font-size:12px;border:1px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm)}
.cpn-banner{padding:10px 12px;border-radius:var(--dsw-radius-sm);font-size:13px;line-height:1.5}
.cpn-bannerErr{background:var(--dsw-alias-state-error-tertiary);color:var(--dsw-alias-state-error-primary)}
.cpn-bannerWarn{background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-state-warn-primary)}
.cpn-bannerOk{background:var(--dsw-alias-state-success-tertiary);color:var(--dsw-alias-state-success-primary)}
.cpn-muted{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6;margin:0}
.cpn-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
@container cpnMain (max-width:1000px){.cpn-homeGrid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.cpn-recommendGrid{grid-template-columns:1fr}.cpn-landing{grid-template-columns:minmax(0,1fr) 260px;gap:20px;max-width:100%;min-height:calc(100vh - 142px);padding:8px 0 24px;align-items:center}.cpn-hero{gap:16px}.cpn-slogan{font-size:clamp(26px,3.4vw,36px)}.cpn-heroSubtitle{font-size:13px;line-height:1.75}.cpn-highlights{gap:14px}.cpn-hlIcon{width:34px;height:34px;border-radius:10px;font-size:14px}.cpn-hlTitle{font-size:14px}.cpn-hlDesc{font-size:12px;line-height:1.55}.cpn-phone{width:260px;height:500px;border-radius:40px;padding:8px}.cpn-phoneScreen{border-radius:32px}.cpn-phone::before{top:12px;width:78px;height:20px}.cpn-phoneStatus{height:34px;padding:10px 16px 0;font-size:10px}.cpn-phoneNav{padding:4px 8px 7px}.cpn-phoneNavTitle{font-size:12px}.cpn-phoneBack,.cpn-phoneGear{font-size:14px}.cpn-demoChat{padding:10px 9px 8px}.cpn-bubble{font-size:11px;line-height:1.5;padding:7px 9px}.cpn-phoneInput{padding:6px 9px 10px;gap:6px}.cpn-phonePlaceholder{height:26px;font-size:10px}.cpn-phoneVoice,.cpn-phoneFace,.cpn-phonePlus{width:22px;height:22px;font-size:12px}}
@container cpnMain (max-width:640px){.cpn-card{padding:22px 18px}.cpn-recommendCard{padding:18px 18px 16px}.cpn-homeGrid{grid-template-columns:minmax(0,1fr)}.cpn-recommendCard{order:1}.cpn-homeRight{order:2}}
`;

    let T = (key) => key;
    /** 取文案：宿主 locale 不可用时退回内置中文表。 */
    function t(key) {
      const text = T(key);
      return text === key ? zh[key] || key : text;
    }

    function installStyles(ctx) {
      ctx.effect(
        () => {
          const style = document.createElement("style");
          style.setAttribute("data-plugin-css", "dsh-coupons/client.css");
          style.textContent = css;
          document.head.appendChild(style);
          return () => style.remove();
        },
        "dsh-coupons: styles",
      );
    }

    function api(body) {
      return fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
        .then((response) => response.json())
        .then((payload) => {
          if (!payload || payload.ok !== true) {
            throw new Error((payload && payload.error) || `request failed: ${body.action}`);
          }
          return payload;
        });
    }

    // 面板切走后会卸载重挂：先用上次 /me 确认过的账号垫一个首页，数据回来再校准。
    const ACCOUNTS_HINT_KEY = "dsh-coupons.accounts";

    function readAccountsHint() {
      try {
        const parsed = JSON.parse(sessionStorage.getItem(ACCOUNTS_HINT_KEY) || "null");
        return Array.isArray(parsed) ? parsed.filter((account) => account && account.userId) : [];
      } catch {
        return [];
      }
    }

    function writeAccountsHint(accounts) {
      try {
        if (Array.isArray(accounts) && accounts.length) sessionStorage.setItem(ACCOUNTS_HINT_KEY, JSON.stringify(accounts));
        else sessionStorage.removeItem(ACCOUNTS_HINT_KEY);
      } catch {}
    }

    // 好物推荐按账号 + 榜单缓存；Tab 切走重挂时先用缓存，避免每次切回都重新 loading。
    // v2：插件 host 旧版曾把每个榜都按默认 shishi 返回并写进缓存，换前缀丢弃这批错榜数据。
    const RECOMMEND_HINT_PREFIX = "dsh-coupons.recommend.v2";
    const RECOMMEND_HINT_TTL_MS = 30 * 60 * 1000;
    const recommendHintMemory = new Map();

    function recommendHintKey(userId, board) {
      return `${RECOMMEND_HINT_PREFIX}:${userId || ""}:${board || ""}`;
    }

    function readRecommendHint(userId, board) {
      const key = recommendHintKey(userId, board);
      const memory = recommendHintMemory.get(key);
      if (memory && Array.isArray(memory.items) && memory.items.length) return memory;
      try {
        const parsed = JSON.parse(sessionStorage.getItem(key) || "null");
        if (parsed && Array.isArray(parsed.items) && parsed.items.length) {
          recommendHintMemory.set(key, parsed);
          return parsed;
        }
      } catch {}
      return null;
    }

    function writeRecommendHint(userId, board, items) {
      if (!Array.isArray(items) || !items.length) return;
      const value = { at: Date.now(), items: items.slice(0, 40) };
      const key = recommendHintKey(userId, board);
      recommendHintMemory.set(key, value);
      try { sessionStorage.setItem(key, JSON.stringify(value)); } catch {}
    }

    function fmtTime(ms) {
      if (!ms) return "—";
      try {
        return new Date(ms).toLocaleString();
      } catch {
        return String(ms);
      }
    }

    /* ── 侧栏图标（与 icon.svg 同款：票券 + ClawBot 双眼） ─────────── */

    const GLYPH_TICKET = "M8.5 5H27a5 5 0 0 1 5 5v4.2a3 3 0 0 0 0 6V23a5 5 0 0 1-5 5h-8.5C15.8 30.8 11 32.7 5 33.5c2.8-2 4.7-3.7 5.5-5.5H8.5a5 5 0 0 1-5-5v-2.8a3 3 0 0 0 0-6V10a5 5 0 0 1 5-5Z";

    function Glyph(props) {
      const size = (props && props.size) || 18;
      return h(
        "svg",
        { width: size, height: size, viewBox: "0 0 36 36", fill: "none", "aria-hidden": true },
        h("path", { d: GLYPH_TICKET, fill: "currentColor", opacity: ".12" }),
        h("path", { d: GLYPH_TICKET, stroke: "currentColor", strokeWidth: 2.2, strokeLinejoin: "round" }),
        h(
          "g",
          { fill: "currentColor", opacity: ".58" },
          ...[9.5, 12.6, 15.7, 18.8, 21.9, 25].map((cy) => h("circle", { cx: 23.1, cy, r: ".55", key: cy })),
        ),
        h("circle", { cx: 12.3, cy: 14.5, r: 1.45, fill: "currentColor" }),
        h("circle", { cx: 18.2, cy: 14.5, r: 1.45, fill: "currentColor" }),
        h(
          "g",
          { stroke: "currentColor", strokeWidth: 1.55, strokeLinecap: "round", strokeLinejoin: "round" },
          h("path", { d: "M25.3 11.4 27.2 14.8l1.8-3.4" }),
          h("path", { d: "M27.2 14.8V21" }),
          h("path", { d: "M25.5 16.6h3.4M25.5 18.9h3.4" }),
        ),
      );
    }

    /* ── 页头账户下拉（头像 + 昵称 → 进入官网；插件没有独立登录态，账号来自官网绑定） ── */

    function AccountMenu({ account }) {
      const [open, setOpen] = React.useState(false);
      const rootRef = React.useRef(null);
      const name = account.displayName || account.username || account.userId;
      React.useEffect(() => {
        if (!open) return;
        const onDown = (event) => {
          if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
        };
        const onKey = (event) => {
          if (event.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
          document.removeEventListener("pointerdown", onDown);
          document.removeEventListener("keydown", onKey);
        };
      }, [open]);
      const avatar = /^https?:\/\//i.test(account.avatarUrl || "")
        ? h("img", { className: "cpn-avatar", src: account.avatarUrl, alt: "", referrerPolicy: "no-referrer" })
        : h("span", { className: "cpn-avatar cpnAvatarFallback", "aria-hidden": true }, Array.from(name)[0] || "?");
      return h(
        "div",
        { className: "cpn-account", ref: rootRef },
        h(
          "button",
          { type: "button", className: "cpn-accountTrigger", title: name, "aria-haspopup": "menu", "aria-expanded": open, onClick: () => setOpen(!open) },
          avatar,
          h("span", { className: "cpn-accountName" }, name),
          h("svg", { className: "cpn-accountChevron", width: 12, height: 12, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "aria-hidden": true }, h("path", { d: "m4 6 4 4 4-4" })),
        ),
        open
          ? h(
              "div",
              { className: "cpn-menu", role: "menu" },
              h("button", { type: "button", className: "cpn-menuItem", role: "menuitem", onClick: () => { setOpen(false); window.open("https://wecoup.skillpie.cn/", "_blank", "noopener"); } }, t("enterSite")),
            )
          : null,
      );
    }

    /* 官网同款 Logo：ClawBot 红票券（红气泡、白眼、无嘴），仅用于页头。 */
    function BrandLogo({ size = 22 }) {
      const id = "dsh-coupons-logo";
      return h(
        "svg",
        { width: size, height: size, viewBox: "0 0 1024 1024", "aria-hidden": true, style: { display: "block", flex: "none" } },
        h(
          "defs",
          null,
          h(
            "linearGradient",
            { id: `${id}-bg`, x1: 120, y1: 60, x2: 930, y2: 980, gradientUnits: "userSpaceOnUse" },
            h("stop", { offset: 0, stopColor: "#5ADFA6" }),
            h("stop", { offset: 0.48, stopColor: "#20C787" }),
            h("stop", { offset: 1, stopColor: "#0EA56E" }),
          ),
          h(
            "radialGradient",
            { id: `${id}-glow`, cx: 0, cy: 0, r: 1, gradientUnits: "userSpaceOnUse", gradientTransform: "translate(200 130) rotate(38) scale(660 600)" },
            h("stop", { offset: 0, stopColor: "#C9FFE2", stopOpacity: 0.32 }),
            h("stop", { offset: 1, stopColor: "#C9FFE2", stopOpacity: 0 }),
          ),
          h(
            "filter",
            { id: `${id}-shadow`, x: "-15%", y: "-15%", width: "130%", height: "150%" },
            h("feDropShadow", { dx: 0, dy: 22, stdDeviation: 22, floodColor: "#0A5137", floodOpacity: 0.34 }),
          ),
          h(
            "mask",
            { id: `${id}-bubble`, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: 1024, height: 1024 },
            h("rect", { x: 186, y: 216, width: 652, height: 518, rx: 118, fill: "#fff" }),
            h("path", { d: "M300 700C286 760 250 808 184 846C300 844 392 812 468 734Z", fill: "#fff" }),
            h("circle", { cx: 186, cy: 438, r: 46, fill: "#000" }),
            h("circle", { cx: 838, cy: 438, r: 46, fill: "#000" }),
          ),
        ),
        h("rect", { width: 1024, height: 1024, rx: 232, fill: `url(#${id}-bg)` }),
        h("rect", { width: 1024, height: 1024, rx: 232, fill: `url(#${id}-glow)` }),
        h(
          "g",
          { transform: "rotate(-4 512 512)" },
          h(
            "g",
            { filter: `url(#${id}-shadow)` },
            h(
              "g",
              { mask: `url(#${id}-bubble)` },
              h("rect", { x: 186, y: 216, width: 652, height: 518, rx: 118, fill: "#E14948" }),
              h("path", { d: "M300 700C286 760 250 808 184 846C300 844 392 812 468 734Z", fill: "#E14948" }),
            ),
          ),
          h("circle", { cx: 366, cy: 404, r: 31, fill: "#FFFFFF" }),
          h("circle", { cx: 488, cy: 404, r: 31, fill: "#FFFFFF" }),
          h(
            "g",
            { fill: "#FFF8E9", opacity: 0.5 },
            [300, 344, 388, 432, 476, 520, 564, 608, 652].map((cy) => h("circle", { key: cy, cx: 653, cy, r: 8 })),
          ),
          h(
            "g",
            { fill: "none", stroke: "#FFF8E9", strokeWidth: 21, strokeLinecap: "round", strokeLinejoin: "round" },
            h("path", { d: "M707 380L746 446L785 380" }),
            h("path", { d: "M746 446V544" }),
            h("path", { d: "M712 474H780" }),
            h("path", { d: "M712 508H780" }),
          ),
        ),
      );
    }

    /* ── 小部件 ───────────────────────────────────────────────────── */

    function Pill({ kind, children }) {
      return h("span", { className: `cpn-pill${kind ? ` cpn-pill${kind}` : ""}` }, children);
    }

    function Banner({ kind, children }) {
      return h("div", { className: `cpn-banner cpn-banner${kind}`, role: kind === "Err" ? "alert" : undefined }, children);
    }

    function Btn(props) {
      const { variant, ...rest } = props;
      return h("button", { type: "button", ...rest, className: `cpn-btn${variant ? ` cpnBtn${variant}` : ""}` });
    }

    function Stat({ label, value }) {
      return h("div", { className: "cpn-stat" }, h("div", { className: "cpnStatValue" }, value), h("div", { className: "cpnStatLabel" }, label));
    }

    function useStatus() {
      const [data, setData] = React.useState(() => ({ status: null, logs: [], accounts: readAccountsHint(), bindUrl: "", error: "", loading: true }));
      const delayRef = React.useRef(POLL_MS);
      React.useEffect(() => {
        let cancelled = false;
        let timer = 0;
        async function run() {
          try {
            const [statusRes, logsRes, meRes] = await Promise.all([api({ action: "status" }), api({ action: "logs" }), api({ action: "me" }).catch(() => ({}))]);
            if (cancelled) return;
            const logins = (statusRes.status && statusRes.status.logins) || [];
            delayRef.current = logins.length ? POLL_LOGIN_MS : POLL_MS;
            if (Array.isArray(meRes.accounts)) writeAccountsHint(meRes.accounts);
            setData((prev) => ({
              ...prev,
              status: statusRes.status,
              logs: logsRes.logs || [],
              accounts: Array.isArray(meRes.accounts) ? meRes.accounts : prev.accounts,
              bindUrl: prev.bindUrl,
              error: "",
              loading: false,
            }));
          } catch (error) {
            if (cancelled) return;
            setData((prev) => ({ ...prev, error: String((error && error.message) || error), loading: false }));
          }
          timer = setTimeout(run, delayRef.current);
        }
        run();
        api({ action: "info" })
          .then((res) => setData((prev) => ({ ...prev, bindUrl: res.bindUrl || "" })))
          .catch(() => {});
        return () => {
          cancelled = true;
          clearTimeout(timer);
        };
      }, []);
      return {
        data,
        update(patch) {
          setData((prev) => ({ ...prev, ...patch }));
        },
      };
    }

    /* ── 单个已绑定 bot 卡片 ──────────────────────────────────────── */

    function accountText(account) {
      if (!account) return t("accountNone");
      return account.displayName || account.username || account.userId || t("accountNone");
    }

    function BotCard({ bot, busy, draft, onDraft, onResend, onUnbind, onSave }) {
      const monitor = bot.monitor || {};
      const runtime = bot.runtime || {};
      const now = Date.now();
      const monitorKind = !monitor.running ? "Err" : monitor.pausedUntil > now ? "Warn" : "Ok";
      const monitorText = !monitor.running ? t("monitorOff") : monitor.pausedUntil > now ? t("monitorPaused") : t("monitorOn");
      return h(
        "section",
        { className: "cpn-card", "aria-labelledby": `cpn-bot-${bot.botId}` },
        h(
          "div",
          { className: "cpn-row cpn-between" },
          h("h3", { id: `cpn-bot-${bot.botId}`, className: "cpn-cardTitle" }, accountText(bot.account)),
          h(Pill, { kind: monitorKind }, monitorText),
        ),
        h(
          "dl",
          { className: "cpn-kv" },
          h("dt", null, t("accountLabel")),
          h("dd", { className: "cpn-mono" }, bot.account ? `${bot.account.username || ""} (${bot.account.userId || ""})` : t("accountNone")),
          h("dt", null, t("botId")),
          h("dd", { className: "cpn-mono" }, bot.botId),
          h("dt", null, t("endpoint")),
          h("dd", { className: "cpn-mono" }, (bot.identity && bot.identity.baseUrl) || "—"),
          h("dt", null, t("boundAt")),
          h("dd", null, fmtTime(bot.identity && bot.identity.boundAt)),
        ),
        h(
          "div",
          { className: "cpn-stats" },
          h(Stat, { label: t("statInbound"), value: runtime.inbound ?? 0 }),
          h(Stat, { label: t("statOutbound"), value: runtime.outbound ?? 0 }),
          h(Stat, { label: t("statPolls"), value: monitor.polls ?? 0 }),
          h(Stat, { label: t("statUsers"), value: runtime.knownUsers ?? 0 }),
        ),
        monitor.lastError && h(Banner, { kind: "Warn" }, t("lastError") + monitor.lastError),
        h("p", { className: "cpn-muted" }, t("proactiveNote")),

      );
    }

    /* ── 官网首页同款卡片：好物推荐 / 我的积分 / 快捷指令 / 我的订单 ────── */

    async function copyToClipboard(text) {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch {}
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;opacity:0;left:-9999px";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }

    function promoImageUrl(item) {
      const raw = String((item && item.image) || "");
      return /^\/\//.test(raw) ? "https:" + raw : raw;
    }

    function PromoItem({ item, onToast, onZoom }) {
      const platform = item.platform === "jd" ? "jd" : "taobao";
      const platformName = platform === "jd" ? t("platformJd") : t("platformTaobao");
      const rawImg = promoImageUrl(item);
      const hasImg = /^https?:\/\//i.test(rawImg);
      const img = hasImg
        ? h("img", { className: "cpn-promoThumb", src: rawImg, alt: "", loading: "lazy", referrerPolicy: "no-referrer" })
        : h("div", { className: "cpn-promoThumb", "aria-hidden": true }, "🛍️");
      const after = item.afterPrice != null ? Number(item.afterPrice) : null;
      const orig = item.price != null ? Number(item.price) : null;
      const price = after != null ? after : orig;
      const priceNode = price != null ? h("span", { className: "cpn-promoAfter" }, `¥${price.toFixed(2)}`) : null;
      const origNode = orig != null && after != null && orig > after ? h("span", { className: "cpn-promoOrig" }, `¥${orig.toFixed(2)}`) : null;
      const coupon = Number(item.couponDenom) > 0
        ? h("span", { className: "cpn-promoTag" }, item.couponThreshold ? `满${Number(item.couponThreshold)}减${Number(item.couponDenom)}` : `${Number(item.couponDenom)}元券`)
        : null;
      const sales = Number(item.volume) > 0
        ? t("monthlySales").replace("{n}", String(Number(item.volume)))
        : item.annualVol ? t("monthlySales").replace("{n}", String(item.annualVol)) : "";
      const pts = Number(item.rebatePoints) > 0
        ? h("span", { className: "cpn-promoPts" }, t("rebateEstimate").replace("{n}", String(Number(item.rebatePoints))))
        : null;
      const doCopy = (text) =>
        copyToClipboard(text).then((ok) => {
          if (onToast) onToast({ kind: ok ? "Ok" : "Err", text: ok ? t("copied") : t("copyFailed") });
        });
      const actions = [];
      if (item.tpwd) actions.push(h("button", { type: "button", key: "tpwd", className: "cpn-promoCopy", onClick: () => doCopy(item.tpwd) }, t("copyTpwd")));
      if (item.couponUrl) actions.push(h("a", { key: "coupon", className: "cpn-promoLink", href: item.couponUrl, target: "_blank", rel: "noopener noreferrer" }, t("getCoupon")));
      if (item.linkUrl) actions.push(h("button", { type: "button", key: "link", className: "cpn-promoCopy", onClick: () => doCopy(item.linkUrl) }, t("copyLink")));
      const href = item.couponUrl || item.linkUrl || "";
      const linkable = /^https?:\/\//i.test(href);
      return h(
        "div",
        {
          className: `cpn-promoItem${linkable ? " cpn-promoClickable" : ""}`,
          onClick: (event) => {
            const target = event.target;
            if (!target || !target.closest) return;
            if (target.closest("button,a")) return;
            if (target.closest("img.cpn-promoThumb")) {
              if (hasImg && onZoom) onZoom(rawImg);
              return;
            }
            if (linkable) window.open(href, "_blank", "noopener,noreferrer");
          },
        },
        h("div", { className: "cpn-promoSide" }, img, pts),
        h(
          "div",
          { className: "cpn-promoMain" },
          h("div", { className: "cpn-promoTitle" }, h("span", { className: `cpn-promoPlatform cpnPlatform-${platform}` }, platformName), item.title || "商品"),
          h("div", { className: "cpn-promoPrice" }, priceNode, origNode, coupon, sales ? h("span", { className: "cpn-promptSales" }, sales) : null),
          actions.length ? h("div", { className: "cpn-promoActions" }, ...actions) : null,
        ),
      );
    }

    function RecommendCard({ items, loading, onToast, board = "shishi", onBoardChange }) {
      const list = Array.isArray(items) ? items.filter(Boolean).slice(0, 40) : [];
      const cardRef = React.useRef(null);
      const [perPage, setPerPage] = React.useState(10);
      const boardOptions = [
        ["shishi", "recommendBoardShishi"],
        ["quantian", "recommendBoardQuantian"],
        ["xiaoshi", "recommendBoardXiaoshi"],
        ["gaoyongjin", "recommendBoardGaoyongjin"],
        ["jd_hot", "recommendBoardJdHot"],
        ["jd_jingfen", "recommendBoardJdJingfen"],
      ];
      React.useEffect(() => {
        const el = cardRef.current;
        if (!el || typeof ResizeObserver === "undefined") return undefined;
        const update = () => {
          const next = el.clientWidth > 0 && el.clientWidth < 560 ? 5 : 10;
          setPerPage((prev) => (prev === next ? prev : next));
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
      }, []);
      const pages = [];
      for (let i = 0; i < list.length; i += perPage) pages.push(list.slice(i, i + perPage));
      const pageCount = pages.length;
      const [page, setPage] = React.useState(0);
      const [paused, setPaused] = React.useState(false);
      const [zoom, setZoom] = React.useState(null);
      React.useEffect(() => {
        if (paused || pageCount < 2) return undefined;
        const timer = setInterval(() => setPage((p) => (p + 1) % pageCount), 5000);
        return () => clearInterval(timer);
      }, [paused, pageCount]);
      React.useEffect(() => {
        if (page >= pageCount) setPage(0);
      }, [page, pageCount]);
      React.useEffect(() => {
        if (!zoom) return undefined;
        const onKey = (event) => {
          if (event.key === "Escape") setZoom(null);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
      }, [zoom]);
      const card = h(
        "section",
        {
          ref: cardRef,
          className: "cpn-card cpn-recommendCard",
          onMouseEnter: () => setPaused(true),
          onMouseLeave: () => setPaused(false),
        },
        h(
          "div",
          { className: "cpn-cardHead cpn-recommendHead" },
          h(
            "div",
            { className: "cpn-recommendTitleBlock" },
            h("h2", { className: "cpn-cardTitle" }, t("recommendTitle")),
            h("span", { className: "cpn-cardSub" }, t("recommendSub")),
          ),
          h(
            "div",
            { className: "cpn-recommendTools" },
            h(
              "div",
              {
                className: "cpn-recommendSeg",
                role: "tablist",
                "aria-label": t("recommendBoardLabel"),
              },
              ...boardOptions.map(([value, key]) =>
                h(
                  "button",
                  {
                    key: value,
                    type: "button",
                    role: "tab",
                    "aria-selected": board === value,
                    className: "cpn-recommendSegBtn" + (board === value ? " cpn-recommendSegBtnActive" : ""),
                    onClick: () => onBoardChange && onBoardChange(value),
                  },
                  t(key),
                ),
              ),
            ),
          ),
        ),
        pageCount === 0
          ? h("div", { className: loading ? "cpn-promoLoading" : "cpn-promoEmpty" }, loading ? t("recommendLoading") : t("recommendEmpty"))
          : h(
              React.Fragment,
              null,
              h(
                "div",
                { className: "cpn-recommendViewport" },
                h(
                  "div",
                  { className: "cpn-recommendTrack", style: { transform: `translateX(-${page * 100}%)` } },
                  ...pages.map((group, gi) =>
                    h(
                      "div",
                      { className: "cpn-recommendSlide", key: `slide-${gi}` },
                      h(
                        "div",
                        { className: "cpn-recommendGrid" },
                        ...group.map((it, ii) => h(PromoItem, { key: `${it.id || it.title || "item"}-${ii}`, item: it, onToast, onZoom: setZoom })),
                      ),
                    ),
                  ),
                ),
              ),
              pageCount > 1
                ? h(
                    "div",
                    { className: "cpn-recommendDots" },
                    ...pages.map((_, i) =>
                      h("button", {
                        type: "button",
                        key: `dot-${i}`,
                        className: `cpn-recommendDot${i === page ? " cpn-recommendDotActive" : ""}`,
                        "aria-label": `第 ${i + 1} 页`,
                        onClick: () => setPage(i),
                      }),
                    ),
                  )
                : null,
            ),
      );
      if (!zoom) return card;
      return h(
        React.Fragment,
        null,
        card,
        h(
          "div",
          { className: "cpn-imgViewer", onClick: (event) => { if (event.target === event.currentTarget) setZoom(null); } },
          h("img", { className: "cpn-imgViewerImg", src: zoom, alt: "" }),
          h("button", { type: "button", className: "cpn-imgViewerClose", "aria-label": "关闭", onClick: () => setZoom(null) }, "×"),
        ),
      );
    }

    function SearchResults({ query, loading, items, error, onBack, onToast }) {
      const list = Array.isArray(items) ? items.filter(Boolean) : [];
      const [zoom, setZoom] = React.useState(null);
      React.useEffect(() => {
        if (!zoom) return undefined;
        const onKey = (event) => { if (event.key === "Escape") setZoom(null); };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
      }, [zoom]);
      const card = h(
        "section",
        { className: "cpn-card cpn-searchCard" },
        h(
          "div",
          { className: "cpn-searchHead" },
          h(
            "div",
            { className: "cpn-searchTitleBlock" },
            h("button", { type: "button", className: "cpn-searchBack", onClick: onBack }, t("searchBack")),
            h("h2", { className: "cpn-cardTitle" }, t("searchTitle")),
            h("p", { className: "cpn-cardSub" }, t("searchFor").replace("{q}", query)),
          ),
        ),
        loading
          ? h("div", { className: "cpn-promoLoading" }, t("searchLoading"))
          : error
            ? h("div", { className: "cpn-promoEmpty" }, t("searchFailed") + error)
            : list.length === 0
              ? h("div", { className: "cpn-promoEmpty" }, t("searchEmpty"))
              : h(
                  "div",
                  { className: "cpn-searchGrid" },
                  ...list.map((it, i) => h(PromoItem, { key: `${it.id || it.title || "item"}-${i}`, item: it, onToast, onZoom: setZoom })),
                ),
      );
      if (!zoom) return card;
      return h(
        React.Fragment,
        null,
        card,
        h(
          "div",
          { className: "cpn-imgViewer", onClick: (event) => { if (event.target === event.currentTarget) setZoom(null); } },
          h("img", { className: "cpn-imgViewerImg", src: zoom, alt: "" }),
          h("button", { type: "button", className: "cpn-imgViewerClose", "aria-label": "关闭", onClick: () => setZoom(null) }, "×"),
        ),
      );
    }

    function PointsCard({ summary, account, onRedeemed, loading }) {
      const s = summary || {};
      const redeemable = Number(s.redeemable ?? 0);
      const [auth, setAuth] = React.useState(null);
      const [amount, setAmount] = React.useState("");
      const [busy, setBusy] = React.useState(false);
      const [note, setNote] = React.useState(null);
      const userId = account && account.userId ? account.userId : "";
      React.useEffect(() => {
        if (!userId) return;
        let alive = true;
        api({ action: "redeem/info", userId })
          .then((res) => { if (alive) setAuth(res.wxAuth || null); })
          .catch(() => {});
        return () => { alive = false; };
      }, [userId]);
      const cells = [
        [t("ptPaid"), s.paid],
        [t("ptPending"), s.pending],
        [t("ptRedeemable"), s.redeemable],
        [t("ptRedeemed"), s.redeemed],
      ];
      const active = Boolean(auth && auth.state === "active");
      const maxAll = Math.floor(redeemable / 100) * 100;
      const disabled = busy || !active || maxAll < 100;
      function submit(points) {
        const n = Number(points);
        if (!Number.isFinite(n) || n < 100 || n % 100 !== 0) { setNote({ kind: "Err", text: t("redeemInvalid") }); return; }
        if (n > redeemable) { setNote({ kind: "Err", text: t("redeemTooMuch") }); return; }
        setBusy(true);
        setNote(null);
        api({ action: "redeem", userId, points: n, displayName: (account && account.displayName) || "", username: (account && account.username) || "" })
          .then((res) => {
            setNote({ kind: "Ok", text: res.message || t("redeemBtn") });
            setAmount("");
            if (onRedeemed) onRedeemed();
          })
          .catch((error) => setNote({ kind: "Err", text: t("redeemFailed") + String((error && error.message) || error) }))
          .finally(() => setBusy(false));
      }
      return h(
        "section",
        { className: "cpn-card" },
        h(
          "div",
          { className: "cpn-cardHead" },
          h("h2", { className: "cpn-cardTitle" }, t("pointsTitle")),
          h("span", { className: "cpn-cardSub" }, t("pointsHintShort")),
        ),
        h(
          "div",
          { className: "cpn-pointsGrid" },
          ...cells.map(([label, value], index) =>
            h(
              "div",
              { className: "cpn-point", key: `${label}-${index}` },
              h("div", { className: "cpnPointValue" }, loading ? h("span", { className: "cpn-sk cpnSkNum" }) : (value ?? 0)),
              h("div", { className: "cpnPointLabel" }, label),
            ),
          ),
        ),
        h(
          "div",
          { className: "cpn-redeemRow" },
          h("input", {
            className: "cpn-redeemInput",
            inputMode: "numeric",
            pattern: "[0-9]*",
            autoComplete: "off",
            disabled: !active || busy,
            placeholder: active ? `兑换积分数（可兑 ${redeemable}）` : t("redeemPlaceholder"),
            value: amount,
            onChange: (event) => setAmount(String(event.target.value || "").replace(/\D/g, "")),
          }),
          h("button", { type: "button", className: "cpn-btn cpnBtnPrimary", disabled: disabled || !amount, onClick: () => submit(amount) }, busy ? t("submitting") : t("redeemBtn")),
        ),
        auth && !active ? h("p", { className: "cpn-cardNote" }, auth.hasOpenid === false ? t("redeemNeedOpenid") : t("redeemNeedAuth")) : null,
        note && h(Banner, { kind: note.kind }, note.text),
      );
    }

    function GuideCard() {
      const rows = [
        [t("guidePoints"), t("guidePointsDesc")],
        [t("guideWithdraw"), t("guideWithdrawDesc")],
        [t("guideLink"), t("guideLinkDesc")],
        [t("guideSearch"), t("guideSearchDesc")],
      ];
      return h(
        "section",
        { className: "cpn-card" },
        h(
          "div",
          { className: "cpn-cardHead" },
          h("h2", { className: "cpn-cardTitle" }, t("guidesTitle")),
          h("span", { className: "cpn-cardSub" }, t("guidesIntroPrefix"), h("strong", null, t("guidesBotName")), t("guidesIntroSuffix")),
        ),
        h(
          "div",
          { className: "cpn-guide" },
          ...rows.map(([chip, desc], index) =>
            h("div", { className: "cpn-guideItem", key: `guide-${index}` }, h("code", { className: "cpn-guideChip" }, chip), h("span", null, desc)),
          ),
        ),
      );
    }

    function OrdersCard({ orders }) {
      const list = Array.isArray(orders) ? orders : null;
      const headSub = list && list.length ? t("ordersCount").replace("{n}", String(list.length)) : t("ordersSync");
      return h(
        "section",
        { className: "cpn-card" },
        h(
          "div",
          { className: "cpn-cardHead" },
          h("h2", { className: "cpn-cardTitle" }, t("ordersTitle")),
          h("span", { className: "cpn-cardSub" }, headSub),
        ),
        list === null
          ? h(
              "div",
              { className: "cpn-orders" },
              ...Array.from({ length: 4 }, (_, i) =>
                h(
                  "div",
                  { className: "cpn-orderSk", key: `sk-${i}` },
                  h("span", { className: "cpn-sk cpnSkBadge" }),
                  h("span", { className: "cpn-sk cpnSkStage" }),
                  h("span", { className: "cpn-sk cpnSkTitle" }),
                  h("span", { className: "cpn-sk cpnSkPoints" }),
                ),
              ),
            )
          : list.length === 0
            ? h("div", { className: "cpn-orderEmpty" }, t("ordersEmpty"), h("br"), t("ordersEmptyHint"))
            : h(
                "div",
                { className: "cpn-orders" },
                ...list.map((o) => {
                  const platform = o.platform === "jd" ? "jd" : "taobao";
                  const platformName = platform === "jd" ? t("platformJd") : t("platformTaobao");
                  const rawTime = o.payTime || o.createdAt;
                  const date = rawTime ? new Date(rawTime) : null;
                  const dateText = date && !isNaN(date) ? `${date.getMonth() + 1}月${date.getDate()}日` : "";
                  const metaTitle = `${platformName} · ${dateText}${o.price != null ? ` · 付款 ¥${Number(o.price).toFixed(2)}` : ""}`;
                  const pts = Number(o.rebatePoints) > 0 ? t("pointsValue").replace("{n}", String(Number(o.rebatePoints))) : "—";
                  const tone = ["ok", "wait", "pending", "invalid"].includes(o.tone) ? o.tone : "pending";
                  return h(
                    "div",
                    { className: "cpn-order", key: o.id, title: metaTitle },
                    h("span", { className: `cpn-platform cpnPlatform-${platform}` }, platformName),
                    h("span", { className: `cpn-stage cpnStage-${tone}` }, o.stage || ""),
                    h("span", { className: "cpn-orderTitle" }, o.title || ""),
                    h("span", { className: "cpn-orderPoints" }, pts),
                  );
                }),
              ),
      );
    }

    /* ── 未登录首页（复刻官网首页） ─────────────────────────────── */

    function Landing() {
      const [demoIndex, setDemoIndex] = React.useState(0);
      const [demoPaused, setDemoPaused] = React.useState(false);
      const demoSlides = [
        { kind: "chat", user: "demo4User", bot: "demo4Bot", hint: "phoneQuick1", copyGuide: true, duration: 10000, orderNotice: "demo4Order" },
        { kind: "chat", user: "demo3User", bot: "demo3Bot", hint: "phoneQuick2", linkGuide: true },
        { kind: "search", hint: "phoneQuick2" },
        { kind: "chat", user: "demo5User", bot: "demo5Bot", hint: "phoneQuick3", linkGuide: true },
        { kind: "submitted", hint: "phoneQuick4" },
        { kind: "chat", user: "demo2User", bot: "demo2Bot", hint: "phoneQuick7" },
      ];
      const highlights = [["💬", "heroH1Title", "heroH1Desc"], ["🧮", "heroH2Title", "heroH2Desc"], ["🛍️", "heroH3Title", "heroH3Desc"]];
      React.useEffect(() => {
        if (demoPaused) return undefined;
        // 带新订单提醒的案例要演完「查券回复 → 正在输入 → 新订单提醒」，停留更久；其余案例仍为 5 秒
        const timer = setTimeout(() => setDemoIndex((i) => (i + 1) % demoSlides.length), demoSlides[demoIndex % demoSlides.length].duration ?? 5000);
        return () => clearTimeout(timer);
      }, [demoPaused, demoIndex]);
      const [orderDone, setOrderDone] = React.useState(false);
      React.useEffect(() => {
        setOrderDone(false);
        if (demoSlides[demoIndex % demoSlides.length].kind !== "submitted") return undefined;
        const jump = setTimeout(() => setOrderDone(true), 2500);
        return () => clearTimeout(jump);
      }, [demoIndex]);
      const activeSlide = demoSlides[demoIndex % demoSlides.length];
      const isChat = activeSlide.kind === "chat";
      const isSearch = activeSlide.kind === "search";
      const showPaid = activeSlide.kind === "paid" || (activeSlide.kind === "submitted" && orderDone);
      const renderBubbleText = (text) => String(text).split(/(https?:\/\/\S+)/g).map((part, index) => (/^https?:\/\//.test(part) ? h("span", { className: "cpn-bubbleLink", key: index }, part) : part));
      const renderCopyGuide = () => h("div", { className: "cpn-copyGuide", "aria-hidden": "true" },
        h("span", { className: "cpn-guideRipple" }),
        h("span", { className: "cpn-guidePopup" }, t("phoneCopyTag")),
        h("span", { className: "cpn-guideFinger" }, "👆"),
        h("span", { className: "cpn-guideHint" }, t("phoneCopyOpenTaobao")),
      );
      const renderLinkGuide = () => h("div", { className: "cpn-copyGuide cpn-linkGuide", "aria-hidden": "true" },
        h("span", { className: "cpn-linkRipple" }),
        h("span", { className: "cpn-linkFinger" }, "👆"),
      );
      const renderOrdersPage = (showGuide) =>
        h(
          "div",
          { className: "cpn-miniPage" },
          h("div", { className: "cpn-miniHead" }, h("span", null, t("phoneOrdersTitle")), h("span", null, t("phoneOrdersCount"))),
          h("div", { className: "cpn-miniStats" },
            ...[[ "phoneOrderPaid", "560" ], [ "phoneOrderPending", "410" ], [ "phoneOrderRedeemable", "8888" ], [ "phoneOrderRedeemed", "900" ]].map(([key, value]) =>
              h("div", { className: "cpn-miniStat", key }, h("b", null, value), h("span", null, t(key))),
            ),
          ),
          h("div", { className: "cpn-miniList" },
            ...[[ "phoneOrder1", "560", "phoneTagReceived" ], [ "phoneOrder2", "410", "phoneTagPending" ], [ "phoneOrder3", "320", "phoneTagSettled" ], [ "phoneOrder4", "650", "phoneTagSettled" ]].map(([key, points, tag]) =>
              h("div", { className: "cpn-miniRow", key },
                h("span", { className: "cpn-miniTag" }, t(tag)),
                h("span", { className: "cpn-miniTitle" }, t(key)),
                h("span", { className: "cpn-miniPts" }, `+${points}`),
              ),
            ),
          ),
          h("div", { className: "cpn-miniHint" }, t("phoneRedeemHint")),
          h("div", { className: "cpn-miniRedeem" },
            h("span", { className: "cpn-miniBtn" + (showGuide ? " cpn-miniBtnPress" : "") }, t("phoneRedeemBtn")),
          ),
          showGuide ? h(React.Fragment, null,
            h("span", { className: "cpn-miniRipple" }),
            h("span", { className: "cpn-miniFinger" }, "👆"),
          ) : null,
        );
      const renderPaid = () =>
        h(
          "div",
          { className: "cpn-wxPay" },
          h("div", { className: "cpn-wxPayBadge" }, "¥"),
          h("div", { className: "cpn-wxPayTitle" }, t("phonePayTitle")),
          h("div", { className: "cpn-wxPayAmount" }, "¥88.88"),
          h("div", { className: "cpn-wxPaySub" }, t("phonePaySub")),
          h("div", { className: "cpn-wxPayCard" },
            ...[[ "phonePayDetail1", "phonePayDetail1Value" ], [ "phonePayDetail2", "phonePayDetail2Value" ], [ "phonePayDetail3", "phonePayDetail3Value" ]].map(([key, val]) =>
              h("div", { className: "cpn-wxPayRow", key }, h("span", null, t(key)), h("strong", null, t(val))),
            ),
          ),
        );
      const renderSearchCase = () => {
        const items = [
          { platform: "taobao", icon: "🎧", name: "vivo iQOO TWS Air3 Pro新品半入耳降噪蓝牙耳机", price: "179", old: "199", points: 32 },
          { platform: "jd", icon: "🎵", name: "唯立德【2026最新款丨京榜第1名】S30蓝牙耳机耳夹式骨传导概念开放式无线不入耳挂耳运动游戏超长续航", price: "127", old: "", points: 1 },
          { platform: "taobao", icon: "🎧", name: "格莱美大师调音绿联X8耳夹式耳机", price: "519", old: "539", points: 584 },
        ];
        return h("div", { className: "cpn-demoSearch" },
          h("span", { className: "cpn-demoSearchBack" }, t("searchCaseBack")),
          h("div", { className: "cpn-demoSearchHero" },
            h("div", { className: "cpn-demoSearchKicker" }, t("searchCaseKicker")),
            h("div", { className: "cpn-demoSearchTitle" }, t("searchCaseTitle")),
            h("div", { className: "cpn-demoSearchSub" }, t("searchCaseSub")),
            h("div", { className: "cpn-demoSearchChips" }, ...["platformTaobao", "platformJd", "searchCaseChipDeal", "searchCaseChipCoupon", "searchCaseChipRebate"].map((key) => h("span", { key }, t(key)))),
          ),
          h("div", { className: "cpn-demoSearchCount" }, t("searchCaseCount")),
          h("div", { className: "cpn-demoSearchList" },
            ...items.map((item, i) => {
              const isJd = item.platform === "jd";
              return h("div", { className: "cpn-demoSearchItem", key: i },
                h("span", { className: "cpn-demoSearchThumb" }, item.icon),
                h("div", { className: "cpn-demoSearchInfo" },
                  h("div", { className: "cpn-demoSearchName" }, item.name),
                  h("div", { className: "cpn-demoSearchBase" },
                    h("span", { className: "cpn-demoSearchTag" + (isJd ? " jd" : "") }, t(isJd ? "platformJd" : "platformTaobao")),
                    h("span", { className: "cpn-demoSearchDeal" }, t("searchCaseDeal")),
                  ),
                  h("div", { className: "cpn-demoSearchRow" },
                    `¥${item.price}`,
                    item.old ? h("s", null, `¥${item.old}`) : null,
                    h("span", { className: "cpn-demoSearchPts" }, t("rebateEstimate").replace("{n}", String(item.points))),
                  ),
                ),
              );
            }),
          ),
        );
      };
      return h(
        "div",
        { className: "cpn-landing" },
        h(
          "section",
          { className: "cpn-hero" },
          h("h1", { className: "cpn-slogan" }, t("heroTitle1"), h("br"), h("em", null, t("heroTitle2")), t("heroTitle3")),
          h("p", { className: "cpn-heroSubtitle" }, t("heroSubtitlePrefix"), h("strong", null, "ClawBot"), t("heroSubtitleSuffix")),
          h("ul", { className: "cpn-highlights" },
            ...highlights.map(([icon, title, desc], i) =>
              h("li", { key: i },
                h("div", { className: "cpn-hlIcon" }, icon),
                h("div", null, h("div", { className: "cpn-hlTitle" }, t(title)), h("div", { className: "cpn-hlDesc" }, t(desc))),
              ),
            ),
          ),
        ),
        h(
          "section",
          { className: "cpn-phoneStage", "aria-label": t("phonePreviewLabel") },
          h(
            "div",
            { className: "cpn-phone", "aria-hidden": "true", onMouseEnter: () => setDemoPaused(true), onMouseLeave: () => setDemoPaused(false) },
            h(
              "div",
              { className: "cpn-phoneScreen" },
              h("div", { className: "cpn-phoneStatus" }, h("span", null, "4:19"), h("span", { className: "cpn-phoneStatusRight" }, h("span", null, "▂▄▆█"), h("span", null, "5G"), h("span", null, "▭"))),
              h(
                "div",
                { className: "cpn-phoneNav" },
                h("span", { className: "cpn-phoneBack" }, "‹"),
                h(
                  "span",
                  { className: "cpn-phoneNavTitle" },
                  showPaid
                    ? t("phoneWechatPay")
                    : isSearch
                      ? t("searchTitle")
                      : isChat
                        ? h(React.Fragment, null, t("guidesBotName"), h("span", { className: "cpn-phoneAi" }, "AI"))
                        : t("phoneOrdersTitle"),
                ),
                h("span", { className: "cpn-phoneGear" }, showPaid || isSearch ? "" : activeSlide.kind === "chat" ? "⚙" : "⋯"),
              ),
              h(
                "div",
                { className: "cpn-phoneChat" },
                h(
                  "div",
                  { className: "cpn-demoTrack", style: { transform: `translateX(-${demoIndex * 100}%)` } },
                  ...demoSlides.map((slide, i) => {
                    const guideOn = i === demoIndex;
                    if (slide.kind === "chat") {
                      return h("div", { className: "cpn-demoChat" + (slide.orderNotice ? " cpn-firstSlide" : ""), key: i },
                        h("div", { className: "cpn-bubble cpn-bubbleUser" }, t(slide.user)),
                        h("div", { className: "cpn-bubble cpn-bubbleBot" + (slide.linkGuide && guideOn ? " cpn-bubbleLinkGuide" : "") }, slide.copyGuide && guideOn ? h("span", { className: "cpn-bubbleTextCopy" }, renderBubbleText(t(slide.bot))) : renderBubbleText(t(slide.bot)), slide.copyGuide && guideOn ? h(React.Fragment, null, h("span", { className: "cpn-selHandle cpn-selStart" }), h("span", { className: "cpn-selHandle cpn-selEnd" })) : null),
                        slide.orderNotice && guideOn ? h(React.Fragment, null,
                          h("div", { className: "cpn-orderTyping", "aria-hidden": "true", key: "typing" }, h("i"), h("i"), h("i")),
                          h("div", { className: "cpn-bubble cpn-bubbleBot cpn-orderNotice", key: "order" }, renderBubbleText(t(slide.orderNotice))),
                        ) : null,
                        slide.copyGuide && guideOn ? renderCopyGuide() : null,
                        slide.linkGuide && guideOn ? renderLinkGuide() : null,
                      );
                    }
                    if (slide.kind === "search") return h("div", { className: "cpn-demoChat cpn-demoPage", key: i }, renderSearchCase());
                    if (slide.kind === "paid") return h("div", { className: "cpn-demoChat cpn-demoPage", key: i }, renderPaid());
                    if (slide.kind === "submitted" && guideOn && orderDone) return h("div", { className: "cpn-demoChat cpn-demoPage", key: i }, renderPaid());
                    return h("div", { className: "cpn-demoChat cpn-demoPage", key: i }, renderOrdersPage(slide.kind === "submitted" && guideOn));
                  }),
                ),
              ),
              isChat
                ? h(
                    "div",
                    { className: "cpn-phoneInput" },
                    h("span", { className: "cpn-phoneVoice" }, "◉"),
                    h("span", { className: "cpn-phonePlaceholder" }, t("phoneInputPlaceholder")),
                    h("span", { className: "cpn-phoneFace" }, "☺"),
                    h("span", { className: "cpn-phonePlus" }, "+"),
                  )
                : null,
            ),
          ),
          h(
            "div",
            { className: "cpn-demoNav" },
            h("div", { className: "cpn-demoDots" },
              ...demoSlides.map((_, i) => h("button", { key: i, type: "button", "aria-label": `案例 ${i + 1}`, className: `cpn-demoDot${i === demoIndex ? " active" : ""}`, onClick: () => setDemoIndex(i) })),
            ),
          ),
          h("p", { className: "cpn-quickStart" }, h("strong", null, t("phoneQuickStartTitle")), t(activeSlide.hint)),
        ),
      );
    }

    /* ── 页面 ─────────────────────────────────────────────────────── */

    function Page() {
      const model = useStatus();
      const data = model.data;
      const status = data.status;
      const me = data.accounts[0] || null;
      const overviewUserId = me ? me.userId : "";
      const [overview, setOverview] = React.useState(null);
      const [overviewOwner, setOverviewOwner] = React.useState("");
      const [recommend, setRecommend] = React.useState(null);
      const [recommendLoading, setRecommendLoading] = React.useState(false);
      const [recommendBoard, setRecommendBoard] = React.useState("shishi");
      const [searchInput, setSearchInput] = React.useState("");
      const [searchQuery, setSearchQuery] = React.useState("");
      const [searchLoading, setSearchLoading] = React.useState(false);
      const [searchItems, setSearchItems] = React.useState([]);
      const [searchError, setSearchError] = React.useState("");
      const searchSeq = React.useRef(0);
      const searchInputRef = React.useRef(null);
      const [refreshKey, setRefreshKey] = React.useState(0);
      const [busy, setBusy] = React.useState("");
      const [toast, setToast] = React.useState(null);
      const [drafts, setDrafts] = React.useState({});
      const [loginOpen, setLoginOpen] = React.useState(false);
      const [loginCopied, setLoginCopied] = React.useState(null);
      const loginUrl = "https://wecoup.skillpie.cn/api/auth/login";
      const copyLogin = () => {
        setLoginCopied(null);
        copyToClipboard(loginUrl).then((ok) => setLoginCopied(Boolean(ok))).catch(() => setLoginCopied(false));
      };
      const openLogin = () => {
        // 必须在点击事件同步调用，否则浏览器会拦截弹窗
        window.open(loginUrl, "_blank", "noopener");
        setLoginOpen(true);
        copyLogin();
      };
      React.useEffect(() => {
        if (!loginOpen) return undefined;
        const onKey = (event) => { if (event.key === "Escape") setLoginOpen(false); };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
      }, [loginOpen]);
      // 官网登录成功（轮询拿到账号）后自动收起登录弹窗
      React.useEffect(() => {
        if (me && loginOpen) setLoginOpen(false);
      }, [me, loginOpen]);
      React.useEffect(() => {
        if (!overviewUserId) return;
        let cancelled = false;
        const load = () =>
          api({ action: "overview", userId: overviewUserId })
            .then((res) => {
              if (!cancelled) {
                setOverview(res);
                setOverviewOwner(overviewUserId);
              }
            })
            .catch(() => {});
        load();
        const timer = setInterval(load, 10000);
        return () => {
          cancelled = true;
          clearInterval(timer);
        };
      }, [overviewUserId, refreshKey]);
      React.useEffect(() => {
        if (!overviewUserId) return undefined;
        let cancelled = false;
        const cached = readRecommendHint(overviewUserId, recommendBoard);
        const cacheFresh = Boolean(cached && Date.now() - Number(cached.at || 0) < RECOMMEND_HINT_TTL_MS);
        if (cached) setRecommend(cached.items);
        else setRecommend(null);
        setRecommendLoading(!cacheFresh);
        if (cacheFresh) return undefined;
        api({ action: "recommend", board: recommendBoard })
          .then((res) => {
            if (cancelled) return;
            const items = res.items || [];
            setRecommend(items);
            writeRecommendHint(overviewUserId, recommendBoard, items);
          })
          .catch(() => {
            if (!cancelled) setRecommend((prev) => prev || []);
          })
          .finally(() => {
            if (!cancelled) setRecommendLoading(false);
        });
        return () => { cancelled = true; };
      }, [overviewUserId, recommendBoard]);
      React.useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(null), 5000);
        return () => clearTimeout(timer);
      }, [toast]);
      React.useEffect(() => {
        searchSeq.current += 1;
        setSearchInput("");
        setSearchQuery("");
        setSearchLoading(false);
        setSearchItems([]);
        setSearchError("");
      }, [overviewUserId]);

      const openSearch = (value) => {
        const keyword = String(value || "").trim();
        if (!keyword || !overviewUserId) return;
        const seq = ++searchSeq.current;
        setSearchQuery(keyword);
        setSearchLoading(true);
        setSearchError("");
        setSearchItems([]);
        api({ action: "search", userId: overviewUserId, keyword })
          .then((res) => {
            if (seq !== searchSeq.current) return;
            setSearchItems(Array.isArray(res.items) ? res.items : []);
          })
          .catch((error) => {
            if (seq !== searchSeq.current) return;
            setSearchError(String((error && error.message) || error));
          })
          .finally(() => {
            if (seq === searchSeq.current) setSearchLoading(false);
          });
      };
      const closeSearch = () => {
        searchSeq.current += 1;
        setSearchQuery("");
        setSearchLoading(false);
        setSearchItems([]);
        setSearchError("");
      };

      const logins = (status && status.logins) || [];
      // 账号切换时旧账号的 overview 不能继续挂在界面上，等新账号的数据回来再显示。
      const currentOverview = overview && overviewOwner === overviewUserId ? overview : null;

      function act(name, body, after) {
        setBusy(name);
        return api(body)
          .then((res) => {
            if (res.status) model.update({ status: res.status });
            if (after) after(res);
          })
          .catch((error) => setToast({ kind: "Err", text: t("actionFailed") + String((error && error.message) || error) }))
          .finally(() => setBusy(""));
      }

      const onResend = (botId) =>
        act(`resend:${botId}`, { action: "bot/welcome/resend", botId }, (res) =>
          setToast({
            kind: res.sent && res.sent.ok !== false ? "Ok" : "Warn",
            text: res.sent && res.sent.ok !== false ? t("welcomeSent") : t("welcomeQueued"),
          }),
        );
      const onUnbind = (botId) =>
        act(`unbind:${botId}`, { action: "bot/unbind", botId }, () => {
          setToast({ kind: "Ok", text: t("saved") });
          setDrafts((prev) => {
            const next = { ...prev };
            delete next[botId];
            return next;
          });
        });
      const onSave = (botId, text) =>
        act(`save:${botId}`, { action: "bot/settings", botId, welcomeText: text }, () => {
          setToast({ kind: "Ok", text: t("saved") });
          setDrafts((prev) => ({ ...prev, [botId]: null }));
        });
      const onDraft = (botId, value) => setDrafts((prev) => ({ ...prev, [botId]: value }));

      return h(
        "div",
        { className: "cpn-page" },
        h(
          "div",
          { className: "cpn-bg", "aria-hidden": "true" },
          h("div", { className: "cpn-orb cpnOrbA" }),
          h("div", { className: "cpn-orb cpnOrbB" }),
        ),
        h(
          "header",
          { className: "cpn-head" },
          h("span", { className: "cpn-headMark" }, h(BrandLogo, { size: 22 })),
          h("h2", { className: "cpn-headTitle" }, t("title")),
          h("p", { className: "cpn-headSubtitle" }, t("subtitle")),
          me && h(
            "form",
            {
              className: "cpn-headSearch",
              role: "search",
              onSubmit: (event) => {
                event.preventDefault();
                const q = searchInput.trim();
                if (!q) {
                  if (searchInputRef.current) searchInputRef.current.focus();
                  return;
                }
                setSearchInput(q);
                openSearch(q);
              },
            },
            h("input", {
              ref: searchInputRef,
              type: "search",
              className: "cpn-headSearchInput",
              placeholder: t("searchPlaceholder"),
              // dsh-webkit 按 placeholder === aria-label 识别浏览器地址栏并插
              // 入自己的选择/视口按钮；这里不能用同一个值，否则会被误判为地址栏。
              "aria-label": t("searchLabel"),
              value: searchInput,
              onChange: (event) => setSearchInput(event.target.value),
            }),
            h("button", { type: "submit", className: "cpn-headSearchBtn" }, t("searchButton")),
          ),
          me ? h(AccountMenu, { account: me }) : h("button", { type: "button", className: "cpn-headLogin", onClick: openLogin }, t("wxLogin")),
        ),
        h(
          "div",
          { className: "cpn-scroll" },
          h(
            "div",
            { className: "cpn-main" },
            data.error && !status && h(Banner, { kind: "Err" }, t("hostError") + data.error),
          // 先直接展示静态未登录页；账号状态异步返回后若已登录再切换为首页
          !me && h(Landing),
          me && searchQuery &&
            h(SearchResults, {
              query: searchQuery,
              loading: searchLoading,
              items: searchItems,
              error: searchError,
              onBack: closeSearch,
              onToast: setToast,
            }),
          me && !searchQuery &&
            h(
              "div",
              { className: "cpn-homeGrid" },
              h(RecommendCard, {
                items: recommend,
                loading: recommendLoading,
                onToast: setToast,
                board: recommendBoard,
                onBoardChange: setRecommendBoard,
              }),
              h(
                "div",
                { className: "cpn-homeRight" },
                h(PointsCard, { summary: currentOverview && currentOverview.summary, account: me, loading: !currentOverview, onRedeemed: () => setRefreshKey((key) => key + 1) }),
                h(GuideCard, null),
                h(OrdersCard, { orders: currentOverview ? currentOverview.orders : null }),
              ),
            ),
            toast && h(Banner, { kind: toast.kind }, toast.text),
          ),
        ),
        loginOpen && h(
          "div",
          { className: "cpn-loginOverlay", role: "dialog", "aria-modal": "true", "aria-label": t("loginModalTitle"), onClick: (event) => { if (event.target === event.currentTarget) setLoginOpen(false); } },
          h(
            "div",
            { className: "cpn-loginModal" },
            h("button", { type: "button", className: "cpn-loginModalClose", "aria-label": t("close"), onClick: () => setLoginOpen(false) }, "×"),
            h("h3", { className: "cpn-loginModalTitle" }, t("loginModalTitle")),
            h("p", { className: "cpn-loginModalText" }, loginCopied === null ? t("loginCopying") : loginCopied ? t("loginCopiedHint") : t("loginCopyFailedHint")),
            h("div", { className: "cpn-loginUrl" }, loginUrl),
            h("div", { className: "cpn-loginModalActions" },
              h("button", { type: "button", className: "cpn-btn", onClick: copyLogin }, t("copyLoginLink")),
              h("button", { type: "button", className: "cpn-btn cpnBtnPrimary", onClick: () => window.open(loginUrl, "_blank", "noopener") }, t("openLoginPage")),
            ),
            h("p", { className: "cpn-loginModalNote" }, t("loginModalNote")),
          ),
        ),
      );
    }

    exports.name = "dsh-coupons";
    exports.inject = ["slots", "locale"];
    exports.apply = function (ctx) {
      installStyles(ctx);
      ctx.effect(
        () => ctx.locale.register(NS, { zh, en }),
        "dsh-coupons: dictionaries",
      );
      T = ctx.locale.bind(NS);
      ctx.slots.inject("main", () => ctx.slots.register({ name: "main", key: PANEL, locale: NS }, Page));
      ctx.slots.inject("sidebar.panellist", () =>
        ctx.slots.register({ name: "sidebar.panellist", id: PANEL, order: 23, locale: NS, label: () => t("sidebarLabel") }, Glyph),
      );
    };
    return exports;
  },
});
