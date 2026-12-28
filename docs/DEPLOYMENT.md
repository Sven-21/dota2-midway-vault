# 奇珍藏馆上线与暂停

适合 5–10 位朋友互相转发。只维护一个网页地址。玩家不需要 GitHub 账号，维护者登录后才可以改变发布状态。网站公开，任何知道网址的人都能访问。页面请求搜索引擎不收录，这不能限制访问。

**[打开网页](https://sven-21.github.io/dota2-midway-vault/)** · [暂停入口](https://github.com/Sven-21/dota2-midway-vault/settings/pages) · [发布与恢复](https://github.com/Sven-21/dota2-midway-vault/actions/workflows/deploy.yml) · [离线版](https://github.com/Sven-21/dota2-midway-vault/releases/latest)

## 维护者的开关

同仓库的 `release/*` 分支向 `main` 提交或更新 PR 时，Checks 会验证预合并结果。此检查只读，不上传产物。也可以在发行分支上关闭三个发布开关，手动核对该分支的构建。网页、离线包和备用站均须从 `main` 手动发布。合并后在 `main` 重新验证，最后仅勾选本次发布目标。

三项发布选项默认都关闭。只做云端检查时在 `main` 运行工作流并保持全部未勾选，不上传网页和离线附件。推送仓库后若要更新线上版本，仍需单独选择发布目标。

| 操作 | 怎么做 |
| --- | --- |
| 暂停 | 先在 Actions 确认没有在途或排队的发布。有则取消并等待结束。打开仓库 **Settings → Pages**，点已上线网址旁的 **⋯ → Unpublish site**。用新隐私窗口核实线上入口已不可用 |
| 恢复或更新 | 在 **Actions → Deploy Midway Vault → Run workflow** 选择 `main`。只勾选 **发布或恢复 GitHub Pages**，运行并等待 `github-pages` 通过。用新窗口打开同一地址复查 |
| 发布新离线包 | 核对 `package.json` 与锁文件的版本。首次发行该版本时才选 **Create a new offline Release**。不要覆盖旧版本附件。只发布离线包时保持网页选项未勾选 |
| 回退 | 找到上个验收通过的提交。通过新的回退提交恢复对应文件，跑完检查，再发布 `main`。先保留存档兼容性和分享码顺序。不要改写公开历史或覆盖旧版本附件 |

[GitHub 官方的暂停和恢复说明](https://docs.github.com/zh/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site) 解释了撤下当前部署与仓库设置的关系。取消发布不会删除公开源码、Release、已下载的离线文件或用户本地进度。旧页面与离线缓存仍可能可用，不能远程撤回已发出的副本。不要用删除仓库的方式停站。

如已安装并登录 GitHub CLI，可在核准上线后运行下列命令。第一行是发布操作，后面两行查看状态。

```sh
gh workflow run deploy.yml --repo Sven-21/dota2-midway-vault --ref main -f github_pages=true -f publish_offline=false -f cloudflare_pages=false
gh run list --repo Sven-21/dota2-midway-vault --workflow deploy.yml --limit 3
gh api repos/Sven-21/dota2-midway-vault/pages --jq '{html_url,build_type,status,https_enforced}'
```

第一次在新仓库启用时，在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。本仓库的发布流程只接受手动触发，普通 push、开 PR、提交标签或检查数据都不会触发网站发布。不要在前端放管理口令或 GitHub 令牌。

只发 Pages 时核对 Actions 对应的提交、网页版本、目录和离线清单。只有另发离线包时才核对 Release 标签和下载附件的 SHA-256。只发一个主地址。各项目路径共用同一来源时，浏览器存储也可能共用。上线同域新站前先检查代码与访问权限，避免托管不可信脚本。

## 网页、存档与旧版本

同一站点使用一个部署产物。提交、推送、网页部署、离线发行是不同动作。只推送代码会保留当前网页。一个产物可以包含多个子目录，但路径之间可能共用同源存储，预览版应使用独立的存档、偏好、广播频道和缓存。仓库目前只部署一个版本。旧版收藏柜从 `#collection` 进入。

已安装的网页会先核验新版清单和每个资源的哈希。旧标签在关闭前仍可能由旧缓存服务。联网打开一次，关掉这个站的所有标签及主屏窗口，再打开常用网址。切勿把清空网站数据作为升级步骤。

v1.6.0 的网页验收还应打开 `radar/index.html`，检查人工选录日期、难度空态和「放宽难度」，并从旧版已保存的模拟收藏核对导出和对卡。检查时不要用含真实账号或收藏的链接。该子页使用主站的离线清单，单文件 ZIP 不包含这个网页入口。

每次放行都应记录旧部署标识、旧提交、新提交和工作流链接。演练回退时从已确认可用的提交恢复站点文件，以新提交走相同验证和 Pages 流程。用带合成进度的同源会话验证对卡、旧攻略链接与备份预览。

## 在微信里试一遍

1. 先把[诊断页](https://sven-21.github.io/dota2-midway-vault/probe/)发给愿意测试的朋友。记录大致时间、手机系统、移动 / 联通 / 电信、Wi-Fi 或蜂窝、微信内能否直接打开。如果提示风险，记录提示内容，不使用短链或跳转规避。
2. 检查 localStorage、IndexedDB 和本地选图。网络接口的手动测试失败只说明可选功能受限。诊断页不收集反馈，也不能替代实际网页测试。
3. 关闭 Wi-Fi 再测[主站](https://sven-21.github.io/dota2-midway-vault/)，查看英雄、点一件装备、记一次收藏，退出微信页面再从同一入口打开。确认进度仍在，导出 JSON 并在另一个浏览器预览。用一张海报试扫码，对卡预览不应改变本机记录。
4. 微信如果无法直开，先看同一 URL 在系统浏览器的表现。日常固定一种浏览器。不同主机、邮箱内嵌浏览器、无痕窗口和主屏应用可能有独立存储。换入口前从旧入口拿到 JSON。PC 可用离线 ZIP。
5. 只发一条主链。攻略链接可直接发给队友。不要把本人的备份 JSON 作为示例转发。如果微信截掉 `#c=`，用「晒卡」里的 54 字符码手动对卡。

**可以直接发给朋友的话**

> 我做了个迷乱奇境出装速查和收藏册，手机点开就能用，不用登录。进度存在当前浏览器，换手机前点「存档」导出一下。微信打不开就用 Safari 或 Chrome。
>
> https://sven-21.github.io/dota2-midway-vault/

## 预算与边界

下表按 2026-12-25 公开政策整理。服务方可能变更条款，扩大规模前重查。

- **GitHub Pages**。公开仓库可用 GitHub Free。站点上限 1 GB，带宽软限制每月 100 GB。默认构建软限制每小时 10 次，自定义 GitHub Actions 工作流除外。它没有每日点击配额。超出使用范围时可能被限流或停服。网站只做免费玩家工具，不承载支付、敏感信息或商业 SaaS。[Pages 限制](https://docs.github.com/zh/pages/getting-started-with-github-pages/github-pages-limits)
- **Actions 与 Releases**。公开仓库使用标准托管运行器，工作流用 `ubuntu-latest`，未选择收费大型运行器。Pages 临时构建包只保留一天，离线包长期放 Releases。访客访问网页不会运行 Actions。[Actions 计费](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [Release 附件](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
- **用量估算**。10 人每天各打开一次，按每次全新请求 5 MB 估算，30 天约 1.5 GB。这里计入了首次浏览和离线缓存可能产生的重复下载。实际受缓存和重试影响。公开链接可以转发，无法保证只有这 10 人访问。
- **Cloudflare Pages**。纯静态且无 Functions 的请求免费且不限量，免费档通常每月 500 次构建、每站 20,000 个文件、单文件 25 MiB。默认不启用备用站。需要时在 Workers & Pages 创建 Direct Upload 项目，上传 `dist/` 内容，先测 `/probe/`。手动拖放最多 1,000 个文件，Direct Upload 项目之后不能直接切成 Git 集成。另有可选工作流，需单独设置 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_PAGES_PROJECT`。开启第二站会增加一个独立的停站入口。[计费](https://developers.cloudflare.com/pages/functions/pricing/) · [限制](https://developers.cloudflare.com/pages/platform/limits/) · [直接上传](https://developers.cloudflare.com/pages/get-started/direct-upload/)
- **ChatGPT Sites**。官方目前说明符合条件的个人套餐托管免费至 2027-01-31，计划 2027-02-01 起对月额度以上的托管量收费。Plus 125、Pro 375 credits 由所有站点共享。建站和编辑也占 Codex 使用额度。项目未使用这项服务。[费用与额度](https://learn.chatgpt.com/docs/sites/usage-and-cost)
- **Google Cloud**。未绑定项目、未开付费服务。免费额度和预算通知无法保证费用绝对封顶。静态文件已经满足需求。[预算提醒的适用范围](https://docs.cloud.google.com/billing/docs/how-to/budgets)

免费默认域名不保证中国大陆各地网络或微信长期直开。[Cloudflare 中国网络](https://developers.cloudflare.com/china-network/faq/) 有独立条件。若以后有长期域名，先开旧站导出窗口，在新地址验证迁移。域名第一次变更需要导入备份，以后尽量保持协议、主机、端口与路径稳定。按目标托管商的大陆接入要求核验备案、证书和域名。同步调整 `src/core/share.ts`、文档与离线包，旧海报不会自动改址。
