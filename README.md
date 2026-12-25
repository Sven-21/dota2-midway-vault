# 迷乱奇境 · 奇珍藏馆

Dota 2「迷乱奇境」的双语速查表与个人收藏册。选英雄，查本局出装，记下还没收齐的古董和纪念品。免费、非商业的玩家自制工具。

**[打开藏馆](https://sven-21.github.io/dota2-midway-vault/)**　·　[局内极速表](https://sven-21.github.io/dota2-midway-vault/?mode=overlay)　·　[试读一套流派](https://sven-21.github.io/dota2-midway-vault/?build=arc_warden__turret_lightning)　·　[下载 PC 离线 ZIP](https://github.com/Sven-21/dota2-midway-vault/releases/latest/download/dota2-midway-vault-offline.zip)

![奇珍藏馆桌面版。左侧选英雄，中间查出装，右侧显示待收集古董。](docs/screenshots/desktop.jpg)

## 第一次用

1. **选英雄**。手机点头像旁的「切换」，也可用搜索找英雄、装备和黑话。中英文可以随时切换。
2. **决定这局怎么打**。点选流派，或按本局拿到的一两件纪念品匹配。点速查装备看合成，区分成品总价与本级卷轴。展开「本模式技能变化」可查有来源的技能改动和强化词缀。
3. **带进局内**。「本局用这套」把当前流派带进精简表。「追踪流派」才会记住长期偏好。复制攻略会附带直达流派的链接，不含你的存档。
4. **记收藏**。点卡片看说明，点印章记进度，误点可在 5 秒内撤销。截图在本地识别，确认后默认只增加收藏。
5. **和好友对卡**。用「晒卡」生成海报，或复制带 `#c=` 的对卡链接。收到链接后是只读预览。对卡码包含部分收藏进度，不含昵称和置顶信息。

<p>
  <img src="docs/screenshots/phone.jpg" width="300" alt="手机速查，装备下方列总价和卷轴价" />
  <img src="docs/screenshots/overlay.jpg" width="341" alt="局内极速表，依次列出出装和卷轴" />
</p>

## 换手机或换浏览器前

- 朋友打开网页无需登录，也不需要安装。日常使用建议固定同一地址和同一浏览器。微信内置浏览器、Safari、Chrome、主屏应用和不同设备可能各自保存一份。
- 手机点底栏 **存档 → 下载 JSON**，支持系统分享时也可点「存到文件 / 分享」。下载受限就用「复制文本」，粘贴到私人备忘录。备份文件请自己保存。
- 在新设备打开「存档」，选择 JSON 文件或粘贴文本，核对差异，优先选择「仅新增合并」。如确实要按文件恢复全部收藏，请先备份当前档，再二次确认覆盖。
- 浏览器清理、无痕窗口关闭、系统回收空间都可能影响存档。出现「仅本页有效」时，请在离开前导出。详见[存档与隐私](PRIVACY.md)。
- 电脑断网时可解压 Releases 的 ZIP，用新版 Chrome 或 Edge 打开里面的 HTML。更新、重命名、移动旧文件之前也要导出。离线包不请求联网同步。

## 攻略覆盖与依据

| 项目 | 当前版本 |
| --- | --- |
| 英雄与流派 | 31 位英雄、93 套编辑推荐、126 条纪念品搭配提示 |
| 活动升级 | 22 位英雄共 40 条已核对提示，区分直接技能改动和可选强化词缀 |
| 收藏与速查 | 31 件古董，其中成就池 26 选 22。186 件纪念品，其中 184 件计入对卡。另收录 155 件常规装备 |
| 版本口径 | v1.4.2 于 2026-12-26 复核。客户端构建 7052，社区战绩快照 2026-12-15 |

推荐路线是编辑建议，实际购买以当局掉落、商店和游戏内说明为准。未确认的升级没有推测数值。社区数据中的 500 万是查询窗口，活动样本为 2,883,245 局，其中 352,884 局属于上游定义的高分段。高分段局数与 N5 胜局是不同指标。

**解锁和推荐怎么算？** 活动解锁表列出 22 位各需 100 齿轮的英雄，其中 10 位还有剧情条件。凯只列齿轮，风行者另需第二幕第二章。贝格至友在活动名单中，解锁表未给出定价，工具不会自动将其计为已拥有。请按实际情况手动标记，拥有状态随 JSON 备份迁移。已有对卡码继续保留原来的通关和 N5 位。

**哪些内容会联网？** 普通浏览向 GitHub Pages 取静态资源。只有选择「查询玩家」才向 OpenDota 发送好友 ID，确认后才查对局。主动查新会访问 GitHub。截图和备份在本机处理。页脚和存档页均可展开「隐私与存档」。分享海报前请检查手填昵称。

[如何核对攻略](docs/SOURCES.md) · [来源与版本](data/source_manifest.json) · [第三方许可与游戏素材](THIRD_PARTY_NOTICES.md) · [更新记录](CHANGELOG.md) · [开发与验证](docs/DEVELOPMENT.md) · [手机测试、发布与暂停](docs/DEPLOYMENT.md)

## 本地运行

Node.js 22.12+，Python 3.10+。日常构建直接从仓库内的数据快照读取，不需要 API 密钥或下载原始游戏文件。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run dev
```

完整验收可按以下顺序执行。

```sh
npm run typecheck
npm test
python3 -B scripts/etl/validate_data.py
npm run build
npm run build:singlefile
python3 -B scripts/verify_release.py
```

网页在 `dist/`，单文件、压缩包和 SHA-256 校验清单在 `dist-single/`。只有开发服务器需要本地 Node 进程。公开网站由 GitHub Pages 提供静态文件。

## English

[Midway Vault](https://sven-21.github.io/dota2-midway-vault/) is an unofficial bilingual Dota 2 Midway of Madness companion. Choose **EN** at the top, pick a hero, compare builds and open the in-game view. No account is required. Collection progress stays in the current browser. Export a personal JSON backup before changing devices, browsers or offline files. Shared collection links open in read-only mode. See [Releases](https://github.com/Sven-21/dota2-midway-vault/releases) for a standalone desktop build.

## 许可与反馈

原创程序代码使用 [MIT License](LICENSE)。游戏图片、商标、数据与第三方内容保留各自权利，详见 [Third-party notices](THIRD_PARTY_NOTICES.md)。本项目与 Valve 没有隶属关系，未获官方背书。

[反馈问题](https://github.com/Sven-21/dota2-midway-vault/issues/new/choose) · [参与改进](CONTRIBUTING.md) · [安全报告方式](SECURITY.md)
