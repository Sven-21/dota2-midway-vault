import type { Lang } from '../types/schema';

export type { Lang };

const STORAGE_KEY = 'midway_lang';

const DICT: Record<string, { zh: string; en: string }> = {
  // Brand & header
  'brand.title': { zh: '奇珍藏馆', en: 'Midway Vault' },
  'brand.subtitle': { zh: '迷乱奇境 · 藏品与流派图鉴', en: 'Dark Carnival · Builds & Relics' },
  'header.antiques': { zh: '古董', en: 'Antiques' },
  'header.antiquesAria': { zh: '古董 {count}/{target}，{action}黄铜柜', en: 'Antiques {count}/{target}, {action} brass cabinet' },
  'header.expand': { zh: '展开', en: 'expand' },
  'header.collapse': { zh: '收起', en: 'collapse' },
  'header.newcomerHint': { zh: '先选英雄，再点流派看路线，点右下火漆即可入藏。', en: 'Pick a hero, follow a build route, and stamp wax seals to collect.' },
  'header.souvenirs': { zh: '纪念品', en: 'Souvenirs' },
  'header.navLabel': { zh: '快捷入口', en: 'Quick actions' },
  'header.search': { zh: '搜索', en: 'Search' },
  'header.searchAria': { zh: '搜索英雄、古董、纪念品', en: 'Search heroes, antiques, souvenirs' },
  'header.overlay': { zh: '局内', en: 'HUD' },
  'header.overlayAria': { zh: '局内极速表', en: 'In-game overlay table' },
  'header.sync': { zh: '同步', en: 'Sync' },
  'header.syncAria': { zh: '同步 OpenDota 战绩', en: 'Sync OpenDota matches' },
  'header.screenshot': { zh: '识图', en: 'Scan' },
  'header.screenshotAria': { zh: '截图识别入藏', en: 'Scan screenshots' },
  'header.poster': { zh: '晒卡', en: 'Share' },
  'header.posterAria': { zh: '晒卡海报、对卡与备份', en: 'Share poster, compare & backup' },
  'header.cabinetRemain': { zh: '{slots} 格任选 {target} 件，还差', en: 'Pick {target} of {slots} slots, remaining' },
  'header.cabinetRemainUnit': { zh: '件', en: 'left' },
  'header.cabinetDone': { zh: '成就已达成，藏柜已收', en: 'Achievement unlocked! Collected' },
  'header.cabinetDoneUnit': { zh: '格', en: 'slots' },
  'header.soundOn': { zh: '盖章音效：开', en: 'Stamp SFX: On' },
  'header.soundOff': { zh: '盖章音效：关', en: 'Stamp SFX: Off' },
  'header.slotAria': { zh: '{name}，{status}，总价 {cost}', en: '{name}, {status}, cost {cost}' },
  'header.slotTitle': { zh: '{name} · 总价 {cost}', en: '{name} · Cost {cost}' },
  'header.collected': { zh: '已入藏', en: 'collected' },
  'header.missing': { zh: '未入藏', en: 'missing' },
  'header.langToggle': { zh: '切换语言', en: 'Switch language' },
  'header.newcomerShort': { zh: '先选英雄，再点卡片右下角的火漆，藏品就记下了。', en: 'Pick a hero, then stamp the wax seal on any card to track it.' },

  // Hero nav
  'nav.modeCleared': { zh: '通关', en: 'Cleared' },
  'nav.modeN5': { zh: '难5', en: 'N5+' },
  'nav.modeOwned': { zh: '拥有', en: 'Owned' },
  'nav.free': { zh: '免费', en: 'Free' },
  'nav.owned': { zh: '已拥有', en: 'Owned' },
  'nav.notOwned': { zh: '未拥有', en: 'Locked' },
  'nav.n5Cleared': { zh: 'N5已通', en: 'N5 Clear' },
  'nav.markN5': { zh: '标记N5', en: 'Mark N5' },
  'nav.recsTitle': { zh: '下局推荐', en: 'Next Picks' },
  'nav.closeDrawer': { zh: '关闭英雄抽屉', en: 'Close hero drawer' },
  'nav.allHeroes': { zh: '全部英雄', en: 'All Heroes' },
  'nav.filterAll': { zh: '全部', en: 'All' },
  'nav.attrStr': { zh: '力', en: 'STR' },
  'nav.attrAgi': { zh: '敏', en: 'AGI' },
  'nav.attrInt': { zh: '智', en: 'INT' },
  'nav.attrAll': { zh: '全', en: 'UNI' },
  'nav.attrAllShort': { zh: '全', en: 'All' },
  'nav.attrUni': { zh: '才', en: 'UNI' },
  'nav.attrFilterAria': { zh: '按主属性筛选英雄', en: 'Filter heroes by primary attribute' },
  'nav.attrEmpty': { zh: '该属性暂无英雄。', en: 'No heroes match this attribute.' },

  // Mobile sticky hero strip
  'mobile.switchHero': { zh: '切换英雄 ({count}) ▾', en: 'Switch ({count}) ▾' },
  'mobile.switchCta': { zh: '切换 ▾', en: 'Switch ▾' },
  'mobile.allHeroesSub': { zh: '全部 {count} 位英雄 · 点此切换', en: '{count} Heroes · Tap to switch' },
  'mobile.quickLabel': { zh: '快切', en: 'Quick' },
  'mobile.switchedTo': { zh: '已切至 {name}', en: 'Switched: {name}' },
  'mobile.prevHero': { zh: '上一位英雄', en: 'Previous hero' },
  'mobile.nextHero': { zh: '下一位英雄', en: 'Next hero' },
  'mobile.quickPick': { zh: '快速切换英雄', en: 'Quick switch hero' },
  'mobile.recBadge': { zh: '荐', en: 'Top' },
  'mobile.recentBadge': { zh: '近', en: 'Rec' },
  'mobile.openHeroDrawer': { zh: '点击切换英雄', en: 'Tap to switch hero' },

  // Section anchor tabs
  'section.navAria': { zh: '英雄页面板块跳转', en: 'Hero section navigation' },
  'section.routes': { zh: '流派路线', en: 'Routes' },
  'section.gear': { zh: '核心装备', en: 'Gear' },
  'section.antiques': { zh: '可刷古董', en: 'Antiques' },
  'section.mainSouvenirs': { zh: '主池纪念品', en: 'Main' },
  'section.flexSouvenirs': { zh: '扩展池', en: 'Flex' },

  // Hero gear loadout grid
  'gear.title': { zh: '本英雄参考装备（核心 {core} + 备选 {flex}）', en: 'Hero Gear Loadout (Core {core} + Flex {flex})' },
  'gear.sub': { zh: '参考社区资料与可选装备池整理，点装备查看属性、羁绊与合成树。', en: 'Suggested gear from community lists and the item pool. Choose an item for its recipe.' },
  'gear.core': { zh: '核心', en: 'Core' },
  'gear.flex': { zh: '备选', en: 'Flex' },
  'gear.antique': { zh: '古董', en: 'Antique' },
  'gear.cost': { zh: '{cost} 金', en: '{cost}g' },
  'gear.empty': { zh: '装备数据加载中…', en: 'Loading hero gear…' },

  // Cards
  'card.totalCost': { zh: '总价 {cost}', en: 'Cost {cost}' },
  'card.exclusive': { zh: '仅 1 位英雄可出', en: '1 hero only' },
  'card.heroCount': { zh: '{count} 位英雄可出', en: '{count} heroes' },
  'card.scroll': { zh: '卷轴 {cost}', en: 'Recipe {cost}' },
  'card.noScroll': { zh: '免卷轴', en: 'No Recipe' },
  'card.sampleLow': { zh: '样本少', en: 'Low Sample' },
  'card.sampleLowTitle': { zh: '高分段对局不足 30，仅供参考', en: 'Under 30 high-rank games; reference only' },
  'card.synergyCount': { zh: '{count} 羁绊', en: '{count} links' },
  'card.synergyTitle': { zh: '与 {count} 项装备/纪念品/流派有联动羁绊', en: 'Linked with {count} synergies' },
  'card.trap': { zh: '陷阱', en: 'Trap' },
  'card.tierTitle': { zh: '社区梯度', en: 'Community tier' },
  'card.pin': { zh: '置顶', en: 'Pin' },
  'card.unpin': { zh: '取消置顶', en: 'Unpin' },
  'card.stamp': { zh: '盖', en: 'Set' },
  'card.stamped': { zh: '藏', en: '✓' },
  'card.stampTitle': { zh: '盖章入藏', en: 'Mark collected' },
  'card.unStampTitle': { zh: '点按取消', en: 'Click to undo' },
  'card.source.manual': { zh: '手动盖章', en: 'Manual' },
  'card.source.recognizer': { zh: '识图入藏', en: 'Scanned' },
  'card.source.openDota': { zh: '战绩入藏', en: 'OpenDota' },
  'card.source.import': { zh: '导入存档', en: 'Imported' },

  // Filters & workspace
  'filter.all': { zh: '全部', en: 'All' },
  'filter.missing': { zh: '仅看未收集', en: 'Missing' },
  'filter.recommended': { zh: '流派推荐', en: 'Recommended' },
  'filter.groupAria': { zh: '藏品筛选', en: 'Filter collectibles' },
  'filter.onlyUncollected': { zh: '仅看未收', en: 'Missing only' },
  'filter.allEffects': { zh: '全部词缀', en: 'All tags' },
  'filter.antiquesPool': { zh: '可出古董池', en: 'Antique Pool' },
  'filter.souvenirsMain': { zh: '主池纪念品', en: 'Main Souvenirs' },
  'filter.souvenirsFlex': { zh: '副池纪念品', en: 'Flex Souvenirs' },
  'filter.sampleWarn': { zh: '高分段对局 {count}（<30），仅供参考', en: '{count} high-rank games (<30), reference only' },
  'filter.emptyAntiquesRecommended': { zh: '本英雄暂无推荐流派关联的古董。', en: 'No antiques in suggested builds for this hero.' },
  'filter.emptySouvenirsRecommended': { zh: '暂无推荐流派关联的纪念品。', en: 'No souvenirs in suggested builds.' },

  // Hero progress bar & quick actions
  'hero.progressLabel': { zh: '古董 {aDone}/{aTotal} · 纪念品 {sDone}/{sTotal}', en: 'Antiques {aDone}/{aTotal} · Souvenirs {sDone}/{sTotal}' },
  'hero.markOwned': { zh: '标为拥有', en: 'Mark Owned' },
  'hero.owned': { zh: '已拥有', en: 'Owned' },
  'hero.freeHero': { zh: '免费英雄', en: 'Free Hero' },
  'hero.markN5': { zh: '标 N5 通关', en: 'Mark N5' },
  'hero.n5Cleared': { zh: 'N5 已通关', en: 'N5 Cleared' },

  // Data freshness & manifest
  'freshness.pill': { zh: '客户端 {game} · 更新 {date} · 查新', en: 'Build {game} · {date} · Check' },
  'freshness.aria': { zh: '查看数据来源与更新状态（客户端 {game}，更新于 {date}）', en: 'View data sources and check updates (Build {game}, {date})' },
  'freshness.title': { zh: '数据来源与更新检测', en: 'Data Sources & Freshness' },
  'freshness.checkBtn': { zh: '检查上游更新', en: 'Check Updates' },
  'freshness.checking': { zh: '正在检查…', en: 'Checking…' },
  'freshness.upToDate': { zh: '已是最新', en: 'Up to date' },
  'freshness.updateAvailable': { zh: '发现上游新提交', en: 'Update available' },
  'freshness.offline': { zh: '离线或受限', en: 'Offline or limited' },

  // Build routes panel
  'routes.title': { zh: '流派与出装路线', en: 'Build Routes & Progression' },
  'routes.subtitle': { zh: '编辑推荐 · 点纪念品匹配流派，点装备查合成。', en: 'Suggested builds · match souvenirs or inspect items for recipes.' },
  'routes.chipPrompt': { zh: '本局拿到了哪些纪念品？', en: 'Which souvenirs did you roll?' },
  'routes.chipHint': { zh: '最多选 2 个联动匹配', en: 'Pick up to 2 to match route' },
  'routes.chipClear': { zh: '清空选择', en: 'Clear' },
  'routes.hintBadge': { zh: '纪念品联动建议', en: 'Souvenir Match Hint' },
  'routes.hintPriorityAntiques': { zh: '优先古董', en: 'Priority Antiques' },
  'routes.hintPriorityItems': { zh: '优先成装', en: 'Key Items' },
  'routes.hintSwitchBtn': { zh: '已切至推荐流派：{name}', en: 'Matched route: {name}' },
  'routes.track': { zh: '追踪本流派 → 同步局内表 (M)', en: 'Track Route → Sync Overlay (M)' },
  'routes.tracking': { zh: '正在局内表追踪 (M)', en: 'Tracked in Overlay (M)' },
  'routes.openOverlay': { zh: '打开局内表', en: 'Open Overlay' },
  'routes.copyBtn': { zh: '复制本流派攻略', en: 'Copy Build' },
  'routes.copied': { zh: '已复制 ✓', en: 'Copied ✓' },
  'routes.stageEarly': { zh: '前期过渡', en: 'Early Game' },
  'routes.stageEarlySub': { zh: '开荒稳血 / 刷钱件', en: 'Tempo & farming' },
  'routes.stageAntiques': { zh: '核心古董', en: 'Core Antiques' },
  'routes.stageAntiquesSub': { zh: '优先合成 · 金框高亮', en: 'Priority midway crafts' },
  'routes.stageLate': { zh: '后期出装与替换', en: 'Late & Flex' },
  'routes.stageLateSub': { zh: '难5+ 终局出装', en: 'N5+ endgame upgrades' },
  'routes.antiqueBadge': { zh: '古董', en: 'Antique' },
  'routes.collectedMark': { zh: '已藏', en: 'Owned' },
  'routes.scrollShort': { zh: '卷 {cost}', en: 'Rec {cost}' },
  'routes.noScrollShort': { zh: '免卷', en: 'Free' },
  'routes.augmentTitle': { zh: '核心强化优先级', en: 'Augment Priority' },
  'routes.combosTitle': { zh: '双纪念品搭档', en: 'Top Souvenir Pairs' },
  'routes.gamesUnit': { zh: '{count} 局', en: '{count}g' },
  'routes.emptyFallback': { zh: '流派路线加载中，已先展示常规核心出装。', en: 'Routes loading; showing standard core build.' },
  'routes.emptyNone': { zh: '暂无本英雄的详细出装数据。', en: 'No detailed build data available yet.' },
  'routes.clickToInspect': { zh: '点按查看详情', en: 'Click to inspect' },
  'routes.fallbackCore': { zh: '默认核心路线', en: 'Standard Core Build' },
  'routes.fallbackTagline': { zh: '常规出装与古董优先级参考。', en: 'Core items and antiques sorted from high-rank games.' },
  'routes.fallbackDiff': { zh: '通用参考', en: 'Reference' },

  // Appraisal Desk
  'desk.title': { zh: '鉴赏台', en: 'Appraisal Desk' },
  'desk.empty': { zh: '点一张藏品卡或出装图标，这里会摆出它的效果、合成路线和可用英雄。', en: 'Click any relic, souvenir, or item to inspect stats, recipes, and heroes.' },
  'desk.kindAntique': { zh: '古董', en: 'Antique' },
  'desk.kindSouvenir': { zh: '纪念品', en: 'Souvenir' },
  'desk.kindItem': { zh: '常规出装', en: 'Item' },
  'desk.closeAria': { zh: '关闭鉴赏台', en: 'Close Appraisal Desk' },
  'desk.achYes': { zh: '计入成就', en: 'Counts for Ach.' },
  'desk.achNo': { zh: '不计成就', en: 'Non-Ach.' },
  'desk.isNew': { zh: '新增', en: 'New' },
  'desk.notInPool': { zh: '不在收集池', en: 'Out of Pool' },
  'desk.exclusive': { zh: '关联英雄 · {hero}', en: 'Linked hero · {hero}' },
  'desk.totalCost': { zh: '总价', en: 'Cost' },
  'desk.scroll': { zh: '卷轴', en: 'Recipe' },
  'desk.scrollFree': { zh: '免', en: 'None' },
  'desk.price': { zh: '价格', en: 'Price' },
  'desk.cooldown': { zh: '冷却', en: 'Cooldown' },
  'desk.cooldownVal': { zh: '{sec} 秒', en: '{sec}s' },
  'desk.mana': { zh: '耗魔', en: 'Mana' },
  'desk.effect': { zh: '效果', en: 'Effects' },
  'desk.stats': { zh: '属性', en: 'Stats' },
  'desk.loading': { zh: '正在取出鉴定资料…', en: 'Loading details…' },
  'desk.noDetail': { zh: '暂无这件物品的详细资料。', en: 'No detailed data available.' },
  'desk.availHeroes': { zh: '可用英雄', en: 'Available Heroes' },
  'desk.mainHeroes': { zh: '主池英雄', en: 'Main Pool Heroes' },
  'desk.flexHeroes': { zh: '副池英雄', en: 'Flex Pool Heroes' },
  'desk.coreForHeroes': { zh: '推荐出装英雄', en: 'Core On Heroes' },
  'desk.heroCount': { zh: '{count} 位', en: '{count}' },
  'desk.moreHeroes': { zh: '其余 {count} 位', en: '+{count} more' },
  'desk.recipeTitle': { zh: '合成路线', en: 'Recipe' },
  'desk.recipeNone': { zh: '商店直购或暂无合成配方记录。', en: 'Purchased directly or no recipe data.' },
  'desk.recipeRoute': { zh: '路线 {idx}', en: 'Path {idx}' },
  'desk.scrollWord': { zh: '卷', en: 'R' },
  'desk.scrollLabel': { zh: '卷轴', en: 'Recipe' },
  'desk.buildsInto': { zh: '可继续合成', en: 'Builds Into' },
  'desk.notes': { zh: '鉴定笔记', en: 'Notes' },
  'desk.affixes': { zh: '四档词缀', en: 'Tiered Augments' },
  'desk.noAffixes': { zh: '这件纪念品没有词缀记录。', en: 'No augment records for this souvenir.' },
  'desk.valueCol': { zh: '数值', en: 'Stat' },
  'desk.viewFront': { zh: '看正面', en: 'View Front' },
  'desk.viewRecipe': { zh: '看合成', en: 'View Recipe' },
  'desk.viewAffix': { zh: '看词缀', en: 'View Augments' },
  'desk.viewNotes': { zh: '看配方/笔记', en: 'Recipe & Notes' },
  'desk.stampBtn': { zh: '盖章入藏', en: 'Mark Collected' },
  'desk.unStampBtn': { zh: '已入藏，点按取消', en: 'Collected (Undo)' },
  'desk.itemFooter': { zh: '局内商店装备 · 无需入藏', en: 'In-game item · No collection stamp' },
  'desk.noItemNotes': { zh: '暂无额外合成或机制笔记。', en: 'No additional recipe or notes.' },
  'desk.clickHint': { zh: '点击查看详情', en: 'Click to inspect' },

  // Overlay Table
  'overlay.heroAria': { zh: '切换英雄', en: 'Switch hero' },
  'overlay.copyLink': { zh: '复制带档链接', en: 'Copy Link' },
  'overlay.copyOk': { zh: '已复制链接', en: 'Copied' },
  'overlay.copyFail': { zh: '复制失败', en: 'Copy Failed' },
  'overlay.exit': { zh: '退出 (M)', en: 'Exit (M)' },
  'overlay.searchPh': { zh: '快搜英雄 / 古董 / 纪念品 / 黑话…', en: 'Quick search hero / antique / souvenir…' },
  'overlay.searchAria': { zh: '局内快速搜索', en: 'Overlay quick search' },
  'overlay.clear': { zh: '清', en: 'Clear' },
  'overlay.noHits': { zh: '无匹配结果', en: 'No matches' },
  'overlay.buildHead': { zh: '流派出装', en: 'Build Path' },
  'overlay.trackedTag': { zh: '追踪中', en: 'Tracked' },
  'overlay.sampleLabel': { zh: '高分段 {count} 局', en: '{count} high-rank games' },
  'overlay.loadingBuild': { zh: '正在载入出装数据…', en: 'Loading build data…' },
  'overlay.noBuild': { zh: '暂无出装样本', en: 'No build samples' },
  'overlay.stageEarly': { zh: '① 前期过渡', en: '① Early' },
  'overlay.stageAntiques': { zh: '② 核心古董', en: '② Antiques' },
  'overlay.stageLate': { zh: '③ 后期选择', en: '③ Late' },
  'overlay.antiqueHead': { zh: '古董卷轴红标清单', en: 'Antique Recipe Checklist' },
  'overlay.noAntiques': { zh: '本英雄暂无专属古董', en: 'No antiques for this hero' },
  'overlay.freeScroll': { zh: '免卷轴', en: 'No Rec' },
  'overlay.scrollShort': { zh: '卷 {cost}', en: 'Rec {cost}' },
  'overlay.totalShort': { zh: '总 {cost}', en: 'Tot {cost}' },
  'overlay.souvenirHead': { zh: '未收集纪念品（点击即收）', en: 'Missing Souvenirs (Click to mark)' },
  'overlay.collectedRatio': { zh: '已收 {done} / {total}', en: '{done} / {total}' },
  'overlay.allSouvenirsDone': { zh: '本英雄纪念品已全部收集', en: 'All souvenirs collected for this hero' },
  'overlay.poolMain': { zh: '主', en: 'M' },
  'overlay.poolFlex': { zh: '副', en: 'F' },
  'overlay.combosHead': { zh: '推荐双纪念品组合', en: 'Top Souvenir Pairs' },
  'overlay.combosCount': { zh: '{count} 组', en: '{count}' },
  'overlay.loadingCombos': { zh: '正在载入组合数据…', en: 'Loading pairs…' },
  'overlay.noCombos': { zh: '暂无双纪念品组合记录', en: 'No pair records' },
  'overlay.kindHero': { zh: '英雄', en: 'Hero' },
  'overlay.kindAntique': { zh: '古董', en: 'Ant.' },
  'overlay.kindSouvenir': { zh: '纪念', en: 'Souv.' },
  'overlay.noPreview': { zh: '暂无简述，返回主界面可查看完整鉴赏。', en: 'No quick note; open main vault for full details.' },
  'overlay.recipePrefix': { zh: '配方：', en: 'Recipe: ' },

  // Modals & shortcuts & footer
  'search.title': { zh: '搜索藏品与英雄', en: 'Search Vault' },
  'search.placeholder': { zh: '搜英雄 / 古董 / 纪念品 / 拼音 / 黑话…', en: 'Hero, antique, souvenir, alias, effect…' },
  'help.title': { zh: '快捷键速查', en: 'Keyboard Shortcuts' },
  'sync.title': { zh: '同步 OpenDota 战绩', en: 'Sync OpenDota Matches' },
  'screenshot.title': { zh: '截图识别入藏', en: 'Screenshot Recognition' },
  'poster.title': { zh: '晒卡海报、对卡与备份', en: 'Poster, Compare & Backup' },
  'footer.disclaimer': { zh: '非官方玩家自制非商业工具，数据来自 SteamDatabase/GameTracking-Dota2 与社区高分段对局。', en: 'Unofficial fan-made non-commercial tool. Data sourced from GameTracking-Dota2 and community statistics.' },
  'source.banner': { zh: '游戏文件镜像与社区统计快照', en: 'Game file mirror and community statistics' },
  'source.strip': { zh: '目录 {ver} · 游戏文件镜像与社区统计，各流派为编辑推荐', en: 'Catalog {ver} · Game mirror, community snapshots and editorial builds' },
  'undo.btn': { zh: '撤销', en: 'Undo' },
  'common.close': { zh: '关闭', en: 'Close' },
  'common.clear': { zh: '清空', en: 'Clear' },
  'common.loading': { zh: '加载中…', en: 'Loading…' },
};

export function loadInitialLang(): Lang {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') return saved;
    }
  } catch {
    // Ignore storage access errors (private mode / sandbox).
  }
  return 'zh';
}

export function persistLang(lang: Lang): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage write errors.
  }
}

export function pickText(lang: Lang, zh?: string, en?: string): string {
  if (lang === 'en') return (en && en.trim()) || zh || '';
  return (zh && zh.trim()) || en || '';
}

export function pickList(lang: Lang, zh?: string[], en?: string[]): string[] {
  if (lang === 'en') {
    if (en && en.length > 0) return en;
    return zh ?? [];
  }
  if (zh && zh.length > 0) return zh;
  return en ?? [];
}

export function pickName(lang: Lang, item: { name: string; nameEn?: string }): string {
  if (lang === 'en') return (item.nameEn && item.nameEn.trim()) || item.name;
  return item.name || item.nameEn || '';
}

export function t(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const entry = DICT[key];
  let raw = entry ? entry[lang] : key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      raw = raw.replaceAll(`{${k}}`, String(v));
    }
  }
  return raw;
}
