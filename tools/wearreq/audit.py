"""Lists where our obj configs differ from the OSRS wiki for wearable items: the wear option, the slot, the
levelrequire param, the equipment stats, and items the wiki doesn't have. Nothing is changed.

  python3 audit.py <osrs.json> <ids dir (ids_*.json, bon_*.json)> [out.tsv]

The wiki is OSRS (August 2007 onwards, with later rebalances), so a stat difference can be a 2006 value
that OSRS changed later: check the item's change history before changing ours.
"""
import glob
import json
import os
import re
import sys

import objs

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
STATS = [('stabattack', 'stab_attack_bonus'), ('slashattack', 'slash_attack_bonus'),
         ('crushattack', 'crush_attack_bonus'), ('magicattack', 'magic_attack_bonus'),
         ('rangeattack', 'range_attack_bonus'), ('stabdefence', 'stab_defence_bonus'),
         ('slashdefence', 'slash_defence_bonus'), ('crushdefence', 'crush_defence_bonus'),
         ('magicdefence', 'magic_defence_bonus'), ('rangedefence', 'range_defence_bonus'),
         ('strengthbonus', 'strength_bonus'), ('rangebonus', 'ranged_strength_bonus'),
         ('prayerbonus', 'prayer_bonus')]
SLOT = {'righthand': {'weapon', '2h'}, 'hat': {'head'}, 'legs': {'legs'}, 'torso': {'body'},
        'lefthand': {'shield'}, 'back': {'cape'}, 'quiver': {'ammo'}, 'front': {'neck'}, 'feet': {'feet'},
        'hands': {'hands'}, 'ring': {'ring'}}


def infobox_field(text, field, anchor):
    """A field of {{Infobox Item}}, for the item's version when the page has several."""
    m = re.search(r'\{\{Infobox Item(.*?)\n\}\}', text or '', re.S)
    if not m:
        return None
    box = m.group(1)
    vals = dict(re.findall(r'\|\s*(' + field + r'\d*)\s*=\s*([^\n|]*)', box))
    if anchor:
        for k, v in re.findall(r'\|\s*version(\d+)\s*=\s*([^\n|]*)', box):
            if v.strip() == anchor and field + k in vals:
                return vals[field + k].strip()
    for k in (field, field + '1'):
        if k in vals:
            return vals[k].strip()
    return None


def main(osrs_path, ids_dir, out_path=None):
    o = objs.objs(ROOT)
    last377 = max(v['id'] for v in o.values() if '_unpack/377' in v['file'])
    items = {}
    for f in glob.glob(os.path.join(ids_dir, 'ids_*.json')):
        for r in json.load(open(f)).get('bucket', []):
            for i in r.get('item_id', []):
                if i.isdigit():
                    items.setdefault(int(i), r)
    bonus = {}
    for f in glob.glob(os.path.join(ids_dir, 'bon_*.json')):
        for r in json.load(open(f)).get('bucket', []):
            bonus.setdefault(r.get('page_name_sub') or r['page_name'], r)
            bonus.setdefault(r['page_name'], r)
    osrs = json.load(open(osrs_path))
    byname = {}
    for r in items.values():
        byname.setdefault(r['page_name'], r)
    rows = []

    def add(kind, k, v, ours, wiki):
        rows.append((kind, k, v.get('name') or '', ours, wiki, v['file']))

    req = {}
    out = os.path.join(ROOT, 'content/scripts/levelrequire/configs/wearreq.dbrow')
    cur = None
    for line in open(out, encoding='utf-8'):
        if line.startswith('data=obj,'):
            cur = line.strip()[9:]
            req[cur] = {}
        elif line.startswith('data=req,') and cur:
            st, lv = line.strip()[9:].split(',')
            req[cur][st] = int(lv)

    for k, v in sorted(o.items(), key=lambda x: x[1]['id']):
        if v.get('certtemplate'):
            continue
        r = items.get(v['id']) if v['id'] <= last377 else byname.get(v.get('name'))
        wearable = objs.wearable(v)
        ops = [t for t in v['iop'].values()]
        if not r:
            if wearable:
                add('not on the OSRS wiki', k, v, f'id {v["id"]}, wearpos {v.get("wearpos")}', '-')
            continue
        page, anchor = r['page_name'], (r.get('version_anchor') if v['id'] <= last377 else None)
        if not wearable:
            if (bonus.get(page + ('#' + anchor if anchor else '')) or bonus.get(page)) and v.get('name'):
                add('wiki equipable, not here', k, v, f'no wearpos, ops {ops}', f'{page}: has equipment bonuses')
            continue
        text = (osrs.get(page) or {}).get('text')
        eq = infobox_field(text, 'equipable', anchor) if text else None
        if text is None and wearable and page not in osrs:
            continue  # page never fetched (not a wearable of ours by id)
        if wearable and eq and eq.lower() == 'no':
            if any(t in ('Wear', 'Wield', 'Equip', 'Hold') for t in ops):
                add('Wear/Wield here, not equipable on the wiki', k, v, f'wearpos={v["wearpos"]}, ops {ops}',
                    f'{page}: equipable = No')
            else:  # held for an animation (no option to wear it): fine, but listed
                add('wearpos but no option (animation item), not equipable on the wiki', k, v,
                    f'wearpos={v["wearpos"]}, ops {ops}', f'{page}: equipable = No')
            continue
        if not wearable and eq and eq.lower() == 'yes':
            add('wiki equipable, not here', k, v, f'no wearpos, ops {ops}', f'{page}: equipable = Yes')
        if not wearable:
            continue
        if not any(t in ('Wear', 'Wield', 'Equip', 'Hold', 'Ride') for t in ops):
            add('no Wear/Wield option', k, v, f'ops {ops}', page)
        b = bonus.get(page + ('#' + anchor if anchor else '')) or bonus.get(page)
        if b:
            slot = b.get('equipment_slot')
            if slot and slot not in SLOT.get(v['wearpos'], {slot}):
                add('wear slot', k, v, v['wearpos'], f'{page}: {slot}')
            diffs = []
            for ours, theirs in STATS:
                a = int(v['params'].get(ours, '0') or 0)
                t = b.get(theirs)
                if t is None:
                    continue
                if a != int(t):
                    diffs.append(f'{ours} {a}/{t}')
            sp = b.get('weapon_attack_speed')
            if sp and 'attackrate' in v['params'] and int(v['params']['attackrate']) != int(sp):
                diffs.append(f'attackrate {v["params"]["attackrate"]}/{sp}')
            if diffs:
                add('stats (ours/wiki)', k, v, ', '.join(diffs), page)
        if 'levelrequire' in v['params']:
            lr = int(v['params']['levelrequire'])
            top = max(req.get(k, {}).values(), default=1)
            if lr != top:
                add('levelrequire param', k, v, f'levelrequire={lr}', f'requirement now {req.get(k) or "none"}')
        if r.get('item_name') and v.get('name') and req.get(k):
            a = re.sub(r'[^a-z0-9]', '', v['name'].lower())
            w = re.sub(r'[^a-z0-9]', '', r['item_name'].lower())
            if a != w:
                add('named differently', k, v, v['name'], r['item_name'])
    if out_path:
        with open(out_path, 'w') as f:
            f.write('kind\tobj\tname\tours\twiki\tfile\n')
            for row in rows:
                f.write('\t'.join(str(x) for x in row) + '\n')
    kinds = {}
    for row in rows:
        kinds[row[0]] = kinds.get(row[0], 0) + 1
    print(kinds)


if __name__ == '__main__':
    main(*sys.argv[1:])
