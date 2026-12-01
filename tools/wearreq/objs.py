"""Reads every obj config in content/ and returns the wearable ones.

objs(root) -> {debugname: {id, file, name, wearpos, iop:{iopN:text}, params:{name:value}, ...}}
"""
import os
import re


def objs(root):
    ids = {}
    for line in open(os.path.join(root, 'content/pack/obj.pack'), encoding='utf-8'):
        line = line.strip()
        if '=' in line:
            i, n = line.split('=', 1)
            ids[n] = int(i)
    out = {}
    for dp, _dn, fn in os.walk(os.path.join(root, 'content')):
        for f in sorted(fn):
            if not f.endswith('.obj'):
                continue
            p = os.path.join(dp, f)
            cur = None
            for line in open(p, encoding='utf-8', errors='replace'):
                line = line.rstrip('\n').rstrip('\r')
                m = re.match(r'^\[(.+)\]\s*$', line)
                if m:
                    cur = out.setdefault(m.group(1), {'id': ids.get(m.group(1)), 'file': os.path.relpath(p, root),
                                                      'params': {}, 'iop': {}})
                    continue
                if cur is None or '=' not in line or line.startswith('//'):
                    continue
                k, v = line.split('=', 1)
                if k == 'param':
                    a, b = (v.split(',', 1) + [''])[:2]
                    cur['params'][a] = b
                elif re.match(r'^iop\d$', k):
                    cur['iop'][k] = v
                elif k in ('name', 'wearpos', 'wearpos2', 'wearpos3', 'certtemplate', 'certlink', 'category',
                           'members', 'desc'):
                    cur[k] = v
    return out


def wearable(o):
    return bool(o.get('wearpos')) and not o.get('certtemplate')
