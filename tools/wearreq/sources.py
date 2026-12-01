"""Readers for each source of equipment requirements. Every reader returns {obj id: {stat: level}}.

- wiki_reqs: the OSRS wiki / RuneScape wiki page text (prose such as "requires 60 [[Attack]] to wield")
- scape2009_reqs: 2009scape's Server/data/configs/item_configs.json "requirements" field
- void_reqs: Void's data/**/*.items.toml "equip_req" overrides
"""
import glob
import json
import os
import re

STATS = ['attack', 'defence', 'strength', 'hitpoints', 'ranged', 'prayer', 'magic', 'cooking', 'woodcutting',
         'fletching', 'fishing', 'firemaking', 'crafting', 'smithing', 'mining', 'herblore', 'agility', 'thieving',
         'slayer', 'farming', 'runecraft', 'hunter', 'construction', 'summoning']
WIKI_SKILL = {s.capitalize(): s for s in STATS}
WIKI_SKILL.update({'Range': 'ranged', 'Runecrafting': 'runecraft', 'Hitpoint': 'hitpoints', 'Constitution': 'hitpoints'})
SKILL_RE = '|'.join(sorted(WIKI_SKILL, key=len, reverse=True))

# a sentence counts only when it is about wearing or wielding the item itself
STRICT_WEAR = re.compile(r'(?i)\b(wield\w*|wear\b|wearing it|to be worn|equip\b|equipping|equip it|equip them|'
                         r'equip this|to use (it|this|them)\b|in order to use\b|be used by players with)|'
                         r'^(It|They|These) (requires?|needs?) [^.]*\.?\s*$')
NOT_WEAR = re.compile(r'(?i)\b(enchant\w*|bought|purchas\w*|dropped|bless\w*|experience|knock(ed)? out|pickpocket\w*|'
                      r'entry|shortcut|minimum of|outclass\w*|lack\w*|without|instead of|alternative|compared|'
                      r'cheaper|upgrade\w*|increases the requirement|overload|potion|in order to fight|'
                      r'killing|kill|unlike the|similar to the|recommended|splash\w*)\b')


def _lead(text):
    """The article text without infoboxes, templates of tables, and the change history."""
    t = re.sub(r'(?s)<!--.*?-->', '', text)
    t = re.split(r'(?im)^==+\s*(Changes|History|Trivia|Gallery|References|Item sources|Drop sources|'
                 r'Shop locations|Products|Creation|Used in recommended equipment|Treasure Trails)\s*==+', t)[0]
    # drop multi-line templates (infoboxes, tables) but keep SCP-style inline ones
    out, depth, i = [], 0, 0
    while i < len(t):
        if t.startswith('{{', i):
            j = t.find('}}', i)
            inner = t[i + 2:j] if j > 0 else ''
            if j > 0 and '\n' not in inner and '{{' not in inner:
                out.append('{{' + inner + '}}')
                i = j + 2
                continue
            depth += 1
            i += 2
            continue
        if t.startswith('}}', i) and depth:
            depth -= 1
            i += 2
            continue
        if not depth:
            out.append(t[i])
        i += 1
    t = ''.join(out)
    t = re.sub(r'(?m)^\s*[|!{].*$', '', t)  # wikitable rows
    return t


def _clean(s):
    s = re.sub(r'\{\{(?:SCP|Skill clickpic)\|([A-Za-z]+)\|(\d+)[^}]*\}\}', r'\2 [[\1]]', s)
    s = re.sub(r'\[\[(?:File|Image):[^\]]*\]\]', '', s)
    s = re.sub(r'\[\[([^\]|]*)\|([^\]]*)\]\]', lambda m: '[[' + m.group(2) + ']]'
               if m.group(1).split('#')[0].strip() in WIKI_SKILL or m.group(2) in WIKI_SKILL else m.group(2), s)
    s = re.sub(r'\[\[([^\]]*)\]\]', lambda m: m.group(0) if m.group(1) in WIKI_SKILL else m.group(1), s)
    s = re.sub(r"'''?", '', s)
    s = re.sub(r'\{\{[^}]*\}\}', '', s)
    s = re.sub(r'<ref[^>]*/>|<ref[\s\S]*?</ref>', '', s)
    s = re.sub(r'(\d+) (' + SKILL_RE.lower() + r')\b', lambda m: m.group(1) + ' [[' + m.group(2).capitalize() + ']]', s)
    # bare skill names count when they follow a number ("50 Thieving and Agility")
    s = re.sub(r'(?<![\[\w])(' + SKILL_RE + r')(?![\]\w])', r'[[\1]]', s)
    s = re.sub(r'\[\[\[\[(\w+)\]\]\]\]', r'[[\1]]', s)
    return s


SK = r'\[\[(' + SKILL_RE + r')\]\]'
NUM = r'(\d{1,2})'


def parse_sentence(s):
    """(skill, level) pairs in one cleaned sentence."""
    found = []
    # "level 60 [[Attack]] and [[Strength]]" / "60 [[Attack]] and [[Strength]]" / "60 [[Attack]], [[Strength]] and [[Defence]]"
    for m in re.finditer(r'(?:level\s+)?' + NUM + r'\s+((?:' + SK + r'(?:\s*(?:,|and|&)\s*)?)+)', s, re.I):
        lvl = int(m.group(1))
        for sm in re.finditer(SK, m.group(2)):
            found.append((WIKI_SKILL[sm.group(1)], lvl))
    # "[[Attack]] level of 60" / "an [[Attack]] level of at least 60"
    for m in re.finditer(SK + r'\s+levels?\s+of\s+(?:at\s+least\s+)?' + NUM, s, re.I):
        found.append((WIKI_SKILL[m.group(1)], int(m.group(2))))
    # "[[Attack]] and [[Strength]] levels of 50"
    for m in re.finditer(r'((?:' + SK + r'\s*(?:,|and)\s*)+' + SK + r')\s+levels\s+of\s+(?:at\s+least\s+)?' + NUM, s, re.I):
        lvl = int(m.groups()[-1])
        for sm in re.finditer(SK, m.group(1)):
            found.append((WIKI_SKILL[sm.group(1)], lvl))
    # "level 60 in [[Attack]]" / "level 60 [[Attack]]" handled above; "level of 60 in [[Attack]]"
    for m in re.finditer(r'level\s+(?:of\s+)?' + NUM + r'\s+in\s+((?:' + SK + r'(?:\s*(?:,|and)\s*)?)+)', s, re.I):
        for sm in re.finditer(SK, m.group(2)):
            found.append((WIKI_SKILL[sm.group(1)], int(m.group(1))))
    return found


def wiki_page_reqs(text):
    """{stat: level} from a page's prose, and the sentences used (for the report)."""
    if not text:
        return {}, []
    lead = _lead(text)
    reqs, used = {}, []
    for raw in re.split(r'(?<=[.!?])\s+(?=[A-Z\[\'{])|\n', lead):
        s = _clean(raw)
        if not STRICT_WEAR.search(s) or NOT_WEAR.search(s):
            continue
        # one clause at a time: "requires 60 Attack to wield, and 61 Woodcutting to use" keeps only the first
        clauses = re.split(r',\s*(?:and|but|while|though|although|as well as)?\s*|\s+(?:while|though|although|but)\s+|'
                           r';|\(|\)|\s+and (?:a|an|can|is|it|they)\s+', s)
        took = False
        for cl in clauses:
            if re.search(r'(?i)\bno (level )?requirements?\b', cl):
                continue
            if re.search(r'(?i)(?<!order )\bto (use|mine|harvest|create|make|craft|smith|fletch|cut|chop|fish|catch|light|'
                         r'picklock|access|enter|be used)\b', cl) and not re.search(r'(?i)wield|wear|equip', cl):
                continue
            for st, lv in parse_sentence(re.sub(r'[+-]\d+', '', cl)):
                if 1 <= lv <= 99:
                    reqs[st] = max(reqs.get(st, 0), lv)
                    took = True
        if took:
            used.append(s.strip()[:300])
    return reqs, used


def scape2009_reqs(path):
    out = {}
    for x in json.load(open(path)):
        r = x.get('requirements')
        if not r:
            continue
        reqs = {}
        for a, b in re.findall(r'\{(\d+),(\d+)\}', r):
            if int(a) < len(STATS):
                reqs[STATS[int(a)]] = int(b)
        if reqs:
            out[int(x['id'])] = reqs
    return out


def void_reqs(void_root):
    out = {}
    for f in glob.glob(os.path.join(void_root, 'data/**/*.items.toml'), recursive=True):
        cur_id = None
        for line in open(f, encoding='utf-8'):
            if line.startswith('['):
                cur_id = None
            m = re.match(r'^id\s*=\s*(\d+)', line)
            if m:
                cur_id = int(m.group(1))
            m = re.match(r'^equip_req\s*=\s*\{(.*)\}', line)
            if m and cur_id is not None:
                out[cur_id] = {WIKI_SKILL[k.strip()]: int(v) for k, v in re.findall(r'(\w+)\s*=\s*(\d+)', m.group(1))
                               if k.strip() in WIKI_SKILL}
    return out
