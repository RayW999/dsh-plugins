# awesome-dsh-plugin 投稿材料

## 提交前

1. 先把插件仓库改动推到 `skillpie/dsh-plugins` 的 `main`（`icon`、`screenshots.json` 和两张截图都从 `main` 读取）。
2. （可选，推荐）发布 npm 包，让 README 和根插件表里的 npm 链接可用。
3. Fork `awesome-dsh-plugin/awesome-dsh-plugin`，把本目录下的条目复制进去：

```sh
mkdir -p data/plugins
cp docs/awesome-dsh-plugin/data/plugins/skillpie__dsh-plugins--dsh-coupons.yml data/plugins/
```

文件名和 `url`/`name`/`icon` 已按 monorepo 子目录规则写好：`skillpie__dsh-plugins--dsh-coupons.yml`。

## 本地校验（可选）

```sh
npm ci
node scripts/generate-readme.mjs
```

该命令会跑和 CI 一样的条目校验；如果失败，按提示修正条目即可。不要手动编辑 `README.md` / `README.zh-CN.md`，README 由脚本生成。

## PR 标题

```text
Add skillpie/dsh-plugins#dsh-coupons
```

## PR 说明

```markdown
### New plugin

Adds `skillpie/dsh-plugins#dsh-coupons` (WeCoupons) to the list under `ui`.

[WeCoupons](https://github.com/skillpie/dsh-plugins/tree/main/dsh-coupons) is a WeChat ClawBot coupon assistant for the DSH sidebar. After signing in with WeChat and binding a ClawBot, users can browse recommended deals, view Taobao and JD orders and points, redeem points to WeChat Wallet, and manage the bot welcome message and binding through the author-operated `coupons.skillpie.cn` service.

The entry file is:

- `data/plugins/skillpie__dsh-plugins--dsh-coupons.yml`

Screenshots are declared in the plugin repository's `screenshots.json`:

- `docs/screenshots/landing.jpg`
- `docs/screenshots/home.jpg`

Icon: `assets/icon-180.png` in the same package directory.

Checklist:

- [x] Package declares `dsh.bundle` with `cordis.patch.yml`
- [x] Repository is active and has the `dsh-plugin` topic
- [x] `screenshots.json` lists the screenshots in the plugin repository
- [x] Only one entry file is added; generated READMEs are left untouched
- [x] Description states only what the plugin does and mentions the external service it connects to
```

## 核对清单

- [x] `url` 指向 monorepo 子目录
- [x] `name` 使用 `owner/repo#subname`
- [x] 文件名 `skillpie__dsh-plugins--dsh-coupons.yml` 与 `url` 的 slug 一致
- [x] `category: ui`（与 `dsh-vibeboard`、`dsh-termbar` 同类）
- [x] `icon` 是 GitHub raw 上的 180px PNG 位图
- [x] `description.en` / `description.zh` 单行、句号结尾、含 `: ` 已加单引号
- [x] 截图在插件仓库 `screenshots.json` 中声明（2 张，≤8 张）
- [x] 未改动其他条目与生成的 README
