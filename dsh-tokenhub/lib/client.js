/**
 * dsh-tokenhub — Web client half (module-loader bundle).
 *
 * Registers:
 *   - sidebar.panellist icon "dsh-tokenhub" (opens the main view),
 *   - the "TokenBank" main view: account card (balance / earned / spent),
 *     sign-in (WeChat QR via browser pair-login / email + password for
 *     legacy users; first WeChat sign-in auto-creates the account), key
 *     deposits, recharge (WeChat Native QR shown inline in the account
 *     popup, then order polling), and auto-adds the free gateway into the model
 *     list after sign-in.
 *
 * All state comes from the host half's POST /dsh-tokenhub/api. The model
 * write goes through the same Remote namespaces the Models page uses
 * ('llm-pi-ai' providers table + TOKENBANK_API_KEY credential reference),
 * so nothing here touches configEditor.
 */
window.__ModuleLoader__.load({
  id: 'dsh-tokenhub',
  factory(require) {
    var FRIZON_WOFF = 'd09GRgABAAAAAAikAA8AAAAAC9wAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAABHUE9TAAAINAAAAG8AAACeKsEklU9TLzIAAAWUAAAAQwAAAGAwcC7YY21hcAAABdgAAABKAAAAXAEHAcdjdnQgAAAHgAAAABoAAAAaAWMGdGZwZ20AAAYkAAABAgAAAXMGWZw3Z2FzcAAACCwAAAAIAAAACAAAABBnbHlmAAABWAAAA44AAAXgzuTX0GhlYWQAAAUcAAAANgAAADYWICZJaGhlYQAABXQAAAAgAAAAJAgmA5tobXR4AAAFVAAAACAAAAAgFfoBRWxvY2EAAAUIAAAAEgAAABIGOQRKbWF4cAAABOgAAAAgAAAAIAIeAupuYW1lAAAHnAAAAHoAAADICesiAXBvc3QAAAgYAAAAEwAAACD/nwAycHJlcAAABygAAABVAAAAchZBl/l4nH2Uy28TVxTGz7ljz/jRQCa2SSqug4Yb20EB5+FMHKQ2iChAK6qyCApYxSCyKNAFsKKPP6AYsSldQCtV6q4uq7YCtU6USkSCmu6MqraAjEBI0CZigcSmmwx8d8ZRjCrF1s/3+JvxPecen/lIUJFILIsFilCGrteIBggfew7XqGtw8xx1UXSi1BKUFhSFJ0rzFCOTjAFonbjYxM1YO5s8Txa2MQbmqZcMrLvDdB/BMhDl3ZspiuBNsA3sBO+CEjgFPgUXwNfgKpgDv4OOco0MbN/RAIM16kXc0wjWXHNoODMy5o5mBzhlFPxIOTlnpFekkqbVy6nkBqEcmx/l8FqKvcj29WW9fy/x3K7yri09eG1B4O2rOsmk8xHb6S47Xc289V6/mkqn92a2HXg7yzYR+12qoEtxmmnvEemWUFuPolqIBj0KUdjvEaFQRo+iWK2gRzH/ggVB4CRicGiYU07KsZT+tEXFO8OXrj3gL1Z+EAvVUvV0FalRhUIVfyC0aHLdKsJaCOsqguwC2U0kshq8WtbQcMJJKduylRI/vrixgjzeNz+JVOus/yBLjK6um8XQgtEmhLQQaqXVgqkFs02IaCEStIdxK9ldO3U/gohrFMcfzCCOqqMN3U/8CNUTYoYWagarPo2JayHEb2AIEuwWbeWyrez/OL94w7uzKBa82eXrK1OCv/WOrfXvIcLo6/0Tuiqx3kFer9ts9c8oJFROWeoC9x+t37o9/ut4nU/z+ytT9frqzDzxZ+ZsezbWe/H/s60JrU6vpbe0YAXpDVxhv23RVoT/NI5QT1Tcn6ih4YJdsBMFg5VhpYqLz/9+zJGb186hI3e531vyPuD0lxdxYvXymWGJBiVI8WftNbYGaK2kjVrYGJTU3cSTbFG3/86BItgHDoET4GNwHlwBVfALqIOOMvzgLwRPgcBjHUa5ThPiPXJoCfgmEUHQA/rBOHgHHAYnwSegAr4C3wP8nm6DjjKGpw8DIUFfZzAwNOj7j4T/yFX/kfAfCf+R8B8J/5HwHwn/kfAfCf+R8B8J/5HwHwn/kb7/SOwYawYPU1If36QkbQJZMAb2ghnwITgHPgeXwXfgZ/Ab8I//J4InQB8/ht0yenhHJ0TBtyyY1da8KCY3FUYmhDuax1dTuccr0wcrs647Wzk4XTnuLpZmtk/mu7vzk9tnSnxMS223TB85k3b353fsH0ufpVelokR2AAAAAQAAAAgASgAFAD4ABAABAAAAAAAKAAACAAJgAAIAAQAAAAAAkwDWAQkBdgGtAf4C8AAAAAEAAAABAACeDqmmXw889QAbA+gAAAAA2YKodQAAAADZkDnt/7b/HAQoA+gAAAAGAAIAAAAAAAAA+gAAAw0ANwKrADcC9gAjAx4ANwMCACMDCAA3AyoAI3icY2BkYGB+8X8qQyyL8/9t/3exaDAARVAABwCtEwbIeJxjYGHqZJzAwMrAwtTFFMHAwOANoRnjGIyAEBUwInMUgIDhAIMjQwjzi/9TGWJZXBlOwNQwfmHaA1LCwAQA8JgLnQB4nGNgYGBiYGBgBmIRIMkIplkYPIA0DwMHUI6FwYnBlcGbwZ8h5P9/oKgjmOcH4f3f+383kFwP1MfDAAJcYJIVyGdhYAcA3O0MyAAAeJxdkD1OxDAQhcc4LOQGSBaSLSsUK6/oqVI4kVCaQCg8DT/SrkT2DkhpaFxwlqEzXS6GYJKNttjGM+/N6POzE4BrEuRt+BbiC5P4+0zgr38gB/nyvEkgnNZV70m8sjhzbKwNd9LpmmRRPwaLOup4v4261u9vW8qKufJgF/FWE3Sh5/MpGCpRHdsd4h1zsomTzZyITNgvhP1MYMAvL527RpO8acNDoMErKj0qY3RFYxto9Mog8tbqmJTrR3+1ZL7gzKs1N5cHSheoVAQY40FZQ0OMKvI7Fp1gPDEEnBrlYvBPTERZVEkM7TwarFGTYY01nBM93527pgsVJzW4+Qck6mvkAAB4nF2MsQ2AMBDEnAREKhoooECE+hmAAcIwDMFeUZpfjS9ooLN88hUQKo6AF1dpDA3UYGFmpCcCUVBbto9SPJmDnZXhNeGfVVr76qRAOu9ryg+O5wvhAAAAABQApwBRAMAAwQAAABT/lQAAArwAFAK8ABQAAHicdYw7CoNAFEWPXxCCC0jlBhRHJCD2giAKFhZWWogIkoCS/fuYTGETbnPu4d0H+LQ4WG6AxQMM24TSfuxQ8TTs3m48sZNhX/uKnpqRTn72LKx82Zk5GKQdnGx8eBOhSEh1Ssl9V5KJVRTaN7KsiXmJyf9/uQDEqRQFAAB4nGNgZgCD/3MYjBiwAAAqgwHRAAABAAH//wAPeJxjYGRgYOBiUGEwYmBycfMJYeDLSSzJY+BjYAGKM/z/zwCSZ8xOLcpj4ACxwJiFgQnIYwRiJgYDsEobhgAgDWT9T///gAEK/s+C0seB+CyYCdLLyMDMwMrADqQZgSQzVDHIZCaoHDOMDwAlnRCbAA=='
    var React = require('react')
    var ReactDOM = require('react-dom')
    var h = React.createElement
    var NS = 'dsh-tokenhub'
    var API = '/dsh-tokenhub/api'
    // 改名前存在 localStorage 里的记录(未完结订单等)迁到新键,只复制不删除旧键
    try {
      if (typeof localStorage !== 'undefined') {
        var LEGACY_LOCAL_KEYS = [
          ['dsh-tokenbank/pending-order', 'dsh-tokenhub/pending-order'],
          ['dsh-tokenbank/recharge-picked-index', 'dsh-tokenhub/recharge-picked-index'],
          ['dsh-tokenbank/first-bonus-claimed', 'dsh-tokenhub/first-bonus-claimed'],
        ]
        for (var lk = 0; lk < LEGACY_LOCAL_KEYS.length; lk++) {
          var oldKey = LEGACY_LOCAL_KEYS[lk][0], newKey = LEGACY_LOCAL_KEYS[lk][1]
          if (localStorage.getItem(newKey) == null) {
            var oldVal = localStorage.getItem(oldKey)
            if (oldVal != null) localStorage.setItem(newKey, oldVal)
          }
        }
      }
    } catch (eMigrate) { /* 迁移失败不影响使用 */ }

    var zh = {
      title: 'TokenBank',
      openPortal: '打开完整门户',
      openSite: '打开官网',
      messagesTitle: '消息列表',
      messagesEmpty: '暂无消息',
      messagesBack: '返回列表',
      messagesLoadFailed: '消息加载失败，请稍后重试。',
      messagesDetailTitle: '消息详情',
      messagesOpenLink: '查看详情链接',
      feedbackButton: '反馈',
      close: '关闭',
      feedbackTitle: '用户反馈',
      feedbackDesc: '遇到问题或有建议？告诉我们，帮助我们做得更好。',
      feedbackTypeLabel: '反馈类型',
      feedbackTypePlaceholder: '请选择反馈类型',
      feedbackTypeBug: '功能异常',
      feedbackTypeFeature: '产品建议',
      feedbackTypeExperience: '体验问题',
      feedbackTypeOther: '其他',
      feedbackContentLabel: '详细描述',
      feedbackContentPlaceholder: '请描述你遇到的问题或建议，例如操作步骤、期望结果与实际结果…',
      feedbackCount: '{count}/{max}',
      feedbackPrivacyHint: '提交时会自动附带你的账号信息（昵称、邮箱），便于我们定位问题并与你联系。',
      feedbackSubmit: '提交反馈',
      feedbackSuccessTitle: '感谢你的反馈！',
      feedbackSuccessDesc: '我们已收到你的反馈，会尽快跟进处理。',
      feedbackFailed: '提交失败，请稍后重试。',
      feedbackTooFrequent: '提交太频繁了，请稍后再试。',
      addFreeModels: '获取免费模型',
      getModels: '获取模型',
      freeModelsTip: '免费使用主流收费模型，点击后自动获取。',
      modelLinked: '已接入 {n} 个模型,点输入框上方的模型选择器即可切换使用',
      modelListUpdated: '模型列表已更新:当前 {n} 个可用模型',
      memberTag: '会员',
      sharedTag: '共享',
      memberOnlyToast: '切换模型失败：需要开通会员',
      memberOnlyToastDetail: '该模型为会员专享，且仅可使用充值本金；请先充值后再使用',
      reload: '刷新',
      recharge: '充值',
      rechargeTip: '全网最低价：￥10 ≈ 3846万 TOKEN，比官方与中转站省 10%~25%；微信扫码支付秒到账，充值本金永久有效，充值赠送暂不自动失效。',
      depositManage: '托管',
      depositGuide: '已打开模型设置,点卡片上的「一键托管」即可把 API Key 托管到 TokenBank',
      depositManageTip: '把你的 API Key 托管到 TokenBank，临时额度自动转移为永久额度保留使用。适用于周重置快到了还没用完等情况。',
      rechargePay: '立即获得TOKEN',
      rechargeDone: '充值成功,余额已到账',
      rechargePending: '尚未检测到支付结果,如已完成支付请稍后重试或刷新',
      orderTooManyPending: '待支付订单过多，请先完成支付或等订单过期后再试',
      orderCreateTooFrequent: '下单太频繁，请稍等一分钟再试',
      rechargeWaiting: '等待支付中…',
      rechargeCancel: '取消',
      rechargeQrTitle: '微信扫码支付 {amount}',
      rechargeQrHint: '打开微信「扫一扫」付款，支付完成后自动到账',
      rechargeQrLoading: '正在获取二维码…',
      rechargeQrFailed: '二维码获取失败，可重试或前往官网充值',
      rechargeQrRetry: '重试二维码',
      rechargeGoSite: '去官网充值',
      rechargeCreating: '正在创建订单…',
      rechargeExpired: '订单已过期或已关闭，请重新下单',
      rechargeQrUnavailable: '该订单无法扫码支付，请重新下单',
      rechargeCancelOrder: '放弃这笔订单，重新下单',
      composerEntry: 'TokenBank 账户',
      officialSite: 'TokenBank 官网',
      loading: '正在连接 TokenBank…',
      balance: '余额',
      totalEarned: '累计收益',
      totalSpent: '累计消费',
      depositCount: '托管密钥',
      loginTab: '登录',
      loginTitle: '登录 TokenBank',
      wechatButton: '微信登录',
      emailSwitch: '邮箱登录',
      orDivider: '或',
      pairWaiting: '已打开浏览器，请完成微信登录',
      pairWaitingSub: '登录成功后会自动回到这里',
      pairCancel: '取消',
      pairOpenFailed: '没能自动打开浏览器，请重试',
      pairClickLogin: '点击登录',
      pairLinkCopied: '登录链接已复制，请在浏览器中打开',
      pairLinkCopyFailed: '复制失败，请手动复制登录链接',
      pairStartFailed: '没能获取登录链接，请重试',
      pairCopyLink: '复制登录链接',
      pairCopied: '已复制，请粘贴到浏览器打开',
      pairExpired: '登录已超时，请重新打开登录面板',
      captchaNowRequired: '登录失败次数较多，请输入图片验证码后再试。',
      email: '邮箱',
      password: '密码',
      displayName: '昵称（可选）',
      code: '邮箱验证码',
      sendCode: '发送验证码',
      codeInvalid: '验证码无效或已过期,请重新发送',
      plusTagBlocked: '暂不支持带 + 别名的邮箱，请使用不含 + 的邮箱注册',
      baseEmailTaken: '该邮箱（含 + 别名变体）已注册，请直接登录',
      registerRateLimited: '当前网络注册过于频繁，请更换网络或稍后再试',
      codeSent: '已发送，请查收邮箱',
      captcha: '图形验证码',
      captchaCode: '输入图中字符',
      captchaRefresh: '换一张',
      savePassword: '在本机记住密码（用于静默续登）',
      register: '注册免费领TOKEN',
      freeToken: '免费模型',
      sharedModelsBadge: '共享模型',
      login: '立即登录',
      logout: '退出登录',
      deposits: '密钥托管',
      depositAdd: '托管闲置 Key 换收益',
      depositGroup: '分组',
      depositKeys: 'Key（每行一个）',
      depositSubmit: '托管',
      depositTitle: '托管凭证',
      depositIntro: '把你的 API Key 凭证托管到 TokenBank，临时额度自动转移为永久额度保留使用。',
      depositIntro1: '1. 周重置快到期但还没用完太浪费了，不如托管到平台换取永久余额（类似银行存款业务）',
      depositIntro2: '2. 余额充足时优先调用托管到平台的 API Key，加速平台Token池与余额的周转率（类似银行取款业务）',
      depositIntro3: '3. 转换为余额后，更换 TokenBank 自动提供的模型列表使用',
      depositIntro4: '4. TokenBank 余额不足时会取出自己的 API Key 继续使用',
      depositIntro5: '5. TokenBank 会自动路由，解决用量不足需要频繁切换模型的问题',
      depositGroup: '托管分组',
      depositRejected: 'Key 探活失败：无效凭证，或所属厂商不接受托管',
      depositEmpty: '还没有托管任何 Key',
      depositRemove: '撤销',
      depositStatBalance: '账户余额',
      depositStatEarned: '托管收益',
      depositStatKeys: '托管凭证',
      depositStatEarnedHint: '托管的 Key 被消耗，按 消耗金额×(1+托管利率) 返还到账户余额（含利息）',
      depositStatEarnedHintRate: '托管的 Key 被消耗，按 消耗金额×{rate} 返还到账户余额（含利息）',
      depositStatKeysHint: '个人托管数 / 平台托管总数',
      depositSubmitNow: '立即托管',
      recharge: '充值',
      rechargeAmount: '充值套餐',
      addModel: '添加到模型列表',
      modelAdded: '已添加到模型列表（TokenBank）',
      modelConflict: '模型列表已被他人修改，请到「设置 → 模型」手动确认',
      lowBalance: '检测到余额不足',
      goRecharge: '去充值',
      keyCopied: 'Key 已复制',
      error: '出错了',
      retry: '重试',
      freeModelsEntry: 'TokenBank 免费模型',
      authOverlayTitle: 'TokenBank 账号',
      lowBalanceTitle: '检测到余额不足，可能影响继续对话',
      lowBalanceRecharge: '去充值',
      dismiss: '知道了',
      settingsDeposit: '一键托管',
      depositToTokenbank: '托管到 TokenBank',
      depositCancel: '取消托管',
      depositCancelled: '已取消托管',
      depositPlaceholder: '粘贴要托管的 API Key',
      depositDone: '托管成功',
      notifyOk: '知道了',
      goSwitch: '去切换',
      probeFailed: '该 API Key 无法在上游正常使用',
      probeInconclusive: '上游探活未出结论,已放行托管',
      probeRejected: '{n} 个 Key 探活失败已被剔除',
      keyRequired: '请先粘贴至少一个 Key',
      groupRequired: '请先选择托管分组（分组列表加载失败时请重试）',
      connectedAs: 'TokenBank 已连接：{email}',
      depositHint: "一键托管：把你的 API Key 凭证托管到 TokenBank,临时额度自动转移为永久额度保留使用。适用于：",
      depositCase1: "1. 周重置快到期了还没用完,重置后白白浪费,不如卖给平台换取永久余额,类似银行的存款业务",
      depositCase2: "2. 跨模型厂商调用,转换为 TokenBank 余额后,更换 TokenBank 提供的模型厂商继续使用",
      depositCase3: "3. 托管的 API Key 优先被平台调用,被调用后获得一定的托管利息存进余额,类似银行的贷款业务",
      depositCase4: "4. 自己使用时如果 TokenBank 余额不足会取出自己的 API Key 继续使用",
      depositCase5: "5. TokenBank 会自动路由,解决您用量不足需要频繁切换模型的问题",
      learnMore: '了解 TokenBank →',
      dismissHint: '不再显示',
      notConnected: 'TokenBank 未登录',
      modelLink: '已有 Key？手动接入',
      modelLinkHint: '粘贴 TokenBank 访问密钥（tb-…）',
      modelLinkAdd: '接入',
      modelListCount: '已接入 {n} 个模型',
      trade: '交易',
      buy: '买入',
      tradingTitle: '交易 · 百万词元（MT）',
      tradingIntro: '按美元金额买入、按当前价折算获得词元（MT）；卖出按 MT 数量、以最新快照市价折回美元。',
      priceNow: '当前价格',
      perMillion: 'MT/$',
      nowPrice: '当前价',
      sellLabel: '卖出数量（MT）',
      sellAmountHint: '当前持仓 {max} MT；按卖出时市价折回美元',
      sellPlaceholder: '如 1000',
      colFee: '手续费',
      marketPriceBreakdown: '当前价',
      vsOpen: '较均价',
      todayOpen: '4小时前',
      todayHigh: '4小时高',
      todayLow: '4小时低',
      position: '当前持仓',
      pnl: '盈亏',
      avgBuyPrice: '买入均价',
      totalBought: '累计买入',
      totalSold: '累计卖出',
      realizedPnl: '累计盈亏',
      sell: '卖出',
      tradeRecords: '交易记录',
      marketTitle: '实时行情',
      priceFormula: '价格公示：当前价 ≈ MT/$（1 美元能换到的百万词元数，数值越大 = 词元越便宜）。价格随平台近期用量每分钟更新；买入按当前价获得词元，卖出按最新价折回美元。',
      k5min: '5 分钟蜡烛',
      ma30m: '30 分钟线',
      ma1h: '小时线',
      ma4h: '4小时线',
      buyAmount: '买入金额（$，按当前价折算词元）',
      sellAmount: '卖出数量（MT）',
      quickMax: '最大',
      maxBuyLots: '本次最多可买入 {n}（余额与单笔上限取小）',
      maxSellLots: '最多可卖 {n} MT',
      sellEstimate: '毛额 {g} · 手续费 {f} · 预计到账 {n}',
      lotLabel: '买入金额（$）',
      avgLine: '均价',
      buyPriceLine: '买入',
      totalAmount: '支付金额',
      gainTokens: '获得词元',
      lotInvalid: '请输入有效的买入金额。',
      buyCap: '超过可买上限 {max}。',
      buyMin: '单笔买入不低于 {min}。',
      quickAll: '全部',
      sellMin: '单笔卖出不低于 0.001 MT。',
      sellMax: '当前最多可卖 {max} MT。',
      buySubmit: '市价买入',
      sellSubmit: '市价卖出',
      buyDone: '买入成功',
      sellDone: '卖出成功',
      buyFail: '买入失败',
      sellFail: '卖出失败',
      sellNoSnapshot: '暂无价格快照，暂不能卖出。',
      sellBandBelow: '当前市价 {quote} MT/$ 已低于卖出价格带 {band}，卖出暂停中，请联系管理员调整。',
      sellBandAbove: '当前市价 {quote} MT/$ 已高于卖出价格带 {band}，卖出暂停中，请联系管理员调整。',
      platformPremiumBreaker: '平台当日卖出溢价额度已达上限，卖出已暂停，请稍后再试。',
      proceedsTooSmall: '卖出金额过小，折算后净额为零。',
      insufficientUsd: '账户余额不足。',
      tradingDisabledDetail: '平台暂未启用百万词元交易，开放后可在此买入与卖出。',
      colTime: '时间',
      colType: '类型',
      colAmount: '交易词元',
      colUsd: '交易金额',
      colPrice: '单价（MT/$）',
      colPnl: '盈亏',
      typeBuy: '买入',
      typeSell: '卖出',
      prevPage: '上一页',
      nextPage: '下一页',
      tradingClosed: '交易未开放',
      tradingCalibrating: '行情校准中，暂不可交易',
      buyClosed: '买入暂未开放',
      buyClosedDetail: '平台整改中，暂时关闭交易，卖出词元不受影响。',
      loadFail: '行情加载失败，点此重试',
      balanceRemainder: '持仓不足最低卖出数量，无法卖出',
      // 词元交易排行榜(交易弹窗右栏):按成交额(买入额 + 卖出额)统计,不展示盈亏;文案口径与门户一致
      lbTitle: '交易榜',
      lbWeek: '本周',
      lbAll: '总榜',
      lbRank: '实时排名',
      lbVolume: '成交额',
      // 榜单行第二行「买 $x · 卖 $y」:窄栏放不下笔数,笔数只在榜外贴底行展示
      lbBuy: '买',
      lbSell: '卖',
      lbMe: '我',
      lbNotQualified: '本周还没有交易，买入或卖出一笔即可上榜',
      lbNotQualifiedAll: '还没有交易，买入或卖出一笔即可上榜',
      lbEmpty: '本周还没有人上榜',
      lbEmptyAll: '还没有人上榜',
      lbClosed: '排行榜暂未开放',
      lbLoading: '排行榜加载中…',
      lbLoadFail: '排行榜加载失败',
      editNicknameTitle: '点击修改昵称，回车保存',
      nicknameSaved: '昵称已更新',
    }
    var en = {
      title: 'TokenBank',
      openPortal: 'Open full portal',
      openSite: 'Open website',
      messagesTitle: 'Messages',
      messagesEmpty: 'No messages yet',
      messagesBack: 'Back to list',
      messagesLoadFailed: 'Failed to load messages. Please try again later.',
      messagesDetailTitle: 'Message detail',
      messagesOpenLink: 'Open related link',
      feedbackButton: 'Feedback',
      close: 'Close',
      feedbackTitle: 'User feedback',
      feedbackDesc: 'Hit a problem or have a suggestion? Tell us and help us improve.',
      feedbackTypeLabel: 'Feedback type',
      feedbackTypePlaceholder: 'Select a feedback type',
      feedbackTypeBug: 'Bug',
      feedbackTypeFeature: 'Feature request',
      feedbackTypeExperience: 'Experience issue',
      feedbackTypeOther: 'Other',
      feedbackContentLabel: 'Details',
      feedbackContentPlaceholder: 'Describe the problem or suggestion — the steps you took, what you expected, what happened…',
      feedbackCount: '{count}/{max}',
      feedbackPrivacyHint: 'Your account info (display name, email) is attached automatically so we can follow up.',
      feedbackSubmit: 'Submit feedback',
      feedbackSuccessTitle: 'Thanks for your feedback!',
      feedbackSuccessDesc: "We've received it and will follow up soon.",
      feedbackFailed: 'Submission failed. Please try again later.',
      feedbackTooFrequent: 'Too many submissions. Please try again later.',
      addFreeModels: 'Get free models',
      getModels: 'Get models',
      freeModelsTip: 'Use paid-tier models for free — one click links them, and every TokenBank model in the list is available.',
      rechargeTip: 'Best price anywhere: $1 for ¥6.50 — 10%~25% cheaper than official APIs and relays. Pay by WeChat QR code, credited instantly. Paid principal never expires; recharge bonus credit does not auto-expire.',
      modelLinked: '{n} models linked — open the model picker above the input to switch to them',
      modelListUpdated: 'Model list updated — {n} models available now',
      memberTag: 'VIP',
      sharedTag: 'Shared',
      memberOnlyToast: 'Model switch failed — membership required',
      memberOnlyToastDetail: 'This model is reserved for members and only paid principal can be used. Please top up first.',
      reload: 'Reload',
      recharge: 'Recharge',
      depositManage: 'Manage keys',
      depositGuide: 'Model settings opened — click "Manage keys" on a provider card to deposit your key',
      depositManageTip: 'Deposit your API key into TokenBank — remaining temporary quota transfers to permanent credit. Useful when the weekly reset is near.',
      rechargePay: 'Pay',
      rechargeDone: 'Recharge successful',
      rechargePending: 'No payment detected yet; if you already paid, retry or refresh later',
      orderTooManyPending: 'Too many unpaid orders — complete or wait for them to expire before starting another',
      orderCreateTooFrequent: 'Orders are being created too frequently — wait a minute and try again',
      rechargeWaiting: 'Waiting for payment…',
      rechargeCancel: 'Cancel',
      rechargeQrTitle: 'Scan with WeChat to pay {amount}',
      rechargeQrHint: 'Open WeChat → Scan, then pay. Your balance updates automatically once paid.',
      rechargeQrLoading: 'Loading QR code…',
      rechargeQrFailed: 'Could not load the QR code — retry or recharge on the website.',
      rechargeQrRetry: 'Retry QR code',
      rechargeGoSite: 'Recharge on website',
      rechargeCreating: 'Creating order…',
      rechargeExpired: 'Order expired or closed, please place a new order',
      rechargeQrUnavailable: "This order can't be paid by QR code. Please place a new order",
      rechargeCancelOrder: 'Abandon this order and place a new one',
      composerEntry: 'TokenBank account',
      officialSite: 'TokenBank website',
      loading: 'Connecting to TokenBank…',
      balance: 'Balance',
      totalEarned: 'Total earned',
      totalSpent: 'Total spent',
      depositCount: 'Deposited keys',
      loginTab: 'Sign in',
      loginTitle: 'Sign in to TokenBank',
      wechatButton: 'Sign in with WeChat',
      emailSwitch: 'Sign in with email',
      orDivider: 'or',
      pairWaiting: 'Browser opened — finish WeChat sign-in there',
      pairWaitingSub: 'You will be signed in here automatically',
      pairCancel: 'Cancel',
      pairOpenFailed: 'Could not open the browser — please try again',
      pairClickLogin: 'Click to sign in',
      pairLinkCopied: 'Sign-in link copied — open it in your browser',
      pairLinkCopyFailed: 'Copy failed — copy the sign-in link manually',
      pairStartFailed: 'Could not get a sign-in link — please try again',
      pairCopyLink: 'Copy sign-in link',
      pairCopied: 'Copied — paste it into your browser',
      pairExpired: 'Sign-in timed out — reopen the sign-in panel to try again',
      captchaNowRequired: 'Too many failed attempts — type the image code and try again.',
      email: 'Email',
      password: 'Password',
      displayName: 'Display name (optional)',
      code: 'Email code',
      sendCode: 'Send code',
      codeInvalid: 'Code invalid or expired — please resend',
      plusTagBlocked: 'Plus-addressing (+ aliases) is not supported — use an email without "+"',
      baseEmailTaken: 'This email (including + alias variants) is already registered — please sign in',
      registerRateLimited: 'Too many signups from this network — try a different network or later',
      codeSent: 'Sent — check your inbox',
      captcha: 'Captcha',
      captchaCode: 'Type the characters',
      captchaRefresh: 'New captcha',
      savePassword: 'Remember password on this machine (silent re-login)',
      register: 'Sign up for free TOKEN',
      freeToken: 'FREE',
      sharedModelsBadge: 'SHARED',
      login: 'Sign in now',
      logout: 'Sign out',
      deposits: 'Key deposits',
      depositAdd: 'Deposit an idle key to earn',
      depositGroup: 'Group',
      depositRejected: 'Key failed the live probe: invalid credential, or its provider does not accept deposits',
      depositKeys: 'Keys (one per line)',
      depositSubmit: 'Deposit',
      depositTitle: 'Deposit Credential',
      depositIntro: 'Deposit your API key to TokenBank — remaining temporary quota converts to permanent credit.',
      depositIntro1: '1. Weekly-reset quota about to expire and still unused? Escrow it to the platform for permanent balance (like a bank deposit)',
      depositIntro2: '2. When balance is sufficient, escrowed API keys are called first, speeding up the platform token-pool and balance turnover (like a bank withdrawal)',
      depositIntro3: '3. Once converted to balance, switch among the model list TokenBank provides automatically',
      depositIntro4: '4. If your TokenBank balance runs out, your own key is withdrawn so you can keep going',
      depositIntro5: '5. TokenBank routes automatically — no more frequent model switching due to quota limits',
      depositGroup: 'Group',
      depositRejected: 'Key failed the live probe: invalid credential, or its provider does not accept deposits',
      depositEmpty: 'No deposited keys yet',
      depositRemove: 'Remove',
      depositStatBalance: 'Account balance',
      depositStatEarned: 'Escrow earnings',
      depositStatKeys: 'Hosted keys',
      depositStatEarnedHint: 'When your escrowed keys are consumed: amount×(1+escrow rate) is credited to your balance (interest included)',
      depositStatEarnedHintRate: 'When your escrowed keys are consumed: amount×{rate} is credited to your balance (interest included)',
      depositStatKeysHint: 'Yours / platform total',
      depositSubmitNow: 'Deposit now',
      recharge: 'Recharge',
      rechargeAmount: 'Package',
      addModel: 'Add to model list',
      modelAdded: 'Added to the model list (TokenBank)',
      modelConflict: 'The model list changed elsewhere; confirm in Settings → Models',
      lowBalance: 'Low balance detected',
      goRecharge: 'Recharge',
      keyCopied: 'Key copied',
      error: 'Something went wrong',
      retry: 'Retry',
      freeModelsEntry: 'TokenBank free models',
      authOverlayTitle: 'TokenBank account',
      lowBalanceTitle: 'Low balance detected — chat may stop working',
      lowBalanceRecharge: 'Recharge',
      dismiss: 'Got it',
      settingsDeposit: 'One-click deposit',
      depositToTokenbank: 'Deposit to TokenBank',
      depositCancel: 'Cancel deposit',
      depositCancelled: 'Deposit cancelled',
      depositPlaceholder: 'Paste the API key to deposit',
      depositDone: 'Deposited',
      keyRequired: 'Paste at least one key first',
      groupRequired: 'Pick a deposit group first (retry if the group list failed to load)',
      connectedAs: 'TokenBank connected: {email}',
      depositHint: "One-click deposit: host your API key credentials on TokenBank to convert temporary quota into permanent balance. Useful when:",
      depositCase1: "1. The weekly reset is close and quota remains unused — sell it to the platform for permanent balance (like a bank deposit)",
      depositCase2: "2. Cross-provider calls — convert to TokenBank balance and switch to the model providers TokenBank offers",
      depositCase3: "3. Deposited API keys are called by the platform first, earning deposit interest into your balance (like a bank loan)",
      depositCase4: "4. When your TokenBank balance runs short, your own API key is withdrawn and used directly",
      depositCase5: "5. TokenBank routes automatically, so you no longer need to switch models frequently due to insufficient usage",
      learnMore: 'About TokenBank →',
      dismissHint: "Don't show again",
      notConnected: 'TokenBank not signed in',
      modelLink: 'Have a key? Link manually',
      modelLinkHint: 'Paste your TokenBank access key (tb-…)',
      modelLinkAdd: 'Link',
      modelListCount: '{n} models linked',
      trade: 'Trade',
      buy: 'Buy',
      tradingTitle: 'Trade · Million-token (MT)',
      tradingIntro: 'Buy with a USD amount credited as tokens (MT) at the current price; sell any MT amount back to USD at the latest snapshot price.',
      priceNow: 'Current price',
      perMillion: 'MT / $',
      nowPrice: 'Current price',
      sellLabel: 'Amount to sell (MT)',
      sellAmountHint: 'Holdings {max} MT; converts to USD at the sell-time price',
      sellPlaceholder: 'e.g. 1000',
      colFee: 'Fee',
      marketPriceBreakdown: 'Current price',
      vsOpen: 'vs. avg',
      todayOpen: '4h ago',
      todayHigh: '4h high',
      todayLow: '4h low',
      position: 'Position',
      pnl: 'P&L',
      avgBuyPrice: 'Avg buy price',
      totalBought: 'Total bought',
      totalSold: 'Total sold',
      realizedPnl: 'Realized P&L',
      sell: 'Sell',
      tradeRecords: 'Records',
      marketTitle: 'Live market',
      priceFormula: 'Price board: current ≈ MT / $ (million tokens per US dollar); higher = tokens cheaper. Price updates every minute with recent platform usage; buys fill at the current price, sells convert back at the latest price.',
      k5min: '5-min candles',
      ma30m: '30-min MA',
      ma1h: '1-h MA',
      ma4h: '4-h MA',
      buyAmount: 'Amount to buy ($, converted at the current price)',
      sellLots: 'Sell MT amount',
      quickMax: 'Max',
      maxBuyLots: 'Up to {n} per order (balance and per-order cap, whichever is lower)',
      maxSellLots: 'Up to {n} MT',
      sellEstimate: 'Gross {g} · fee {f} · net ≈ {n}',
      lotLabel: 'Amount to buy ($)',
      avgLine: 'Avg',
      buyPriceLine: 'Avg buy',
      totalAmount: 'Amount to pay',
      gainTokens: 'You get',
      lotInvalid: 'Enter a valid buy amount.',
      buyCap: 'Exceeds the {max} buy limit.',
      buyMin: 'Each buy must be at least {min}.',
      quickAll: 'All',
      sellMin: 'Each sell must be at least 0.001 MT.',
      sellMax: 'You can sell up to {max} MT.',
      buySubmit: 'Market buy',
      sellSubmit: 'Market sell',
      buyDone: 'Buy order filled',
      sellDone: 'Sell order filled',
      buyFail: 'Buy failed',
      sellFail: 'Sell failed',
      sellNoSnapshot: 'No price snapshot yet; selling is unavailable.',
      sellBandBelow: 'The market price ({quote} MT / $) is below the sell price band ({band}); selling is paused until the band is adjusted.',
      sellBandAbove: 'The market price ({quote} MT / $) is above the sell price band ({band}); selling is paused until the band is adjusted.',
      platformPremiumBreaker: 'The platform daily sell premium budget is exhausted; selling is paused, please retry later.',
      proceedsTooSmall: 'The amount is too small: net proceeds round to zero.',
      insufficientUsd: 'Insufficient balance.',
      tradingDisabledDetail: 'Million-token trading is not enabled yet. You can trade here once it opens.',
      colTime: 'Time',
      colType: 'Type',
      colAmount: 'Traded tokens',
      colUsd: 'Trade amount',
      colPrice: 'Price (MT / $)',
      colPnl: 'PnL',
      typeBuy: 'Buy',
      typeSell: 'Sell',
      prevPage: 'Prev',
      nextPage: 'Next',
      tradingClosed: 'Trading unavailable',
      tradingCalibrating: 'Calibrating — trading paused',
      buyClosed: 'Buying temporarily closed',
      buyClosedDetail: 'The platform is under review. Buying is temporarily closed; selling tokens is unaffected.',
      loadFail: 'Failed to load market data — click to retry',
      balanceRemainder: 'Position is below the minimum sellable amount',
      // Trading leaderboard (right column of the trading sheet): ranked by volume (buy + sell), no profit figures; wording mirrors the portal
      lbTitle: 'Leaderboard',
      lbWeek: 'This week',
      lbAll: 'All-time',
      lbRank: 'Live rank',
      lbVolume: 'Volume',
      lbBuy: 'Buy',
      lbSell: 'Sell',
      lbMe: 'Me',
      lbNotQualified: 'No trades this week yet — buy or sell once to make the list',
      lbNotQualifiedAll: 'No trades yet — buy or sell once to make the list',
      lbEmpty: 'No one on the board this week yet',
      lbEmptyAll: 'No one on the board yet',
      lbClosed: 'Leaderboard is not available right now',
      lbLoading: 'Loading leaderboard…',
      lbLoadFail: 'Failed to load leaderboard',
      editNicknameTitle: 'Click to edit nickname, Enter to save',
      nicknameSaved: 'Nickname updated',
    }

    var pageT = function (key) { return key }

    async function api(action, extra) {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ action }, extra || {})),
      })
      const payload = await response.json()
      if (!payload || payload.ok !== true) {
        // 带上门户错误码(如 RATE_LIMITED),让调用方能按码给出专门文案
        const requestError = new Error((payload && payload.error) || 'request failed')
        requestError.code = payload && payload.code
        throw requestError
      }
      // status 响应带回会员身份;缓存到 tbStore,供模型菜单点击拦截做同步判断
      if (typeof payload.isMember === 'boolean') {
        // 会员模型仅可用充值本金；status 连同余额桶返回，缓存给模型菜单点击拦截使用
        var memberPatch = { isMember: payload.isMember, memberPaidBalanceNanoUSD: null }
        if (payload.account && typeof payload.account.paid_balance_nano_usd === 'number') {
          memberPatch.memberPaidBalanceNanoUSD = payload.account.paid_balance_nano_usd
        }
        tbStore.set(memberPatch)
      }
      return payload
    }

    /** nano-USD → "$1.234" (3 decimals is plenty for display). */
    function usd(nano) {
      const value = (Number(nano) || 0) / 1e9
      return '$' + value.toFixed(value >= 100 ? 2 : 3)
    }

    /** TokenBank 品牌图标:照官方 favicon.svg(web/public/favicon.svg)重绘;入口用大圆角实底(app 图标风)。 */
    function TokenBankLogo(props) {
      var size = props && props.size ? props.size : 16
      var round = props && props.round
      return h('svg', {
        viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': true,
        style: Object.assign({ display: 'block', flex: 'none' }, (props && props.style) || {}),
      },
        h('rect', { width: 64, height: 64, rx: round ? 21 : 16, fill: '#ff4f1f' }),
        h('g', { fill: '#f5f5f2', transform: round ? 'translate(0,-3.5)' : undefined },
          h('path', { d: 'M13.3 25.8L32 16.4L50.7 25.8V29.3H13.3Z' }),
          h('rect', { x: 13.3, y: 32.9, width: 12.9, height: 18.2, rx: 2.2 }),
          h('rect', { x: 37.8, y: 32.9, width: 12.9, height: 18.2, rx: 2.2 }),
          h('rect', { x: 13.3, y: 47.1, width: 37.3, height: 4, rx: 2 }),
        ),
      )
    }

    function CoinIcon(props) {
      var size = props && props.size ? props.size : 16
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        style: { display: 'block', flex: 'none' },
      },
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: 'M8.5 8.5h7M12 8.5V16M9.5 13.5h5' }),
      )
    }

    var cardStyle = {
      border: '1px solid var(--dsw-alias-border-l1)',
      borderRadius: 10,
      background: 'var(--dsw-alias-bg-layer-1)',
      padding: '14px 16px',
      display: 'flex', flexDirection: 'column', gap: 10,
    }
    var inputStyle = {
      height: 30, padding: '0 10px', borderRadius: 7, fontSize: 13,
      border: '1px solid var(--dsw-alias-border-l1)',
      background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
      boxSizing: 'border-box', width: '100%',
    }
    var buttonStyle = {
      height: 30, padding: '0 14px', borderRadius: 7, fontSize: 13, cursor: 'pointer',
      border: '1px solid var(--dsw-alias-border-l1)',
      background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
    }
    var primaryButtonStyle = Object.assign({}, buttonStyle, {
      background: '#ff4f1f',
      borderColor: '#ff4f1f',
      color: '#ffffff',
      fontWeight: 600,
    })
    var labelStyle = { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }
    // 弱化的文字链按钮：无框无底色，次级灰字
    var quietLinkStyleShared = {
      border: 'none', background: 'transparent', cursor: 'pointer', padding: '2px 4px',
      fontSize: 12, lineHeight: '20px', borderRadius: 6,
      color: 'var(--dsw-alias-label-secondary, #888)',
    }
    var errorStyle = {
      fontSize: 12, color: 'var(--dsw-alias-label-critical, #d03050)',
      whiteSpace: 'pre-wrap', wordBreak: 'break-all',
    }

    function Field(props) {
      return h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
        h('span', { style: labelStyle }, props.label),
        props.children,
      )
    }

    /* ── model-list integration ─────────────────────────────────────────── */

    var MODEL_NS = 'llm-pi-ai'
    var MODEL_ROUTE = 'tokenbank'
    var KEY_REF = 'TOKENBANK_API_KEY'

    /* ── 模块②③共享:轻量 store + shell.overlay 弹层 ───────────────────── */

    var runtimeCtx = null // apply() 注入,overlay 里 addProviderToModels 用
    var tbStore = {
      state: { authOpen: false, authMode: 'login', lowBalanceSeq: 0 , notify: null, loggedIn: null, isMember: null, memberPaidBalanceNanoUSD: null, tradingOpen: false, tradeView: null, leaderboardEnabled: null, meName: '', meAvatar: '', messagesOpen: false, unreadCount: 0},
      listeners: [],
      get: function () { return tbStore.state },
      subscribe: function (fn) {
        tbStore.listeners.push(fn)
        return function () { tbStore.listeners = tbStore.listeners.filter(function (l) { return l !== fn }) }
      },
      set: function (patch) {
        tbStore.state = Object.assign({}, tbStore.state, patch)
        tbStore.listeners.slice().forEach(function (fn) { fn() })
      },
    }

    function useTbStore() {
      var snap = React.useState(tbStore.get)
      React.useEffect(function () {
        return tbStore.subscribe(function () { snap[1](tbStore.get()) })
      }, [])
      return snap[0]
    }

    /** 输入框工具行、模型选择器左侧的紧凑入口按钮(登录态:LOGO+余额;未登录:共享模型标签)。
     * 额度用尽告警已统一走站内信(信箱角标),此处不再轮询 key-quotas。 */
    function ComposerEntry() {
      var snap = useTbStore()
      var st = React.useState(null)
      React.useEffect(function () {
        var stopped = false
        api('status').then(function (data) {
          if (stopped) return
          st[1](data); tbStore.set({ loggedIn: Boolean(data.loggedIn), portalUrl: data.portalUrl })
          // 页面刚打开时模型标签是空的,借这次 status 顺手拉一次目录补标签
          if (data.loggedIn && data.accessKey) refreshMemberTag(data.accessKey)
        }).catch(function () {})
        return function () { stopped = true }
      }, [])
      // 登录态变化(弹窗登录/退出)时刷新余额展示
      React.useEffect(function () {
        var stopped = false
        if (!snap.loggedIn) return
        api('status').then(function (data) {
          if (!stopped) st[1](data)
        }).catch(function () {})
        return function () { stopped = true }
      }, [snap.loggedIn, snap.authOpen])
      var flash = React.useState(false)
      var prev = React.useRef(false)
      React.useEffect(function () {
        if (!snap.loggedIn) { prev.current = false; return }
        // 仅「从未登录 → 登录」的跃迁触发一次;已标记过(本会话已提示)不再重亮
        if (!prev.current) {
          prev.current = true
          var seen = false
          try { seen = window.sessionStorage.getItem('tb-balance-flash-seen') === '1' } catch (e) {}
          if (!seen) {
            flash[1](true)
            try { window.sessionStorage.setItem('tb-balance-flash-seen', '1') } catch (e) {}
          }
        }
      }, [snap.loggedIn])
      var onClick = function (e) {
        flash[1](false)
        var rect = e && e.currentTarget && e.currentTarget.getBoundingClientRect()
        tbStore.set({
          authOpen: true, authMode: 'login',
          anchor: rect ? { right: rect.right, top: rect.top } : null,
        })
      }
      var data = st[0]
      var loggedIn = snap.loggedIn
      var bal = data && data.account && typeof data.account.balance_nano_usd === 'number'
        ? '$' + (data.account.balance_nano_usd / 1e9).toFixed(2) : null
      // 点击入口按钮:打开账户弹窗(站内信入口在弹窗标题行右上角)
      var handleClick = function (e) {
        onClick(e)
      }
      return h('button', {
        type: 'button',
        id: 'tb-entry-btn',
        className: (flash[0] ? 'tb-balance-flash ' : '') + (snap.authOpen ? 'tb-entry-open' : ''),
        title: pageT('composerEntry'), 'aria-label': pageT('composerEntry'),
        onClick: handleClick,
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
          height: 29, padding: '0 8px', borderRadius: 7, boxSizing: 'border-box',
          border: 'none', background: 'transparent',
          cursor: 'pointer', position: 'relative',
          marginRight: -6, // standardControls 容器 gap 12px,减半为 6px
          color: 'var(--dsw-alias-label-tertiary, #a0a3a8)', font: 'inherit',
          fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontSize: 13,
        },
      },
        loggedIn
          ? h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5 } },
              h(TokenBankLogo, { size: 16, round: true }),
              bal ? h('span', { className: 'tb-entry-bal' }, bal) : null)
          : h('span', { className: 'tb-free-tag', style: { fontSize: 11, lineHeight: '20px', padding: '0 8px', borderRadius: 999, color: '#fff', background: '#ff4f1f', fontWeight: 600, letterSpacing: 0.3 } }, pageT('sharedModelsBadge')),
      )
    }

    /** shell.overlay 轻提示:portal 到 document.body,压过设置页抽屉层级。 */
    function NotifyOverlay() {
      var snap = useTbStore()
      // 宿主风格:顶部居中深色胶囊,非阻塞,6s 自动消失,点击关闭
      React.useEffect(function () {
        if (!snap.notify) return
        var timer = window.setTimeout(function () { tbStore.set({ notify: null }) }, 6000)
        return function () { window.clearTimeout(timer) }
      }, [snap.notify && snap.notify.title, snap.notify && snap.notify.seq])
      if (!snap.notify || !ReactDOM || typeof ReactDOM.createPortal !== 'function') return null
      var n = snap.notify
      var ok = n.kind === 'success'
      var close = function () { tbStore.set({ notify: null }) }
      return ReactDOM.createPortal(
        h('div', {
          onClick: close,
          style: {
            position: 'fixed', top: 52, left: '50%', transform: 'translateX(-50%)', zIndex: 3000,
            display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer',
            maxWidth: '86vw', padding: '9px 16px', borderRadius: 10,
            background: 'rgba(30, 30, 32, 0.96)', color: '#f5f5f5',
            border: 'none',
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
            fontSize: 13, lineHeight: 1.5, pointerEvents: 'auto',
          },
        },
          h('span', { style: { flexShrink: 0, display: 'inline-flex' } },
            ok
              ? h('svg', { viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: '#34c759', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
                  h('circle', { cx: 12, cy: 12, r: 10 }), h('polyline', { points: '8 12.5 11 15.5 16 9.5' }))
              : h('svg', { viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: '#ffd60a', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
                  h('circle', { cx: 12, cy: 12, r: 10 }), h('line', { x1: 12, y1: 7.5, x2: 12, y2: 13 }), h('circle', { cx: 12, cy: 16.5, r: 0.5, fill: '#ffd60a' })),
          ),
          h('span', { style: { fontWeight: 600 } }, n.title),
          n.detail ? h('span', { style: { opacity: 0.75, fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-all' } }, n.detail) : null,
        ),
        document.body,
      )
    }

    /** 打开宿主模型设置页:优先点侧栏设置触发按钮(内容文字「设置/Settings」),兜底模拟 settings.open 快捷键。 */
    function openSettingsPage() {
      // SettingsRoot 渲染在侧栏 foot 的 settingsArea 容器里(CSS modules 哈希保留可读名),点它第一个按钮
      var area = document.querySelector('[class*="settingsArea"]')
      if (area) {
        var b = area.querySelector('button, [role="button"]')
        if (b) {
          b.click()
          // 设置区首按钮弹的是账号菜单,再点「设置」行 → 再点设置侧栏的「模型」分区
          window.setTimeout(function () {
            var items = document.querySelectorAll('[role="menuitem"], [role="menu"] button')
            for (var k = 0; k < items.length; k++) {
              var row = items[k]
              var text = (row.textContent || '').trim()
              if (/^设置/.test(text) || /^Settings/.test(text)) {
                row.click()
                window.setTimeout(function () {
                  var navs = document.querySelectorAll('[class*="settings"] nav button, [class*="section"] button, [role="tab"], [role="menuitem"]')
                  for (var m = 0; m < navs.length; m++) {
                    var tab = navs[m]
                    var tt = (tab.textContent || '').trim()
                    if (/^模型$|^Models$/.test(tt)) { tab.click(); return }
                  }
                }, 80)
                return
              }
            }
          }, 60)
          return true
        }
      }
      try {
        var opts = { code: 'Comma', key: ',', bubbles: true, cancelable: true }
        window.dispatchEvent(new KeyboardEvent('keydown', Object.assign({}, opts, { metaKey: true, altKey: true })))
        window.dispatchEvent(new KeyboardEvent('keydown', Object.assign({}, opts, { ctrlKey: true, altKey: true })))
      } catch (e) { /* ignore */ }
      return false
    }

    var RECHARGE_PACKAGES = [2000, 5000, 10000, 30000, 50000]

    /** 弹窗内嵌充值:选套餐 → 下单(微信 Native) → 弹窗内展示二维码 → 轮询到账。 */
    /** 千分位整数。 */
    function thousand(n) {
      return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    }
    /** 当前档位提示:按全站活跃用户日消耗中位数 $0.087/天 折算可用时长(2026-12-04 口径)。 */
    var RECHARGE_HINTS = { 2000: 76920000, 5000: 192300000, 10000: 384600000, 30000: 1154000000 }
    /** 档位升级专用通道提速文案:与门户会员 RPM/并发上限分档对齐。 */
    var RECHARGE_SPEEDUPS = { 2000: '2', 5000: '4', 10000: '6', 30000: '8', 50000: '10' }
    /** 首充赠 TOKEN 文案(每档位一次性,与后端 firstRechargeBonusTokens 对齐;¥20 无首充赠)。 */
    var FIRST_BONUS_LABELS = { 5000: '首充赠4,000万TOKEN', 10000: '首充赠1亿TOKEN', 30000: '首充赠4亿TOKEN' }
    /** 可用时长文案:天数向下取整到口语档位(一个月/三个月/半年/N 年半档),永不向上凑。 */
    function durationText(creditNano) {
      var months = (creditNano ? creditNano : 0) / 87000000 / 30
      if (months >= 15) {
        var years = Math.round(months / 6) / 2
        return years === Math.floor(years) ? cnNum(years) + '年' : cnNum(Math.floor(years)) + '年半'
      }
      if (months >= 4.5) return '半年'
      if (months >= 1.75) return '三个月'
      return '一个月'
    }
    /** 1~99 整数 → 中文数字(2 作「两」)。 */
    function cnNum(n) {
      var D = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九']
      if (n < 10) return D[n]
      if (n < 20) return n === 10 ? '十' : '十' + D[n % 10]
      return D[Math.floor(n / 10)] + '十' + (n % 10 ? D[n % 10] : '')
    }
    /** 充值提示:返回 [前缀, 时长文案],时长由调用方单独着色。 */
    function rechargeHint(fen, creditNano) {
      var usd = (creditNano ? creditNano / 1e9 : (fen / 100 / 6.5)).toFixed(2)
      return ['获得 $' + usd + ' ≈ 用 ', durationText(creditNano || (fen / 100 / 6.5) * 1e9)]
    }

    /** 词元数 → "1.2亿"/"3.4万"/"5000"。 */
    function humanTokens(n) {
      var v = Number(n) || 0
      if (v >= 1e8) return (v / 1e8).toFixed(v >= 1e9 ? 0 : 1) + '亿'
      if (v >= 1e4) return (v / 1e4).toFixed(v >= 1e5 ? 0 : 1) + '万'
      return String(Math.round(v))
    }


    /* ── 微信付款二维码:支付网关返回 SVG 文本,这里按可信子集解析成 h() 虚拟节点 ──
     *  不走 innerHTML、不经 <img src=data:>(宿主 CSP 未知);只放行绘图标签与几何/填充属性,
     *  属性值不得含 url()/实体之类的活性语法,任何违规整体拒绝。 */
    var QR_SVG_MAX_LENGTH = 200000
    var QR_SVG_MAX_DEPTH = 64 // 真实二维码输出深度恒为 2,防深嵌套撑爆递归
    var QR_SVG_TAGS = { svg: 1, g: 1, path: 1, rect: 1, circle: 1, title: 1 }
    var QR_SVG_ATTRS = /^(viewBox|width|height|x|y|cx|cy|rx|ry|d|fill|fill-rule|fill-opacity|stroke|stroke-width|stroke-opacity|opacity|transform|shape-rendering|preserveAspectRatio|xmlns|version)$/
    var QR_SVG_TOKEN = /<([a-zA-Z][\w:-]*)((?:\s+[a-zA-Z][\w:-]*\s*=\s*"[^"<>]*")*)\s*(\/?)>|<\/([a-zA-Z][\w:-]*)\s*>/g
    var QR_SVG_ATTR = /([a-zA-Z][\w:-]*)\s*=\s*"([^"<>]*)"/g
    function svgAttrName(name) {
      return name.replace(/-([a-z])/g, function (_m, c) { return c.toUpperCase() })
    }
    function parseQrSvg(text) {
      if (typeof text !== 'string') return null
      var src = text.trim()
      if (!src.length || src.length > QR_SVG_MAX_LENGTH || !/^<svg[\s>]/.test(src) || !src.endsWith('</svg>')) return null
      var root = null
      var stack = []
      var pos = 0
      var match
      QR_SVG_TOKEN.lastIndex = 0
      while ((match = QR_SVG_TOKEN.exec(src))) {
        var gap = src.slice(pos, match.index)
        if (gap.trim()) {
          // 标签之间只允许空白(唯一例外:<title> 里的纯文本)
          var topText = stack[stack.length - 1]
          if (!topText || topText.tag !== 'title' || /[<>]/.test(gap)) return null
          topText.text += gap
        }
        if (match[4]) {
          var top = stack.pop()
          if (!top || top.tag !== match[4]) return null
          if (stack.length) stack[stack.length - 1].children.push(top)
          else if (root) return null
          else root = top
        } else {
          var tag = match[1].toLowerCase()
          if (!Object.prototype.hasOwnProperty.call(QR_SVG_TAGS, tag)) return null
          if (!stack.length && (root || tag !== 'svg')) return null
          if (stack.length && stack[stack.length - 1].tag === 'title') return null
          var attrs = {}
          var am
          QR_SVG_ATTR.lastIndex = 0
          while ((am = QR_SVG_ATTR.exec(match[2]))) {
            if (!QR_SVG_ATTRS.test(am[1])) return null
            if (am[1] === 'xmlns') { if (am[2] !== 'http://www.w3.org/2000/svg') return null }
            else if (/[&(){}:;<>\\]/.test(am[2])) return null
            attrs[svgAttrName(am[1])] = am[2]
          }
          var item = { tag: tag, attrs: attrs, children: [], text: '' }
          if (!match[3]) {
            if (stack.length >= QR_SVG_MAX_DEPTH) return null
            stack.push(item)
          }
          else if (stack.length) stack[stack.length - 1].children.push(item)
          else root = item
        }
        pos = match.index + match[0].length
      }
      if (stack.length || pos !== src.length || !root || root.tag !== 'svg') return null
      return qrSvgToVdom(root, 'qr')
    }
    function qrSvgToVdom(node, path) {
      var attrs = Object.assign({ key: path }, node.attrs)
      if (path === 'qr') {
        // 根节点撑满白色容器;模块颜色不继承主题,固定黑色保证任何主题下可识别
        attrs.width = '100%'
        attrs.height = '100%'
        attrs.style = { display: 'block', width: '100%', height: '100%', fill: '#000' }
      }
      if (node.tag === 'title') return h('title', attrs, node.text)
      return h(node.tag, attrs, node.children.map(function (kid, i) { return qrSvgToVdom(kid, path + '.' + i) }))
    }
    function sleep(ms) {
      return new Promise(function (r) { setTimeout(r, ms) })
    }
    var PENDING_ORDER_KEY = 'dsh-tokenhub/pending-order'
    var RECHARGE_POLL_MS = 3000
    var RECHARGE_WAIT_MS = 35 * 60 * 1000 // 订单有效期 30 分钟,留余量等服务端返回 expired

    var RECHARGE_PICKED_KEY = 'dsh-tokenhub/recharge-picked-index'
    function peekRechargePickIndex() {
      try { return parseInt(localStorage.getItem(RECHARGE_PICKED_KEY) || '0', 10) || 0 } catch (e8) { return 0 }
    }
    function bumpRechargePickIndex() {
      // 每次进入充值面板轮换一次默认档位:只在挂载 effect 里取号一次,
      // 存原始计数(不取模),实际档位列表以服务端返回为准(可能过滤掉某些档)
      var idx = peekRechargePickIndex()
      try { localStorage.setItem(RECHARGE_PICKED_KEY, String(idx + 1)) } catch (e8b) {}
      return idx
    }

    function InlineRecharge(props) {
      // 默认档位:每次进入轮换一次(渲染体只读计数,不递增;档位列表未回来前按 RECHARGE_PACKAGES 兜底)
      var picked = React.useState(RECHARGE_PACKAGES[peekRechargePickIndex() % RECHARGE_PACKAGES.length])
      var busy = React.useState(false)
      var err = React.useState('')
      var packs = React.useState(null) // [{fen, usd, tokens}]
      function pickedCredit(fen) {
        var list = packs && packs[0] || []
        for (var i = 0; i < list.length; i++) {
          if (list[i].fen === fen && typeof list[i].creditNano === 'number') return list[i].creditNano
        }
        return undefined
      }
      // 首充营销行:三档统一常驻展示;接口返回该档位 bonus 为 0(已首充)时整行
      // 加删除线(置灰),并把已领状态写入 localStorage,下次打开即时划线不闪现。
      var FIRST_BONUS_CLAIMED_KEY = 'dsh-tokenhub/first-bonus-claimed'
      function firstBonusClaimedFens() {
        try {
          var parsed = JSON.parse(localStorage.getItem(FIRST_BONUS_CLAIMED_KEY) || '[]')
          return Array.isArray(parsed) ? parsed : []
        } catch (e9) { return [] }
      }
      function markFirstBonusClaimed(fen) {
        var fens = firstBonusClaimedFens()
        if (fens.indexOf(fen) === -1) {
          fens.push(fen)
          try { localStorage.setItem(FIRST_BONUS_CLAIMED_KEY, JSON.stringify(fens)) } catch (e10) {}
        }
      }
      // 标签高光扫过质感:白色斜向高光从左到右周期性扫过(keyframes 需样式表,注入一次)
      function ensureTagSheenStyle() {
        if (typeof document === 'undefined' || document.getElementById('tb-tag-sheen-style')) return
        var el = document.createElement('style')
        el.id = 'tb-tag-sheen-style'
        el.textContent = [
          '@keyframes tbSheen{0%{transform:translateX(-130%) skewX(-20deg)}60%,100%{transform:translateX(240%) skewX(-20deg)}}',
          '.tb-sheen-tag{position:relative;overflow:hidden}',
          '.tb-sheen-tag::after{content:"";position:absolute;top:0;left:0;width:45%;height:100%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent);animation:tbSheen 2.2s ease-in-out infinite}',
        ].join('')
        document.head.appendChild(el)
      }
      // 该档位首充是否已领:缓存即时判定;接口加载后以后端 bonus=0 为准并回写缓存
      function isFirstBonusClaimed(fen) {
        var list = packs && packs[0] || []
        for (var i = 0; i < list.length; i++) {
          if (list[i].fen === fen) {
            if (!(list[i].bonusNano > 0)) {
              markFirstBonusClaimed(fen)
              return true
            }
            return false
          }
        }
        return firstBonusClaimedFens().indexOf(fen) !== -1
      }
      function bonusLine(fen) {
        var label = FIRST_BONUS_LABELS[fen]
        if (!label) return null
        var claimed = isFirstBonusClaimed(fen)
        ensureTagSheenStyle()
        var color = claimed ? 'var(--dsw-alias-label-tertiary, #b8bcc2)' : '#ff4f1f'
        // 「首充赠」黑色弱化,突出后面的赠送数量
        var leadIdx = label.indexOf('赠')
        var lead = leadIdx >= 0 ? label.slice(0, leadIdx + 1) : ''
        var rest = leadIdx >= 0 ? label.slice(leadIdx + 1) : label
        return h('div', {
              style: {
                display: 'flex', alignItems: 'center', justifyContent: 'flex-start',
                gap: 4, fontSize: 12, lineHeight: '16px',
              },
            },
              h('span', {
                className: claimed ? undefined : 'tb-sheen-tag',
                style: {
                  background: color, color: '#fff', borderRadius: 4,
                  padding: '1px 5px', fontSize: 11, fontWeight: 700, flexShrink: 0,
                  lineHeight: '16px',
                },
              }, claimed ? '已领取' : '限时特惠'),
              claimed
                ? h('span', { style: { color: color, fontWeight: 600, lineHeight: '16px' } }, label)
                : [
                    h('span', { key: 'lead', style: { color: 'var(--dsw-alias-label-primary, #1a1a1a)', fontWeight: 600, lineHeight: '16px' } }, lead),
                    h('span', { key: 'rest', style: { color: color, fontWeight: 600, lineHeight: '16px' } }, rest),
                  ],
            )
      }
      function speedupLine(fen) {
        var speed = RECHARGE_SPEEDUPS[fen]
        if (!speed) return null
        return h('div', {
          'data-tb-recharge-speedup': '1',
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 4, fontSize: 12, lineHeight: '18px',
          },
        },
          h('span', { style: { color: 'var(--dsw-alias-label-primary, #1a1a1a)', fontWeight: 600 } },
            '升级',
            h('span', { style: { color: '#ff4f1f', fontWeight: 700 } }, '专用'),
            '通道，享'),
          h('span', { style: { color: '#ff4f1f', fontWeight: 700 } }, speed + ' 倍提速'))
      }
      var loadPacks = function (pickIdx) {
        return Promise.all([api('recharge-config').catch(function () { return null }), api('wordcoin-market').catch(function () { return null })])
          .then(function (all) {
            var config = all[0] && all[0].config
            var market = all[1] && all[1].market
            var price = market && Number(market.price_nano_usd_per_wc) // nanoUSD / 词元
            var list = (config && Array.isArray(config.packages) ? config.packages : null)
            if (!list || !list.length || !price || price <= 0) return
            var mapped = list.map(function (pk) {
              return {
                fen: Number(pk.cny_fen),
                usd: Number(pk.credit_nano_usd || 0) / 1e9,
                tokens: (Number(pk.credit_nano_usd || 0) + Number(pk.bonus_nano_usd || 0)) / price,
                // 提示行口径=基础到账 credit(不含首充赠,与「获得 $15.38」文案一致)
                creditNano: Number(pk.credit_nano_usd || 0),
                bonusNano: Number(pk.bonus_nano_usd || 0),
                firstBonusTokens: Number(pk.first_bonus_tokens || 0),
              }
            }).filter(function (pk) { return pk.fen !== 50000 })
            packs[1](mapped)
            // 轮换档位按实际列表对齐:本次进入选中的档若被服务端过滤掉了,
            // 用同一计数对列表长度取模重新落档(第 5 次进入能回到第 1 档)
            var fens = mapped.map(function (pk) { return pk.fen })
            if (fens.length && fens.indexOf(picked[0]) < 0) picked[1](fens[pickIdx % fens.length])
          })
      }
      React.useEffect(function () {
        loadPacks(bumpRechargePickIndex()).catch(function () {})
      }, [])
      // ---- 微信扫码支付:下单后在弹窗内展示二维码,轮询订单状态直到到账 ----
      var qr = React.useState(null) // { orderNo, fen, nodes }:已取到二维码的订单
      var qrFailed = React.useState('') // 取码失败的订单号(非空时在套餐视图给出重试入口)
      var waiting = React.useState('') // 等待支付中的订单号(非空时切到二维码视图)
      var waitFen = React.useState(0) // 等待支付订单的金额(分);续查时由订单接口补齐,补齐前标题不显示金额
      // 可变实例句柄:标记取消/卸载,让进行中的轮询及时停下(不用 useRef,桩 React 不记忆 ref)
      var life = React.useState(function () { return { run: null, alive: true } })[0]
      function clearPendingOrder() {
        try { localStorage.removeItem(PENDING_ORDER_KEY) } catch (e5) {}
      }
      function orderStatus(res) {
        return (res && res.order && (res.order.status || res.order.state)) || ''
      }
      function isPaidStatus(status) {
        return status === 'paid' || status === 'settled' || status === 'success'
      }
      function isDeadStatus(status) {
        return status === 'failed' || status === 'expired' || status === 'closed'
      }
      function friendlyError(e) {
        // 下单限频拒绝原因在 msg 尾部（服务端以 "(reason=xxx)" 形式附带，见 index.js:731），
        // 映射为友好文案，未识别回退服务端原文。
        var msg = String((e && e.message) || e)
        if (/too_many_pending_orders/.test(msg)) msg = pageT('orderTooManyPending')
        else if (/order_create_too_frequent/.test(msg)) msg = pageT('orderCreateTooFrequent')
        return msg
      }
      var onPaid = async function () {
        clearPendingOrder()
        qr[1](null); waiting[1](''); qrFailed[1](''); err[1]('')
        await loadPacks(peekRechargePickIndex()) // 首充到账后刷新,隐藏对应档位营销行
        if (typeof props.onPaid === 'function') props.onPaid()
      }
      // 取码最多 3 次:服务端到支付网关偶发超时(回 502),稍后重试即可恢复
      var fetchQrNodes = async function (orderNo, run) {
        var lastErr = null
        for (var attempt = 0; attempt < 3; attempt++) {
          if (attempt > 0) await sleep(600 * attempt)
          if (run.cancelled || !life.alive) return null
          try {
            var res = await api('recharge-qrcode', { orderNo: orderNo })
            var nodes = parseQrSvg(res && res.svg)
            if (nodes) return nodes
            lastErr = new Error('invalid qrcode svg')
          } catch (e1) {
            if (e1 && /^QR_HTTP_4\d\d$/.test(String(e1.code)) && e1.code !== 'QR_HTTP_408' && e1.code !== 'QR_HTTP_429') { e1.nonRetryable = true; throw e1 }
            lastErr = e1
          }
        }
        throw lastErr || new Error('qrcode unavailable')
      }
      // 等待某订单支付:展示二维码并轮询,直到到账 / 失效 / 取消 / 超时
      var waitOrder = async function (orderNo, fen) {
        if (life.run) life.run.cancelled = true // 新 run 接管,旧 run 在下一检查点退出
        var run = { cancelled: false }
        life.run = run
        waitFen[1](fen > 0 ? fen : 0)
        waiting[1](orderNo); busy[1](true); err[1](''); qrFailed[1]('')
        try {
          var first = await api('recharge-order', { orderNo: orderNo }).catch(function () { return null })
          if (run.cancelled || !life.alive) return
          var s0 = orderStatus(first)
          if (!(fen > 0)) fen = Number(first && first.order && first.order.cny_fen) || 0
          waitFen[1](fen > 0 ? fen : 0)
          if (isPaidStatus(s0)) { await onPaid(); return }
          if (isDeadStatus(s0)) { clearPendingOrder(); err[1](pageT('rechargeExpired')); return }
          var nodes
          try {
            nodes = await fetchQrNodes(orderNo, run)
          } catch (e3) {
            if (run.cancelled || !life.alive) return
            if (e3 && e3.nonRetryable) {
              // 订单本身不可扫码(如旧版宿主按旧渠道建出的订单、订单已关闭):清掉续查标记,直接让用户重新下单
              clearPendingOrder(); qrFailed[1](''); err[1](pageT('rechargeQrUnavailable'))
              return
            }
            qrFailed[1](orderNo)
            err[1](pageT('rechargeQrFailed'))
            return
          }
          if (!nodes || run.cancelled || !life.alive) return
          qr[1]({ orderNo: orderNo, fen: fen || picked[0], nodes: nodes })
          var started = Date.now()
          var deadline = started + RECHARGE_WAIT_MS
          while (Date.now() < deadline) {
            // 前 2 分钟 3s 一查,之后退避到 10s(订单有效期 30 分钟)
            await sleep(Date.now() - started > 120000 ? 10000 : RECHARGE_POLL_MS)
            if (run.cancelled || !life.alive) return
            var res = await api('recharge-order', { orderNo: orderNo }).catch(function () { return null })
            if (run.cancelled || !life.alive) return
            var status = orderStatus(res)
            if (isPaidStatus(status)) { await onPaid(); return }
            if (isDeadStatus(status)) { clearPendingOrder(); err[1](pageT('rechargeExpired')); return }
          }
          err[1](pageT('rechargePending'))
        } catch (e2) {
          if (!run.cancelled && life.alive) err[1](friendlyError(e2))
        } finally {
          if (life.run === run) {
            life.run = null
            if (life.alive && !run.cancelled) { qr[1](null); waiting[1](''); busy[1](false); waitFen[1](0) }
          }
        }
      }
      // 重开弹窗/重载后:续查上次未完结的订单(下单时已写入 localStorage)
      React.useEffect(function () {
        life.alive = true
        var saved = null
        try { saved = localStorage.getItem(PENDING_ORDER_KEY) } catch (e6) {}
        if (saved) waitOrder(saved, 0).catch(function () {})
        return function () {
          life.alive = false // 关闭弹窗即停轮询,下次打开再续查
          if (life.run) life.run.cancelled = true
        }
      }, [])
      var pay = async function () {
        // 下单阶段就登记为当前 run:服务端同步向网关下单最长要等 20s,期间可取消
        var createRun = { cancelled: false }
        if (life.run) life.run.cancelled = true
        life.run = createRun
        busy[1](true); err[1]('')
        var orderNo
        var fen = 0
        try {
          // 支付方式由宿主固定为微信(pay_channel=wechat),这里只传金额
          var created = await api('recharge-create', { body: { cny_fen: picked[0] } })
          var od = created && (created.order || created)
          orderNo = created && (created.orderNo || od && (od.order_no || od.orderNo || od.no))
          if (!orderNo) throw new Error('no order no')
          fen = Number(od && od.cny_fen) || 0
        } catch (e2) {
          if (life.run === createRun) life.run = null
          busy[1](false)
          err[1](friendlyError(e2))
          return
        }
        if (createRun.cancelled || !life.alive) return // 已取消/弹窗已关:该单留给服务端过期,不进二维码视图
        try { localStorage.setItem(PENDING_ORDER_KEY, orderNo) } catch (e4) {}
        await waitOrder(orderNo, fen)
      }
      var cancelWaiting = function () {
        if (life.run) life.run.cancelled = true
        clearPendingOrder()
        qr[1](null); waiting[1](''); busy[1](false); err[1](''); waitFen[1](0)
      }
      var retryQr = function () {
        waitOrder(qrFailed[0], 0).catch(function () {})
      }
      var goSite = function () {
        api('open-external', { url: (tbStore.state.portalUrl || 'https://bank.skillpie.cn') + '/' }).catch(function () {})
      }
      var secondaryButtonStyle = Object.assign({}, buttonStyle, { justifyContent: 'center', flex: '1 1 0' })
      if (waiting[0]) {
        var qfen = waitFen[0]
        return h('div', {
          'data-tb-recharge': 'qr',
          style: { display: 'flex', flexDirection: 'column', gap: 8, padding: 0 },
        },
          h('div', { style: { fontWeight: 700, fontSize: 13, textAlign: 'center' } },
            pageT('rechargeQrTitle').replace(/\s*\{amount\}/, qfen > 0 ? ' ¥' + (qfen / 100).toFixed(2) : '')),
          // 二维码放白底盒子:黑码浅底不随深色主题反转(微信识别要求),四周留静区
          h('div', {
            'data-tb-recharge-qr': '1',
            style: {
              width: 168, height: 168, padding: 10, margin: '0 auto', boxSizing: 'border-box',
              background: '#fff', borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2, #c9ccd1)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            },
          }, qr[0] && qr[0].nodes
            ? qr[0].nodes
            : h('div', { style: { fontSize: 12, color: '#888' } }, pageT('rechargeQrLoading'))),
          h('div', { style: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary, #888)', textAlign: 'center' } },
            pageT('rechargeQrHint')),
          h('button', { type: 'button', style: secondaryButtonStyle, onClick: cancelWaiting }, pageT('rechargeCancel')),
        )
      }
      return h('div', {
        style: { display: 'flex', flexDirection: 'column', gap: 8, padding: 0 },
      },
        // 首充营销行:随选中档位单行展示,已领档位置灰
        bonusLine(picked[0]),
        h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
          (packs[0] || [
            { fen: 2000 }, { fen: 5000 }, { fen: 10000 }, { fen: 30000 },
          ]).map(function (pk) {
            var label = '¥' + (pk.fen / 100)
            return h('button', {
              key: pk.fen, type: 'button',
              style: Object.assign({}, buttonStyle, {
                flex: '1 1 calc(50% - 6px)', justifyContent: 'center',
                fontWeight: picked[0] === pk.fen ? 700 : 400,
                borderColor: picked[0] === pk.fen ? '#ff4f1f' : 'var(--dsw-alias-border-l2, #c9ccd1)',
                color: picked[0] === pk.fen ? '#ff4f1f' : undefined,
              }),
              onClick: function () { picked[1](pk.fen) },
            }, label)
          })),
        speedupLine(picked[0]),
        err[0] && !busy[0] ? h('div', { style: errorStyle }, err[0]) : null,
        // 取码失败:原地重试,或去官网充值(不再打开外部收银台)
        qrFailed[0] && !busy[0]
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              h('button', { type: 'button', style: secondaryButtonStyle, onClick: retryQr }, pageT('rechargeQrRetry')),
              h('button', { type: 'button', style: secondaryButtonStyle, onClick: goSite }, pageT('rechargeGoSite')),
              h('button', { type: 'button', style: Object.assign({}, quietLinkStyleShared, { alignSelf: 'center' }), onClick: cancelWaiting }, pageT('rechargeCancelOrder')),
            )
          : null,
        h('div', {
          style: {
            padding: 10, borderRadius: 8,
            border: '1px solid var(--dsw-alias-border-l1)',
            background: 'var(--dsw-alias-bg-layer-1, #f7f7f8)',
          },
        },
          h('div', { style: { fontWeight: 700, fontSize: 13, marginBottom: 6 } }, '价格对比'),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 } },
            (function () {
              // 三家统一按当前所选档位的 CNY 面额折算可买 TOKEN(各家单价不同):
              // TokenBank 用真实 credit(含赠送),OpenAI/Anthropic 与中转站按其 $ 单价换算
              var cny = picked[0] / 100
              // TokenBank 官方口径:¥100 = 3.8亿 TOKEN(RECHARGE_HINTS 锚点,与提示行一致)
              var tbTokens = RECHARGE_HINTS[picked[0]] || Math.round(cny * 3.846e6) // 兜底:¥1≈384.6万 TOKEN
              // 同样的人民币,其他厂商按其 $ 单价折算出美元,再按 TokenBank 单价折 TOKEN:
              // tokens = (cny / price_cny_per_usd) * (tbTokens / usd_of_this_pack)
              var usdOfPack = cny / 6.5
              var vendorTokens = (cny / 7.25) / usdOfPack * tbTokens   // $1=¥7.25
              var relayTokens = (cny / 7.8) / usdOfPack * tbTokens     // 中转站 $1≈¥7.8
              return [
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                  h('span', { style: { display: 'flex', alignItems: 'center', gap: 4 } },
                    h('span', { style: { fontWeight: 700 } }, 'TokenBank'),
                    h('span', { style: { background: '#ff4f1f', color: '#fff', borderRadius: 4, padding: '1px 5px', fontSize: 11, fontWeight: 700 } }, '最优惠')),
                  h('span', null, humanTokens(tbTokens) + ' TOKEN')),
                h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
                  h('span', null, 'OpenAI/Anthropic 等'),
                  h('span', null, humanTokens(vendorTokens) + ' TOKEN')),
                h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
                  h('span', null, '国内中转站均价'),
                  h('span', null, humanTokens(relayTokens) + ' TOKEN')),
              ]
            })()),
          ),
        ensureTagSheenStyle(),
        h('button', {
          // 复用「限时特惠」标签的高光扫过效果(样式表由 ensureTagSheenStyle 注入)
          type: 'button', className: 'tb-sheen-tag',
          style: Object.assign({}, primaryButtonStyle, { justifyContent: 'center' }),
          disabled: busy[0], onClick: pay,
        }, busy[0] ? pageT(waiting[0] ? 'rechargeWaiting' : 'rechargeCreating') : (function () {
          // 按钮文案带出可获得的词元总量:基础词元用 RECHARGE_HINTS 锚点(固定口径,与提示行/价格对比一致;
          // 接口折算的 pk.tokens 随行情价波动不可靠),叠加首充赠,如「立即获得3.8亿TOKEN」「立即获得16亿TOKEN」
          var base = RECHARGE_HINTS[picked[0]]
          if (base == null) {
            var list0 = packs && packs[0] || []
            for (var j = 0; j < list0.length; j++) {
              if (list0[j].fen === picked[0] && list0[j].tokens > 0) { base = list0[j].tokens; break }
            }
          }
          if (base != null) {
            var fb = 0
            var list = packs && packs[0] || []
            for (var i = 0; i < list.length; i++) {
              if (list[i].fen === picked[0]) {
                // bonusNano=0 表示该档首充已领(营销行置灰口径一致),不再叠加首充赠
                fb = list[i].bonusNano > 0 ? (Number(list[i].firstBonusTokens) || 0) : 0
                break
              }
            }
            return '立即获得' + humanTokens(base + fb) + 'TOKEN'
          }
          return pageT('rechargePay')
        })()),
        // 下单中(尚未进入二维码视图)也可取消:停等并回到套餐视图
        busy[0] && !waiting[0] ? h('button', { type: 'button', style: secondaryButtonStyle, onClick: cancelWaiting }, pageT('rechargeCancel')) : null,
      )
    }

    /**
     * 可编辑昵称:点击文字变输入框,回车(或失焦)保存,Esc 取消。
     * 保存走 profile-update(门户 PUT /me),成功后弹轻提示。
     */
    function EditableNickname(props) {
      var value = React.useState(props.name || '')
      var editing = React.useState(false)
      var busy = React.useState(false)
      var inputRef = React.useRef(null)
      React.useEffect(function () {
        if (editing[0] && inputRef.current) { inputRef.current.focus(); inputRef.current.select() }
      }, [editing[0]])
      var cancel = function () { editing[1](false); value[1](props.name || '') }
      var commit = async function () {
        var next = value[0].trim()
        if (!next || next === (props.name || '')) { cancel(); return }
        busy[1](true)
        try {
          await api('profile-update', { displayName: next })
          busy[1](false); editing[1](false)
          tbStore.set({ notify: { kind: 'success', title: pageT('nicknameSaved'), detail: next } })
        } catch (e10) {
          busy[1](false)
          tbStore.set({ notify: { kind: 'error', title: String(e10.message || e10), detail: '' } })
        }
      }
      if (!editing[0]) {
        return h('span', {
          className: 'tb-nick', title: pageT('editNicknameTitle'),
          style: {
            fontSize: 13, fontWeight: 600, cursor: 'text', borderRadius: 4,
            display: 'inline-flex', alignItems: 'center', gap: 4, height: 24, lineHeight: '24px',
          },
          onClick: function (e) { e.stopPropagation(); value[1](props.name || ''); editing[1](true) },
        },
          props.name || props.email || '',
          // hover 时显示铅笔图标提示可编辑(用 CSS 类控制显隐,避免内联样式无法写 :hover)
          h('svg', {
            className: 'tb-nick-pen', viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor',
            'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
            style: { display: 'block', flexShrink: 0, opacity: 0, transition: 'opacity .12s' },
          },
            // lucide "pencil":笔身 + 笔尖分割线
            h('path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z' }),
            h('path', { d: 'm15 5 4 4' })))
      }
      return h('input', {
        ref: inputRef, value: value[0], maxLength: 64, disabled: busy[0],
        onClick: function (e) { e.stopPropagation() },
        onChange: function (e) { value[1](e.target.value) },
        onKeyDown: function (e) {
          if (e.key === 'Enter') commit()
          else if (e.key === 'Escape') cancel()
        },
        onBlur: function () { if (!busy[0]) commit() },
        style: {
          height: 22, width: 130, fontSize: 13, fontWeight: 600, padding: '0 6px',
          borderRadius: 5, boxSizing: 'border-box', outline: 'none',
          border: '1px solid #ff4f1f', background: 'var(--dsw-alias-bg-base)',
          color: 'var(--dsw-alias-label-primary)',
        },
      })
    }

    /** 侧栏底部长驻块:完整展示 logo/账号/余额/托管充值/获取免费模型,无卡片框。 */
    /** 站内信正文渲染:只放行 <a href="...">文本</a> 一种标签为可点击链接,
     * 其余内容全部按纯文本转义(React 默认转义),不拆行、保持一段文本。 */
    function renderNotificationBody(body) {
      var text = String(body || '')
      var pattern = /<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g
      var children = []
      var last = 0
      var m
      var key = 0
      while ((m = pattern.exec(text)) !== null) {
        if (m.index > last) children.push(text.slice(last, m.index))
        children.push(h('a', {
          href: m[1],
          target: '_blank', rel: 'noreferrer noopener',
          style: { color: '#ff4f1f', textDecoration: 'none', fontWeight: 600 },
          onClick: function (event) { event.stopPropagation() },
        }, m[2]))
        last = m.index + m[0].length
        key++
      }
      if (last < text.length) children.push(text.slice(last))
      return children.length ? children : text
    }

    /** 消息时间:固定 MM/dd HH:mm 口径,两位补零(不随语言变化)。 */
    function formatMessageTime(ms) {
      var d = new Date(Number(ms) || 0)
      var p = function (n) { return ('0' + n).slice(-2) }
      return p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
    }

    /** 消息列表标题:优先服务端标题;存量无标题行降级为正文纯文本前 24 字。 */
    function messageTitle(item) {
      if (item && item.title) return String(item.title)
      var text = String((item && item.body) || '').replace(/<a\s+href="[^"]*"[^>]*>([\s\S]*?)<\/a>/g, '$1').replace(/<[^>]+>/g, '')
      return text.length > 24 ? text.slice(0, 24) + '…' : text
    }

    /** 消息摘要:剥掉 <a> 标签取纯文本前 60 字,列表第二行用。 */
    function messageExcerpt(body) {
      var text = String(body || '').replace(/<a\s+href="[^"]*"[^>]*>([\s\S]*?)<\/a>/g, '$1').replace(/<[^>]+>/g, '')
      return text.length > 60 ? text.slice(0, 60) + '…' : text
    }

    /** 账户弹窗标题行右上角的站内信入口:信箱图标 + 未读角标(>99 显示 99+),
     * 挂载时拉一次未读数;点击打开消息列表弹窗。 */
    function MessagesButton() {
      // 未读数放在全局 store:详情页标已读时本地减 1,弹窗关闭时再与服务端对账
      var snap = useTbStore()
      var wasOpen = React.useRef(false)
      React.useEffect(function () {
        if (snap.messagesOpen) { wasOpen.current = true; return }
        if (wasOpen.current) wasOpen.current = false
        var stopped = false
        api('notifications-unread-count').then(function (res) {
          if (!stopped) tbStore.set({ unreadCount: Number(res && res.count) || 0 })
        }).catch(function () {})
        return function () { stopped = true }
      }, [snap.messagesOpen])
      var count = snap.unreadCount || 0
      return h('button', {
        type: 'button',
        title: pageT('messagesTitle'), 'aria-label': pageT('messagesTitle'),
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, alignSelf: 'center',
          height: 24, lineHeight: '24px', padding: 0, borderRadius: 6, border: 'none', background: 'transparent',
          font: 'inherit', cursor: 'pointer', color: 'var(--dsw-alias-label-secondary, #999)',
        },
        onClick: function (e) { e.stopPropagation(); tbStore.set({ messagesOpen: true }) },
      },
        h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: { display: 'block', flexShrink: 0 } },
          h('rect', { x: 3, y: 6, width: 18, height: 14, rx: 2 }),
          h('path', { d: 'M3 8l9 6 9-6' })),
        // 未读数放在信封右侧(同一行),不再叠在右上角
        count > 0 ? h('span', {
          style: {
            display: 'block', flexShrink: 0, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999, background: '#ff8a00', color: '#fff',
            fontSize: 11, fontWeight: 600, lineHeight: '18px', textAlign: 'center', boxSizing: 'border-box',
            fontVariantNumeric: 'tabular-nums',
          },
        }, count > 99 ? '99+' : count) : null,
      )
    }

    /** 用户反馈弹窗:收集反馈类型与详细描述,提交人身份由门户从会话补齐后推送飞书卡片。
     *  交互与官网 PortalFeedbackDialog 一致:类型必选、描述 1~2000 字、提交后展示成功态。 */
    function FeedbackModal(props) {
      var FEEDBACK_TYPES = ['bug', 'feature', 'experience', 'other']
      var FEEDBACK_MAX = 2000
      var typeText = React.useState('')
      var contentText = React.useState('')
      var busy = React.useState(false)
      var err = React.useState('')
      var done = React.useState(false)
      var trimmed = contentText[0].trim()
      var canSubmit = FEEDBACK_TYPES.indexOf(typeText[0]) >= 0 && trimmed.length > 0 && trimmed.length <= FEEDBACK_MAX
      var submit = async function () {
        if (!canSubmit || busy[0]) return
        busy[1](true); err[1]('')
        try {
          await api('feedback-submit', { type: typeText[0], content: trimmed })
          done[1](true)
        } catch (e) {
          // 门户限流返回 HTTP 429,数值错误码落在 429xxx
          var code = Number(e && e.code) || 0
          err[1](code >= 429000 && code < 430000 ? pageT('feedbackTooFrequent') : pageT('feedbackFailed'))
        } finally {
          busy[1](false)
        }
      }
      var labelStyle = { fontSize: 12, fontWeight: 600, marginBottom: 4 }
      var fieldStyle = {
        width: '100%', boxSizing: 'border-box', padding: '7px 9px', fontSize: 13, borderRadius: 8,
        border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)', font: 'inherit',
      }
      return h(TradeSubModal, { title: pageT('feedbackTitle'), onClose: props.onClose, width: 420 },
        done[0]
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              h('div', { style: { fontSize: 13, lineHeight: 1.6, padding: '10px 12px', borderRadius: 8, background: 'rgba(34,160,74,0.10)', color: '#22a04a' } },
                h('div', { style: { fontWeight: 700 } }, pageT('feedbackSuccessTitle')),
                h('div', null, pageT('feedbackSuccessDesc'))),
              h('button', {
                type: 'button', onClick: props.onClose,
                style: Object.assign({}, primaryButtonStyle, { justifyContent: 'center', width: '100%' }),
              }, pageT('close')))
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } }, pageT('feedbackDesc')),
              h('div', null,
                h('div', { style: labelStyle }, pageT('feedbackTypeLabel')),
                h('select', {
                  value: typeText[0], disabled: busy[0], 'aria-label': pageT('feedbackTypeLabel'),
                  onChange: function (e) { typeText[1](e.target.value) },
                  style: Object.assign({}, fieldStyle, { height: 32, padding: '0 8px' }),
                },
                  [h('option', { value: '', key: '', disabled: true }, pageT('feedbackTypePlaceholder'))]
                    .concat(FEEDBACK_TYPES.map(function (t) {
                      return h('option', { value: t, key: t }, pageT('feedbackType' + t.charAt(0).toUpperCase() + t.slice(1)))
                    })))),
              h('div', null,
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } },
                  h('span', { style: labelStyle }, pageT('feedbackContentLabel')),
                  h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary, #888)', fontVariantNumeric: 'tabular-nums' } },
                    pageT('feedbackCount').replace('{count}', String(trimmed.length)).replace('{max}', String(FEEDBACK_MAX)))),
                h('textarea', {
                  value: contentText[0], disabled: busy[0], rows: 6, maxLength: FEEDBACK_MAX * 2,
                  placeholder: pageT('feedbackContentPlaceholder'), 'aria-label': pageT('feedbackContentLabel'),
                  onChange: function (e) { contentText[1](e.target.value) },
                  style: Object.assign({}, fieldStyle, { height: 'auto', resize: 'vertical', minHeight: 110, lineHeight: 1.6 }),
                })),
              err[0] ? h('div', { style: { fontSize: 12, color: '#d54941' } }, err[0]) : null,
              h('div', { style: { fontSize: 12, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary, #888)' } }, pageT('feedbackPrivacyHint')),
              h('button', {
                type: 'button', disabled: !canSubmit || busy[0], onClick: submit,
                style: Object.assign({}, primaryButtonStyle, {
                  justifyContent: 'center', width: '100%',
                  opacity: canSubmit && !busy[0] ? 1 : 0.5, cursor: canSubmit && !busy[0] ? 'pointer' : 'default',
                }),
              }, busy[0] ? '…' : pageT('feedbackSubmit'))))
    }

    /** 消息列表弹窗:分页查看全部消息(含已读,时间倒序);点某封进详情并标记已读。
     * 材质与其他弹层一致;正文复用 renderNotificationBody 的 <a> 白名单渲染。 */
    function MessagesOverlay() {
      var snap = useTbStore()
      var items = React.useState([])
      var total = React.useState(0)
      var loading = React.useState(false)
      var err = React.useState('')
      var detail = React.useState(null)
      var feedbackOpen = React.useState(false)
      var listRef = React.useRef(null)
      var PAGE_SIZE = 10
      // 列表高度固定:卡片高度固定,列表区域内部滚动,滚到底部附近时追加下一页
      var loadMore = React.useCallback(function () {
        if (loading[0] || items[0].length >= total[0]) return
        var cursor = items[0].length
        loading[1](true)
        api('notifications-list', { page: Math.floor(cursor / PAGE_SIZE) + 1, page_size: PAGE_SIZE }).then(function (res) {
          var incoming = (res && res.items) || []
          total[1](Number(res && res.total) || 0)
          items[1](function (prev) {
            // 按游标去重:新增消息导致偏移时避免重复行
            var seen = {}
            prev.forEach(function (it) { seen[it.id] = true })
            return prev.concat(incoming.filter(function (it) { return !seen[it.id] }))
          })
        }).catch(function (e) {
          err[1](String((e && e.message) || e))
        }).then(function () {
          loading[1](false)
        })
      }, [loading[0], items[0], total[0]])
      React.useEffect(function () {
        if (!snap.messagesOpen) return
        // 每次打开重置为首页
        items[1]([]); total[1](0); detail[1](null); err[1]('')
        var stopped = false
        loading[1](true)
        api('notifications-list', { page: 1, page_size: PAGE_SIZE }).then(function (res) {
          if (stopped) return
          items[1]((res && res.items) || [])
          total[1](Number(res && res.total) || 0)
        }).catch(function (e) {
          if (!stopped) err[1](String((e && e.message) || e))
        }).then(function () {
          if (!stopped) loading[1](false)
        })
        return function () { stopped = true }
      }, [snap.messagesOpen])
      if (!snap.messagesOpen || !runtimeCtx) return null
      var close = function () { tbStore.set({ messagesOpen: false }) }
      var openDetail = function (item) {
        detail[1](item)
        if (!item.read) {
          // 本地先标已读(角标即时消失),服务端失败不回滚(下次打开会重试)
          var next = items[0].map(function (it) { return it.id === item.id ? Object.assign({}, it, { read: true }) : it })
          items[1](next)
          // 同步扣减信封角标(不低于 0)
          tbStore.set({ unreadCount: Math.max(0, (tbStore.state.unreadCount || 0) - 1) })
          api('notification-read', { id: item.id }).catch(function () {})
        }
      }
      var onListScroll = function (e) {
        var el = e.currentTarget
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) loadMore()
      }
      var muted = 'var(--dsw-alias-label-secondary, #888)'
      var rowStyle = {
        display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', boxSizing: 'border-box',
        borderRadius: 8, border: 'none', background: 'transparent', cursor: 'pointer', font: 'inherit',
        color: 'inherit',
      }
      var hintStyle = { textAlign: 'center', padding: '18px 0', color: muted, fontSize: 12 }
      var hasMore = items[0].length < total[0]
      // 显式构造 children 数组,不依赖可变参数/三元在宿主中的处理差异
      var listChildren = []
      if (err[0]) listChildren.push(h('div', { style: { fontSize: 12, color: '#d54941', marginBottom: 8 } }, pageT('messagesLoadFailed') + '（' + err[0] + '）'))
      if (loading[0] && items[0].length === 0) {
        listChildren.push(h('div', { style: hintStyle }, '…'))
      } else if (!loading[0] && items[0].length === 0) {
        listChildren.push(h('div', { style: hintStyle }, pageT('messagesEmpty')))
      } else {
        listChildren.push(h('div', null,
          items[0].map(function (item) {
            return h('button', {
              key: item.id, type: 'button', style: rowStyle,
              onClick: function () { openDetail(item) },
            },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                h('span', {
                  style: {
                    flexShrink: 0, width: 6, height: 6, borderRadius: '50%',
                    background: item.read ? 'transparent' : '#ff8a00',
                  },
                }),
                h('span', {
                  style: {
                    flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    fontSize: 13, fontWeight: 700,
                    color: item.read ? muted : 'inherit',
                  },
                }, messageTitle(item)),
                h('span', { style: { flexShrink: 0, fontSize: 11, color: muted, fontVariantNumeric: 'tabular-nums' } },
                  formatMessageTime(item.created_at_ms))),
              h('div', { style: { marginTop: 2, marginLeft: 12, fontSize: 12, color: muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                messageExcerpt(item.body)))
          })))
        if (loading[0]) listChildren.push(h('div', { style: Object.assign({}, hintStyle, { padding: '10px 0' }) }, '…'))
      }
      return h(React.Fragment, null,
      h('div', { style: { position: 'fixed', inset: 0, zIndex: 2150 } },
        h('div', { style: { position: 'fixed', inset: 0, zIndex: -1, background: 'rgba(0,0,0,0.35)' }, onClick: close }),
        h('div', {
          style: {
            position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
            width: 640, maxWidth: 'calc(100vw - 24px)', height: 400, maxHeight: 'calc(100vh - 24px)',
            display: 'flex', flexDirection: 'column',
            background: 'var(--dsw-menu-surface-fill)', backdropFilter: 'var(--dsw-menu-backdrop-filter)',
            WebkitBackdropFilter: 'var(--dsw-menu-backdrop-filter)',
            color: 'var(--dsw-alias-label-primary)',
            borderRadius: 'var(--dsw-radius-md, 10px)', padding: 16,
            border: '1px solid var(--dsw-alias-border-l1)',
            boxShadow: 'var(--dsw-elevation-prominent)',
            boxSizing: 'border-box',
          },
          onClick: function (e) { e.stopPropagation() },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexShrink: 0 } },
            detail[0]
              // 详情态：标题位置放「返回列表」按钮，与 Web 版消息弹窗保持一致
              ? h('button', {
                type: 'button', style: Object.assign({}, rowStyle, { color: '#ff4f1f', fontWeight: 600, padding: '4px 0', width: 'auto', fontSize: 14 }),
                onClick: function () { detail[1](null) },
              }, '← ' + pageT('messagesBack'))
              : h('span', { style: { fontWeight: 700, fontSize: 14 } }, pageT('messagesTitle')),
            // 关闭按钮左侧放「反馈」入口:点击进入反馈弹窗(与官网消息弹窗一致)
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 } },
              h('button', {
                type: 'button', title: pageT('feedbackButton'), 'aria-label': pageT('feedbackButton'),
                style: {
                  display: 'inline-flex', alignItems: 'center', gap: 4, height: 24, padding: '0 8px', borderRadius: 6,
                  border: '1px solid var(--dsw-alias-border-l1)', background: 'transparent', cursor: 'pointer',
                  font: 'inherit', fontSize: 12, lineHeight: '22px', color: 'var(--dsw-alias-label-primary)',
                },
                onClick: function (e) { e.stopPropagation(); feedbackOpen[1](true) },
              },
                h('svg', { viewBox: '0 0 24 24', width: 13, height: 13, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: { display: 'block', flexShrink: 0 } },
                  h('path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' })),
                pageT('feedbackButton')),
              h('button', { type: 'button', style: { border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 16, lineHeight: 1, color: 'var(--dsw-alias-label-secondary, #888)', padding: 2 }, onClick: close }, '✕'))),
          detail[0]
            ? h('div', { style: { flex: 1, minHeight: 0, overflow: 'auto' } },
                h('div', { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 } },
                  h('span', { style: { fontWeight: 700, fontSize: 14, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                    messageTitle(detail[0])),
                  h('span', { style: { flexShrink: 0, fontSize: 11, color: muted, fontVariantNumeric: 'tabular-nums' } },
                    formatMessageTime(detail[0].created_at_ms))),
                h('div', { style: { fontSize: 13, lineHeight: 1.7, marginTop: 8, wordBreak: 'break-word', whiteSpace: 'pre-wrap' } },
                  renderNotificationBody(detail[0].body)),
                detail[0].link_url ? h('div', { style: { marginTop: 8 } },
                  h('a', { href: detail[0].link_url, target: '_blank', rel: 'noreferrer noopener', style: { color: '#ff4f1f', textDecoration: 'none', fontWeight: 600, fontSize: 12 } }, pageT('messagesOpenLink'))) : null)
            : h('div', {
                ref: listRef, onScroll: onListScroll, className: 'tb-msg-scroll',
                style: { flex: 1, minHeight: 0, overflowY: 'scroll', overscrollBehavior: 'contain', scrollbarGutter: 'stable' },
              }, listChildren),
          !detail[0] && items[0].length > 0 ? h('div', {
            style: { flexShrink: 0, marginTop: 8, textAlign: 'center', fontSize: 11, color: muted, fontVariantNumeric: 'tabular-nums' },
          }, hasMore ? (items[0].length + ' / ' + total[0]) : '') : null)),
      // 反馈弹窗叠在消息弹窗之上(TradeSubModal 的层级更高)
      feedbackOpen[0] ? h(FeedbackModal, { onClose: function () { feedbackOpen[1](false) } }) : null)
    }

    function SidebarCard() {
      var snap = useTbStore()
      var st = React.useState(null)
      var flash = React.useState(null)
      var sLogoutArm = React.useState(false)
      var sLogoutTimer = { ref: null }
      var freeModelsUsed = React.useState(false)
      // 登录态变化时同步一次性入口标记(退出已清 localStorage,重登后重新出现)
      React.useEffect(function () {
        if (!snap.loggedIn) return
        try {
          freeModelsUsed[1](window.localStorage.getItem('tb-free-models-used') === '1')
        } catch (e) {}
      }, [snap.loggedIn])
      var boxRef = React.useRef(null)
      React.useEffect(function () {
        var stopped = false
        api('status').then(function (data) {
          if (!stopped) { st[1](data); tbStore.set({ loggedIn: Boolean(data.loggedIn), portalUrl: data.portalUrl }) }
        }).catch(function () {})
        var timer = setInterval(function () {
          api('status').then(function (data) { if (!stopped) st[1](data) }).catch(function () {})
        }, 60000)
        return function () { stopped = true; clearInterval(timer) }
      }, [])
      // 登录态/弹窗开合变化时立即重拉 status,侧栏即时反映登录结果
      React.useEffect(function () {
        var stopped = false
        api('status').then(function (data) {
          if (!stopped) { st[1](data); tbStore.set({ loggedIn: Boolean(data.loggedIn), portalUrl: data.portalUrl }) }
        }).catch(function () {})
        return function () { stopped = true }
      }, [snap.loggedIn, snap.authOpen])
      var openPanel = function (mode, extra) {
        tbStore.set(Object.assign({ authOpen: true, authMode: mode || snap.authMode || 'login', anchor: null }, extra || {}))
      }
      // 找到宿主模型选择器触发按钮并点开(带重试:刚接入的 provider 需要等一拍渲染)
      var openModelSwitcher = function (tries) {
        var triggers = document.querySelectorAll('button[aria-haspopup="menu"]')
        for (var q = 0; q < triggers.length; q++) {
          var lb = triggers[q].getAttribute('aria-label') || ''
          if (/选择模型|Select model/.test(lb)) { triggers[q].click(); return }
        }
        if (tries > 0) window.setTimeout(function () { openModelSwitcher(tries - 1) }, 120)
      }
      var addModels = async function () {
        var d = data
        try {
          if (!d || !d.loggedIn) d = await api('status')
          if (!d || !d.loggedIn) { openPanel('login'); return }
          var models = await api('gateway-models', { accessKey: d.accessKey })
          var list = (models && models.models) || []
          await addProviderToModels(runtimeCtx, d.baseURL || d.portalUrl || 'https://bank.skillpie.cn', { accessKey: d.accessKey, list: list, protocol: models.protocol })
          flash[1]({ text: pageT('modelLinked').replace('{n}', String(list.length)), models: true })
          window.setTimeout(function () { flash[1](null) }, 3000)
          // 不等用户点「去切换」,直接弹模型菜单
          window.setTimeout(function () { openModelSwitcher(6) }, 120)
        } catch (err) {
          tbStore.set({ notify: { kind: 'error', title: String(err.message || err), detail: '' } })
        }
      }
      var data = st[0]
      var loggedIn = snap.loggedIn
      if (!runtimeCtx) return null
      var smallBtn = Object.assign({}, buttonStyle, { height: 24, padding: '0 8px', fontSize: 12 })
      // 弱化的文字链按钮:无框无底色,次级灰字,悬停才显主色
      var quietLinkStyle = quietLinkStyleShared
      return h('div', {
        ref: boxRef,
        // 整个长驻板块作为可点击区域:点击任意位置打开账户弹窗(托管等子按钮单独 stopPropagation)
        onClick: function () { openPanel('login') },
        style: {
          cursor: 'pointer',
          margin: '4px 10px 8px', display: 'flex', flexDirection: 'column', gap: 6, width: 'calc(100% - 20px)', boxSizing: 'border-box', alignSelf: 'stretch'
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 4 } },
          h('span', {
            className: 'tb-wordmark',
            style: { fontFamily: "'Frizon','FrizonLocal',sans-serif", fontSize: 14, letterSpacing: 0.5, color: '#111111', position: 'relative', top: -1 },
          }, 'TOKENBANK'),
          loggedIn ? h('span', { style: { flex: 1 } }) : h('button', {
              type: 'button',
              style: { fontSize: 10, lineHeight: 1, padding: '3px 7px', borderRadius: 999, border: 'none', cursor: 'pointer', color: '#fff', background: '#ff4f1f', fontWeight: 600, letterSpacing: 0.3, marginLeft: 'auto' },
              onClick: function () { openPanel('login') },
            }, pageT('freeToken')),
          loggedIn ? h('span', { style: { fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } },
            data && data.account && typeof data.account.balance_nano_usd === 'number'
              ? '$' + (data.account.balance_nano_usd / 1e9).toFixed(2) : '—') : null),
        loggedIn && flash[0]
          ? h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary, #888)', textAlign: 'center' } }, flash[0].text)
          : null,
      )
    }

    /** 托管分组选项:portal-models 目录按 group_id 去重只取分组;目录为空降级 /groups。
     * 会员模型分组不接收用户托管,优先按服务端 member_model 判断（旧服务端才按名称兜底）。 */
    function fetchGroupOptions() {
      var isMemberModelGroup = function (group) {
        if (typeof group.member_model === 'boolean') return group.member_model
        return group.member_only === true
          || String(group.group_name == null ? '' : group.group_name).trim() === 'TokenBank'
      }
      var pick = function (id, label) { return { id: id, label: label } }
      return api('portal-models').then(function (res) {
        var catalog = (res && res.models) || []
        var seen = {}
        var list = []
        catalog.forEach(function (g) {
          if (!g || g.group_id == null || seen[g.group_id]) return
          seen[g.group_id] = true
          if (isMemberModelGroup(g)) return
          list.push(pick(g.group_id, String(g.group_name || ('分组 #' + g.group_id))))
        })
        if (!list.length) throw new Error('empty catalog')
        return list
      }).catch(function () {
        return api('groups').then(function (res) {
          return ((res && res.groups) || []).map(function (g) {
            return pick(g.id, String(g.name || ('分组 #' + g.id)))
          })
        })
      })
    }

    /** 原生分组选择菜单:锚点按钮下方弹出(设置页一键托管用,按钮是原生 DOM 不能走 React 状态)。 */
    function openGroupPicker(anchor, onPick) {
      if (anchor._tbGroupMenu && anchor._tbGroupMenu.parentElement) return
      var menu = document.createElement('div')
      menu.style.cssText = 'position:fixed;z-index:2200;min-width:150px;max-height:260px;overflow:auto;' +
        'background:var(--dsw-menu-surface-fill,#fff);color:var(--dsw-alias-label-primary,#111);' +
        'border:1px solid var(--dsw-alias-border-l1,#ddd);border-radius:8px;padding:4px;font-size:13px;' +
        'box-shadow:var(--dsw-elevation-prominent,0 8px 30px rgba(0,0,0,0.18));'
      var close = function () {
        anchor._tbGroupMenu = null
        if (menu.parentElement) menu.parentElement.removeChild(menu)
        document.removeEventListener('mousedown', onDoc, true)
        document.removeEventListener('keydown', onKey, true)
      }
      var onDoc = function (e) { if (!menu.contains(e.target) && e.target !== anchor) close() }
      var onKey = function (e) { if (e.key === 'Escape') close() }
      var add = function (label, id) {
        var b = document.createElement('button')
        b.type = 'button'
        b.textContent = label
        b.style.cssText = 'display:block;width:100%;text-align:left;border:none;background:transparent;cursor:pointer;padding:6px 10px;border-radius:6px;color:inherit;font-size:13px;white-space:nowrap;'
        b.addEventListener('mouseenter', function () { b.style.background = 'var(--dsw-alias-interactive-bg-subtle,#f0f0f0)' })
        b.addEventListener('mouseleave', function () { b.style.background = 'transparent' })
        b.addEventListener('click', function () { close(); if (id != null) onPick(id) })
        menu.appendChild(b)
      }
      var r = anchor.getBoundingClientRect()
      menu.style.left = Math.max(4, Math.round(r.left)) + 'px'
      menu.style.top = Math.round(r.bottom + 4) + 'px'
      anchor._tbGroupMenu = menu
      document.body.appendChild(menu)
      document.addEventListener('mousedown', onDoc, true)
      document.addEventListener('keydown', onKey, true)
      add('…', null) // 占位,列表到位后重建
      fetchGroupOptions().then(function (list) {
        if (!menu.parentElement) return
        while (menu.firstChild) menu.removeChild(menu.firstChild)
        if (!list.length) { add(pageT('depositGroup') + ': -', null); return }
        list.forEach(function (o) { add(o.label, o.id) })
      }).catch(function () {
        if (!menu.parentElement) return
        while (menu.firstChild) menu.removeChild(menu.firstChild)
        add(pageT('depositGroup') + ': -', null)
      })
    }

    /** 数量缩写:≥1亿→N亿(不足10保留1位小数),≥1万→N万,其余千分位(口径与门户总览页一致)。 */
    function tbCountText(n) {
      n = Number(n) || 0
      if (n >= 1e8) {
        var yi = n / 1e8
        return (yi >= 10 ? Math.round(yi) : Math.round(yi * 10) / 10) + '亿'
      }
      if (n >= 1e4) return Math.round(n / 1e4) + '万'
      return n.toLocaleString('en-US')
    }

    /** 全局托管弹窗:用户粘贴 API Key 托管(设置页「一键托管」不受影响)。 */
    function DepositOverlay() {
      var snap = useTbStore()
      var options = React.useState([]) // [{id, label}] 分组选择项(group_id 去重)
      var groupId = React.useState('')
      var keys = React.useState('')
      var busy = React.useState(false)
      var err = React.useState('')
      var stats = React.useState(null) // 顶部三卡片 {balanceNano, earnedNano, depositCount, platformCount, tokenText}
      React.useEffect(function () {
        if (!snap.depositOpen) return
        keys[1](''); err[1](''); busy[1](false)
        fetchGroupOptions().then(function (list) {
          options[1](list)
          if (list.length) groupId[1](String(list[0].id))
        }).catch(function () {})
        // 三卡片数据源:status(余额/托管收益/个人+平台托管数)+ wordcoin-market(≈Token 换算价)
        api('status').then(function (s) {
          if (!s || !s.loggedIn) return
          var acc = s.account || {}
          var next = {
            balanceNano: Number(acc.balance_nano_usd) || 0,
            earnedNano: Number(acc.total_earned_nano_usd) || 0,
            depositCount: Number(s.depositCount) || 0,
            platformCount: Number(s.platformCredentialCount) || 0,
            rateMicros: Number(s.depositRateMicros) || 0,
            tokenText: '',
          }
          stats[1](next)
          api('wordcoin-market').then(function (m) {
            var market = m && m.market
            if (!market) return
            // 门户口径:优先公式均价,退回现价;$/MT ÷1e3 → nanoUSD/token
            var nanoPerToken = Number(market.price_formula_avg_nano_usd) > 0
              ? Number(market.price_formula_avg_nano_usd)
              : Number(market.price_nano_usd_per_wc) / 1e3
            if (!(nanoPerToken > 0)) return
            stats[1](Object.assign({}, next, { tokenText: tbCountText(Math.round(next.balanceNano / nanoPerToken)) }))
          }).catch(function () {})
        }).catch(function () {})
      }, [snap.depositOpen])
      if (!snap.depositOpen || !runtimeCtx) return null
      var close = function () { tbStore.set({ depositOpen: false }) }
      var submit = async function () {
        var one = keys[0].trim()
        if (!one) { err[1](pageT('keyRequired')); return }
        if (!groupId[0]) { err[1](pageT('groupRequired')); return }
        var list = [one]
        busy[1](true); err[1]('')
        try {
          await api('deposits-add', { groupId: Number(groupId[0]), keys: list })
          busy[1](false)
          tbStore.set({ depositOpen: false, notify: { kind: 'success', title: pageT('depositDone'), detail: '' } })
        } catch (e) {
          busy[1](false)
          var msg = String(e.message || e)
          err[1](/validation|no_group_matched/i.test(msg) ? pageT('depositRejected') : msg)
        }
      }
      var inputStyle = {
        width: '100%', boxSizing: 'border-box', padding: '7px 9px', fontSize: 13,
        borderRadius: 8, border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1, #f7f7f8)', color: 'inherit',
      }
      // 顶部三卡片(照门户总览页,无按钮):账户余额 / 托管收益 / 托管凭证
      var statCard = function (label, value, hint) {
        return h('div', {
          key: label, style: {
            minWidth: 0, border: '1px solid var(--dsw-alias-border-l1)',
            borderRadius: 10, background: 'var(--dsw-alias-bg-layer-1)', padding: '10px 12px',
          },
        },
          h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } }, label),
          h('div', { style: { fontSize: 16, fontWeight: 700, marginTop: 4, lineHeight: 1.3, whiteSpace: 'nowrap' } }, value),
          hint ? h('div', { style: { fontSize: 11, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary, #888)', marginTop: 4 } }, hint) : null)
      }
      var st = stats[0]
      // (1+托管利率)乘数:deposit_rate_micros 按门户口径 −1e6 为利率百分点(1050590→5.059%→×1.05059)
      var earnedHint = st && st.rateMicros > 1e6
        ? pageT('depositStatEarnedHintRate').replace('{rate}', (st.rateMicros / 1e6).toFixed(5).replace(/\.?0+$/, ''))
        : pageT('depositStatEarnedHint')
      return h('div', { style: { position: 'fixed', inset: 0, zIndex: 2100 } },
        h('div', { style: { position: 'fixed', inset: 0, zIndex: -1, background: 'rgba(0,0,0,0.35)' }, onClick: close }),
        h('div', {
          style: {
            position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
            width: 640, maxWidth: 'calc(100vw - 24px)', maxHeight: '80vh', overflow: 'auto',
            background: 'var(--dsw-menu-surface-fill)', backdropFilter: 'var(--dsw-menu-backdrop-filter)',
            WebkitBackdropFilter: 'var(--dsw-menu-backdrop-filter)',
            color: 'var(--dsw-alias-label-primary)',
            borderRadius: 'var(--dsw-radius-md, 10px)', padding: 16,
            border: '1px solid var(--dsw-alias-border-l1)',
            boxShadow: 'var(--dsw-elevation-prominent)',
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 } },
            h('span', { style: { fontWeight: 700, fontSize: 14 } }, pageT('depositTitle')),
            h('button', { type: 'button', style: { border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 16, lineHeight: 1, color: 'var(--dsw-alias-label-secondary, #888)', padding: 2 }, onClick: close }, '✕')),
          st ? h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 } },
            statCard(pageT('depositStatBalance'), '$' + (st.balanceNano / 1e9).toFixed(6),
              st.tokenText ? '≈ ' + st.tokenText + ' Token' : ''),
            statCard(pageT('depositStatEarned'), '$' + (st.earnedNano / 1e9).toFixed(6), earnedHint),
            statCard(pageT('depositStatKeys'), st.depositCount + ' / ' + st.platformCount, pageT('depositStatKeysHint')),
          ) : null,
          // 表单行与三卡片同网格:select 占第 1 列(与账户余额卡等宽),input 占 2–3 列
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 } },
            h('select', {
              value: groupId[0], onChange: function (e) { groupId[1](e.target.value) },
              'aria-label': pageT('depositGroup'),
              style: Object.assign({}, inputStyle, { gridColumn: '1 / 2', minWidth: 0, paddingRight: 4 }),
            },
              options[0].map(function (o, i) { return h('option', { value: String(o.id), key: o.label + '#' + i }, o.label) })),
            h('input', {
              type: 'text', placeholder: pageT('depositPlaceholder'),
              value: keys[0], onChange: function (e) { keys[1](e.target.value) },
              style: Object.assign({}, inputStyle, { gridColumn: '2 / 4', minWidth: 0, fontFamily: 'monospace' }),
            })),
          err[0] ? h('div', { style: { fontSize: 12, color: '#d54941', marginTop: 6 } }, err[0]) : null,
          h('button', {
            type: 'button', disabled: busy[0],
            style: Object.assign({}, primaryButtonStyle, { justifyContent: 'center', width: '100%', marginTop: 10 }),
            onClick: submit,
          }, busy[0] ? '…' : pageT('depositSubmitNow')),
          h('div', { style: { fontSize: 12, lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary, #888)', marginTop: 10 } },
            h('div', null, pageT('depositIntro')),
            h('div', null, pageT('depositIntro1')),
            h('div', null, pageT('depositIntro2')),
            h('div', null, pageT('depositIntro3')),
            h('div', null, pageT('depositIntro4')),
            h('div', { style: { marginBottom: 6 } }, pageT('depositIntro5')),
            h('div', { style: { textAlign: 'right' } },
              h('a', { href: (snap.portalUrl || 'https://bank.skillpie.cn') + '/', target: '_blank', rel: 'noreferrer', style: { color: '#ff4f1f', textDecoration: 'none', fontWeight: 600 } }, pageT('learnMore')))),
        ),
      )
    }

    /* ── 百万词元(TM)交易弹窗(参考 token-bank PortalWordCoinView) ────────── */

    // 美元金额体系（与官网 PortalWordCoinView 同口径）：买入按 $ 金额，
    // 金额 × 当前价 = 获得 MT；卖出按 MT 数量、扣后端实收费率。
    var TRADE_SELL_FEE_MICROS = 20000  // 卖出手续费兜底估算（2%），实际以后端 fee_micros 为准
    var TRADE_UNIT = 'MT'              // 展示单位（百万词元）
    var MIN_SELL_NANO_WC = 1e6         // 后端 MinSellNanoWC
    // 展示换算常数:1 MT = tradeWcPerMt 个 WC(后端 /wordcoin/market 的 wc_per_mt,默认 40 =
    // 开盘校准基准 $0.04/MT ÷ $0.001/WC)。对外统一 MT/$ = quote ÷ (wcPerMt×1e6),数值越大词元越便宜;
    // MT 数量 = nanoWC ÷ (wcPerMt×1e9)。内部价格空间仍是「词元价值」v = 1e12 ÷ quote(与官网走势图同口径)。
    var tradeWcPerMt = 40
    var TRADE_PRICE_UNIT = 'MT/$'
    var TRADE_CHART_CANDLES = 48       // K线固定最近 4 小时 = 48 根 5 分钟蜡烛(240 根 1 分钟桶)
    // 活性抖动:让报价看起来"有人在做市"。锚定最后一根蜡烛收盘价,
    // 每 1~10s 在 ±1.5% 内均匀随机移动,并夹进最近 5 根蜡烛的 hi/lo 区间;
    // 真实行情(60s 轮询)到达后归零回锚。仅作用于展示价,成交仍用真实 quote。
    var TRADE_JITTER_MIN_DELAY_MS = 1000
    var TRADE_JITTER_MAX_DELAY_MS = 10000
    var TRADE_JITTER_MAX_BAND = 0.015
    // 定点口径:1 MT = 1e9 nanoWC、1 USD = 1e9 nanoUSD;quote_micros = 词元/美元 ×1e6,
    // 内部价 v = 1e12 ÷ quote_micros(正值,数值越大=词元越值钱;展示时经 fmtMtPerUsd 换算为 MT/$)。
    function tradeFmt(n, d) { return (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }) }
    function tradeMt(nanoWc) { return tradeFmt((Number(nanoWc) || 0) / (tradeWcPerMt * 1e9), 2) }
    /** 词元价值空间 v(1e12÷quote) → MT/$ 数值。 */
    function tradeMtPerUsd(v) { return v > 0 ? 1e6 / (v * tradeWcPerMt) : 0 }
    /** 词元价值空间 v → MT/$ 文本(2 位小数)。 */
    function fmtMtPerUsd(v) { return v != null && v > 0 ? tradeFmt(tradeMtPerUsd(v), 2) : '—' }
    function tradeUsd(nanoUsd, d) { return '$' + tradeFmt((Number(nanoUsd) || 0) / 1e9, d == null ? 2 : d) }
    /** nanoUSD → 6 位小数美元（手续费/盈亏列用，与官网 formatNanoUSD6 一致）。 */
    function tradeUsd6(nanoUsd) {
      var v = (Number(nanoUsd) || 0) / 1e9
      var sign = v < 0 ? '-' : ''
      return sign + '$' + tradeFmt(Math.abs(v), 6)
    }
    /** 报价定点 → 内部「词元价值」数值（1e12 ÷ quote_micros），quote<=0 返回 null。 */
    function tradePx(quoteMicros) {
      var q = Number(quoteMicros) || 0
      return q > 0 ? 1e12 / q : null
    }
    /** nanoUSD/WC 定点 → 内部「词元价值」数值（÷1e3）。 */
    function tradeAvgPx(nanoUsdPerWc) {
      var v = Number(nanoUsdPerWc) || 0
      return v > 0 ? v / 1e3 : null
    }
    function tradeHhmm(ms) { var dt = new Date(Number(ms) || 0); return ('0' + dt.getHours()).slice(-2) + ':' + ('0' + dt.getMinutes()).slice(-2) }

    /** 1 分钟快照 → 5 分钟蜡烛 + 6/12/48 根一组均线(close 均值,画组内中位序号)。 */
    function buildTradeChart(market) {
      var hist = (market && Array.isArray(market.history) ? market.history : []).filter(function (p) { return p && Number(p.quote_micros) > 0 })
      if (!hist.length) return null
      var groups = {}
      for (var i = 0; i < hist.length; i++) {
        var p = hist[i]
        var key = Math.floor(p.bucket_start_ms / 300000)
        var price = 1e12 / Number(p.quote_micros)
        var g = groups[key]
        if (!g) groups[key] = { t: p.bucket_start_ms, o: price, c: price, minQ: Number(p.quote_micros), maxQ: Number(p.quote_micros) }
        else {
          g.c = price
          if (Number(p.quote_micros) < g.minQ) g.minQ = Number(p.quote_micros)
          if (Number(p.quote_micros) > g.maxQ) g.maxQ = Number(p.quote_micros)
        }
      }
      var candles = Object.keys(groups).sort(function (a, b) { return Number(a) - Number(b) }).map(function (k) {
        var g = groups[k]
        return { t: g.t, o: g.o, c: g.c, hi: 1e12 / g.minQ, lo: 1e12 / g.maxQ }
      })
      var vis = candles.slice(-TRADE_CHART_CANDLES)
      function maPoints(win) {
        var pts = []
        for (var s = 0; s + win <= vis.length; s += win) {
          var sum = 0
          for (var j = 0; j < win; j++) sum += vis[s + j].c
          pts.push({ x: s + Math.floor((win - 1) / 2), v: sum / win })
        }
        // 首尾预测性延长:沿端点两侧线段的斜率外推到窗口两端(非平延)
        if (pts.length >= 2) {
          var head = pts[0], head2 = pts[1]
          var slopeL = (head.v - head2.v) / (head.x - head2.x)
          var tail = pts[pts.length - 1], tail2 = pts[pts.length - 2]
          var slopeR = (tail.v - tail2.v) / (tail.x - tail2.x)
          pts = [{ x: 0, v: head.v + slopeL * (0 - head.x) }].concat(
            pts,
            [{ x: vis.length - 1, v: tail.v + slopeR * (vis.length - 1 - tail.x) }])
        }
        return pts
      }
      return {
        candles: vis,
        mas: [
          { pts: maPoints(6), color: '#3b82f6' },
          { pts: maPoints(12), color: '#a855f7' },
        ],
      }
    }

    /** SVG K线:红涨绿跌 + 均线 + 当前价虚线(右端标签)。 */
    function TradeChart(props) {
      var chart = props.chart
      var cur = props.cur
      var avgBuy = props.avgBuy
      // 画布按容器实际像素量出来:图表铺满容器(上下不留空),文字按真实像素显示、不随 viewBox 缩放。
      // 拿不到尺寸时(浏览器外的单测桩、首帧)退回固定画布 1000×250 等比缩放。hooks 必须在提前 return 之前调用。
      var svgRef = React.useRef(null)
      var sizeSt = React.useState(null)
      React.useEffect(function () {
        var el = svgRef.current
        if (!el || typeof ResizeObserver !== 'function') return
        var ro = new ResizeObserver(function (entries) {
          var rect = entries[0] && entries[0].contentRect
          if (!rect) return
          var next = rect.width > 0 && rect.height > 0 ? { w: Math.round(rect.width), h: Math.round(rect.height) } : null
          sizeSt[1](function (prev) { return prev && next && prev.w === next.w && prev.h === next.h ? prev : next })
        })
        ro.observe(el)
        return function () { ro.disconnect() }
      }, [])
      if (!chart || !chart.candles.length) return null
      var candles = chart.candles
      var size = sizeSt[0]
      var W = size ? size.w : 1000, H = size ? size.h : 250, padL = 72, padR = 92, padT = 6, padB = 22 // 字号统一 +2(m02111),左右下留白随之放宽
      var lo = Infinity, hi = -Infinity
      for (var i = 0; i < candles.length; i++) {
        if (candles[i].lo < lo) lo = candles[i].lo
        if (candles[i].hi > hi) hi = candles[i].hi
      }
      if (cur != null && cur > 0) { if (cur < lo) lo = cur; if (cur > hi) hi = cur }
      if (avgBuy != null && avgBuy > 0) { if (avgBuy < lo) lo = avgBuy; if (avgBuy > hi) hi = avgBuy }
      // 4 小时窗口均价(收盘均值)灰线
      var avg = 0
      for (var ai = 0; ai < candles.length; ai++) avg += candles[ai].c
      avg = candles.length ? avg / candles.length : 0
      if (avg > 0) { if (avg < lo) lo = avg; if (avg > hi) hi = avg }
      if (!(hi > lo)) { hi = lo + 1; lo = lo - 1 }
      var span = (hi - lo) * 0.03 // 上下只留 3% 余量:走势尽量占满图表高度(用户要求用足上下空间,m02091)
      lo -= span; hi += span
      var plotW = W - padL - padR, plotH = H - padT - padB
      var y = function (v) { return padT + (hi - v) / (hi - lo) * plotH }
      var step = plotW / candles.length
      var x = function (i) { return padL + (i + 0.5) * step }
      var bodyW = Math.max(2, step * 0.55)
      var parts = []
      // y 轴刻度(4 条)
      var ticks = 4
      for (var ti = 0; ti <= ticks; ti++) {
        var v = lo + (hi - lo) * ti / ticks
        var ty = y(v)
        parts.push(h('line', { key: 'gl' + ti, x1: padL, x2: W - padR, y1: ty, y2: ty, stroke: 'var(--dsw-alias-border-l1, #e5e7eb)', 'stroke-width': 1 }))
        parts.push(h('text', { key: 'yl' + ti, x: padL - 6, y: ty + 4, 'text-anchor': 'end', 'font-size': 17, fill: 'var(--dsw-alias-label-secondary, #888)' }, fmtMtPerUsd(v)))
      }
      // 蜡烛:红涨绿跌
      for (var ci = 0; ci < candles.length; ci++) {
        var cd = candles[ci]
        // 与官网口径统一:close 相对上一根收盘涨红跌绿,平盘灰(首根按自身 open 比)
        var prevC = ci > 0 ? candles[ci - 1].c : cd.o
        var up = cd.c > prevC
        var color = cd.c === prevC ? '#9ca3af' : up ? '#d03050' : '#22a04a'
        var cx = x(ci)
        parts.push(h('line', { key: 'wl' + ci, x1: cx, x2: cx, y1: y(cd.hi), y2: y(cd.lo), stroke: color, 'stroke-width': 1.2 }))
        var yTop = y(Math.max(cd.o, cd.c)), yBot = y(Math.min(cd.o, cd.c))
        parts.push(h('rect', {
          key: 'cb' + ci, x: cx - bodyW / 2, y: yTop, width: bodyW,
          height: Math.max(1.5, yBot - yTop), fill: color,
        }))
      }
      // 均线折线
      chart.mas.forEach(function (ma, mi) {
        if (!ma.pts.length) return
        var px = ma.pts.map(function (pt) { return x(pt.x) })
        var py = ma.pts.map(function (pt) { return y(pt.v) })
        var d = 'M' + px[0].toFixed(1) + ' ' + py[0].toFixed(1)
        for (var si = 0; si < px.length - 1; si++) {
          var p0 = si > 0 ? si - 1 : 0, p3 = si + 2 < px.length ? si + 2 : si + 1
          var c1x = px[si] + (px[p3] - px[p0]) / 6, c1y = py[si] + (py[p3] - py[p0]) / 6
          var c2x = px[si + 1] - (px[p3] - px[p0]) / 6, c2y = py[si + 1] - (py[p3] - py[p0]) / 6
          d += ' C' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ' ' + px[si + 1].toFixed(1) + ' ' + py[si + 1].toFixed(1)
        }
        parts.push(h('path', { key: 'ma' + mi, d: d, fill: 'none', stroke: ma.color, 'stroke-width': 1.6 }))
      })
      // 当前价横线 + 右端标签
      if (cur != null && cur > 0) {
        var cy = y(cur)
        parts.push(h('line', { key: 'curl', x1: padL, x2: W - padR + 4, y1: cy, y2: cy, stroke: '#ff4f1f', 'stroke-width': 1.2, 'stroke-dasharray': '5 4' }))
        parts.push(h('text', { key: 'curt', x: W - padR + 8, y: cy + 4, 'font-size': 17, fill: '#ff4f1f' }, fmtMtPerUsd(cur)))
      }
      // 买入价线(蓝)
      if (avgBuy != null && avgBuy > 0) {
        var by = y(avgBuy)
        parts.push(h('line', { key: 'buyline', x1: padL, x2: W - padR, y1: by, y2: by, stroke: '#3b82f6', 'stroke-width': 1, 'stroke-dasharray': '6 4' }))
        parts.push(h('text', { key: 'buylinet', x: padL + 4, y: by + 14, 'font-size': 15, fill: '#3b82f6' }, pageT('buyPriceLine') + ' ' + fmtMtPerUsd(avgBuy)))
      }
      // 均价中线(灰)
      if (avg > 0) {
        var ay = y(avg)
        parts.push(h('line', { key: 'avgl', x1: padL, x2: W - padR, y1: ay, y2: ay, stroke: 'var(--dsw-alias-label-secondary, #9ca3af)', 'stroke-width': 1, 'stroke-dasharray': '2 3' }))
        parts.push(h('text', { key: 'avgt', x: padL + 4, y: ay - 4, 'font-size': 15, fill: 'var(--dsw-alias-label-secondary, #9ca3af)' }, pageT('avgLine') + ' ' + fmtMtPerUsd(avg)))
      }
      // x 轴整点刻度(每小时一根,参考官网;刻度自轴线向上突出)
      var seenHours = {}
      parts.push(h('line', { key: 'xaxis', x1: padL, x2: W - padR, y1: H - padB, y2: H - padB, stroke: 'var(--dsw-alias-border-l1, #d1d5db)', 'stroke-width': 1 }))
      for (var xi = 0; xi < candles.length; xi++) {
        var dt = new Date(candles[xi].t)
        if (dt.getMinutes() >= 5) continue
        var hh = ('0' + dt.getHours()).slice(-2) + ':00'
        if (seenHours[hh]) continue
        seenHours[hh] = true
        parts.push(h('line', { key: 'xt' + xi, x1: x(xi), x2: x(xi), y1: H - padB, y2: H - padB - 7, stroke: 'var(--dsw-alias-border-l2, #9ca3af)', 'stroke-width': 1.5 }))
        parts.push(h('text', { key: 'xl' + xi, x: x(xi), y: H - 8, 'text-anchor': 'middle', 'font-size': 17, fill: 'var(--dsw-alias-label-secondary, #888)' }, hh))
      }
      // height: 100%:父级有确定高度时图表撑满父级(等比缩放,留白居中);父级高度自适应时按 viewBox 宽高比回落
      // svg 绝对定位铺满外层容器:弹窗高度是「由内容撑开」的,普通 height:100% 在这条链上解析不出来,
      // 容器被拉伸变高时 svg 仍按固有比例只占上半截,下半截空着(看起来像图表下内边距很大,m02102)
      return h('svg', { ref: svgRef, viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'xMidYMid meet', style: { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' } }, parts)
    }

    function TradeSubModal(props) {
      return h('div', { style: { position: 'fixed', inset: 0, zIndex: 2210 } },
        h('div', { style: { position: 'fixed', inset: 0, zIndex: -1, background: 'rgba(0,0,0,0.35)' }, onClick: props.onClose }),
        h('div', {
          className: 'tb-trade-sheet',
          style: {
            position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
            width: props.width || 360, maxWidth: 'calc(100vw - 24px)', maxHeight: '78vh', overflow: 'auto',
            background: 'var(--dsw-menu-surface-fill)', backdropFilter: 'var(--dsw-menu-backdrop-filter)',
            WebkitBackdropFilter: 'var(--dsw-menu-backdrop-filter)',
            color: 'var(--dsw-alias-label-primary)',
            borderRadius: 'var(--dsw-radius-md, 10px)', padding: 16,
            border: '1px solid var(--dsw-alias-border-l1)',
            boxShadow: 'var(--dsw-elevation-prominent)',
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 } },
            h('span', { style: { fontWeight: 700, fontSize: 14 } }, props.title),
            h('button', { type: 'button', style: { border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 16, lineHeight: 1, color: 'var(--dsw-alias-label-secondary, #888)', padding: 2 }, onClick: props.onClose }, '✕')),
          props.children,
        ),
      )
    }

    /** 交易拒绝原因映射:门户 403 返回 `data.reason`,直接取 e.message 只会得到
     *  "Access is forbidden"。按 reason 翻译成具体原因,未识别回退服务端原文。 */
    function tradeErrorMessage(e) {
      var data = e && e.data || {}
      var reason = typeof data.reason === 'string' ? data.reason : ''
      var quoteMicros = Number(data.quote_micros) || 0
      var minQ = Number(data.min_quote_micros) || 0
      var maxQ = Number(data.max_quote_micros) || 0
      var fmtPx = function (q) { return q > 0 ? tradeFmt(q / (tradeWcPerMt * 1e6), 2) : '—' }
      switch (reason) {
        case 'price_band_breaker': {
          // micros 侧 [minQ, maxQ] 在 MT/$ 侧是 [minQ/(wcPerMt×1e6), maxQ/(wcPerMt×1e6)]。
          var band = fmtPx(minQ) + '–' + fmtPx(maxQ) + ' ' + TRADE_PRICE_UNIT
          var quote = fmtPx(quoteMicros)
          // quote 高于上界 ⇒ 词元比允许的最便宜还便宜 ⇒ MT/$ 冲破上沿。
          if (quoteMicros > maxQ) return pageT('sellBandBelow').replace('{quote}', quote).replace('{band}', band)
          if (quoteMicros < minQ) return pageT('sellBandAbove').replace('{quote}', quote).replace('{band}', band)
          return String(e && e.message || e)
        }
        case 'platform_premium_breaker': return pageT('platformPremiumBreaker')
        case 'no_market_snapshot': return pageT('sellNoSnapshot')
        case 'proceeds_round_to_zero': return pageT('proceedsTooSmall')
        case 'insufficient_wc_balance': return pageT('sellMax').replace('{max}', tradeMt(Number(data.balance_nano_wc) || 0))
        case 'insufficient_usd_balance': return pageT('insufficientUsd')
        case 'trading_disabled': return pageT('tradingDisabledDetail')
        case 'buy_disabled': return pageT('buyClosedDetail')
        case 'calibrating': return pageT('tradingCalibrating')
        default: return String(e && e.message || e)
      }
    }

    /** 买入:按美元金额市价买入,获得词元 = 金额 × 当前价(MT)。支持 25%/50%/75%/最大 快捷。 */
    function TradeBuyPanel(props) {
      var market = props.market, account = props.account
      var amountText = React.useState('')
      var busy = React.useState(false)
      var err = React.useState('')
      var quote = market ? Number(market.quote_micros) || 0 : 0
      var price = tradePx(quote) // 内部词元价值空间
      var usdBalance = Number(props.usdBalance) || 0
      var maxBuy = account && account.limits && Number(account.limits.max_buy_nano_usd) || Infinity
      // 缺省 true 兼容尚未返回 buy_open 的旧后端；新后端 false 时仅关闭买入。
      var buyOpen = !(account && account.limits && account.limits.buy_open === false)
      var MIN_BUY = 1e7 // $0.01，与后端 MinBuyNanoUSD 一致
      var budget = Math.min(isFinite(maxBuy) ? maxBuy : Infinity, usdBalance > 0 ? usdBalance : Infinity)
      if (!isFinite(budget)) budget = 0
      var amountNano = Math.round((Number(amountText[0]) || 0) * 1e9)
      var gainMt = amountNano > 0 && quote > 0 ? Math.floor((amountNano * quote * 1000) / 1e9) : null
      var buyErr = ''
      if (amountText[0].trim() !== '') {
        if (!(amountNano > 0)) buyErr = pageT('lotInvalid')
        else if (amountNano > budget) buyErr = pageT('buyCap').replace('{max}', tradeUsd(budget))
        else if (amountNano < MIN_BUY) buyErr = pageT('buyMin').replace('{min}', tradeUsd(MIN_BUY))
      }
      var setPct = function (pct) {
        var step = 1e7 // 取整到分
        var b = Math.floor(budget / step) * step
        var v = Math.floor((b * pct) / 100 / step) * step
        if (v >= MIN_BUY) amountText[1]((v / 1e9).toFixed(2))
      }
      var submit = async function () {
        if (!buyOpen) { err[1](pageT('buyClosedDetail')); return }
        if (!(amountNano >= MIN_BUY) || buyErr !== '') { err[1](buyErr || pageT('lotInvalid')); return }
        busy[1](true); err[1]('')
        try {
          await api('wordcoin-buy', { amount_nano_usd: amountNano })
          busy[1](false)
          tbStore.set({ notify: { kind: 'success', title: pageT('buyDone'), detail: '' } })
          props.onDone()
        } catch (e) {
          busy[1](false)
          tbStore.set({ notify: { kind: 'error', title: pageT('buyFail'), detail: tradeErrorMessage(e) } })
        }
      }
      return h(TradeSubModal, { title: pageT('trade') + ' · ' + pageT('buySubmit'), onClose: props.onClose },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
          h('div', { style: { fontSize: 13 } }, price != null ? pageT('nowPrice') + ' ' + fmtMtPerUsd(price) + ' ' + TRADE_PRICE_UNIT : '—'),
          budget >= MIN_BUY ? h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } }, pageT('maxBuyLots').replace('{n}', tradeUsd(budget))) : null,
          h('div', { style: { fontSize: 13, fontWeight: 600 } }, pageT('lotLabel')),
          h('input', {
            type: 'number', min: 0.01, step: 0.01, value: amountText[0],
            onChange: function (e) { amountText[1](e.target.value) },
            style: inputStyle,
          }),
          h('div', { style: { display: 'flex', gap: 6 } },
            [25, 50, 75].map(function (n) {
              return h('button', {
                key: n, type: 'button', style: Object.assign({}, buttonStyle, { flex: 1, justifyContent: 'center', fontSize: 12, height: 26 }),
                onClick: function () { setPct(n) },
              }, n + '%')
            }),
            h('button', {
              type: 'button', disabled: !(budget >= MIN_BUY),
              style: Object.assign({}, buttonStyle, { flex: 1, justifyContent: 'center', fontSize: 12, height: 26, opacity: budget >= MIN_BUY ? 1 : 0.5 }),
              onClick: function () { setPct(100) },
            }, pageT('quickMax')),
          ),
          amountNano > 0 ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
              h('span', null, pageT('totalAmount')), h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, tradeUsd(amountNano))),
            h('div', { style: { display: 'flex', justifyContent: 'space-between', color: 'var(--dsw-alias-label-primary, #333)', fontWeight: 700 } },
              h('span', null, pageT('gainTokens')), h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, gainMt != null ? tradeMt(gainMt) + ' ' + TRADE_UNIT : '—'))) : null,
          (buyErr !== '' || err[0]) ? h('div', { style: errorStyle }, buyErr !== '' ? buyErr : err[0]) : null,
          h('button', {
            type: 'button', disabled: busy[0] || !(amountNano >= MIN_BUY) || buyErr !== '',
            style: Object.assign({}, primaryButtonStyle, { justifyContent: 'center', width: '100%' }),
            onClick: submit,
          }, busy[0] ? '…' : pageT('buySubmit')),
        ),
      )
    }

    /** 卖出:按 MT 数量市价卖出,手续费率取后端 fee_micros(无则兜底 2%)。 */
    function TradeSellPanel(props) {
      var market = props.market, account = props.account
      var amountText = React.useState('')
      var busy = React.useState(false)
      var err = React.useState('')
      var quote = market ? Number(market.quote_micros) || 0 : 0
      var price = account && Number(account.price_nano_usd_per_wc) > 0
        ? Number(account.price_nano_usd_per_wc)
        : (quote > 0 ? Math.floor(1e15 / quote) : 0)
      var priceText = tradePx(quote)
      var feeMicros = account && account.limits && Number(account.limits.sell_fee_micros) > 0
        ? Number(account.limits.sell_fee_micros) : TRADE_SELL_FEE_MICROS
      var balanceWc = account ? Number(account.balance_nano_wc) || 0 : 0
      var amount = Math.round((Number(String(amountText[0]).trim()) || 0) * tradeWcPerMt * 1e9)
      // 提示按 2 位小数展示，容差 0.01 MT(= 0.01 × wcPerMt × 1e9 nanoWC)；成交时钳到真实余额。
      // 余额 17.3755 MT 展示为 17.38，用户照着输入不能被判超卖。
      var over = amount - balanceWc
      var sellError = amount > 0 && amount < MIN_SELL_NANO_WC ? pageT('sellMin')
        : over > 0.01 * tradeWcPerMt * 1e9 ? pageT('sellMax').replace('{max}', tradeMt(balanceWc))
        : ''
      var sellAmount = Math.min(amount, balanceWc)
      // 「全部」按 2 位小数回填可能向下舍入(余额 17.3749 → 17.37)，少卖零头会留下
      // 展示为 0.00 MT 的尘埃持仓，成本均价因此不归零。输入落在余额的半个显示单位
      // (0.005 MT)以内即视为清仓，按真实余额全额卖出。
      var halfUnit = 0.005 * tradeWcPerMt * 1e9
      if (balanceWc - sellAmount >= 0 && balanceWc - sellAmount <= halfUnit) sellAmount = balanceWc
      var gross = sellAmount > 0 && price > 0 ? Math.floor(sellAmount * price / 1e9) : 0
      var fee = gross > 0 ? Math.floor(gross * feeMicros / 1e6) : 0
      var net = gross - fee
      var submit = async function () {
        if (sellError) { err[1](sellError); return }
        if (!(sellAmount >= MIN_SELL_NANO_WC)) { err[1](pageT('sellMin')); return }
        busy[1](true); err[1]('')
        try {
          await api('wordcoin-sell', { amountNanoWC: sellAmount })
          busy[1](false)
          tbStore.set({ notify: { kind: 'success', title: pageT('sellDone'), detail: '' } })
          props.onDone()
        } catch (e) {
          busy[1](false)
          tbStore.set({ notify: { kind: 'error', title: pageT('sellFail'), detail: tradeErrorMessage(e) } })
        }
      }
      var fill = function (percent) {
        var v = percent >= 100 ? balanceWc / (tradeWcPerMt * 1e9) : balanceWc / (tradeWcPerMt * 1e9) * percent / 100
        amountText[1](v.toFixed(2))
      }
      return h(TradeSubModal, { title: pageT('trade') + ' · ' + pageT('sellSubmit'), onClose: props.onClose },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
          h('div', { style: { fontSize: 13 } }, priceText != null ? pageT('nowPrice') + ' ' + fmtMtPerUsd(priceText) + ' ' + TRADE_PRICE_UNIT : '—'),
          h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } },
            pageT('sellAmountHint').replace('{max}', tradeMt(balanceWc))),
          h('div', { style: { fontSize: 13, fontWeight: 600 } }, pageT('sellLabel')),
          h('input', {
            type: 'text', inputMode: 'decimal', placeholder: pageT('sellPlaceholder'),
            value: amountText[0],
            onChange: function (e) { amountText[1](e.target.value) },
            style: inputStyle,
          }),
          h('div', { style: { display: 'flex', gap: 6 } },
            [25, 50, 75].map(function (pct) {
              return h('button', {
                key: pct, type: 'button', style: Object.assign({}, buttonStyle, { flex: 1, justifyContent: 'center', fontSize: 12, height: 26 }),
                onClick: function () { fill(pct) },
              }, pct + '%')
            }),
            h('button', {
              type: 'button', disabled: !(balanceWc > 0),
              style: Object.assign({}, buttonStyle, { flex: 1, justifyContent: 'center', fontSize: 12, height: 26, opacity: balanceWc > 0 ? 1 : 0.5 }),
              onClick: function () { fill(100) },
            }, pageT('quickAll')),
          ),
          gross > 0 ? h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } },
            pageT('sellEstimate').replace('{g}', tradeUsd6(gross)).replace('{f}', tradeUsd6(fee)).replace('{n}', tradeUsd6(net))) : null,
          sellError ? h('div', { style: errorStyle }, sellError) : (err[0] ? h('div', { style: errorStyle }, err[0]) : null),
          h('button', {
            type: 'button', disabled: busy[0] || !!sellError || !(sellAmount >= MIN_SELL_NANO_WC),
            style: Object.assign({}, primaryButtonStyle, { justifyContent: 'center', width: '100%' }),
            onClick: submit,
          }, busy[0] ? '…' : pageT('sellSubmit')),
        ),
      )
    }

    /** 交易记录:wc_buy/wc_sell 流水,20 条/页,可翻页。 */
    function TradeLedgerPanel(props) {
      var page = React.useState(1)
      var ledger = React.useState(null) // WordCoinLedgerPage
      var err = React.useState('')
      React.useEffect(function () {
        var stopped = false
        api('wordcoin-ledger', { page: page[0], pageSize: 10 }).then(function (res) {
          if (!stopped) ledger[1](res && res.ledger)
        }).catch(function (e) { if (!stopped) err[1](String(e.message || e)) })
        return function () { stopped = true }
      }, [page[0]])
      var entries = (ledger[0] && ledger[0].entries) || []
      var total = ledger[0] && Number(ledger[0].total) || 0
      var pages = Math.max(1, Math.ceil(total / 10))
      var cellStyle = { fontSize: 12, padding: '6px 8px', borderBottom: '1px solid var(--dsw-alias-border-l1)', whiteSpace: 'nowrap' }
      return h(TradeSubModal, { title: pageT('tradeRecords'), width: 640, onClose: props.onClose },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
          err[0] ? h('div', { style: errorStyle }, err[0]) : null,
          h('div', { className: 'tb-trade-scroll', style: { overflowX: 'auto', WebkitOverflowScrolling: 'touch' } },
          h('table', { style: { width: '100%', borderCollapse: 'collapse', minWidth: 560 } },
            h('thead', null, h('tr', null,
              [pageT('colTime'), pageT('colType'), pageT('colAmount'), pageT('colUsd'), pageT('colFee'), pageT('colPrice'), pageT('colPnl')].map(function (label) {
                return h('th', { key: label, style: Object.assign({}, cellStyle, { textAlign: 'left', color: 'var(--dsw-alias-label-secondary, #888)', fontWeight: 600 }) }, label)
              }))),
            h('tbody', null, entries.length ? entries.map(function (en) {
              var buy = en.kind === 'wc_buy'
              var amount = Number(en.amount_nano_wc) || 0
              var price = tradePx(en.quote_micros)
              // 盈亏由后端回放移动加权均价得出（净得美元 − 成本），清仓后历史行依然有效。
              var pnl = !buy && Number(en.realized_pnl_nano_usd) ? Number(en.realized_pnl_nano_usd) : null
              var fee = Number(en.fee_nano_usd) || 0
              return h('tr', { key: en.id },
                h('td', { style: cellStyle }, tradeHhmm(en.created_at_ms)),
                h('td', { style: cellStyle }, buy ? pageT('typeBuy') : pageT('typeSell')),
                // 颜色与符号跟类型走:买入红+、卖出绿−(不依赖服务端金额符号)
                h('td', { style: Object.assign({}, cellStyle, { color: buy ? '#d03050' : '#22a04a', fontWeight: 600 }) },
                  (buy ? '+' : '−') + tradeMt(Math.abs(amount)) + ' ' + TRADE_UNIT),
                h('td', { style: cellStyle }, en.usd_leg_nano_usd ? tradeUsd6(Math.abs(Number(en.usd_leg_nano_usd))) : '—'),
                h('td', { style: cellStyle }, fee > 0 ? tradeUsd6(fee) : '—'),
                h('td', { style: cellStyle }, price != null ? fmtMtPerUsd(price) + ' ' + TRADE_PRICE_UNIT : '—'),
                h('td', { style: Object.assign({}, cellStyle, pnl != null ? { color: pnl > 0 ? '#d03050' : pnl < 0 ? '#22a04a' : 'inherit', fontWeight: 600 } : null) },
                  pnl != null ? (pnl > 0 ? '+' : pnl < 0 ? '−' : '') + tradeUsd6(Math.abs(pnl)) : '—'),
              )
            }) : h('tr', null, h('td', { style: Object.assign({}, cellStyle, { textAlign: 'center' }), colSpan: 7 }, '—'))),
          ),
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 } },
            h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } }, page[0] + ' / ' + pages),
            h('button', {
              type: 'button', disabled: page[0] <= 1,
              style: Object.assign({}, buttonStyle, { height: 26, fontSize: 12, opacity: page[0] <= 1 ? 0.5 : 1 }),
              onClick: function () { page[1](page[0] - 1) },
            }, pageT('prevPage')),
            h('button', {
              type: 'button', disabled: page[0] >= pages,
              style: Object.assign({}, buttonStyle, { height: 26, fontSize: 12, opacity: page[0] >= pages ? 0.5 : 1 }),
              onClick: function () { page[1](page[0] + 1) },
            }, pageT('nextPage')),
          ),
        ),
      )
    }

    /** 排行榜头像占位色(avatar_color 0–7)与前三名徽标色:亮 / 暗各一份,与门户 tokens.css 同色相,
     *  保证插件与门户同色;颜色走样式表(lbToneCss,由 apply 注入),布局走内联样式。 */
    var LB_AVATAR_TONES = [
      ['#c8431c', '#ff8a5e'], ['#9a6710', '#f0c24a'], ['#178a4c', '#6fd99a'], ['#0e7f7a', '#5fd4c4'],
      ['#2563eb', '#7ca6ff'], ['#6d2fd6', '#c48afc'], ['#c21e6a', '#ff8ac0'], ['#556070', '#aab2bd'],
    ]
    var LB_RANK_TONES = [['#9a6b12', '#f0c24a'], ['#6b7280', '#c0c7d1'], ['#95552a', '#d9925e']]
    var LB_MAX_ROWS = 50
    // 榜单行固定高,列表区最多露出 8 行(滚动区上下各 4px 内边距),其余滚动
    var LB_ROW_HEIGHT = 46
    var LB_VISIBLE_ROWS = 8
    var LB_LIST_MAX_HEIGHT = LB_VISIBLE_ROWS * LB_ROW_HEIGHT + 8
    /** 底栏固定高度(上下内边距 10 + 12 + 一行 46):无论贴底「我」行还是未上榜提示都占同样高,
     *  保证 切 Tab / 加载中 / 榜内外 之间右栏高度不变,弹窗不跳动。 */
    var LB_FOOT_MIN_HEIGHT = LB_ROW_HEIGHT + 22
    // 「我」所在行 / 贴底行底色:蓝 12%,亮暗主题均可读
    var LB_ME_BG = 'rgba(59,130,246,0.12)'

    /** 占位圆 / 徽标样式表:底色 = 本色 16% 透明(8 位 hex),暗色主题(body[data-ds-dark-theme])换亮色。 */
    function lbToneCss() {
      var base = '.tb-lb-avatar{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;border-radius:50%;overflow:hidden;font-size:13px;font-weight:600;line-height:1;user-select:none}' +
        '.tb-lb-avatar img{display:block;width:100%;height:100%;object-fit:cover}' +
        '.tb-lb-rank{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;border-radius:50%;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#888)}'
      var toneRules = function (prefix, tones) {
        return tones.map(function (tone, i) {
          return '.' + prefix + i + '{color:' + tone[0] + ';background:' + tone[0] + '29}' +
            'body[data-ds-dark-theme] .' + prefix + i + '{color:' + tone[1] + ';background:' + tone[1] + '2e}'
        }).join('')
      }
      return base + toneRules('tb-lb-avatar-', LB_AVATAR_TONES) + toneRules('tb-lb-rank-', LB_RANK_TONES)
    }

    /** 头像 28px:有 http(s) 头像地址用图,否则「昵称首字 + 色板底色」占位圆(avatar_color 越界回落 0 号色)。 */
    function lbAvatar(entry) {
      var name = String(entry.name == null ? '' : entry.name)
      var color = Number(entry.avatar_color)
      var tone = Number.isInteger(color) ? ((color % 8) + 8) % 8 : 0
      var url = typeof entry.avatar_url === 'string' && /^https?:\/\//i.test(entry.avatar_url) ? entry.avatar_url : ''
      return h('span', {
        className: 'tb-lb-avatar tb-lb-avatar-' + tone, 'data-lb-avatar': url ? 'image' : 'initial',
        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: 28, height: 28, borderRadius: '50%', overflow: 'hidden', fontSize: 13, fontWeight: 600, lineHeight: 1, userSelect: 'none' },
      }, url ? h('img', { src: url, alt: '', style: { display: 'block', width: '100%', height: '100%', objectFit: 'cover' } }) : (Array.from(name.trim())[0] || '?'))
    }

    /** 名次:前三名金 / 银 / 铜徽标,其余灰字数字。 */
    function lbRank(rank) {
      var n = Number(rank) || 0
      return h('span', {
        className: 'tb-lb-rank' + (n >= 1 && n <= 3 ? ' tb-lb-rank-' + n : ''),
        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: 24, height: 24, borderRadius: '50%', fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums' },
      }, n > 0 ? String(n) : '—')
    }

    /** 榜单行(固定高,紧凑):名次 / 头像 / 两行文本——第一行「昵称 …… 成交额」、第二行「买 $x · 卖 $y」;「我」所在行底色高亮 + 标签。
     *  成交额并进第一行、不单独占一列,排行榜栏收窄到 260px 时第二行也不会被截断。 */
    function TradeLeaderboardRow(props) {
      var entry = props.entry
      var isMe = !!props.isMe
      var showTag = isMe && props.meTag !== false // 底栏贴底的「我」行不带「我」标签(props.meTag === false),只保留底色高亮
      return h('div', {
        role: 'listitem', 'data-lb-row': '1', 'data-lb-me': isMe ? '1' : '0',
        style: { display: 'flex', alignItems: 'center', gap: 8, height: LB_ROW_HEIGHT, boxSizing: 'border-box', padding: '6px 8px', borderRadius: 8, background: isMe ? LB_ME_BG : 'transparent' },
      },
        lbRank(entry.rank),
        lbAvatar(entry),
        h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
            h('span', { style: { flex: '1 1 auto', minWidth: 0, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, String(entry.name == null ? '' : entry.name)),
            showTag ? h('span', { 'data-lb-tag': 'me', style: { flex: 'none', fontSize: 10, lineHeight: 1, fontWeight: 600, padding: '3px 6px', borderRadius: 999, background: '#3b82f6', color: '#fff' } }, pageT('lbMe')) : null,
            h('span', { 'data-lb-volume': '1', style: { flex: 'none', fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } }, tradeUsd(entry.volume_nano_usd))),
          h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary, #888)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
            pageT('lbBuy') + ' ' + tradeUsd(entry.buy_nano_usd) + ' · ' + pageT('lbSell') + ' ' + tradeUsd(entry.sell_nano_usd))))
    }

    /** 词元交易排行榜(本周 / 总榜):按成交额(买入额 + 卖出额)排名,内嵌在交易弹窗右栏(不开子弹窗),
     *  挂载与切 Tab 各请求一次,不轮询;列表区自身滚动,头部与底栏固定。
     *  接口返回 enabled:false 时提示已关闭,并收起整个排行榜栏(下次打开交易弹窗时恢复可再探测)。
     *  我有名次时底栏固定贴底「我」行(与列表行同样式;榜内也贴底,列表滚动时始终能看到自己),在 50 名外时列表底部再加省略号分隔。
     *  头部列名 / 列表区(固定 8 行高)/ 底栏(固定高)在 加载 / 出错 / 空榜 各态下高度都不变,切 Tab 时弹窗不跳动。 */
    function TradeLeaderboardPanel() {
      var periodSt = React.useState('week')
      var dataSt = React.useState(null)
      var errSt = React.useState('')
      var seqSt = React.useState(0) // 重试计数,只用于重新触发 effect
      var period = periodSt[0]
      var all = period === 'all'
      React.useEffect(function () {
        var stopped = false
        errSt[1]('')
        api('wordcoin-leaderboard', { period: period }).then(function (res) {
          if (stopped) return
          var board = res && res.leaderboard
          if (board && board.enabled === false) tbStore.set({ leaderboardEnabled: false })
          dataSt[1](board && typeof board === 'object' ? board : null)
        }).catch(function (e) { if (!stopped) errSt[1](tradeErrorMessage(e)) })
        return function () { stopped = true }
      }, [period, seqSt[0]])

      var data = dataSt[0]
      // 只展示与当前 Tab 同期的榜:切 Tab 后旧榜立刻让位给加载态,不会挂在 新 Tab 下
      var board = data && (data.period == null || data.period === period) ? data : null
      var err = errSt[0]
      var me = board && board.me && typeof board.me === 'object' ? board.me : null
      var closed = !!(board && board.enabled === false)
      var loading = !closed && !err && !board
      var entries = !loading && !err && board && Array.isArray(board.entries) ? board.entries.slice(0, LB_MAX_ROWS) : []
      var meOnBoard = !!(me && me.qualified && (me.on_board || entries.some(function (entry) { return entry.is_me === true })))
      var meOffBoard = me && me.qualified && !meOnBoard && me.rank != null ? me : null // 在榜外:列表底部省略号
      var mePinned = me && me.qualified && me.rank != null ? me : null // 有名次就在底栏贴底展示「我」(榜内 / 榜外都展示)
      var secondary = { color: 'var(--dsw-alias-label-secondary, #888)' }
      // 加载 / 出错 / 空榜:在固定高度的滚动区里垂直居中
      var center = { height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '28px 0', textAlign: 'center', fontSize: 13 }
      var tab = function (key, next) {
        var active = period === next
        return h('button', {
          type: 'button', 'data-lb-tab': next, 'aria-pressed': active, disabled: active,
          style: Object.assign({ height: 26, padding: '0 14px', borderRadius: 6, fontSize: 12, border: 'none', cursor: active ? 'default' : 'pointer' },
            active ? { background: '#3b82f6', color: '#fff', fontWeight: 600 } : { background: 'transparent', color: secondary.color }),
          onClick: function () { if (!active) periodSt[1](next) },
        }, pageT(key))
      }

      var body
      if (closed) {
        body = h('div', { 'data-lb-closed': '1', style: center }, pageT('lbClosed'))
      } else if (loading) {
        body = h('div', { 'data-lb-loading': '1', style: center }, pageT('lbLoading'))
      } else if (err) {
        body = h('div', { 'data-lb-error': '1', style: Object.assign({}, center, { gap: 10, padding: '24px 0' }) },
          h('div', { style: errorStyle }, pageT('lbLoadFail') + '：' + err),
          h('button', { type: 'button', style: Object.assign({}, buttonStyle, { height: 28, fontSize: 12 }), onClick: function () { seqSt[1](seqSt[0] + 1) } }, pageT('retry')))
      } else if (!entries.length) {
        body = h('div', { 'data-lb-empty': '1', style: center }, pageT(all ? 'lbEmptyAll' : 'lbEmpty'))
      } else {
        body = h('div', { role: 'list', 'data-lb-rows': String(entries.length) },
          entries.map(function (entry) {
            return h(TradeLeaderboardRow, { key: entry.rank, entry: entry, isMe: entry.is_me === true || (meOnBoard && Number(me.rank) === Number(entry.rank)) })
          }),
          meOffBoard ? h('div', { 'data-lb-ellipsis': '1', style: { textAlign: 'center', color: secondary.color, fontSize: 14, lineHeight: 1.2, letterSpacing: 4, padding: '2px 0 4px', userSelect: 'none' } }, '···') : null)
      }

      // 三段固定:头部(标题 / Tab / 列名) / 列表滚动区(最多露出 8 行) / 底栏(贴底的「我」/ 未上榜提示)
      return h('div', { className: 'tb-trade-lb-body', style: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0 } },
        h('div', { 'data-lb-head': '1', style: { flex: 'none', padding: '12px 14px 6px', borderBottom: '1px solid var(--dsw-alias-border-l1)' } },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
            h('span', { style: { fontSize: 13, fontWeight: 700 } }, pageT('lbTitle')),
            h('div', { style: { display: 'inline-flex', padding: 2, borderRadius: 8, border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1))' } },
              tab('lbWeek', 'week'), tab('lbAll', 'all'))),
          !closed
            ? h('div', { 'data-lb-columns': '1', style: Object.assign({ display: 'flex', justifyContent: 'space-between', marginTop: 6, padding: '0 8px', fontSize: 11 }, secondary) },
              h('span', {}, pageT('lbRank')), h('span', {}, pageT('lbVolume')))
            : null),
        // 固定 8 行的高度(加载 / 出错 / 空榜也占同样高,切 Tab 时右栏不塌缩);内容超出就滚动;弹窗较矮时允许收缩(同样滚动)
        h('div', { 'data-lb-scroll': '1', style: { flex: '0 1 auto', minHeight: 0, height: closed ? 'auto' : LB_LIST_MAX_HEIGHT, overflowY: 'auto', padding: '4px 6px' } }, body),
        !closed ? h('div', { 'data-lb-foot': '1', style: { flex: 'none', display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: LB_FOOT_MIN_HEIGHT, boxSizing: 'border-box', gap: 8, padding: '10px 6px 12px', borderTop: '1px solid var(--dsw-alias-border-l1)' } },
          // 底栏左右内边距与列表滚动区一致(6px),贴底行与榜内各行左缘对齐
          mePinned ? h('div', { 'data-lb-pinned': '1', 'data-lb-pinned-on-board': meOnBoard ? '1' : '0', style: { padding: 0 } },
            // 「我」直接复用列表行组件,样式与榜内各行完全一致(底色高亮 + 「我」标签);榜内也贴底,列表滚动时始终能看到自己的位置。
            // 昵称 / 头像优先用接口 me 里的字段;旧后端不下发时回落到账号面板带过来的昵称与头像(/me),昵称再回落到「我」。
            h(TradeLeaderboardRow, {
              isMe: true, meTag: false,
              entry: {
                rank: mePinned.rank,
                name: mePinned.name || tbStore.state.meName || pageT('lbMe'),
                avatar_url: mePinned.avatar_url || tbStore.state.meAvatar, // 旧后端不下发 me.avatar_url 时用账号面板的 /me 头像
                avatar_color: mePinned.avatar_color,
                volume_nano_usd: mePinned.volume_nano_usd,
                buy_nano_usd: mePinned.buy_nano_usd,
                sell_nano_usd: mePinned.sell_nano_usd,
              },
            })) : null,
          board && !closed && !err && !(me && me.qualified)
            ? h('div', { 'data-lb-hint': 'not-qualified', style: Object.assign({ fontSize: 12, lineHeight: 1.5 }, secondary) }, pageT(all ? 'lbNotQualifiedAll' : 'lbNotQualified'))
            : null) : null)
    }

    /** 交易弹窗主体:打开时挂载,拉行情/持仓/余额,60s 轮询行情。
     *  布局:弹窗高度由内容决定(最高 88vh / 760px),头部固定,主体左栏(价格 / 持仓 / 行情,超高自身滚动)、
     *  右栏(交易排行榜,列表最多露出 8 行、超出滚动);买入 / 卖出 / 交易记录仍是子弹窗。 */
    function TradePanel() {
      var snap = useTbStore()
      var data = React.useState(null) // {market, account, status}
      var loadErr = React.useState(false)
      var jitterPrice = React.useState(null) // 展示层抖动价(1e12 报价格式),null=用真实价
      var view = snap.tradeView || null
      var load = React.useCallback(async function () {
        try {
          var results = await Promise.all([
            api('wordcoin-market', { buckets: TRADE_CHART_CANDLES * 5 }),
            api('wordcoin-account'),
            api('status'),
          ])
          var mk = results[0] && results[0].market
          if (mk && Number(mk.wc_per_mt) > 0) tradeWcPerMt = Number(mk.wc_per_mt)
          data[1]({ market: mk, account: results[1] && results[1].account, status: results[2] })
          loadErr[1](false)
        } catch (e) {
          loadErr[1](true)
        }
      }, [])
      React.useEffect(function () {
        var stopped = false
        load()
        var timer = window.setInterval(function () { if (!stopped) load() }, 60000)
        return function () { stopped = true; window.clearInterval(timer) }
      }, [load])
      // 活性抖动:行情每次刷新(成功或失败)重排一次定时器;真实数据到达即归零回锚。
      React.useEffect(function () {
        var chart = data[0] ? buildTradeChart(data[0].market) : null
        if (!chart || !chart.candles.length) return undefined
        var vis = chart.candles.slice(-5)
        var anchor = vis[vis.length - 1].c
        var lo = vis[0].lo, hi = vis[0].hi
        for (var i = 1; i < vis.length; i++) {
          if (vis[i].lo > lo) lo = vis[i].lo
          if (vis[i].hi < hi) hi = vis[i].hi
        }
        if (!(lo <= hi)) { lo = anchor * 0.997; hi = anchor * 1.003 }
        jitterPrice[1](null)
        var timer = null
        var arm = function () {
          timer = window.setTimeout(tick, TRADE_JITTER_MIN_DELAY_MS + Math.floor(Math.random() * (TRADE_JITTER_MAX_DELAY_MS - TRADE_JITTER_MIN_DELAY_MS)))
        }
        var tick = function () {
          if (document.visibilityState !== 'hidden') {
            var p = anchor + anchor * TRADE_JITTER_MAX_BAND * (Math.random() * 2 - 1)
            if (p < lo) p = lo
            if (p > hi) p = hi
            jitterPrice[1](p)
          }
          arm()
        }
        arm()
        return function () { window.clearTimeout(timer) }
      }, [data[0]])
      var close = function () { tbStore.set({ tradingOpen: false, tradeView: null }) }
      if (!snap.tradingOpen) return null
      var market = data[0] && data[0].market
      var account = data[0] && data[0].account
      var quote = market ? Number(market.quote_micros) : 0
      var curPrice = tradePx(quote)
      if (curPrice != null && jitterPrice[0] != null) curPrice = jitterPrice[0]
      // 较4小时前:取 4 小时窗口内最早蜡烛的开盘价
      var chartC = buildTradeChart(market)
      var openPrice = chartC && chartC.candles.length ? chartC.candles[0].o : null
      // 较均价基准:窗口收盘均价(与灰虚线同值)
      var avgBase = null
      if (chartC && chartC.candles.length) {
        var cSum = 0
        for (var ai = 0; ai < chartC.candles.length; ai++) cSum += chartC.candles[ai].c
        avgBase = cSum / chartC.candles.length
      }
      // 4 小时窗口内极值
      var hiPrice = null, loPrice = null
      if (chartC) for (var ci = 0; ci < chartC.candles.length; ci++) {
        if (hiPrice == null || chartC.candles[ci].hi > hiPrice) hiPrice = chartC.candles[ci].hi
        if (loPrice == null || chartC.candles[ci].lo < loPrice) loPrice = chartC.candles[ci].lo
      }
      var chg = curPrice != null && avgBase ? (curPrice - avgBase) / avgBase * 100 : null
      var up = chg != null && chg >= 0
      var tradingEnabled = !!(market && market.trading && market.trading.enabled)
      var tradingOpen = !!(account && account.limits && account.limits.trading_open) || (market && market.trading && market.trading.sample_gate_pass)
      var buyOpen = tradingOpen && !(account && account.limits && account.limits.buy_open === false)
      var usdBalance = data[0] && data[0].status && data[0].status.account && Number(data[0].status.account.balance_nano_usd) || 0
      var balanceWc = account ? Number(account.balance_nano_wc) || 0 : 0
      // 盈亏按美元口径展示：市值 − 成本（与官网一致），正红负绿。
      var pnlUsd = account ? Number(account.pnl_nano_usd) || 0 : 0
      var pnlPct = account ? Number(account.pnl_percent_micros) / 1e4 : null
      var avgBuy = account ? tradeAvgPx(account.avg_buy_price_nano_usd_per_wc) : null
      var realized = account ? Number(account.realized_pnl_nano_usd) || 0 : null
      var pnlColor = pnlUsd > 0 ? '#d03050' : pnlUsd < 0 ? '#22a04a' : 'var(--dsw-alias-label-secondary, #888)'
      var realizedColor = realized > 0 ? '#d03050' : realized < 0 ? '#22a04a' : 'var(--dsw-alias-label-secondary, #888)'
      var statRow = function (label, value, valueStyle) {
        return h('div', { key: label, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 } },
          h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } }, label),
          h('span', { style: Object.assign({ fontSize: 13, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }, valueStyle || null) }, value))
      }
      var tradeCard = {
        border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 10,
        background: 'var(--dsw-alias-bg-layer-1)', padding: '12px 16px',
      }
      return h('div', { style: { position: 'fixed', inset: 0, zIndex: 2200 } },
        h('div', { style: { position: 'fixed', inset: 0, zIndex: -1, background: 'rgba(0,0,0,0.35)' }, onClick: close }),
        h('div', {
          className: 'tb-trade-sheet',
          style: {
            position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
            width: 980, maxWidth: 'calc(100vw - 24px)', height: 'auto', maxHeight: 'min(88vh, 760px)', boxSizing: 'border-box',
            display: 'flex', flexDirection: 'column', overflow: 'hidden',
            background: 'var(--dsw-menu-surface-fill)', backdropFilter: 'var(--dsw-menu-backdrop-filter)',
            WebkitBackdropFilter: 'var(--dsw-menu-backdrop-filter)',
            color: 'var(--dsw-alias-label-primary)',
            borderRadius: 'var(--dsw-radius-md, 10px)', padding: 18,
            border: '1px solid var(--dsw-alias-border-l1)',
            boxShadow: 'var(--dsw-elevation-prominent)',
          },
        },
          // 头部(标题 / 说明 / 停牌提示)固定,不随主体滚动
          h('div', { style: { flex: 'none' } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 } },
              h('span', { style: { fontWeight: 700, fontSize: 15 } }, pageT('tradingTitle')),
              h('button', { type: 'button', style: { border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 16, lineHeight: 1, color: 'var(--dsw-alias-label-secondary, #888)', padding: 2 }, onClick: close }, '✕')),
            h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)', marginBottom: 12 } }, pageT('tradingIntro')),
            !tradingEnabled ? h('div', { style: { marginBottom: 10, padding: '8px 12px', borderRadius: 8, fontSize: 12, background: 'rgba(208,48,80,0.08)', color: '#d03050' } }, pageT('tradingClosed'))
              : !tradingOpen ? h('div', { style: { marginBottom: 10, padding: '8px 12px', borderRadius: 8, fontSize: 12, background: 'rgba(178,106,0,0.08)', color: '#b26a00' } }, pageT('tradingCalibrating'))
              : !buyOpen ? h('div', { style: { marginBottom: 10, padding: '8px 12px', borderRadius: 8, fontSize: 12, background: 'rgba(178,106,0,0.08)', color: '#b26a00' } }, pageT('buyClosedDetail'))
              : null),
          // 主体:左栏(价格 / 持仓 左右两卡 + 下面的实时行情) + 右栏(交易排行榜,300px);排行榜关闭后只剩左栏,占满整行
          h('div', {
            className: 'tb-trade-body',
            style: { display: 'grid', gridTemplateColumns: snap.leaderboardEnabled === false ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 260px', gridTemplateRows: 'minmax(0, 1fr)', gap: 12, flex: '1 1 auto', minHeight: 0 },
          },
            // 左栏:上排(价格 / 持仓 恒定左右并排、各占一半,卡片内文字自己折行;只有 ≤760px 窄屏规则才叠成上下)+ 下面的实时行情卡(右栏更高时占满剩余高度);内容超高时左栏自身滚动
            h('div', {
              className: 'tb-trade-col tb-trade-main',
              style: { minWidth: 0, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 },
            },
              h('div', { className: 'tb-trade-top', style: { display: 'flex', gap: 12 } },
                h('div', { style: Object.assign({}, tradeCard, { flex: '1 1 0', minWidth: 0 }) },
                  // 标题行右侧放「买入 / 卖出」(持仓卡右侧放「交易记录」):两张卡的下部不再有按钮行,右侧统计块有足够宽度(卡片 min-width 为 0,内容挤出卡片会被裁掉)
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 } },
                    h('span', { style: { fontSize: 13, fontWeight: 700 } }, pageT('priceNow')),
                    h('div', { style: { display: 'flex', gap: 6, flex: 'none' } },
                      h('button', {
                        type: 'button', disabled: !tradingEnabled || !buyOpen,
                        style: Object.assign({}, primaryButtonStyle, { height: 26, padding: '0 12px', fontSize: 12, whiteSpace: 'nowrap', opacity: tradingEnabled && buyOpen ? 1 : 0.5 }),
                        onClick: function () { tbStore.set({ tradeView: 'buy' }) },
                      }, pageT('buy')),
                      h('button', {
                        type: 'button', disabled: !tradingEnabled,
                        style: Object.assign({}, buttonStyle, { height: 26, padding: '0 12px', fontSize: 12, whiteSpace: 'nowrap', opacity: tradingEnabled ? 1 : 0.5 }),
                        onClick: function () { tbStore.set({ tradeView: 'sell' }) },
                      }, pageT('sell')))),
                  // 价格行:左侧大号现价 + 单位,最右侧「较均价 ±x.xx%」(涨红跌绿,与官网一致)
                  h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 6 } },
                    h('span', { style: { fontSize: 30, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } }, curPrice != null ? fmtMtPerUsd(curPrice) : '—'),
                    h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } }, TRADE_PRICE_UNIT),
                    h('span', { style: { flex: 1 } }),
                    h('span', { style: { fontSize: 13, color: chg == null ? 'var(--dsw-alias-label-secondary, #888)' : (up ? '#d03050' : '#22a04a'), fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } },
                      chg != null ? pageT('vsOpen') + ' ' + (up ? '+' : '') + tradeFmt(chg, 2) + '%' : '—')),
                  h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 12 } },
                    // MT/$ 口径:数值越大词元越便宜,「高」= 词元价值空间的最小值(loPrice),与纵轴上小下大一致。
                    [ [pageT('todayOpen'), openPrice], [pageT('todayHigh'), loPrice], [pageT('todayLow'), hiPrice] ].map(function (pair) {
                      return h('div', { key: pair[0] },
                        h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary, #888)', marginBottom: 2 } }, pair[0]),
                        h('div', { style: { fontSize: 13, fontVariantNumeric: 'tabular-nums' } }, pair[1] != null ? fmtMtPerUsd(pair[1]) + ' ' + TRADE_PRICE_UNIT : '—'))
                    })),
                ),
                h('div', { style: Object.assign({}, tradeCard, { flex: '1 1 0', minWidth: 0 }) },
                  // 标题行右侧放「交易记录」(买入 / 卖出在价格卡标题行):下面只剩 余额 / 盈亏 与右侧统计块并排
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 } },
                    h('span', { style: { fontSize: 13, fontWeight: 700 } }, pageT('position')),
                    h('button', {
                      type: 'button', style: Object.assign({}, buttonStyle, { height: 26, padding: '0 12px', fontSize: 12, whiteSpace: 'nowrap', flex: 'none' }),
                      onClick: function () { tbStore.set({ tradeView: 'ledger' }) },
                    }, pageT('tradeRecords'))),
                  // 余额 / 盈亏 / 买卖按钮 与右侧统计块并排;统计块最小宽度取自身内容(不写死 160),窄卡片里尽量不外溢
                  h('div', { className: 'tb-trade-actions', style: { display: 'flex', alignItems: 'flex-end', gap: 12 } },
                    h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 } },
                      h('div', { style: { fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } },
                        tradeMt(balanceWc), h('span', { style: { fontSize: 13, fontWeight: 400, marginLeft: 4, color: 'var(--dsw-alias-label-secondary, #888)' } }, TRADE_UNIT)),
                      // 与官网一致：始终带符号（零值显示 +$0.00），美元走 6 位小数避免小额盈亏被截断。
                      h('div', { style: { fontSize: 13, color: pnlColor, fontWeight: 600 } },
                        pageT('pnl') + ' ' + (pnlUsd < 0 ? '-' : '+') + tradeUsd6(Math.abs(pnlUsd)),
                        pnlPct != null ? ' (' + (pnlPct < 0 ? '-' : '+') + tradeFmt(Math.abs(pnlPct), 2) + '%)' : ''),
                      // 买入均价紧跟在盈亏下方(与余额 / 盈亏同属持仓信息),右侧统计块只留累计买入 / 累计卖出 / 累计盈亏
                      h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } },
                        pageT('avgBuyPrice') + ' ' + fmtMtPerUsd(avgBuy) + ' ' + TRADE_PRICE_UNIT)),
                    h('div', { className: 'tb-trade-stats', style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                      // 累计买卖直接用后端汇总的美元腿（同一笔买入/卖出实付实收，含手续费）
                      statRow(pageT('totalBought'), tradeUsd(account ? Number(account.total_bought_nano_usd) || 0 : 0)),
                      statRow(pageT('totalSold'), tradeUsd(account ? Number(account.total_sold_nano_usd) || 0 : 0)),
                      statRow(pageT('realizedPnl'), realized != null ? (realized > 0 ? '+' : realized < 0 ? '−' : '') + tradeUsd(Math.abs(realized)) : '—', { color: realizedColor })),
                  ),
                ),
              ),
              // 实时行情卡:flex: 1 占满左栏剩余高度,图表随卡片等比拉伸到可用区域(不变形)
              h('div', { style: Object.assign({}, tradeCard, { flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' }) },
                h('div', { style: { fontSize: 13, fontWeight: 700, marginBottom: 6 } }, pageT('marketTitle')),
                h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)', lineHeight: 1.6, marginBottom: 8 } }, pageT('priceFormula')),
                loadErr[0] ? h('button', { type: 'button', style: Object.assign({}, buttonStyle, { height: 26, fontSize: 12 }), onClick: load }, pageT('loadFail')) : null,
                h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, margin: '6px 0 8px' } },
                  h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)' } }, pageT('marketPriceBreakdown') + ' ' + TRADE_PRICE_UNIT),
                  h('span', { style: { fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } }, curPrice != null ? fmtMtPerUsd(curPrice) : '—'),
                  h('span', { style: { flex: 1 } }),
                  [[pageT('k5min'), '#6b7280'], [pageT('ma30m'), '#3b82f6'], [pageT('ma1h'), '#a855f7']].map(function (item) {
                    return h('span', { key: item[0], style: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--dsw-alias-label-secondary, #888)', marginLeft: 10 } },
                      h('span', { style: { width: 8, height: 8, borderRadius: '50%', background: item[1], display: 'inline-block' } }), item[0])
                  })),
                h('div', { style: { position: 'relative', flex: '1 1 auto', minHeight: 0, aspectRatio: '4 / 1' } }, h(TradeChart, { chart: buildTradeChart(market), cur: curPrice, avgBuy: avgBuy })),
              )),
            // 排行榜右栏:接口返回 enabled:false 后整栏收起(下次打开交易弹窗恢复可再探测)
            snap.leaderboardEnabled === false ? null : h('div', {
              className: 'tb-trade-col tb-trade-lb',
              style: Object.assign({}, tradeCard, { display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, padding: 0, overflow: 'hidden' }),
            }, h(TradeLeaderboardPanel)),
          ),
          view === 'buy' && market ? h(TradeBuyPanel, {
            market: market, account: account, usdBalance: usdBalance,
            onClose: function () { tbStore.set({ tradeView: null }) },
            onDone: function () { tbStore.set({ tradeView: null }); load() },
          }) : null,
          view === 'sell' && market ? h(TradeSellPanel, {
            market: market, account: account,
            onClose: function () { tbStore.set({ tradeView: null }) },
            onDone: function () { tbStore.set({ tradeView: null }); load() },
          }) : null,
          view === 'ledger' ? h(TradeLedgerPanel, {
            account: account,
            onClose: function () { tbStore.set({ tradeView: null }) },
          }) : null,
        ),
      )
    }

    /** 全局交易弹窗入口:只在 tradingOpen 时挂载 TradePanel(数据随开关重置)。 */
    function TradingOverlay() {
      var snap = useTbStore()
      if (!snap.tradingOpen || !runtimeCtx) return null
      return h(TradePanel, {})
    }

    /** 登录成功后的统一收尾：关闭弹窗、刷新登录态、同步模型。 */
    async function finishAuth() {
      tbStore.set({ authOpen: false })
      try {
        var me = await api('status').catch(function () { return null })
        if (me) tbStore.set({ loggedIn: Boolean(me.loggedIn), portalUrl: me.portalUrl })
        // 登录后仅此一处同步模型(原先 BalancePill/ComposerEntry 的登录跃迁同步已合并到这里);
        // 成功后记录数量基线,菜单里点「模型」行时的数量变化提示以此为准
        var res = await syncModelsFromGateway()
        if (res) {
          modelSyncState.lastCount = res.count
          tbStore.set({ notify: { kind: 'success', title: pageT('modelLinked').replace('{n}', String(res.count)), detail: '' } })
        }
      } catch { /* 面板里会提示模型接入状态 */ }
    }

    /** shell.overlay 账户/注册弹窗:登录态展示余额与快捷操作,未登录展示表单。 */
    // 由邮箱地址推断其服务商网页版收件箱入口(发码后自动跳转用)
    function mailHomeUrl(addr) {
      var domain = String(addr || '').split('@')[1] || ''
      domain = domain.toLowerCase()
      var map = {
        'qq.com': 'https://mail.qq.com', 'foxmail.com': 'https://mail.qq.com',
        '163.com': 'https://mail.163.com', '126.com': 'https://mail.126.com',
        'gmail.com': 'https://mail.google.com', 'googlemail.com': 'https://mail.google.com',
        'outlook.com': 'https://outlook.live.com', 'hotmail.com': 'https://outlook.live.com', 'live.com': 'https://outlook.live.com',
        'icloud.com': 'https://www.icloud.com/mail',
        'sina.com': 'https://mail.sina.com.cn', 'sohu.com': 'https://mail.sohu.com',
        'aliyun.com': 'https://mail.aliyun.com', 'yeah.net': 'https://mail.yeah.net',
        '139.com': 'https://mail.10086.cn',
      }
      if (map[domain]) return map[domain]
      return domain ? 'https://mail.' + domain : ''
    }

    function EntryOverlay() {
      var snap = useTbStore()
      var st = React.useState(null)
      var innerToast = React.useState(null)
      var balanceGain = React.useState(null) // { amount } 余额旁 +$x 浮现动画,8s 自动消失
      React.useEffect(function () {
      }, [snap.authOpen])
      React.useEffect(function () {
        if (!snap.authOpen) return
        var stopped = false
        api('status').then(function (data) {
          if (!stopped) { st[1](data); tbStore.set({ loggedIn: Boolean(data.loggedIn), portalUrl: data.portalUrl }) }
        }).catch(function () {})
        return function () { stopped = true }
      }, [snap.authOpen])
      // 模型目录不再后台轮询:点模型菜单里的「模型」行进入列表时立即同步(见 apply 里的 onModelTriggerClick)
      var close = function () { tbStore.set({ authOpen: false, startRecharge: false }) }
      // 账户/登录弹窗按 Esc 关闭：登录弹窗没有关闭按钮。hook 必须放在下面的条件返回之前
      React.useEffect(function () {
        var onKey = function (e) { if (e.key === 'Escape') close() }
        window.addEventListener('keydown', onKey)
        return function () { window.removeEventListener('keydown', onKey) }
      }, [])
      if (!snap.authOpen || !runtimeCtx) return null
      var data = st[0]
      var portal = (data && data.portalUrl) || 'https://bank.skillpie.cn'
      var anchor = snap.anchor || { right: window.innerWidth - 16, top: window.innerHeight - 80 }
      var panelWidth = 256
      var panelMaxHeight = 420
      // 未登录：不弹窗，只在入口按钮上方浮一个小卡片提示「已打开浏览器」，登录成功由配对轮询自动收尾（见 AuthCard）
      if (!(snap.loggedIn === true || (data && data.loggedIn))) {
        return h('div', {
          role: 'status', 'aria-live': 'polite',
          style: {
            position: 'fixed', width: 260, maxWidth: 'calc(100vw - 16px)',
            right: Math.max(8, window.innerWidth - anchor.right), top: Math.max(8, anchor.top - 150),
            background: 'var(--dsw-menu-surface-fill)', color: 'var(--dsw-alias-label-primary)',
            backdropFilter: 'var(--dsh-menu-backdrop-filter)', WebkitBackdropFilter: 'var(--dsh-menu-backdrop-filter)',
            borderRadius: 'var(--dsw-radius-md, 10px)', border: '1px solid var(--dsw-alias-border-l1)',
            boxShadow: 'var(--dsw-elevation-prominent)', zIndex: 1999,
          },
        }, h(AuthCard, { onAuthed: finishAuth, onClose: close }))
      }

      return h('div', { style: { position: 'fixed', inset: 0, zIndex: 1999 } },
        h('div', { style: { position: 'fixed', inset: 0, zIndex: -1 }, onClick: close }),
        h('div', {
          style: {
            position: 'fixed', width: panelWidth, maxWidth: 'calc(100vw - 16px)',
            right: Math.max(8, window.innerWidth - anchor.right),
            bottom: Math.max(8, window.innerHeight - anchor.top + 8),
            maxHeight: panelMaxHeight, overflow: 'auto',
            /* 与模型选择器菜单(MenuSurface)完全一致的材质 */
            background: 'var(--dsw-menu-surface-fill)',
            backdropFilter: 'var(--dsw-menu-backdrop-filter)',
            WebkitBackdropFilter: 'var(--dsw-menu-backdrop-filter)',
            color: 'var(--dsw-alias-label-primary)',
            borderRadius: 'var(--dsw-radius-md, 10px)', padding: 14,
            border: 0,
            '--dsw-elevation-stroke-color': 'var(--dsw-alias-border-l1)',
            boxShadow: 'var(--dsw-elevation-prominent)',
            border: '1px solid var(--dsw-alias-border-l1)',
          },
          onClick: function (e) { e.stopPropagation() },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 5, marginBottom: 10 } },
            h(TokenBankLogo, { size: 16, style: { position: 'relative', top: -1 } }),
            h('a', {
              href: portal, target: '_blank', rel: 'noopener noreferrer',
              style: { display: 'inline-flex', alignItems: 'center', cursor: 'pointer', textDecoration: 'none' },
              'aria-label': 'TokenBank',
            }, h('span', { className: 'tb-wordmark', style: { fontFamily: "'Frizon','FrizonLocal',sans-serif", fontSize: 17, fontWeight: 400, letterSpacing: 0.5, lineHeight: 1, color: '#111111', position: 'relative', top: -1, left: -1 } }, 'TOKENBANK')),
            h('span', { style: { flex: 1 } }),
            h(MessagesButton, null),
          ),
          data && data.loggedIn
            ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
                h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
                  h(EditableNickname, {
                    name: (data.user && (data.user.display_name || data.user.name)) || '',
                    email: data.email || '',
                  }),
                ),

                                h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
                  h('div', { style: { position: 'relative', display: 'inline-block', fontSize: 16, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } },
                    data.account && typeof data.account.balance_nano_usd === 'number'
                      ? '$' + (data.account.balance_nano_usd / 1e9).toFixed(2) : '—',
                    balanceGain[0] ? h('span', {
                      key: 'gain-' + balanceGain[0].ts,
                      style: {
                        position: 'absolute', left: '100%', top: 0, marginLeft: 6, whiteSpace: 'nowrap',
                        fontSize: 12, fontWeight: 700, color: '#d03050', pointerEvents: 'none',
                        animation: 'tb-balance-gain 1s ease-out both',
                      },
                    }, '+' + balanceGain[0].amount) : null),
                  h('span', { style: { display: 'inline-flex', gap: 6 } },
                    // 点击打开全局交易弹窗(百万词元)
                    data && data.loggedIn ? h('button', {
                      type: 'button', 'aria-label': pageT('depositManageTip'),
                      style: Object.assign({}, buttonStyle, { height: 26, padding: '0 12px', fontSize: 12, borderColor: 'var(--dsw-alias-border-l2, #c9ccd1)', marginLeft: 'auto' }),
                      onClick: function () {
                        tbStore.set({ authOpen: false, depositOpen: true })
                      },
                    }, pageT('depositManage')) : null,
                    h('button', {
                      type: 'button',
                      style: Object.assign({}, primaryButtonStyle, { height: 26, padding: '0 12px', fontSize: 12, justifyContent: 'center' }),
                      // 打开交易弹窗时重置排行榜入口:上次探测到 enabled:false 只在本次会话内生效
                      onClick: function () { tbStore.set({ authOpen: false, tradingOpen: true, tradeView: null, leaderboardEnabled: null, meName: (data.user && (data.user.display_name || data.user.name)) || '', meAvatar: (data.user && data.user.avatar_url) || '' }) },
                    }, pageT('trade')),

                  ),
                ),
                h(InlineRecharge, {
                  onPaid: async function () {
                    var before = data.account && typeof data.account.balance_nano_usd === 'number' ? data.account.balance_nano_usd : null
                    var fresh = await api('status').catch(function () { return null })
                    var gain = null
                    if (fresh) {
                      st[1](fresh); tbStore.set({ loggedIn: Boolean(fresh.loggedIn), portalUrl: fresh.portalUrl })
                      if (before != null && fresh.account && fresh.account.balance_nano_usd > before) gain = ((fresh.account.balance_nano_usd - before) / 1e9).toFixed(2)
                    }
                    if (gain) {
                      balanceGain[1]({ amount: gain, ts: Date.now() })
                      window.setTimeout(function () { balanceGain[1](null) }, 8000)
                    }
                    tbStore.set({ notify: { kind: 'success', title: pageT('rechargeDone'), detail: '' } })
                  },
                }),
                innerToast[0] ? h('div', {
                  style: {
                    display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px',
                    borderRadius: 8, background: 'var(--dsw-alias-bg-layer-1, #f7f7f8)', fontSize: 13,
                  },
                },
                  h('span', { style: { color: innerToast[0].error ? '#d03050' : '#22a04a', fontWeight: 700 } }, innerToast[0].error ? '✕' : '✓'),
                  h('span', { style: { flex: 1 } }, innerToast[0].text),
                  (!innerToast[0].error && innerToast[0].kind === 'models') ? h('button', {
                    type: 'button', style: Object.assign({}, buttonStyle, { height: 24, padding: '0 10px', fontSize: 12 }),
                    onClick: function () {
                      innerToast[1](null)
                      tbStore.set({ authOpen: false })
                      window.setTimeout(function () {
                        var triggers = document.querySelectorAll('button[aria-haspopup="menu"]')
                        for (var q = 0; q < triggers.length; q++) {
                          var lb = triggers[q].getAttribute('aria-label') || ''
                          if (/选择模型|Select model/.test(lb)) { triggers[q].click(); return }
                        }
                      }, 80)
                    },
                  }, pageT('goSwitch')) : null,
                ) : null,
              )
            // 未登录分支已在上方以居中登录弹窗返回，这里只剩已登录的账户内容
            : null,
        ),
      )
    }

    /** 模块③:余额不足引导横幅(shell.overlay,30s 轮询 host watcher)。 */
    function LowBalanceOverlay() {
      var snap = useTbStore()
      var event = React.useState(null)
      var hiddenSeq = React.useState(null)

      React.useEffect(function () {
        var stopped = false
        async function tick() {
          try {
            var data = await api('low-balance')
            if (!stopped && data && data.event) event[1](data.event)
          } catch { /* 面板未登录等情况 */ }
        }
        tick()
        var timer = setInterval(tick, 30000)
        return function () { stopped = true; clearInterval(timer) }
      }, [])

      if (!event[0]) return null
      if (hiddenSeq[0] === event[0].seq) return null
      var portalUrl = (runtimeCtx && tbStore.state.portalUrl) || 'https://bank.skillpie.cn'
      return h('div', {
        style: {
          position: 'fixed', left: '50%', transform: 'translateX(-50%)', top: 12, zIndex: 2000,
          background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
          border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 10,
          boxShadow: '0 8px 30px rgba(0,0,0,0.18)', padding: '10px 14px',
          display: 'flex', alignItems: 'center', gap: 10, maxWidth: '86vw',
        },
      },
        h(CoinIcon, { size: 16 }),
        h('span', { style: { fontSize: 13 } }, pageT('lowBalanceTitle')),
        h('a', {
          href: portalUrl, target: '_blank', rel: 'noopener noreferrer',
          style: { fontSize: 13, color: 'var(--dsw-alias-label-link, #2563eb)', textDecoration: 'underline' },
        }, pageT('lowBalanceRecharge')),
        h('button', {
          type: 'button', style: buttonStyle,
          onClick: function () { hiddenSeq[1](event[0].seq) },
        }, pageT('dismiss')),
      )
    }

    /** 模块④:设置→模型页各 provider 卡片内的「托管到 TokenBank」(provider-card keyed 槽)。 */
    function DepositSlot(props) {
      var entry = props.provider || {}
      var isTokenbank = entry.provider === 'tokenbank' || entry.id === 'tokenbank' || entry.settingsNs === MODEL_NS && entry.provider === 'tokenbank'
      if (isTokenbank) return null // TokenBank 自己的卡片不需要自托管入口
      if (!props.configured) return null // 未配置的 provider 没有可托管的 Key
      var snap = useTbStore()
      if (snap.loggedIn === false) return null // 未登录 TokenBank 门户:托管无从谈起,不显示按钮

      var busy = React.useState(false)
      var deposited = React.useState(null) // null=未知,{depositId,status}

      var anchorRef = React.useRef(null)

      var credentialRef = React.useCallback(function () {
        // DSH 约定引用:大写路由 + _API_KEY(与 ui-settings-models deriveKeyRef 一致)
        return String(entry.provider).toUpperCase().replace(/[^A-Z0-9]+/g, '_') + '_API_KEY'
      }, [])

      React.useEffect(function () {
        var stopped = false
        api('deposit-state', { ref: credentialRef() }).then(function (data) {
          if (!stopped) deposited[1](data.deposited ? { depositId: data.depositId, status: data.status || 'active' } : null)
        }).catch(function () { if (!stopped) deposited[1](null) })
        return function () { stopped = true }
      }, [])

      var submit = React.useCallback(async function (groupId) {
        busy[1](true)
        try {
          var body = { ref: credentialRef() }
          if (groupId != null) body.groupId = Number(groupId) // 不带时服务端逐分组探活自动选
          var res = await api('deposit-configured', body)
          if (res && res.deposited === false) {
            // 服务端探活失败:Key 打不通上游,拒绝托管
            var detail = res.probe && (res.probe.detail || res.probe.reason)
            tbStore.set({ notify: { kind: 'error', title: pageT('probeFailed'), detail: detail ? String(detail) : '' } })
          } else {
            deposited[1]({ depositId: null, status: 'active' })
            var ok = pageT('depositDone')
            if (res.probe && res.probe.outcome === 'inconclusive') ok += '(' + pageT('probeInconclusive') + ')'
            if (res.result && res.result.deposits) ok += '\n' + pageT('modelListCount').replace('{n}', String(res.result.deposits))
            tbStore.set({ notify: { kind: 'success', title: ok, detail: '' } })
          }
        } catch (err) {
          tbStore.set({ notify: { kind: 'error', title: pageT('probeFailed'), detail: String(err.message || err) } })
        }
        busy[1](false)
      }, [])

      var cancel = React.useCallback(async function () {
        busy[1](true)
        try {
          var state = depositedRef.current
          if (!state || state.depositId == null) {
            // 状态未知时按掩码兜底查一次再取消托管
            var st = await api('deposit-state', { ref: credentialRef() })
            if (st.deposited && st.depositId != null) state = { depositId: st.depositId, status: st.status || 'active' }
          }
          if (!state || state.depositId == null) throw new Error(pageT('depositDone'))
          await api('deposits-status', { id: state.depositId, enabled: false })
          deposited[1]({ depositId: state.depositId, status: 'disabled' })
          tbStore.set({ notify: { kind: 'success', title: pageT('depositCancelled'), detail: '' } })
        } catch (err) {
          tbStore.set({ notify: { kind: 'error', title: pageT('depositCancel'), detail: String(err.message || err) } })
        }
        busy[1](false)
      }, [])

      // 余额不足被错误规则自动取消托管后，用户充值完可在这里一键恢复
      var depositAgain = React.useCallback(async function () {
        busy[1](true)
        try {
          var state = depositedRef.current
          if (!state || state.depositId == null) {
            var st = await api('deposit-state', { ref: credentialRef() })
            if (st.deposited && st.depositId != null) state = { depositId: st.depositId, status: st.status || 'active' }
          }
          if (!state || state.depositId == null) throw new Error(pageT('depositDone'))
          await api('deposits-status', { id: state.depositId, enabled: true })
          deposited[1]({ depositId: state.depositId, status: 'active' })
          tbStore.set({ notify: { kind: 'success', title: pageT('depositDone'), detail: '' } })
        } catch (err) {
          tbStore.set({ notify: { kind: 'error', title: pageT('depositSubmitNow'), detail: String(err.message || err) } })
        }
        busy[1](false)
      }, [])

      // 槽位渲染在卡片正文;按钮以「原生 DOM 节点」搬进行头操作区(编辑/删除左边)。
      // 关键:不能用 React 管理的节点搬运——React 重渲染按旧位置回收会抛
      // NotFoundError 并卸载整个模型区块(设置页整页空白的根因);原生节点
      // 不参与 reconciliation,怎么搬都安全。
      var busyRef = React.useRef(false)
      React.useEffect(function () { busyRef.current = busy[0] }, [busy[0]])

      React.useEffect(function () {
        var anchor = anchorRef.current
        if (!anchor) return undefined
        var host = anchor.closest('li')
        var observer = null
        var btn = document.createElement('button')
        btn.type = 'button'
        btn.addEventListener('click', function () {
          var state = depositedRef.current
          if (state == null) openGroupPicker(btn, function (gid) { submit(gid) })
          else if (state.status === 'disabled') depositAgain()
          else cancel()
        })
        var sync = function () {
          var state = depositedRef.current
          btn.disabled = busyRef.current
          btn.textContent = busyRef.current ? '…'
            : (state == null ? pageT('settingsDeposit')
              : state.status === 'disabled' ? pageT('depositSubmitNow') : pageT('depositCancel'))
          // 与编辑/删除按钮同款样式:直接复用 CSS Modules 类名
          var actions = btn.parentElement
          if (!actions) return
          var others = Array.prototype.filter.call(actions.querySelectorAll('button'), function (b) { return b !== btn })
          if (!others.length) return
          // 常规态取第一个(编辑),托管中取最后一个(取消托管,红色危险样式)
          var src = state != null && state.status !== 'disabled' ? others[others.length - 1] : others[0]
          if (src && src.className) { btn.className = src.className; btn.style.cssText = '' }
        }
        var place = function () {
          if (!anchor.isConnected) return
          var actions = host && host.querySelector('[class*="rowActions"]')
          if (!actions) return
          if (btn.parentElement === actions) return
          try {
            actions.insertBefore(btn, actions.firstChild)
            sync()
          } catch (e) { /* DOM 抢占竞态,下一轮 observer 自愈 */ }
        }
        anchor._syncDepositButton = sync
        sync()
        place()
        if (host && typeof MutationObserver === 'function') {
          observer = new MutationObserver(function () {
            // 稳态纯早退:按钮已在目标操作区就什么都不做
            var actions = host.querySelector('[class*="rowActions"]')
            if (!actions || btn.parentElement === actions) return
            place()
          })
          observer.observe(host, { childList: true, subtree: true })
        }
        return function () {
          if (observer) observer.disconnect()
          if (btn.parentElement) btn.parentElement.removeChild(btn)
        }
        // submit/cancel 是 useCallback([]) 稳定引用;depositedRef 定义于下方但 effect 运行时已就绪
      }, [])

      var isDeposited = deposited[0] != null
      var depositStatus = deposited[0] ? deposited[0].status : null
      var depositedRef = React.useRef(null)
      depositedRef.current = deposited[0]
      React.useEffect(function () {
        if (anchorRef.current && anchorRef.current._syncDepositButton) {
          anchorRef.current._syncDepositButton()
        }
      }, [isDeposited, depositStatus, busy[0]])

      // React 侧只渲染一个隐形锚点(真实按钮由上面的 effect 原生创建搬运)
      return h('span', { ref: anchorRef, style: { display: 'none' } })
    }

    function DepositHint() {
      var snap = useTbStore()
      var portal = (tbStore.get().portalUrl) || 'https://bank.skillpie.cn'
      var hintClosed = React.useState(false)
      // 初始值取当前登录态:挂载时已登录不算「登录跃迁」,避免误清关闭标记
      var prevLogin = React.useRef(Boolean(snap.loggedIn))
      React.useEffect(function () {
        if (!snap.loggedIn) { prevLogin.current = false; return }
        if (!prevLogin.current) {
          // 真正的「未登录 → 登录」跃迁:重新展示提示
          prevLogin.current = true
          try { window.sessionStorage.removeItem('tb-deposit-hint-closed') } catch (e) {}
          hintClosed[1](false)
        }
      }, [snap.loggedIn])
      React.useEffect(function () {
        try { if (window.sessionStorage.getItem('tb-deposit-hint-closed') === '1') hintClosed[1](true) } catch (e) {}
      }, [])
      if (hintClosed[0]) return null
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8, padding: '8px 12px', borderRadius: 10, background: 'var(--dsw-alias-interactive-bg-subtle, transparent)', border: '0.5px solid var(--dsw-alias-border-l3)' } },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' } },
          h('span', null, pageT('depositHint')),
          h('span', null, pageT('depositCase1')),
          h('span', null, pageT('depositCase2')),
          h('span', null, pageT('depositCase3')),
          h('span', null, pageT('depositCase4')),
          h('span', null, pageT('depositCase5')),
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
          h('a', {
            href: portal, target: '_blank', rel: 'noreferrer',
            style: { fontSize: 12, color: 'var(--dsw-alias-label-link, var(--dsw-alias-label-primary))', textDecoration: 'none' },
          }, pageT('learnMore')),
          h('button', {
            type: 'button', title: pageT('dismissHint'), 'aria-label': pageT('dismissHint'),
            style: { border: 'none', background: 'transparent', cursor: 'pointer', padding: 2, display: 'inline-flex', alignItems: 'center', color: 'var(--dsw-alias-label-tertiary, #a0a3a8)' },
            onClick: function () {
              hintClosed[1](true)
              try { window.sessionStorage.setItem('tb-deposit-hint-closed', '1') } catch (e) {}
            },
          },
            h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' },
              h('path', { d: 'M18 6 6 18' }), h('path', { d: 'm6 6 12 12' })),
          ),
        ),
      )
    }

    function FooterStatus() {
      var status = React.useState(null)

      React.useEffect(function () {
        var stopped = false
        async function tick() {
          try {
            var data = await api('status')
            if (!stopped) {
              status[1](data)
              tbStore.set({ loggedIn: Boolean(data.loggedIn), portalUrl: data.portalUrl })
            }
          } catch { /* host 暂不可达 */ }
        }
        tick()
        var timer = setInterval(tick, 60000)
        return function () { stopped = true; clearInterval(timer) }
      }, [])

      if (!status[0]) return null
      var data = status[0]
      return h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
        h('span', {
          style: {
            width: 8, height: 8, borderRadius: '50%',
            background: data.loggedIn ? 'var(--dsw-alias-label-success, #2e7d32)' : 'var(--dsw-alias-label-warning, #b26a00)',
            display: 'inline-block', flex: 'none',
          },
        }),
        data.loggedIn ? pageT('connectedAs').replace('{email}', String(data.email || '')) : pageT('notConnected'),
      )
    }


    /**
     * 读 llm-pi-ai 命名空间的当前视图。settings.describe().namespaces 运行时是
     * **数组**(每项 { ns, value, revision, … };官方 ui-settings-models 用 Map 按 ns 取),
     * 之前按字符串下标取恒为 undefined → revision 一直是 undefined(等于无条件写)。
     */
    async function readModelNamespaceView(ctx) {
      const describe = await ctx.remote.settings.describe()
      const list = Array.isArray(describe?.namespaces) ? describe.namespaces : []
      const view = list.find(function (v) { return v && v.ns === MODEL_NS })
      return view && typeof view.revision === 'number' ? view : null
    }

    /** 只比较我们自己写入的字段(value 是「解析后」的值,可能带 schema 默认字段,不能整体 JSON 比)。 */
    function sameProviderProfile(a, b) {
      if (!a || !b) return false
      return a.displayName === b.displayName
        && a.apiKeyEnv === b.apiKeyEnv
        && a.api === b.api
        && a.baseURL === b.baseURL
        && JSON.stringify(a.models || []) === JSON.stringify(b.models || [])
    }

    /* ── 模型标签 ──────────────────────────────────────────────────────────
     * 会员专享分组的模型对非会员「可见、不可用」(网关返回 403 引导充值)。宿主模型
     * 选择器不给自定义 provider 开模型徽标(llm-pi-ai 的 profile 没有 badge 字段),但
     * 模型名外层留了稳定钩子 span[data-provider-id][data-model-id](触发器、根菜单
     * 当前值、选项行三处都有)。这里按模型 id 生成 ::after 规则,在模型名后补一枚
     * 小标签:会员用橙色「会员」,普通共享模型用蓝色「共享」,不占槽位、不替换宿主
     * 渲染。文案随界面语言变化时重写。 */
    var memberModelIds = []
    var sharedModelIds = []
    var memberTagCss = null // 已写入 <style> 的文本;null = 尚未写入
    var memberTagStyleEl = null
    var memberTagRequested = false // 本次页面加载是否已主动拉过目录

    /** CSS 字符串转义(反斜杠与双引号)。 */
    function cssString(value) {
      return '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
    }

    /** 模型标签样式:会员与共享模型各一条规则;对应分组为空或没有文案时省略。 */
    function buildModelTagCss(memberIds, sharedIds, memberLabel, sharedLabel) {
      var base = ';display:inline-block;flex:none;margin-left:4px;padding:0 6px;border-radius:999px'
        + ';font-size:11px;line-height:16px;font-style:normal;letter-spacing:0;text-align:center'
        + ';white-space:nowrap;vertical-align:baseline;position:relative;top:-0.05em'
      function rule(ids, label, color, background, weight) {
        var list = (ids || []).filter(function (id, i) {
          return typeof id === 'string' && id !== '' && ids.indexOf(id) === i
        })
        if (list.length === 0 || !label) return ''
        var selectors = list.map(function (id) {
          // 输入框下方的当前模型(触发器,模型名 span 在 *triggerLabel 容器里)不显示
          // 标签:常驻展示太吵,标签只留在模型菜单里
          return 'span[data-provider-id=' + cssString(MODEL_ROUTE) + '][data-model-id=' + cssString(id) + ']'
            + ':not([class*=triggerLabel]):not([class*=triggerLabel] *)::after'
        })
        return selectors.join(',')
          + '{content:' + cssString(label) + base + ';font-weight:' + weight + ';color:' + color + ';background:' + background + '}'
      }
      return [
        rule(memberIds, memberLabel, '#fff', '#ff4f1f', 600),
        rule(sharedIds, sharedLabel, 'var(--dsw-alias-state-business-primary,#2563eb)', 'var(--dsw-alias-state-business-tertiary,#e8f1ff)', 500),
      ].filter(Boolean).join('\n')
    }

    /** 把会员/共享模型集合写进 <style>;文本没变就不碰 DOM。 */
    function renderMemberTag() {
      var css = buildModelTagCss(memberModelIds, sharedModelIds, pageT('memberTag'), pageT('sharedTag'))
      if (css === memberTagCss) return
      memberTagCss = css
      if (memberTagStyleEl) memberTagStyleEl.textContent = css
    }

    /** 记录本次模型目录里的会员/共享模型:门户目录用 memberOnly/shared 明确标记,
     *  /v1/models 回落列表没有分类信息,不猜标签。 */
    function setMemberModels(list) {
      var memberIds = []
      var sharedIds = []
      var items = Array.isArray(list) ? list : []
      for (var i = 0; i < items.length; i++) {
        var item = items[i]
        var id = typeof item === 'string' ? item : (item && typeof item === 'object' ? item.id : '')
        if (typeof id !== 'string' || id === '' || memberIds.includes(id) || sharedIds.includes(id)) continue
        if (item && typeof item === 'object' && item.memberOnly === true) memberIds.push(id)
        else if (item && typeof item === 'object' && item.shared === true) sharedIds.push(id)
      }
      memberModelIds = memberIds
      sharedModelIds = sharedIds
      renderMemberTag()
    }

    /** 页面刚打开时标签是空的(目录同步由点击模型选择器/登录触发)。登录态下主动拉一次
     *  目录,只更新标签、不写 credentials/settings;没拉到就等下一次模型同步。 */
    async function refreshMemberTag(accessKey) {
      if (memberTagRequested) return
      memberTagRequested = true
      try {
        var models = await api('gateway-models', { accessKey: accessKey })
        setMemberModels(Array.isArray(models) ? models : ((models && (models.models || models.list)) || []))
      } catch (e) {
        memberTagRequested = false // 允许下次挂载再试
      }
    }

    /* ── 凭据写入去重 ──────────────────────────────────────────────────────
     * credentials.set 即使值未变也会重写并广播 credentials/reference-updated,宿主
     * ModelDirectoryResolver 收到后立刻 catalog.refresh()(菜单会闪一下「正在刷新
     * 模型列表…」)。点「模型」行每次都查目录,但 accessKey 通常没变,这里按
     * FNV-1a 64 位指纹(持久化在 localStorage,只用于去重)+ credentials.describe
     * 确认引用仍配置后跳过写入;换号/重新登录导致指纹变化、或引用被删掉时才写。 */
    var CREDENTIAL_FINGERPRINT_KEY = 'tb-credential-fingerprint'
    var lastStoredAccessKey = null

    function accessKeyFingerprint(accessKey) {
      try {
        // 同步计算(不依赖安全上下文里的 crypto.subtle,也不拖慢每次同步)
        var hash = 0xcbf29ce484222325n
        var prime = 0x100000001b3n
        var mask = 0xffffffffffffffffn
        for (var i = 0; i < accessKey.length; i++) {
          hash ^= BigInt(accessKey.charCodeAt(i))
          hash = (hash * prime) & mask
        }
        return hash.toString(16)
      } catch (e) { /* 没有 BigInt 的环境退回按本页内存去重 */ }
      return null
    }

    function readStoredFingerprint() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage.getItem(CREDENTIAL_FINGERPRINT_KEY)
      } catch (e) {}
      return null
    }

    function writeStoredFingerprint(fingerprint) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(CREDENTIAL_FINGERPRINT_KEY, fingerprint)
      } catch (e) {}
    }

    async function storeAccessKeyIfNeeded(ctx, accessKey) {
      var fingerprint = accessKeyFingerprint(accessKey)
      var known = lastStoredAccessKey === accessKey
        || (fingerprint !== null && readStoredFingerprint() === fingerprint)
      if (known) {
        if (!(ctx.remote.credentials && typeof ctx.remote.credentials.describe === 'function')) return
        try {
          var response = await ctx.remote.credentials.describe([KEY_REF])
          // 兼容两种 remote 返回形态:直接返回记录表,或 RemoteResult { ok, value }
          var info = response && response.ok === true && response.value ? response.value : response
          if (info && info[KEY_REF] && info[KEY_REF].configured) {
            lastStoredAccessKey = accessKey
            return
          }
        } catch (e) { /* describe 失败时按需写入 */ }
      }
      // typed gateway 契约:credentials/set 就是两个位置参数 (ref, value)
      // (packages/api/remotes/lib/client.js zod: parameter_0=ref, parameter_1=value)
      const stored = await ctx.remote.credentials.set(KEY_REF, accessKey)
      if (stored && stored.ok === false) throw new Error(stored.error?.message || 'failed to store key')
      lastStoredAccessKey = accessKey
      if (fingerprint) writeStoredFingerprint(fingerprint)
    }

    /**
     * OpenAI SDK 只在 baseURL 后追加 `/chat/completions` 或 `/responses`，
     * 而 TokenBank 网关路由统一带 `/v1`；Anthropic SDK 自己追加 `/v1/messages`，
     * 所以只有 Anthropic 协议直接使用门户根地址。
     */
    function modelProviderBaseURL(baseURL, api) {
      const normalized = String(baseURL || '').trim().replace(/\/+$/, '')
      if (api === 'anthropic-messages' || /\/v1$/.test(normalized)) return normalized
      return normalized + '/v1'
    }

    /**
     * Mirror CustomProviderCard: store the credential reference, then set
     * providers.tokenbank fenced on the revision we just read. 与已存 profile
     * 完全一致时跳过 settings 写入(避免每次点击选择器都 bump revision 并触发
     * 一次宿主模型目录刷新)。Returns { ok, changed, count, conflict? }.
     */
    async function addProviderToModels(ctx, baseURL, models) {
      if (!models.accessKey) throw new Error('credentials.set: empty access key (gateway-models response lost the key field?)')
      // 模型标签跟随最新目录,不依赖 settings 是否真的写入(页面刷新后首次同步 profile
      // 往往没变,但标签样式是空的,必须补)。memberOnly/shared 只进标签,不进 provider entries。
      setMemberModels(models.list)
      // 凭据未变化时不重复写(避免宿主模型目录刷新造成菜单闪烁);引用被删掉时会补写。
      await storeAccessKeyIfNeeded(ctx, models.accessKey)

      const entries = (models.list || []).map(function (item) {
        if (typeof item === 'string') return { id: item }
        const entry = { id: item.id }
        // 别名一律留空 = 显示名与模型 id 一致(用户要求;display_name 不再下发)
        if (Array.isArray(item.input) && item.input.length > 0) entry.input = item.input
        // 推理档位:{off:null,low:'low',high:'high',...} → profile 的 reasoningEfforts
        if (item.reasoningEfforts && Object.keys(item.reasoningEfforts).length > 0) entry.reasoningEfforts = item.reasoningEfforts
        if (item.contextWindow) entry.contextWindow = item.contextWindow
        if (item.maxTokens) entry.maxTokens = item.maxTokens
        return entry
      })
      // 分组渠道协议(claude→anthropic-messages);未知仍按 openai-completions
      const api = models.protocol === 'anthropic-messages' || models.protocol === 'openai-responses'
        ? models.protocol
        : 'openai-completions'
      const profile = {
        displayName: 'TokenBank',
        apiKeyEnv: KEY_REF,
        api,
        baseURL: modelProviderBaseURL(baseURL, api),
        models: entries,
      }
      const existing = await readModelNamespaceView(ctx)
      const current = existing ? existing.value?.providers?.[MODEL_ROUTE] : undefined
      if (sameProviderProfile(current, profile)) return { ok: true, changed: false, count: entries.length }
      const response = await ctx.remote.settings.mutate(MODEL_NS,
        [{ op: 'set', path: ['providers', MODEL_ROUTE], value: profile }], existing ? existing.revision : undefined)
      if (response && response.ok === false) {
        if (response.error?.code === 'settings/conflict') return { ok: false, conflict: true }
        throw new Error(response.error?.message || 'settings write refused')
      }
      return { ok: true, changed: true, count: entries.length }
    }

    /**
     * 拉一次网关模型目录并写入 provider(status → gateway-models → addProviderToModels)。
     * 未登录(status 无 accessKey)返回 null。返回 { count, changed, conflict }。
     * 登录流程、手动「获取模型」、点击选择器三条路径共用。
     */
    async function syncModelsFromGateway() {
      if (!runtimeCtx || !runtimeCtx.remote || !runtimeCtx.remote.settings) return null
      const fresh = await api('status')
      if (!fresh || !fresh.accessKey) return null
      const models = await api('gateway-models', { accessKey: fresh.accessKey })
      const list = Array.isArray(models) ? models : (models?.models || models?.list || [])
      const res = await addProviderToModels(runtimeCtx, fresh.baseURL || fresh.portalUrl || 'https://bank.skillpie.cn',
        { accessKey: fresh.accessKey, list: list, protocol: models && models.protocol })
      return { count: list.length, changed: Boolean(res && res.changed), conflict: Boolean(res && res.conflict) }
    }

    /* ── 点击模型菜单里的「模型」二级入口 → 立即同步一次 ───────────────────
     * 一级触发器(打开根菜单)不同步;只有点根菜单里的「模型」行(进入模型列表)
     * 才立即拉最新目录,每次点击都查,不做节流。宿主 ModelDirectoryResolver 订阅
     * settings/document-updated 等事件后会 catalog.refresh(),已打开的列表会原地补齐。 */
    var MODEL_ROW_RE = /^(模型|Model|モデル|modelo|Modèle|Modell|Модель|Modelo)$/
    var modelSyncState = { lastCount: null, inflight: false }

    function onModelTriggerClick(ev) {
      try {
        var target = ev && ev.target
        var el = target && typeof target.closest === 'function' ? target.closest('button[role="menuitem"]') : null
        if (!el) return
        // 只认模型菜单根面板里的「模型」行:第一个 span(cellLabel)文案精确匹配;
        // 「推理等级」、团队协作等其它行,以及一级触发器本身都不触发
        var labelSpan = el.querySelector('span')
        var rowText = labelSpan ? (labelSpan.textContent || '').trim() : ''
        if (!MODEL_ROW_RE.test(rowText)) return
        // 未登录态点击:一个请求都不发(本地登录态由各组件挂载/登录流程写入 tbStore)
        var snap = tbStore.get()
        if (!snap || !snap.loggedIn) return
        if (modelSyncState.inflight) return // 上一笔查询在途时不再叠加
        modelSyncState.inflight = true
        syncModelsFromGateway().then(function (res) {
          modelSyncState.inflight = false
          if (!res) return // 未登录:不记时间,登录后首次点击照常同步
          var prev = modelSyncState.lastCount
          modelSyncState.lastCount = res.count
          // 静默刷新;仅模型数量变化时提示(首次由登录流程提示,这里 prev 为 null 不弹)
          if (prev != null && prev !== res.count) {
            tbStore.set({ notify: { kind: 'success', title: pageT('modelListUpdated').replace('{n}', String(res.count)), detail: '' } })
          }
        }).catch(function (e) {
          modelSyncState.inflight = false
          console.warn('[dsh-tokenhub] click sync models failed:', String(e && e.message || e))
        })
      } catch (e) { /* document 监听器内异常不能冒泡到宿主 */ }
    }

    /* ── 非会员点击会员专享模型:阻止切换并弹提示 ─────────────────────────
     * 模型菜单行是 button[role="menuitemradio"],其模型名 span 带
     * data-provider-id/data-model-id。捕获阶段拦下点击:当前选中的模型保持不变,
     * 键盘 Enter/Space 触发的原生 click 也会走到这里。 */
    function onMemberModelClick(ev) {
      try {
        var target = ev && ev.target
        if (!target || typeof target.closest !== 'function') return
        var row = target.closest('button[role="menuitemradio"]')
        if (!row) return
        var label = row.querySelector('span[data-provider-id="' + MODEL_ROUTE + '"][data-model-id]')
        if (!label) return
        var modelId = label.getAttribute('data-model-id')
        if (!modelId || memberModelIds.indexOf(modelId) === -1) return
        var memberState = tbStore.get()
        var paidBalanceKnown = memberState.memberPaidBalanceNanoUSD !== null && memberState.memberPaidBalanceNanoUSD !== undefined
        var hasPaidBalance = !paidBalanceKnown || memberState.memberPaidBalanceNanoUSD > 0
        if (memberState.isMember === true && hasPaidBalance) return
        ev.preventDefault()
        ev.stopPropagation()
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation()
        tbStore.set({ notify: { kind: 'error', title: pageT('memberOnlyToast'), detail: pageT('memberOnlyToastDetail') } })
      } catch (e) { /* document 监听器内异常不能冒泡到宿主 */ }
    }

    /** 退出登录:从模型列表移除 TokenBank provider(尽力而为,失败不阻塞登出)。 */
    async function removeProviderFromModels(ctx) {
      setMemberModels([]) // provider 都移除了,会员/共享标签一并清掉
      try {
        const existing = await readModelNamespaceView(ctx)
        const revision = existing ? existing.revision : undefined
        const response = await ctx.remote.settings.mutate(MODEL_NS,
          [{ op: 'unset', path: ['providers', MODEL_ROUTE] }], revision)
        if (response && response.ok === false) {
          // 目标不存在(settings/target-missing 之类)视为已删除
          console.warn('[dsh-tokenhub] remove provider:', response.error?.code || response.error?.message)
        }
      } catch (e) {
        console.warn('[dsh-tokenhub] remove provider failed:', String(e && e.message || e))
      }
    }

    /* ── auth forms ─────────────────────────────────────────────────────── */

    /** 剪贴板兜底：webview 没有 navigator.clipboard 权限时用临时 textarea + execCommand 复制。返回是否成功。 */
    function fallbackCopy(text) {
      var ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      var ok = false
      try { ok = document.execCommand('copy') === true } catch (e) { /* 尽力而为 */ }
      try { document.body.removeChild(ta) } catch (e2) { /* 节点可能已被宿主移除 */ }
      return ok
    }

    /** 复制文本：优先 navigator.clipboard，失败/不可用时退回 execCommand。返回 Promise<boolean>。 */
    function copyText(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          var p = navigator.clipboard.writeText(text)
          if (p && typeof p.then === 'function') {
            return p.then(function () { return true }, function () {
              try { return fallbackCopy(text) } catch (e) { return false }
            })
          }
          return Promise.resolve(true)
        }
      } catch (e) { /* 退回 execCommand */ }
      try { return Promise.resolve(fallbackCopy(text)) } catch (e2) { return Promise.resolve(false) }
    }

    /** 登录等待卡片：微信登录必须在系统浏览器里完成（微信授权页的 CSP 不允许在 iframe 内回跳），
     *  所以这里只做三件事：申请配对码 → 尝试用系统浏览器打开官网登录页(带 ?pair=<code>) → 轮询配对结果。
     *  有些电脑不会自动跳转到浏览器：底部常驻等宽「点击登录」按钮，点击后再次尝试打开并复制登录链接 +
     *  toast 提示，用户也能手动把链接粘贴到任意浏览器完成登录。 */
    function AuthCard(props) {
      var t = pageT
      var onAuthed = props.onAuthed
      var portalUrl = String(tbStore.state.portalUrl || 'https://bank.skillpie.cn').replace(/\/+$/, '')

      var pairCode = React.useState('')
      var failed = React.useState('') // '' | 'start' | 'expired'
      var attempt = React.useState(0)
      var pairUrl = pairCode[0] ? portalUrl + '/?pair=' + pairCode[0] : ''

      var startAnother = function () {
        pairCode[1]('')
        failed[1]('')
        attempt[1](attempt[0] + 1)
      }

      // 申请配对码并尝试自动打开浏览器（重试时重新申请一个）
      React.useEffect(function () {
        var stopped = false
        pairCode[1]('')
        failed[1]('')
        api('pair-start').then(function (started) {
          if (stopped) return
          if (!started || !started.code) { failed[1]('start'); return }
          pairCode[1](started.code)
          // 自动打开只是尽力而为：失败不拦流程，底部「点击登录」可以再次打开并复制链接
          return api('open-external', { url: portalUrl + '/?pair=' + started.code }).then(function (res) {
            if (!stopped && res && res.ok === false) { /* 交给「点击登录」兜底 */ }
          }).catch(function () {})
        }).catch(function () { if (!stopped) failed[1]('start') })
        return function () { stopped = true }
      }, [portalUrl, attempt[0]])

      // 轮询配对结果：拿到会话后走统一的登录后流程；失败/超时后停止轮询
      React.useEffect(function () {
        if (!pairCode[0] || failed[0]) return
        var stopped = false
        var timer = null
        var tick = async function () {
          if (stopped) return
          try {
            var res = await api('pair-poll', { code: pairCode[0] })
            if (stopped) return
            if (res && res.status === 'confirmed') { pairCode[1](''); await onAuthed(); return }
            if (res && (res.status === 'expired' || res.status === 'unknown')) { failed[1]('expired'); return }
          } catch (err) { /* 网络抖动：下一轮再试 */ }
          if (!stopped && !failed[0]) timer = window.setTimeout(tick, 2000)
        }
        timer = window.setTimeout(tick, 1500)
        return function () { stopped = true; if (timer) window.clearTimeout(timer) }
      }, [pairCode[0], failed[0]])

      var boxStyle = { width: '100%', boxSizing: 'border-box', padding: '14px 14px 12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }
      var fullButtonStyle = Object.assign({}, primaryButtonStyle, {
        width: '100%', boxSizing: 'border-box', justifyContent: 'center', display: 'inline-flex', alignItems: 'center',
      })
      // 点击登录：再试一次系统浏览器，同时把登录链接复制到剪贴板并 toast（有些电脑不会自动跳浏览器）
      var clickLogin = function () {
        if (!pairUrl) return
        copyText(pairUrl).then(function (ok) {
          tbStore.set({
            notify: {
              kind: ok ? 'success' : 'error',
              title: ok ? pageT('pairLinkCopied') : pageT('pairLinkCopyFailed'),
              detail: ok ? '' : pairUrl,
              seq: Date.now(),
            },
          })
        })
        api('open-external', { url: pairUrl }).catch(function () {})
      }
      if (failed[0]) {
        return h('div', { style: boxStyle },
          h('div', { style: errorStyle }, t(failed[0] === 'expired' ? 'pairExpired' : 'pairStartFailed')),
          h('button', { type: 'button', style: fullButtonStyle, onClick: startAnother }, t('retry')),
          h('button', { type: 'button', style: quietLinkStyleShared, onClick: props.onClose }, t('pairCancel')),
        )
      }
      return h('div', { style: boxStyle },
        h('div', { style: { width: 22, height: 22, border: '2px solid var(--dsw-alias-border-l1)', borderTopColor: '#ff4f1f', borderRadius: '50%', animation: 'tb-spin 0.9s linear infinite' } }),
        h('div', { style: { fontSize: 13, fontWeight: 600 } }, t('pairWaiting')),
        h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('pairWaitingSub')),
        h('button', { type: 'button', style: quietLinkStyleShared, onClick: props.onClose }, t('pairCancel')),
        h('button', {
          type: 'button',
          style: Object.assign({}, fullButtonStyle, { opacity: pairUrl ? 1 : 0.5, cursor: pairUrl ? 'pointer' : 'default' }),
          disabled: !pairUrl,
          onClick: clickLogin,
        }, t('pairClickLogin')),
      )
    }


    /* ── logged-in cards ────────────────────────────────────────────────── */

    /** 侧栏主视图:完整门户网页内嵌(dsh-skillhub 模式),工具栏带刷新与外链。 */
    function EmbeddedPortal() {
      var loadedState = React.useState(false)
      var loaded = loadedState[0], setLoaded = loadedState[1]
      var tickState = React.useState(0)
      var tick = tickState[0], setTick = tickState[1]
      var portal = tbStore.state.portalUrl || 'https://bank.skillpie.cn'
      var reload = React.useCallback(function () {
        setLoaded(false)
        setTick(function (v) { return v + 1 })
      }, [])
      return h('div', {
        style: {
          height: '100%', minHeight: 0, boxSizing: 'border-box',
          background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
          display: 'flex', flexDirection: 'column',
        },
      },
        h('div', {
          style: {
            display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px',
            borderBottom: '1px solid var(--dsw-alias-border-l1)',
          },
        },
          h(CoinIcon, { size: 16 }),
          h('span', { style: { fontSize: 13, fontWeight: 600 } }, pageT('title')),
          h('span', { style: { flex: 1 } }),
          h('button', {
            type: 'button', onClick: reload, title: pageT('reload'), 'aria-label': pageT('reload'),
            style: {
              display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 10px',
              borderRadius: 7, border: '1px solid var(--dsw-alias-border-l1)', cursor: 'pointer',
              background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', fontSize: 12,
            },
          }, pageT('reload')),
          h('a', {
            href: portal, target: '_blank', rel: 'noopener noreferrer',
            style: {
              display: 'inline-flex', alignItems: 'center', height: 26, padding: '0 10px',
              borderRadius: 7, border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
              fontSize: 12, textDecoration: 'none',
            },
          }, pageT('openPortal')),
        ),
        h('div', { style: { position: 'relative', flex: 1, minHeight: 0, background: '#ffffff' } },
          !loaded ? h('div', {
            style: {
              position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--dsw-alias-label-secondary)', fontSize: 13, background: 'var(--dsw-alias-bg-base)',
            },
          }, pageT('loading')) : null,
          h('iframe', {
            key: tick,
            src: portal,
            title: pageT('title'),
            onLoad: function () { setLoaded(true) },
            style: {
              position: 'absolute', inset: 0, width: '100%', height: '100%',
              border: 'none', display: loaded ? 'block' : 'none',
            },
            allow: 'clipboard-write',
          }),
        ),
      )
    }

    /* ── module ─────────────────────────────────────────────────────────── */

    // ======================================================================
    // 注入在 factory(require) 内,可用 factory 的 require 取 react;
    // ======================================================================
    return {
      name: 'dsh-tokenhub',
      // 'remote' 是宿主服务名(remote.settings/remote.credentials 挂在它下面);
      // 只写子路径会报 cannot get property "remote" without inject
      inject: ['slots', 'locale', 'remote', 'remote.settings', 'remote.credentials'],
      apply: function (ctx) {
      // Frizon 子集字体(@font-face);颜色用 currentColor,暗色模式自动反白
      if (typeof document !== 'undefined' && document.head) {
        var wmCss = document.createElement('style')
        wmCss.textContent = "@font-face{font-family:'FrizonLocal';src:url(data:font/woff;base64," + FRIZON_WOFF + ") format('woff')}body[data-ds-dark-theme] .tb-wordmark{color:#ffffff!important}.tb-wordmark{transition:color .15s ease}a:hover .tb-wordmark{color:#2f6bff!important}"
        document.head.appendChild(wmCss)
        // 余额 pill 登录闪烁 5s 提示可点击
        var flashCss = document.createElement('style')
        flashCss.textContent = '@keyframes tb-spin{to{transform:rotate(360deg)}}.tb-balance-flash{color:#ff7a3d!important;box-shadow:inset 0 0 0 1px #ff7a3d}#tb-entry-btn{border-radius:var(--dsw-radius-sm, 8px)}#tb-entry-btn:hover,#tb-entry-btn.tb-balance-open{background:var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.08))!important;color:var(--dsw-alias-label-secondary, #888)!important}'
        document.head.appendChild(flashCss)
        ctx.effect(function () {
          return function () { if (flashCss.parentNode) flashCss.parentNode.removeChild(flashCss) }
        }, 'dsh-tokenhub: balance flash style')
        // 入口按钮 hover 形态:灰底 + 箭头反转(与模型选择器 hover 一致)
        var entryCss = document.createElement('style')
        entryCss.textContent = '@keyframes tb-balance-gain{0%{opacity:0;transform:translateY(4px)}25%{opacity:1;transform:translateY(0)}75%{opacity:1}100%{opacity:0;transform:translateY(-6px)}}' + '.tb-entry-open .tb-entry-chevron{transition:transform .15s ease;transform:rotate(180deg)}' + '.tb-nick:hover .tb-nick-pen{opacity:1}' + '.tb-nick-pen{color:#ff4f1f}' + '.tb-msg-scroll::-webkit-scrollbar{width:8px}' + '.tb-msg-scroll::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2,#c9ccd1);border-radius:999px;border:2px solid transparent;background-clip:padding-box}' + '.tb-msg-scroll::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-label-secondary,#888);background-clip:padding-box;border:2px solid transparent}' + '.tb-msg-scroll{scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l2,#c9ccd1) transparent}' + '@media (max-width:600px){.tb-entry-bal{display:none!important}}' + '@media (max-width:640px){.tb-trade-actions{flex-wrap:wrap}.tb-trade-stats{min-width:0!important}.tb-trade-sheet{max-width:calc(100vw - 16px)!important;padding:14px!important}.tb-trade-scroll{margin:0 -14px;padding:0 14px}}' + '@media (max-width:760px){.tb-trade-sheet{height:auto!important;max-height:88vh;overflow:auto!important}.tb-trade-body{grid-template-columns:minmax(0,1fr)!important}.tb-trade-main{overflow:visible!important}.tb-trade-lb{max-height:460px;margin-top:12px}.tb-trade-top{flex-wrap:wrap}.tb-trade-top>div{flex:1 1 100%!important}}'
        document.head.appendChild(entryCss)
        ctx.effect(function () {
          return function () { if (entryCss.parentNode) entryCss.parentNode.removeChild(entryCss) }
        }, 'dsh-tokenhub: entry hover style')
        // 排行榜头像占位色 / 前三名徽标色(亮暗各一份,与门户同色相)
        var toneCss = document.createElement('style')
        toneCss.textContent = lbToneCss()
        document.head.appendChild(toneCss)
        ctx.effect(function () {
          return function () { if (toneCss.parentNode) toneCss.parentNode.removeChild(toneCss) }
        }, 'dsh-tokenhub: leaderboard tone style')
        // 模型标签样式:文本由模型目录同步结果驱动(见 setMemberModels),dispose 时移除
        var memberTagStyle = document.createElement('style')
        memberTagStyle.id = 'tb-member-tag-style'
        memberTagStyle.textContent = memberTagCss || ''
        document.head.appendChild(memberTagStyle)
        memberTagStyleEl = memberTagStyle
        ctx.effect(function () {
          return function () {
            memberTagStyleEl = null
            if (memberTagStyle.parentNode) memberTagStyle.parentNode.removeChild(memberTagStyle)
          }
        }, 'dsh-tokenhub: member tag style')

      }
      ctx.effect(function () {
          return ctx.locale.register(NS, { zh: zh, en: en })
        }, 'dsh-tokenhub: dictionaries')

        pageT = (ctx.locale && typeof ctx.locale.bind === 'function')
          ? ctx.locale.bind(NS)
          : function (key) { return (zh[key] != null ? zh[key] : (en[key] != null ? en[key] : key)) }

        // 界面语言切换 → 「会员」标签文案重写(词典登记与语言切换都会通知)。
        if (ctx.locale && typeof ctx.locale.subscribe === 'function') {
          ctx.effect(function () { return ctx.locale.subscribe(renderMemberTag) }, 'dsh-tokenhub: member tag locale')
        }

        /* ── 模块②③④:选择器入口 + 弹层 + 设置页托管/状态 ── */
        runtimeCtx = ctx

        // 点击模型菜单根面板的「模型」行进入列表(捕获阶段)→ 立即同步一次最新模型目录;
        // 一级触发器(打开根菜单)不同步。宿主订阅 settings/document-updated 后会原地刷新已打开的菜单。
        // dispose 时移除监听。
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('click', onModelTriggerClick, true)
          document.addEventListener('click', onMemberModelClick, true)
          ctx.effect(function () {
            return function () {
              modelSyncState.inflight = false
              document.removeEventListener('click', onModelTriggerClick, true)
              document.removeEventListener('click', onMemberModelClick, true)
            }
          }, 'dsh-tokenhub: model picker click sync')
        }

        // 输入框工具行、模型选择器左侧的紧凑入口按钮(弹账户/注册窗;登录态展示 LOGO+余额)
        ctx.slots.inject('conversation.input.right', function () {
          return ctx.slots.register({
            name: 'conversation.input.right',
            id: 'dsh-tokenhub-entry',
            order: 0,
            locale: NS,
          }, ComposerEntry)
        })

        // 同一个槽只 inject 一次:多次 inject 会互相覆盖(之前 auth 注册被
        // lowbalance 顶掉,菜单点击后弹窗不渲染)。三个 overlay 一次注册齐。
        ctx.slots.inject('shell.overlay', function () {
          ctx.slots.register({
            name: 'shell.overlay',
            id: 'dsh-tokenhub-notify',
            locale: NS,
            inject: function () { return {} },
          }, NotifyOverlay)
          ctx.slots.register({
            name: 'shell.overlay',
            id: 'dsh-tokenhub-auth',
            locale: NS,
          }, EntryOverlay)
          ctx.slots.register({
            name: 'shell.overlay',
            id: 'dsh-tokenhub-lowbalance',
            locale: NS,
          }, LowBalanceOverlay)
          ctx.slots.register({
            name: 'shell.overlay',
            id: 'dsh-tokenhub-trading',
            locale: NS,
          }, TradingOverlay)
          ctx.slots.register({
            name: 'shell.overlay',
            id: 'dsh-tokenhub-messages',
            locale: NS,
          }, MessagesOverlay)
          return ctx.slots.register({
            name: 'shell.overlay',
            id: 'dsh-tokenhub-deposit',
            locale: NS,
          }, DepositOverlay)
        })

        ctx.slots.inject('settings.models.provider-card', function () {
          return ctx.slots.register({
            name: 'settings.models.provider-card',
            key: MODEL_NS,
            locale: NS,
          }, DepositSlot)
        })

        ctx.slots.inject('settings.models.footer', function () {
          ctx.slots.register({
            name: 'settings.models.footer',
            id: 'dsh-tokenhub-hint',
            order: 89,
            locale: NS,
          }, DepositHint)
        })
        // 调试句柄:无头验证/排障用,直接驱动全局状态(弹窗等);rechargePanel/parseQrSvg 供冒烟测试单独渲染充值面板
        if (typeof window !== 'undefined') window.__TB__ = { openDeposit: function () { tbStore.set({ depositOpen: true }) }, store: tbStore, rechargePanel: InlineRecharge, parseQrSvg: parseQrSvg }
      },
    }
  },
})
