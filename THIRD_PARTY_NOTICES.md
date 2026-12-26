# 奇珍藏馆 · 署名与许可 / Third-party notices

本项目由玩家独立制作，免费、非商业，与 Valve、Steam、Dota 2 及下列社区项目均无隶属或背书关系。仓库根目录 LICENSE 中的 MIT 许可只覆盖贡献者有权授权的原创程序代码。它不改变游戏图像、商标、文本、游戏数据或第三方材料的权属。

Dota 2 and Steam are trademarks of Valve Corporation. This unofficial, non-commercial companion is not endorsed by Valve. The repository's MIT license applies to original program code only. It does not relicense Valve content, trademarks, game text, data, or third-party materials. Check the respective rights before redistribution.

## 游戏素材与数据来源

- Valve Dota 2 Datafeed 的[中文英雄](https://www.dota2.com/datafeed/herolist?language=schinese)与[中文物品](https://www.dota2.com/datafeed/itemlist?language=schinese)接口用于名称核对。活动文本、标识与图标中的游戏内容归 Valve 或相应权利人所有。
- [SteamDatabase/GameTracking-Dota2](https://github.com/SteamTracking/GameTracking-Dota2/tree/e191b762894441f1742a056d0c7ea36ea74cc3f0) 为社区跟踪的游戏文件镜像。对应客户端构建 7052。活动名单取自 herolist.txt，齿轮与剧情条件取自 blessings.vdata。价格和活动说明来自物品定义、英文资源及项目整理的中译。公开可读不代表另获开源许可。
- 图像来自 Valve 的 Steam 图像服务（cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react 下的 heroes、abilities、items）。31 位英雄头像和 184 件池内纪念品的地址索引见 [ImBIOS 固定版本](https://github.com/ImBIOS/midway-of-madness/blob/7c33bb55f1b240d4483369d529d63f6377a26ed3/public/data/midway-data.json)。两件池外纪念品、古董及常规装备的映射和替代图形见 scripts/etl/build_sprites.py。图集清单 scripts/etl/sprite_manifest.json 记录 371 个去重来源地址的计数、四张 WebP 图集和 6 枚项目绘制的珐琅图标。
- 识别模板 data/recognizer_templates.json 从纪念品图集派生，含 186 组 16×16 归一化 RGB 与亮度特征。算法代码和模板数据分开说明权利，模板仍涉及底层图像的权利。Web 使用本地文件，PC 单文件及其 ZIP 内嵌相同目录、图集和模板。项目展示截图也包含游戏内容。
- [客户端编号索引](src/companion/ids.json)保留了同一客户端修订中活动物品、纪念品及激活器的编号、文件定位和行号，用于核对公开对局返回的物品键。该对照不包含玩家数据，不赋予额外的游戏内容许可。
- [OpenDota](https://www.opendota.com/) 仅在网页版用户主动同步时提供公开战绩。未内置玩家档案、接口密钥或私有数据。
- [Steam 用户协议第 2.D 节](https://store.steampowered.com/subscriber_agreement/english/#2) 规定部分非商业同人作品的使用条件。公开端点、镜像及社区项目的代码许可不能单独证明本图鉴、图集、模板或离线包已取得专项再分发授权。项目没有为这些游戏内容单独授予 MIT 许可。扩大分发或改变用途前，请核对适用条款，必要时向权利人确认。
- 如有权属或署名问题，请在 [项目仓库](https://github.com/Sven-21/dota2-midway-vault/issues/new/choose) 提供目标页面、条目与公开出处，请勿附上私人资料。维护者可据此核对、更正或移除材料。

## 开源组件与社区资料

保留以下许可原文。各项目许可仅适用于其有权授权的部分。构建所用其他开发工具见 package-lock.json。

### [ImBIOS / midway-of-madness](https://github.com/ImBIOS/midway-of-madness/tree/7c33bb55f1b240d4483369d529d63f6377a26ed3)

活动统计、图像来源索引与条目关联。历史榜将既有图鉴的场次、已公布的判胜率和高分段计数结构化。下列 MIT 文本适用于该项目有权许可的代码及附属文档。上游数据许可需另行核对。

```text
MIT License

Copyright (c) 2026 ImBIOS

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### [JOA0O / midway-of-madness](https://github.com/JOA0O/midway-of-madness/tree/b3a836d96fe19ee4e2bf13ca22ed22aab0c83947)

英雄出装与词缀资料。

```text
MIT License

Copyright (c) 2026 JOA0O

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### [OpenDota / dotaconstants](https://github.com/odota/dotaconstants/tree/f39638469a9ef3fef03222ba9dda32153924ca05)

物品 ID 与常量。

```text
MIT License

Copyright (c) 2017 The OpenDota Project

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### [Preact](https://github.com/preactjs/preact)

浏览器界面运行时。

```text
The MIT License (MIT)

Copyright (c) 2015-present Jason Miller

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
