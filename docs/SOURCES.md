# 攻略依据与纠错

## 发给队友的简短说明

这是玩家自制的免费攻略和收藏册。英雄名单、解锁条件和配方按活动文件核对，中文名称参考 Dota 2 的公开数据，流派是结合社区统计整理的建议。每局能买到什么、拿到什么强化，最后看当局商店和游戏说明。平时不用登录，收藏留在当前浏览器，换设备前记得导出 JSON。

## 这版用到了什么

v1.6.0 沿用 2026-12-26 复核的目录和游戏数据。客户端构建号为 7052，主要社区统计快照为 2026-12-15。查新页面显示来源的更新情况，任何一项日期都不能代表攻略在实时跟随对局。

| 想核对什么 | 依据与使用范围 |
| --- | --- |
| 版本和活动名单 | 社区跟踪镜像中的 [steam.inf](https://github.com/SteamTracking/GameTracking-Dota2/blob/e191b762894441f1742a056d0c7ea36ea74cc3f0/game/dota/steam.inf) 与 [herolist.txt](https://github.com/SteamTracking/GameTracking-Dota2/blob/e191b762894441f1742a056d0c7ea36ea74cc3f0/game/dota_addons/dark_carnival/scripts/npc/herolist.txt)。使用名单中的 31 位英雄 |
| 齿轮与剧情 | [blessings.vdata 的 m_vecHeroUnlocks](https://github.com/SteamTracking/GameTracking-Dota2/blob/e191b762894441f1742a056d0c7ea36ea74cc3f0/game/dota/pak01_dir/scripts/events/dark_carnival/blessings.vdata#L13-L134) 有 22 条定价，各为 100 齿轮。10 条还要求第二幕第二章 |
| 物品与中文名称 | [活动物品](https://github.com/SteamTracking/GameTracking-Dota2/blob/e191b762894441f1742a056d0c7ea36ea74cc3f0/game/dota_addons/dark_carnival/scripts/npc/npc_items_custom.txt)与[纪念品](https://github.com/SteamTracking/GameTracking-Dota2/blob/e191b762894441f1742a056d0c7ea36ea74cc3f0/game/dota_addons/dark_carnival/scripts/npc/npc_items_relics.txt)提供数值和配方。Valve 的[英雄](https://www.dota2.com/datafeed/herolist?language=schinese)和[物品](https://www.dota2.com/datafeed/itemlist?language=schinese)接口提供中文名称参考。部分活动中文说明由本项目翻译整理 |
| 数字 ID | [odota/dotaconstants](https://github.com/odota/dotaconstants/tree/f39638469a9ef3fef03222ba9dda32153924ca05)用于校对普通物品和编号。战绩合入还要检查账号、模式、终局栏位和允许的活动 ID |
| 战绩样本 | [ImBIOS 快照](https://github.com/ImBIOS/midway-of-madness/blob/7c33bb55f1b240d4483369d529d63f6377a26ed3/public/data/midway-data.json)的 OpenDota 查询覆盖约 500 万个对局编号的跨度，其中 2,883,245 条活动记录，352,884 条属上游定义的高分段。不能当作独立玩家数、N5 胜局或下一局胜率 |
| 社区搭配 | [JOA0O 的统计表](https://github.com/JOA0O/midway-of-madness/blob/b3a836d96fe19ee4e2bf13ca22ed22aab0c83947/advisor/hero_meta.py)覆盖 20 位英雄。与上组样本的重叠情况不明，数量不相加 |
| 路线与升级 | [路线整理](../scripts/etl/build_routes.py)提供每人三套打法、出装顺序和搭配建议。触发条件与推荐取舍分别看待。[活动升级索引](../scripts/etl/event_upgrades.py)将 22 位英雄的 40 条提示对应到[活动文本](https://github.com/SteamTracking/GameTracking-Dota2/blob/e191b762894441f1742a056d0c7ea36ea74cc3f0/game/dota_addons/dark_carnival/resource/addon_english.txt)或快照中的强化池。可选词缀不保证每局出现 |

## 怎么读英雄排行

在[数据口径与逐局记录](MATCH_DATA.md)中可核对筛选条件、分母、判胜标志、快照时间和未收录项。编号对照使用[活动定义](https://github.com/SteamTracking/GameTracking-Dota2/blob/e191b762894441f1742a056d0c7ea36ea74cc3f0/game/dota_addons/dark_carnival/scripts/npc/npc_ability_ids_custom.txt)与同版游戏文件交叉核对，定位见[编号索引](../src/companion/ids.json)。能匹配编号并不保证对局接口会返回相应物品。

## 有分歧时怎么处理

- **贝格至友**在活动名单内，解锁表未列出价格。社区脚本按[免费名单作了默认推算](https://github.com/ImBIOS/midway-of-madness/blob/7c33bb55f1b240d4483369d529d63f6377a26ed3/scripts/fetch-midway-data.mjs#L687-L697)。因此保留「未列齿轮价」，由玩家按游戏内情况确认拥有。其余 8 位未列价且社区标为免费的英雄按默认可用展示。对卡格式沿用原来的 22 个拥有槽位，贝格至友的拥有标记使用本机和 JSON 迁移，N5 和通关仍可对卡。
- **同名技能和纪念品**需要同时匹配英雄池、来源名称、纪念品 ID、词缀及归属。80 条社区候选中，18 条可确认为对应纪念品，其余 62 条取消绑定。缺少有效候选时，备用展示使用本英雄推荐纪念品自带的词缀。93 条正式路线的 372 个强化引用另行核对。这个检查只能确认出处和关联，不能证明推荐最优。
- **具体数值与描述**优先核对活动定义。狙击手神杖的[原文](https://github.com/SteamTracking/GameTracking-Dota2/blob/e191b762894441f1742a056d0c7ea36ea74cc3f0/game/dota_addons/dark_carnival/resource/addon_english.txt#L2202)说明暗杀出手加快并眩晕。小船随洪流触发，昆卡神杖词缀另列额外舰船与炮击。中文与英文描述都需核对。
- **报告错误**请用[公开纠错表](https://github.com/Sven-21/dota2-midway-vault/issues/new/choose)，说明版本、条目、操作和能公开的依据。先去掉昵称、好友 ID、二维码和群名。不要提交完整存档。泄露风险走[私密渠道](https://github.com/Sven-21/dota2-midway-vault/security/advisories/new)。

[版本与质量记录](../data/source_manifest.json) · [输入校验值](../scripts/etl/inputs.lock.json) · [权属说明](../THIRD_PARTY_NOTICES.md) · [如何更新](DEVELOPMENT.md)

## 攻略雷达

[公开索引](../public/radar/snapshot.json)仅含编辑撰写的标题、阅读提示、来源链接和核对标签。点击原文后访问来源网站。视频按标题线索收录，目录按条目索引，作者经验没有计入统计。首批四个入口都缺少已核实的玩法补丁，指定补丁后会显示空结果。未列出的英雄和难度也不会自动套用通用攻略。

- [军团高难度视频](https://www.bilibili.com/video/BV1vSCpzJEJj/)仅按作者标题标为 N5+。
- [互动指南](https://riggola.github.io/midway-of-madness/)收录项目说明的难度范围。
- [Steam 社区攻略](https://steamcommunity.com/sharedfiles/filedetails/?id=3855898861)供军团与玛西查阅，链接参数是公开攻略的内容标识。
- [纪念品目录](https://midwaywiki.com/zh/souvenirs)供查找条目，不提供掉率或强度排名。

[官方补丁](https://www.dota2.com/patches)和[官方新闻](https://store.steampowered.com/news/app/570)由读者主动打开。本站不转存新闻接口内容、论坛正文、评论、视频或作者头像。索引日期超过 14 天会提示复核，时间只说明编辑检查日期。
