"""Builds content/scripts/levelrequire/configs/wearreq.dbrow: the skill levels (and the few quests) needed to
wear or wield each item, checked by [proc,wearreq_check] (levelrequire/scripts/wearreq.rs2) for every way of
equipping (all of them go through [proc,equip]).

Where each requirement comes from, in order:
  1. the OSRS wiki page of the item (its text: "requires 60 [[Attack]] to wield"), found by the item's id;
     the RuneScape wiki when the OSRS wiki has no page for it;
  2. the 2006 value where the wiki's change history shows a later update changed it (POST_2006 below);
  3. Lost City's levelrequire scripts (as EASCape had them: lostcity_levelrequire.tsv) when the wikis say nothing;
  4. 2009scape's item_configs.json "requirements" when none of the above has one;
     (arrows and bolts have none to wear: the wiki's arrow pages say which bows fire them, and the cache's
     levelrequire param, 2009scape's arrow levels and the wiki Arrows table's "Ranged level" are that bow level;
     broad arrows are the exception, "55 Slayer and 50 Ranged to equip", from their page)
  5. OVERRIDES below, item by item, each with its reason (wiki sentences the reader gets wrong, and so on).
Void's equip_req overrides, 2009scape and what the game checked before (lostcity_levelrequire.tsv) are compared
against the result; build.py prints every difference.

To rerun it (D = a scratch folder):
  1. the wiki's item ids, 5,000 at a time (offsets 0, 5000, 10000, 15000), into D/ids_<offset>.json, from
     https://oldschool.runescape.wiki/api.php?action=bucket&format=json&query=
       bucket('infobox_item').select('item_name','item_id','page_name','version_anchor').limit(5000).offset(0).run()
     (audit.py also wants D/bon_<offset>.json: the same with bucket('infobox_bonuses') and its stat fields)
  2. the pages: python3 wiki.py fetch D/osrs.json osrs <file of page titles, one per line>
     (the titles: every wearable obj's page_name from step 1; for objs past the 377 cache's last id, the obj name)
  3. python3 build.py D/osrs.json D/rs.json D <2009scape>/Server/data/configs/item_configs.json <Void> [report.json]
     (D/rs.json: the same as step 2 with "rs", for the names the OSRS wiki has no page for; it can be missing)
"""
import glob
import json
import os
import sys

import objs
import sources

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'content/scripts/levelrequire/configs/wearreq.dbrow')

# quest codes (wearreq.rs2 [proc,wearreq_quest])
DRAGON, HEROES, LEGENDS, ZANARIS, REGICIDE, FREMENNIK, MONKEY, RECRUIT, ROVING = range(1, 10)

# skills the wikis name for making or using an item, never for wearing it
NOT_WEAR_SKILLS = {'smithing', 'crafting', 'construction', 'cooking', 'herblore', 'mining', 'woodcutting',
                   'fishing', 'firemaking', 'runecraft', 'farming', 'hunter', 'summoning'}

# the wiki's change history: these changed after 2006, so the 2006 value is used
POST_2006 = {
    # 21 April 2021 (Equipment Rebalance): warhammers went from Attack to Strength
    'Iron warhammer': ({'attack': 1}, 'wiki changes: Strength since 21 Apr 2021, Attack before'),
    'Steel warhammer': ({'attack': 5}, 'wiki changes: Strength since 21 Apr 2021, Attack before'),
    'Black warhammer': ({'attack': 10}, 'wiki changes: Strength since 21 Apr 2021, Attack before'),
    'Mithril warhammer': ({'attack': 20}, 'wiki changes: Strength since 21 Apr 2021, Attack before'),
    'Adamant warhammer': ({'attack': 30}, 'wiki changes: Strength since 21 Apr 2021, Attack before'),
    'Rune warhammer': ({'attack': 40}, 'wiki changes: Strength since 21 Apr 2021, Attack before'),
    'White warhammer': ({'attack': 10, 'prayer': 10},
                        'wiki changes: Strength since 21 Apr 2021, Attack before; 10 Prayer as the wiki'),
    # 30 October 2006 (after revision 377): 17 Slayer before
    'Slayer gloves': ({'slayer': 17}, 'wiki changes: 42 Slayer since 30 Oct 2006, 17 before (revision 377 is earlier)'),
}

# item by item: the wiki sentence the reader gets wrong, or a requirement the wiki only implies
OVERRIDES = {
    'saradomin_staff': ({}, 'wiki: 60 Magic is needed to get the staff, not to wield it (Lost City, 2009scape: none)'),
    'guthix_staff': ({}, 'wiki: 60 Magic is needed to get the staff, not to wield it (Lost City, 2009scape: none)'),
    'zamorak_staff': ({}, 'wiki: 60 Magic is needed to get the staff, not to wield it (Lost City, 2009scape: none)'),
    'darklight': ({}, 'wiki: 75 Attack is for the Arclight; Darklight has none (Lost City, 2009scape: none)'),
    'monkrobetop': ({}, 'wiki: "no requirements to wear" (+6 Prayer is its bonus)'),
    'monkrobebottom': ({}, 'wiki: "no requirements to wear" (+5 Prayer is its bonus)'),
    'roguetrader_bj_assault_oak': ({'attack': 10, 'thieving': 10},
                                   'wiki: "an Attack and Thieving level of 10" (2009scape the same)'),
    'elemental_shield': ({}, 'wiki: the +3 is the mind shield\'s bonus, not a requirement'),
    'slayer_buglan_off': ({'slayer': 33}, 'OSRS wiki: "requires level 33 Slayer to wield" (2009scape the same)'),
    'slayer_buglan_on': ({'slayer': 33}, 'OSRS wiki: "requires level 33 Slayer to wield" (2009scape the same)'),
    'hundred_hammer': ({'attack': 40}, 'OSRS wiki: "requires level 40 Attack" (2009scape the same)'),
    'hundred_gauntlets_level_7': ({'defence': 13}, 'OSRS wiki: adamant gloves "requiring 13 Defence to equip"'),
    'hundred_gauntlets_level_8': ({}, 'OSRS wiki: rune gloves "only 1 Defence is required to wear" (2009scape: 13)'),
    'hundred_gauntlets_level_9': ({}, 'OSRS wiki gives none for dragon gloves (2009scape: 41 Defence, not used)'),
    'hundred_gauntlets_level_10': ({}, 'OSRS wiki: barrows gloves "lack a Defence requirement" (2009scape: 41)'),
    'oak_longbow_signed': ({'ranged': 5}, 'OSRS wiki: "identical to an oak longbow" (5 Ranged; 2009scape the same)'),
    'pearl_bolt': ({}, 'OSRS wiki: none (the cache\'s levelrequire is 1; 2009scape: 26 Ranged, not used)'),
    'barrows_karil_ammo': ({}, 'OSRS wiki: the bolt rack has none (2009scape: 70 Ranged, not used)'),
    'fever_cutlass_unlucky_jenkins_lucky_cutlass': ({'attack': 30}, 'OSRS wiki: "requires 30 Attack to wield"'),
    'tbwt_karambwan_vessel': ({}, 'OSRS wiki: 5 Fishing to use it, nothing to wear it'),
    'cave_goblin_mining_helmet_unlit': ({}, 'OSRS wiki: none to wear (2009scape: 65 Firemaking, to light it)'),
}
for _m in ('bronze', 'iron', 'steel', 'black', 'mithril', 'adamant', 'rune'):
    OVERRIDES[f'zogre_brutal_{_m}'] = ({}, 'OSRS wiki: none to wear; fired only from the comp ogre bow (30 Ranged), '
                                          'which is what the cache\'s levelrequire 30 and 2009scape\'s 30 are')
for _n in range(11):
    OVERRIDES[f'slayer_spray_pump_{_n}'] = ({}, 'OSRS wiki: none to wear (2009scape: 57 Slayer, to use it on zygomites)')

# the first quest message where the item's own script used its own words (Lost City 274 and EASCape)
QUEST_MES = {
    'viking_sword': 'Only Fremenniks are worthy of wielding this blade.',
    'viking_helmet': 'Only Fremenniks are worthy of wearing this helmet.',
    'viking_shield': 'Only Fremenniks are worthy of wearing this shield.',
}
for _k in ('melee', 'ranged', 'mage'):
    for _p in ('helm', 'body', 'legs'):
        QUEST_MES[f'dagganoth_{_k}_{_p}'] = 'Only Fremenniks are worthy of wearing this armour.'

# items checked by the per-stat words ("You need to have a Magic level of 50.") for the first level missing
PER_STAT = {'ibanstaff', 'basic_tk_helm', 'basic_tk_body', 'basic_tk_legs'}
# the order the levels are checked (and named) in, where it matters
ORDER = {'ibanstaff': ['magic', 'attack'], 'basic_tk_helm': ['prayer', 'defence'],
         'basic_tk_body': ['prayer', 'defence'], 'basic_tk_legs': ['prayer', 'defence']}

SKILL_NAME = {'ranged': 'Ranged', 'hitpoints': 'Hitpoints', 'runecraft': 'Runecraft'}


def skill(st):
    return SKILL_NAME.get(st, st.capitalize())


def default_message(reqs):
    parts = []
    for st, lv in reqs.items():
        parts.append(('an ' if skill(st)[0] in 'AEIOU' else 'a ') + f'{skill(st)} level of {lv}')
    if len(parts) == 1:
        return f'You need to have {parts[0]}.'
    return 'You need to have ' + ', '.join(parts[:-1]) + ' and ' + parts[-1] + '.'


def read_snapshot():
    out = {}
    for line in open(os.path.join(os.path.dirname(__file__), 'lostcity_levelrequire.tsv'), encoding='utf-8'):
        if line.startswith('#') or not line.strip():
            continue
        k, reqs, quest, mes, rel = line.rstrip('\n').split('\t')
        out[k] = ({s: int(l) for s, l in (p.split('=') for p in reqs.split(',') if p)}, int(quest), mes or None, rel)
    return out


def main(osrs_path, rs_path, ids_dir, s2009_path, void_root, report_path=None):
    o = objs.objs(ROOT)
    wear = {k: v for k, v in o.items() if objs.wearable(v)}
    byid = {}
    for f in glob.glob(os.path.join(ids_dir, 'ids_*.json')):
        for r in json.load(open(f)).get('bucket', []):
            for i in r.get('item_id', []):
                if i.isdigit():
                    byid.setdefault(int(i), r['page_name'])
    osrs = json.load(open(osrs_path))
    rs = json.load(open(rs_path)) if os.path.exists(rs_path) else {}
    s9 = sources.scape2009_reqs(s2009_path)
    vd = sources.void_reqs(void_root)
    snap = read_snapshot()

    rows, report = [], []
    # objs EASCape added past the 377 cache's last id: their ids mean other items on the wiki, so go by name
    last377 = max(v['id'] for v in o.values() if '_unpack/377' in v['file'])
    for k, v in sorted(wear.items(), key=lambda x: x[1]['id']):
        page = byid.get(v['id']) if v['id'] <= last377 else v.get('name')
        wiki, used = sources.wiki_page_reqs((osrs.get(page) or {}).get('text')) if page else ({}, [])
        src = 'OSRS wiki' if wiki else None
        if not page or not (osrs.get(page) or {}).get('text'):
            rsp = (rs.get(v.get('name') or '') or {}).get('text')
            wiki, used = sources.wiki_page_reqs(rsp)
            src = 'RuneScape wiki' if wiki else None
        wiki = {s: l for s, l in wiki.items() if s not in NOT_WEAR_SKILLS}
        note = ''
        if k in OVERRIDES:
            final, note = OVERRIDES[k]
            src = 'EASCape: ' + note
        elif page in POST_2006 and wiki:
            final, note = POST_2006[page]
            src = 'OSRS wiki (2006 value): ' + note
        elif wiki:
            final = wiki
        elif k in snap and snap[k][0]:
            final, src = snap[k][0], 'Lost City (the wikis give none)'
        elif v.get('wearpos') == 'quiver':
            final, src = {}, 'none: ammunition (see 4. above)'
        elif s9.get(v['id']):
            final = {s: l for s, l in s9[v['id']].items() if s not in NOT_WEAR_SKILLS}
            src = '2009scape (the wikis and Lost City give none)'
        else:
            final = {}
        final = {s: l for s, l in final.items() if l > 1}
        quest = snap[k][1] if k in snap else 0
        g = {s: l for s, l in (snap.get(k, ({},))[0]).items() if l > 1}
        n9 = {s: l for s, l in s9.get(v['id'], {}).items() if l > 1}
        nv = {s: l for s, l in (vd.get(v['id']) or {}).items() if l > 1} if v['id'] in vd else None
        report.append(dict(obj=k, id=v['id'], name=v.get('name'), page=page, final=final, src=src, wiki=wiki,
                           used=used, s2009=n9, void=nv, before=g, quest=quest))
        if not final and not quest:
            continue
        order = ORDER.get(k, list(final))
        final = {s: final[s] for s in order if s in final} | final
        mes = None
        if k not in PER_STAT:
            mes = snap[k][2] if k in snap and snap[k][2] and g == final else default_message(final) if final else None
        rows.append((k, final, quest, mes, src or '', page))

    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('// Generated by tools/wearreq/build.py: the levels (and quests) needed to wear or wield items.\n'
                '// Each row says where its requirement comes from. Do not edit by hand: change build.py and rerun it.\n'
                '// Checked by [proc,wearreq_check] (levelrequire/scripts/wearreq.rs2).\n')
        for k, final, quest, mes, src, page in rows:
            f.write(f'\n[wearreq_{k.replace("+", "_plus")}]\ntable=wearreq\ndata=obj,{k}\n')
            for st, lv in final.items():
                f.write(f'data=req,{st},{lv}\n')
            if quest:
                f.write(f'data=quest,{quest}\n')
                if k in QUEST_MES:
                    f.write(f'data=quest_mes,{QUEST_MES[k]}\n')
            if mes:
                if mes.startswith('!'):
                    f.write(f'data=mes,{mes[1:]}\ndata=mes_only,1\n')
                else:
                    f.write(f'data=mes,{mes}\n')
            f.write(f'// {src}' + (f' ({page})' if page and src and 'wiki' in src else '') + '\n')
    if report_path:
        json.dump(report, open(report_path, 'w'), indent=1)
    print(len(rows), 'rows')
    for x in report:
        for what in ('s2009', 'void', 'before'):
            other = x[what]
            if other is not None and other != x['final'] and (other or x['final']):
                print(f"{x['obj']}: {x['final'] or 'none'} ({x['src']}); {what} says {other or 'none'}")


if __name__ == '__main__':
    main(*sys.argv[1:])
