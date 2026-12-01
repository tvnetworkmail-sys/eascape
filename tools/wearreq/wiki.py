"""Fetches item pages (raw wikitext) from the OSRS wiki and the RuneScape wiki, 50 titles per API call,
and caches them as JSON so a rerun doesn't fetch again.

  python3 wiki.py fetch <cache.json> <site: osrs|rs> <titles file, one per line>
"""
import json
import os
import subprocess
import sys
import urllib.parse

SITES = {'osrs': 'https://oldschool.runescape.wiki/api.php', 'rs': 'https://runescape.wiki/api.php'}


def _get(url):
    out = subprocess.run(['curl', '-s', '--max-time', '60', '-A', 'wearreq-item-reader/1.0', url],
                         capture_output=True, check=True).stdout
    return json.loads(out)


def fetch(cache_path, site, titles):
    cache = json.load(open(cache_path)) if os.path.exists(cache_path) else {}
    todo = [t for t in dict.fromkeys(titles) if t not in cache]
    for i in range(0, len(todo), 50):
        batch = todo[i:i + 50]
        q = urllib.parse.urlencode({'action': 'query', 'prop': 'revisions', 'rvprop': 'content', 'rvslots': 'main',
                                    'format': 'json', 'redirects': '1', 'titles': '|'.join(batch)})
        d = _get(SITES[site] + '?' + q)['query']
        norm = {n['from']: n['to'] for n in d.get('normalized', [])}
        redir = {r['from']: r['to'] for r in d.get('redirects', [])}
        pages = {p['title']: p for p in d['pages'].values()}
        for t in batch:
            final = redir.get(norm.get(t, t), norm.get(t, t))
            p = pages.get(final)
            text = None
            if p and 'revisions' in p:
                text = p['revisions'][0]['slots']['main']['*']
            cache[t] = {'title': final, 'text': text}
        json.dump(cache, open(cache_path, 'w'))
        print(f'{site}: {min(i + 50, len(todo))}/{len(todo)}', file=sys.stderr)
    return cache


if __name__ == '__main__':
    if sys.argv[1] == 'fetch':
        fetch(sys.argv[2], sys.argv[3], [l.strip() for l in open(sys.argv[4]) if l.strip()])
