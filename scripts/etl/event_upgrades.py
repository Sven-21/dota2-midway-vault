"""Short bilingual guide notes. Direct descriptions and upgrade-pool affixes stay distinct.

Numbers reference the pinned activity localization file (one-based line numbers)
or the pinned community augments array (zero-based offsets). Recheck before upgrading inputs.
"""

from __future__ import annotations

# hero, type, direct localization lines, affix indices, Chinese, English
NOTES = [
    ("arc_warden", "scepter", [2783], [], "火花幽魂触发时，追加幽魂追击附近目标。", "Spark Wraith sends extra wraiths to nearby targets."),
    ("arc_warden", "shard", [2797], [], "分身满血满蓝登场，并获得奥术、隐身和急速效果。", "Tempest Double starts at full health and mana with Arcane, Invisibility and Haste."),
    ("axe", "scepter", [2503], [], "反击螺旋取消冷却，命中的敌人对斧王的普攻伤害降低，可叠加。", "Counter Helix has no cooldown. Hits stack a penalty to attack damage against Axe."),
    ("axe", "shard", [2515], [], "淘汰之刃获得两次充能。", "Culling Blade gains two charges."),
    ("bex", "scepter", [], [795, 796], "触须攻击的伤害、攻速、射程与减速时长。", "Tendril damage, attack rate, range and slow duration."),
    ("bex", "shard", [], [793], "恐怖集群的触发阈值。", "Howling Mass release threshold."),
    ("crystal_maiden", "scepter", [2174], [], "极寒领域期间可移动、攻击和施法，仍会被打断。", "Move, attack or cast during Freezing Field. Enemies can still interrupt it."),
    ("dark_seer", "scepter", [], [540, 541], "重拳的伤害、眩晕和击退距离。", "Normal Punch damage, stun and knockback."),
    ("dark_seer", "shard", [2458], [], "奔腾沿途留下能减速和伤害敌人的路径。", "Surge leaves a damaging trail that slows enemies."),
    ("dawnbreaker", "scepter", [3092], [776], "破晓提高治疗效果。另有天光现世光环时长词缀。", "Break of Dawn boosts healing. A separate affix extends the Solar Guardian aura."),
    ("dazzle", "scepter", [2716], [], "暗影波可弹向敌人，并触发攻击。", "Shadow Wave can bounce to enemies and trigger attacks."),
    ("dazzle", "shard", [2694], [], "提高虚无投射的施法距离。", "Increases Nothl Projection cast range."),
    ("gyrocopter", "scepter", [], [482, 483], "侧翼炮手的数量和射速。", "Side Gunner count and firing rate."),
    ("gyrocopter", "shard", [1021], [], "追踪导弹飞行一段时间后持续发射火箭弹幕。", "After a delay, Homing Missile fires Rocket Barrage around itself."),
    ("hoodwink", "scepter", [], [255, 256], "诱饵的狙击伤害、爆炸范围和冷却。", "Decoy shot damage, detonation radius and cooldown."),
    ("hoodwink", "shard", [], [253, 254], "猎手回旋镖的伤害、法术增强和冷却。", "Hunter’s Boomerang damage, spell amplification and cooldown."),
    ("invoker", "scepter", [2582, 2616], [], "龙卷风沿途生成旋风，双击阳炎冲击触发毁天灭地。", "Tornado leaves twisters. Double-tap Sun Strike for Cataclysm."),
    ("invoker", "shard", [2592, 2617], [], "电磁脉冲向中心聚怪，阳炎冲击命中队长会召唤熔炉精灵。", "EMP pulls targets inward. Sun Strike spawns a Forge Spirit on a Captain hit."),
    ("keeper_of_the_light", "scepter", [], [722], "鬼火的伤害。", "Will-O-Wisp damage."),
    ("keeper_of_the_light", "shard", [2895], [], "炎阳之缚获得充能。", "Radiant Bind gains charges."),
    ("kunkka", "scepter", [], [519, 520], "幽灵船的额外舰船、炮击次数和伤害。", "Extra Ghostships, cannon volleys and cannon damage."),
    ("kunkka", "shard", [], [517, 518], "潮汐波的伤害、范围和持续时间。", "Tidal Wave damage, radius and duration."),
    ("legion_commander", "scepter", [], [312], "强攻的作用范围。", "Press the Attack radius."),
    ("legion_commander", "shard", [207], [], "压倒性优势扩围，每命中一个单位或队长都可增加全伤害护盾。", "Overwhelming Odds has a wider radius and gains an all-damage barrier per unit or Captain hit."),
    ("lina", "scepter", [], [413, 414], "焰衣的持续时间、法术增强与魔法抗性。", "Flame Cloak duration, spell amplification and magic resistance."),
    ("mars", "scepter", [3017, 3044], [], "开启护身甲盾召出士兵，热血竞技场冷却缩短、持续更久。", "Bulwark summons soldiers. Arena of Blood lasts longer and has a shorter cooldown."),
    ("mars", "shard", [2984], [], "战神迅矛可穿刺多个队长，沿途留下减速火径。", "Spear can impale multiple Captains and leaves a slowing fire trail."),
    ("muerta", "scepter", [], [276], "弹无虚发的弹射范围扩张速度。", "Dead Shot ricochet radius expansion rate."),
    ("muerta", "shard", [], [274, 275], "灵体散弹的伤害、击退距离和冷却。", "Spectral Blast damage, knockback and cooldown."),
    ("oracle", "scepter", [2871], [], "每个阶段可额外抽取塔罗牌。", "Draw extra Tarot cards each stage."),
    ("oracle", "shard", [], [705, 706], "命运之雨的伤害、范围、持续时间和冷却。", "Rain of Destiny damage, radius, duration and cooldown."),
    ("shredder", "scepter", [2228], [], "活性护甲可主动叠满并产生护盾。", "Activate Reactive Armor for full stacks and a barrier."),
    ("shredder", "shard", [], [463, 464], "喷火器的持续伤害、范围和时长。", "Flamethrower damage over time, area and duration."),
    ("sniper", "scepter", [2202], [], "暗杀出手更快，并眩晕目标。", "Assassinate fires faster and stuns its target."),
    ("sniper", "shard", [], [444, 445], "震荡手雷的伤害、击退和减速。", "Concussive Grenade damage, knockback and slow."),
    ("spirit_breaker", "scepter", [2735, 2747], [], "重击可连撞其他敌人，幽冥一击的击退更远。", "Greater Bash can bash a second enemy on collision. Nether Strike knocks farther back."),
    ("spirit_breaker", "shard", [2748], [], "威吓提供全伤害护盾。", "Bulldoze grants an all-damage barrier."),
    ("void_spirit", "scepter", [2553], [], "共鸣脉冲获得充能，并给命中的敌人留下大招印记。", "Resonant Pulse gains charges and marks enemies with Astral Step."),
    ("void_spirit", "shard", [2534], [], "残阴增加一条绕残影旋转的路径，可独立触发。", "Aether Remnant adds a rotating watcher path with an independent trigger."),
    ("windrunner", "scepter", [2970], [], "普攻赋予顺风，效果持续更久且不可驱散。", "Attacks grant a longer, undispellable Tailwind."),
]


def upgrade_notes(lines, augments):
    result = {}
    for hero, kind, locations, indices, zh, en in NOTES:
        notes = result.setdefault(hero, {})
        if kind in notes or not locations and not indices:
            raise ValueError(f"Duplicate or empty upgrade evidence: {hero} {kind}")
        for n in locations:
            key = lines[n - 1].split('"')[1].lower()
            if f"ability_{hero}_" not in key or kind not in key or "description" not in key:
                raise ValueError(f"Recheck direct upgrade {hero} {kind} at line {n}")
        for n in indices:
            aug = augments[n]
            if aug["heroInternalName"] != "npc_dota_hero_" + hero or aug["pool"].lower() != kind:
                raise ValueError(f"Recheck upgrade pool {hero} {kind} at entry {n}")
        notes[kind] = {"kind": kind, "text": zh, "textEn": en, "affix": not locations}
    return result
