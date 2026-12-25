# 安全与问题报告

请使用 [GitHub 私密安全报告](https://github.com/Sven-21/dota2-midway-vault/security/advisories/new) 告知可能影响其他用户的问题。若入口不可用，请先开一个只请求私下联系的 Issue。不要把利用细节、账号凭据、完整存档、私人对卡链接或带好友 ID 的截图贴到公开讨论里。

请写明应用版本、浏览器大版本、网页或离线环境、影响范围和最小复现条件。测试仅用自己的本地副本和虚构存档。最新稳定版本优先处理。

## 面向维护者的发布保护

- 开启[私密漏洞报告](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository)、Dependabot 告警、密钥扫描和推送保护。每次收到提醒时核对依赖路径、影响范围与补丁，升级后复测。没有告警也需要人工复查。
- 保护 `main`，禁止强推和删除。发布工作流只接受手动操作，Actions 依赖固定完整提交号。按需审查改动，不向未经审查的分支提供发布权限。
- 在[账号邮箱设置](https://github.com/settings/emails)启用隐藏邮箱和命令行推送保护。使用 GitHub 提供的 `noreply` 地址作为仓库本地署名。GitHub 的[命令行邮箱保护](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/blocking-command-line-pushes-that-expose-your-personal-email-address)只检查最近一条提交的作者邮箱，公开前仍需确认所有新增提交的作者和提交者。
- 提交前逐个审查文件和图片元数据。维护者运行 `python3 -B scripts/check_public.py --maintainer` 对暂存区和当前 Git 身份做额外检查。它只识别部分常见格式。已推送的信息可能被复制，切勿指望事后删除就能完全撤回。

## 维护者检查

- GitHub 账号启用双重验证或通行密钥。只向确有必要的人授予仓库写权限。发布前核对仓库、分支、部署提交和工作流差异。
- 发布使用手动工作流，构建仅需读权限，部署作业单独持有 Pages 与 OIDC 权限。离线发行和备用托管独立选择。服务凭据只放受控配置，不放在 `VITE_*`、前端源码、工作流明文或静态包里。
- 网页和离线版只允许已审核的目录数据与静态资源，发布前逐项核对两种成品。新增输入需更新 `scripts/release-inputs.json`，说明来源、用途和权利范围。校验文件能发现损坏或错包，无法代替可信的发布账号。拒绝未审查的脚本和上游快照。
- 发现页面异常，先暂停在途发布，再在 Pages 设置中取消发布。保留问题版本和时间，核对账号会话、写权限、密钥与 Actions 记录，确认后从可信版本重新发布。若疑似凭据泄漏，先在相应服务撤销或轮换。
- 暂停在线页无法远程清除已保存的文件、缓存或第三方副本。若涉及错误版本，告知朋友停止使用相关版本，切勿把存档交给不可信页面。
