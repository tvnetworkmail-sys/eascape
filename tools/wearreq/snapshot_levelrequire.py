"""Writes lostcity_levelrequire.tsv: every wear/wield requirement the game's scripts checked before the
requirements moved into data (the Lost City levelrequire handlers plus EASCape's own), with the exact
message each one gave, so build.py can keep those words.

  python3 snapshot_levelrequire.py <content/scripts of a checkout from before the change> <out.tsv>

Columns: obj, requirements (stat=level,...), quest code (see wearreq.rs2), message line 2, where it came from.
"""
import os
import re
import sys

A = lambda st: ('an ' if st[0] in 'aeiouAEIOU' else 'a ') + st  # noqa: E731

# label -> (stats in argument order (a+b = one argument for both), quest, message builder)
LABELS = {
    'attack': (['attack'], 0, lambda a: f'You need to have an attack level of {a[0]}.'),
    'defence': (['defence'], 0, lambda a: f'You need to have a defence level of {a[0]}.'),
    'strength': (['strength'], 0, lambda a: f'You need to have a strength level of {a[0]}.'),
    'attack_caps': (['attack'], 0, lambda a: f'You need to have an Attack level of {a[0]}.'),
    'defence_caps': (['defence'], 0, lambda a: f'You need to have a Defence level of {a[0]}.'),
    'ranged': (['ranged'], 0, lambda a: f'You need to have a Ranged level of {a[0]}.'),
    'ranged_lower': (['ranged'], 0, lambda a: f'You need to have a ranged level of {a[0]}.'),
    'magic': (['magic'], 0, lambda a: f'You need to have a Magic level of {a[0]}.'),
    'prayer': (['prayer'], 0, lambda a: f'You need to have a Prayer level of {a[0]}.'),
    'magic_and_attack': (['magic', 'attack'], 0,
                         lambda a: f'You need to have a Magic level of {a[0]} and an Attack level of {a[1]}.'),
    'attack_and_magic_combined': (['magic+attack'], 0,
                                  lambda a: f'You need to have an attack level and magic level of {a[0]}.'),
    'ranged_and_defence': (['ranged', 'defence'], 0,
                           lambda a: f'You need to have a ranged level of {a[0]} and a defence level of {a[1]}.'),
    'defence_and_ranged': (['ranged+defence'], 0,
                           lambda a: f'You need to have a defence level and ranged level of {a[0]}.'),
    'defence_and_ranged2': (['ranged+defence'], 0,
                            lambda a: f'You need to have a defence and ranged level of {a[0]}.'),
    'magic_and_defence': (['magic', 'defence'], 0,
                          lambda a: f'You need to have a magic level of {a[0]} and a defence level of {a[1]}.'),
    'magic_and_defence_caps': (['magic', 'defence'], 0,
                               lambda a: f'You need to have a Magic level of {a[0]} and a Defence level of {a[1]}.'),
    'defence_and_magic': (['magic+defence'], 0,
                          lambda a: f'You need to have a defence level and magic level of {a[0]}.'),
    'attack_and_strength': (['attack', 'strength'], 0,
                            lambda a: f'You need to have an attack level of {a[0]} and a strength level of {a[1]}.'),
    'attack_and_strength2': (['attack+strength'], 0,
                             lambda a: f'You need to have an attack level and strength level of {a[0]}.'),
    'prayer_and_magic': (['prayer', 'magic'], 0,
                         lambda a: f'You need to have an prayer level of {a[0]} and a magic level of {a[1]}.'),
}
QUESTS = {'dragon_slayer_quest_': 1, 'heroes_quest_': 2, 'legends_quest_': 3, 'zanaris_quest_': 4,
          'regicide_quest_': 5, 'viking_quest_': 6, 'mm_quest_': 7, 'recruitmentdrive_': 8}
QUEST_LABEL = {'dragon_slayer_quest_defence': 'defence', 'dragon_slayer_quest_ranged_and_defence': 'ranged_and_defence',
               'heroes_quest_attack': 'attack_caps', 'legends_quest_defence': 'defence_caps',
               'zanaris_quest_attack': 'attack_caps', 'regicide_quest_attack_strength': 'attack_and_strength',
               'viking_quest_defence': 'defence', 'mm_quest_attack': 'attack_caps',
               'recruitmentdrive_defence': 'defence'}

# handlers that checked levels in their own words (not through a levelrequire label)
CUSTOM = {
    'granite_maul': ({'attack': 50, 'strength': 50}, 0, 'You need to have Attack and Strength levels of 50.', 'levelrequire/tier50.rs2'),
    'granite_legs': ({'defence': 50, 'strength': 50}, 0, 'You need to have Defence and Strength levels of 50.', 'levelrequire/tier50.rs2'),
    'white_warhammer': ({'strength': 10}, 0, 'You need to have a strength level of 10.', 'quest_wanted/wanted_journal.rs2'),
    'viking_sword': ({'attack': 30}, 6, 'You need to have an attack level of 30.', 'levelrequire/tier30.rs2'),
    'viking_helmet': ({'defence': 30}, 6, 'You need to have a defence level of 30.', 'levelrequire/tier30.rs2'),
    'viking_shield': ({'defence': 30}, 6, 'You need to have a defence level of 30.', 'levelrequire/tier30.rs2'),
    'mourning_paint_gun': ({'ranged': 60}, 0, '!You need a Ranged level of 60 to wield this.', 'quest_mourning1/me1_sheep.rs2'),
}
for d, lv in (('steel', 5), ('black', 10), ('mithril', 20), ('adamant', 30), ('rune', 40)):
    CUSTOM[d + '_defender'] = ({'attack': lv, 'defence': lv}, 0,
                               f'You need to have an Attack level of {lv} and a Defence level of {lv}.',
                               'area_warriors_guild/warriors_guild_activities.rs2')
for k in ('basic_tk_helm', 'basic_tk_body', 'basic_tk_legs'):
    CUSTOM[k] = ({'defence': 20, 'prayer': 10}, 8, None, 'quest_rd/rd_start.rs2')
for k in ('dagganoth_melee_helm', 'dagganoth_melee_body', 'dagganoth_melee_legs'):
    CUSTOM[k] = ({'defence': 40}, 6, 'You need to have a defence level of 40.', 'area_waterbirth/wb_armour.rs2')
for k in ('dagganoth_ranged_helm', 'dagganoth_ranged_body', 'dagganoth_ranged_legs'):
    CUSTOM[k] = ({'ranged': 40, 'defence': 40}, 6, 'You need to have a ranged level of 40 and a defence level of 40.',
                 'area_waterbirth/wb_armour.rs2')
for k in ('dagganoth_mage_helm', 'dagganoth_mage_body', 'dagganoth_mage_legs'):
    CUSTOM[k] = ({'magic': 40, 'defence': 40}, 6, 'You need to have a magic level of 40 and a defence level of 40.',
                 'area_waterbirth/wb_armour.rs2')


def snapshot(scripts):
    out = {}
    for dp, _dn, fn in os.walk(scripts):
        for f in sorted(fn):
            if not f.endswith('.rs2'):
                continue
            p = os.path.join(dp, f)
            rel = os.path.relpath(p, scripts)
            text = open(p, encoding='utf-8').read()
            for m in re.finditer(r'\[opheld2,([a-z0-9_+]+)\]\s*@levelrequire_([a-z0-9_]+)\(([^)]*)\)', text):
                name, label, args = m.group(1), m.group(2), [a.strip() for a in m.group(3).split(',')][:-1]
                quest = 0
                if label == 'iban_staff':
                    out[name] = ({'magic': 50, 'attack': 50}, 0, None, rel)
                    continue
                if label in QUEST_LABEL:
                    quest = next(v for k, v in QUESTS.items() if label.startswith(k))
                    label = QUEST_LABEL[label]
                stats, _q, mes = LABELS[label]
                reqs = {}
                for i, st in enumerate(stats):
                    for s in st.split('+'):
                        reqs[s] = int(args[i])
                out[name] = (reqs, quest, mes(args), rel)
            # crystal equipment: quest Roving Elves, then 70 + 50 Agility
            for m in re.finditer(r'\[opheld2,([a-z0-9_+]+)\]\s*@crystal_wear\((ranged|defence)', text):
                st = m.group(2)
                mes = (f'You need to have a {st.capitalize()} level of 70 and an Agility level of 50.')
                out[m.group(1)] = ({st: 70, 'agility': 50}, 9, mes, rel)
    for k, v in CUSTOM.items():
        out[k] = v
    return out


if __name__ == '__main__':
    snap = snapshot(sys.argv[1])
    with open(sys.argv[2], 'w') as f:
        f.write('# obj\trequirements\tquest\tmessage (line 2; ! = the only line)\tscript\n')
        for k in sorted(snap):
            reqs, quest, mes, rel = snap[k]
            f.write(f'{k}\t{",".join(f"{s}={l}" for s, l in reqs.items())}\t{quest}\t{mes or ""}\t{rel}\n')
    print(len(snap))
