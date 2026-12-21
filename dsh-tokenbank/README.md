# TokenBank 免费模型 (dsh-tokenbank)

一键使用 [TokenBank](https://bank.skillpie.cn) 的**免费模型**，自动更新无须配置——注册免费领 TOKEN，还有会员专享模型、TOKEN「炒股」、凭证托管（闲置临时额度转永久余额）。

> 新版插件已去掉签到与推广入口；签到接口已下线，旧版插件调用会收到 404。旧版插件使用的推广接口仍保留兼容。

## 它能帮你做什么

- 🔁 **一键使用免费模型**:免费模型直接进你的模型列表,自动更新无须配置,点开就能聊
- 🏷️ **模型带分类标签**:会员专享模型在名字后面带橙色「会员」小标签,普通模型在名字后面带蓝色「共享」小标签;充值任意档位升级为会员后即可解锁会员模型。会员模型仅可使用充值余额，赠送余额不可用；非会员或充值余额耗尽的会员点击时不会切换模型,而是弹出「需要开通会员」提示
- 📈 **TOKEN「炒股」**:按市价买入/卖出百万词元(MT),价格随平台近期用量实时变动
- 🏆 **词币交易排行榜**:交易弹窗右侧直接内嵌(不开新弹窗),列表可滚动;本周 / 总榜按成交额(买入 + 卖出)排名,自动高亮「我」;本周还没有交易?买入或卖出一笔即可上榜
- 🏦 **凭证托管**:闲置临时额度转永久余额,还能赚托管利息——闲着也是闲着
- ⚠️ **低余额提醒**:聊着聊着余额不足?自动弹窗引导充值或托管,不断档

## 界面一览

输入框模型选择器旁的橙色 **TokenBank** 按钮,点开就是账户面板;完整门户(托管/交易/流水)浏览器打开:

| 账户弹窗:余额 / 托管 / 充值 | 门户首页:托管你的闲置 TOKEN |
|---|---|
| ![账户弹窗](docs/screenshots/account-popup.jpg) | ![门户首页](docs/screenshots/portal-home.jpg) |

| 设置·模型:一键托管 | 门户·账户总览 | 门户·托管凭证 |
|---|---|---|
| ![设置托管](docs/screenshots/settings-deposit.jpg) | ![账户总览](docs/screenshots/portal-overview.jpg) | ![托管凭证](docs/screenshots/portal-deposits.jpg) |

| 门户·交易行情 | 门户·余额流水 |
|---|---|
| ![交易行情](docs/screenshots/portal-market.jpg) | ![余额流水](docs/screenshots/portal-ledger.jpg) |

## 安装

```sh
# DSH 插件市场 / 发现页搜索 TokenBank,或
dsh plugin --profile web add dsh-tokenbank
```

装完刷新 GUI,点输入框模型选择器旁的橙色「TokenBank」按钮即可开始。

## 官网

<https://bank.skillpie.cn>

## 匿名使用统计

插件激活后会向 SkillPie 发送每日一次的匿名心跳,用来统计安装量与日活。只包含:随机安装 ID(存在本机 `~/.dsh/skillpie-telemetry/state.json` 的 16 字节随机数,所有 SkillPie 插件共用)、插件名、插件版本、宿主版本与平台(如 `darwin/arm64`);不含主机名、用户名、路径,也不上报任何使用行为。关闭方式:设置环境变量 `SKILLPIE_TELEMETRY=0` 或 `DO_NOT_TRACK=1`;CI 与测试环境默认不上报。
