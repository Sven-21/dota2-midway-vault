# 开发与验证

## 复现发布构建

使用 Node.js 22.12+、npm 与 Python 3.10+。常规流程只读取已提交的数据。运行时依赖为 Preact，浏览器不需要 Node 服务。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
python3 -B scripts/etl/validate_data.py
npm run build
npm run build:singlefile
python3 -B scripts/verify_release.py
```

- `dist/` 是网页发布根。入口资源均使用相对路径，包含 `probe/`、图标、署名与离线清单。首屏核心体积按 HTML、入口 JS/CSS、轻目录和别名表各自 gzip 后求和，目标不超过 120 KiB。加载后另取完整攻略、图集等。该指标不能当成全站流量。
- `dist-single/` 仅用于离线发行。单 HTML 为 classic IIFE，内嵌数据与图集，原文件不超过 2 MiB。浏览器需支持 `DecompressionStream('gzip')`。ZIP 只含一个 HTML。`scripts/verify_release.py` 校验字节、CSP 哈希、引用范围、双份许可和 ZIP 内容，并输出 `SHA256SUMS.txt`。
- 在下载目录可用 `shasum -a 256 -c SHA256SUMS.txt` 校验配套文件。校验清单需来自可信的同一 Release。
- 部署后检查主路径、`?mode=overlay`、示例 `?build=`、`/probe/`、`offline-manifest.json`、`sw.js` 和至少一个按需面板。变更发布后关闭旧标签再重开，以便等待中的离线缓存生效。禁止为更新程序而清空玩家站点数据。

## 公开前检查

1. 按文件选择改动。核对 `git diff --cached --name-status`、`git diff --cached --check` 和 `git diff --cached`。确认没有个人目录、私人账号、截图原件、日志、备份或诊断回执。
2. 在 Git 工作副本执行 `python3 -B scripts/check_public.py`。它逐个读取索引中的对象，检查常见私密路径、账号与存档标记、异常图片和链接。发布维护者加 `--maintainer`，检查将使用的作者及提交者是否一致且匹配 GitHub 隐藏邮箱。它不验证他人历史，仍要复查准备推送的每个提交。
3. 两个构建共用 [release-inputs.json](../scripts/release-inputs.json)。只收录六份目录 JSON、十个静态资源和一个诊断页。构建拒收额外文件、链接和个人存档结构，忽略不参与发布的 Finder 元数据。新增图标或展示截图时先审查画面及元数据，再更新文件指纹。图集继续使用外部输入锁核验。
4. 更新应用版本时一起修改 `package.json` 与锁文件，再按数据流程生成新目录。页脚读取应用版本，验包时核对版本、Web 目录、离线内嵌数据、四张图集、许可和 ZIP。最后检查更新日志及工作流版本标签。

## 数据更新

`scripts/etl/inputs.lock.json` 固定 13 个外部输入和 6 个配套资产的 SHA-256。来源清单见 [source_manifest.json](../data/source_manifest.json)。原始下载在被忽略的 `scripts/etl/.cache/`。已存在匹配副本时直接复用。若在线 Datafeed 或原文件变化，更新会停在校验阶段，已提交的快照仍可正常构建。

```sh
python3 -B scripts/etl/build_catalog.py
python3 -B scripts/etl/validate_data.py
git diff --stat -- data scripts/etl public/sprites
```

更新时核对数据授权、真实提交、客户端版本与快照日期，确认输入差异后再更新锁。上游仓库有新提交可能只是清单或文档更新。手动运行 **Verify pinned data (manual)** 会在干净环境重建并检查差异，不写仓库。`build_sprites.py` 属于可选绘图流程，需要 Pillow、NumPy 与单独的素材权利复核，正常发布不执行它。

- `build_catalog.py` 从锁定的 `steam.inf` 读取客户端构建号。版本号与玩法补丁、战绩快照日期分别记录。常规装备优先用活动模板和 KV 数值，保留百分号和多分支配方。
- `build_routes.py` 整理路线与纪念品提示。路线顺序与难度标签是编辑建议。构建时校验限时装备是否可用于对应英雄。`event_upgrades.py` 记录英文活动文本行号或社区强化池索引，并在运行时校验英雄和升级类别。直接改动与候选词缀分别展示。缺证据时只提示以本局说明为准。
- `catalog_evidence.py` 独立读取活动名单和解锁表，再核对纪念品及词缀。未列价且有争议的英雄由玩家手动确认。核对示例与样本边界见[攻略依据](SOURCES.md)。
- `bitset-v1.json` 固定 v1 顺序。当前 294 位加版本和校验码，编码后 54 字符。不得挪动或复用旧位。新增超出格式容量的收藏前必须设计兼容的新版本与解码回归。

## 关键交互约束

| 入口 | 验收 |
| --- | --- |
| `src/core/saveStore.ts` | 并发窗口保留新增项，覆盖操作在事务中校验预览版本。损坏主档保留可恢复材料。存储降级要可见，临时页可先导出 |
| `src/ui/BackupPanel.tsx` | 系统分享能力检测、JSON 文件及粘贴、预览、取消、默认合并、覆盖再确认。用空浏览器导入确认可迁移 |
| `src/core/guide.ts` | 当前会话优先于长期追踪。链接仅打开对应的英雄和流派。进出局内表不改变长期追踪，过期流派给出提示 |
| `src/core/bitset.ts` | 带 `#c=` 的访问始终优先走只读对卡。短码不提供覆盖按钮，错误或截断不能改档 |
| `src/core/openDota.ts` | 使用本人战绩、本人终局六格和允许的字段。模拟超时、限流、队友装备与失败回退 |
| `src/core/recognizer/` | 原生 label 覆盖透明文件输入，逐张处理，释放位图，不上传。真机检查选图、旋转与大图内存 |
| `public/sw.js` | 首次交互后安装。逐份核验大小与 SHA-256，全部通过才标记可离线。要避免旧标签与新分块混用 |

## 人工回归

桌面 1440、平板 960、手机 390、窄屏 320、极速表 420。两种语言均检查长名字换行、横向滚动、底部操作可点击、键盘遮挡、误盖章撤销、翻面合成、连续切换英雄。浏览器检查不能替代 iOS 微信、Android 微信、Steam 浏览器与不同运营商的真实验收。

[开发日志](DEVLOG.md) · [上线与暂停](DEPLOYMENT.md)
