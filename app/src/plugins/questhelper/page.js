// Quest Helper, page side. Two jobs:
//   1. Read what the game shows that tells us quest progress (the quest list colours, the
//      quest journal when it's open, conversation text, game messages, NPCs about) and send
//      it to the game-side engine when it changes.
//   2. Draw the current step: the NPC, object or item to use, the route to walk there (a
//      line on the ground, like RuneLite's Quest Helper with Shortest Path), the game's
//      hint arrow, and the dialogue option to pick.
(function () {
  'use strict';
  const ll = window.__lostlite;
  if (!ll || !ll.registerPlugin) return;

  let cfg = {};
  let lastSent = '';
  let lastPoll = 0;
  let loginAt = 0;
  let chatTop = null; // the newest chat line we have seen
  let liveAsked = ''; // EASCape: the ::appquests request sent this login (the varp ids)
  let liveSince = 0;
  let liveBefore = ''; // the client's copies of those varps when they were asked for
  let liveHere = false; // the server's answer has come
  let seenLogin = -1; // EASCape: the runtime's login count when we last looked
  const command = (text) => !!(ll.api && ll.api.command && ll.api.command(text));
  const RED = 0xff0000;
  const YELLOW = 0xffff00;
  const GREEN = 0x00ff00;

  function rgb(hex, fallback) {
    const n = parseInt(String(hex || '').replace('#', '').slice(-6), 16);
    return Number.isFinite(n) ? n : fallback;
  }

  function list() {
    return ll.api && ll.api.ifList ? ll.api.ifList() : null;
  }

  function textOf(com) {
    const f = ll.fields;
    if (!com) return '';
    const t = f.comText ? com[f.comText] : null;
    return typeof t === 'string' ? t : '';
  }

  /** Text of every visible text component under an interface, in order. */
  function texts(rootId) {
    const f = ll.fields;
    const L = list();
    if (!L || !f.comChildren) return [];
    const out = [];
    const walk = (com, depth) => {
      if (!com || depth > 5 || (f.comHide && com[f.comHide])) return;
      const t = textOf(com);
      if (t) out.push({ com, text: t, button: com[f.comButtonType] });
      for (const ch of com[f.comChildren] || []) walk(L[ch], depth + 1);
    };
    walk(L[rootId], 0);
    return out;
  }

  /** The quest list's colour. The server sends 5 bits per channel, so green arrives as
   *  0x00f800, not 0x00ff00: go by which channels are lit. */
  function colourName(v) {
    if (typeof v !== 'number') return null;
    const r = (v >> 16) & 255;
    const gr = (v >> 8) & 255;
    const b = v & 255;
    if (b > 100) return null;
    if (r > 160 && gr > 160) return 'yellow';
    if (r > 160 && gr < 100) return 'red';
    if (gr > 160 && r < 100) return 'green';
    return null;
  }

  /** New game messages since last time (type 0 lines at the top of the chat history). */
  function newMessages(c) {
    const f = ll.fields;
    const types = c[f.chatType];
    const textsArr = c[f.chatText];
    if (!types || !textsArr) return [];
    const top = `${textsArr[0]}|${textsArr[1]}|${textsArr[2]}`;
    if (chatTop === null) {
      chatTop = top;
      return [];
    }
    if (top === chatTop) return [];
    const out = [];
    for (let i = 0; i < 20; i++) {
      if (`${textsArr[i]}|${textsArr[i + 1]}|${textsArr[i + 2]}` === chatTop) break;
      if (types[i] === 0 && textsArr[i]) out.push(String(textsArr[i]));
    }
    chatTop = top;
    return out;
  }

  function poll(g) {
    const c = g.client;
    const f = ll.fields;
    const now = performance.now();
    if (now - lastPoll < 250) return;
    lastPoll = now;
    const data = { list: {}, journal: null, dialogue: null, npcs: [] };
    const L = list();
    // EASCape: a new login (the runtime counts them). This only runs while the game is drawn, so
    // it never saw you logged out on the login screen: after logging out and in again it went on
    // reading the quest list straight away (still all red: every quest back to the start) and never
    // asked the server for the quest values again (a new login has none asked for, so the steps
    // stopped following the quest).
    if (ll.loggedIn && (ll.logins | 0) !== seenLogin) {
      seenLogin = ll.logins | 0;
      loginAt = 0;
      liveAsked = '';
      liveSince = 0;
      liveHere = false;
      chatTop = null;
    }
    // The quest list starts out all red; the server colours it just after login. Wait a
    // moment before believing it, or every quest would look not started.
    if (!ll.loggedIn) loginAt = 0;
    else if (!loginAt) loginAt = now;
    if (L && f.comColour && loginAt && now - loginAt > 6000) {
      for (const [key, id] of Object.entries(cfg.listComs || {})) {
        const com = L[id];
        const name = com && colourName(com[f.comColour]);
        if (name) data.list[key] = name;
      }
    }
    if (cfg.journal && f.mainModal && c[f.mainModal] === cfg.journal.root) {
      const lines = cfg.journal.lines.map((id) => textOf(L && L[id])).filter(Boolean);
      data.journal = { title: textOf(L && L[cfg.journal.title]), lines };
    }
    if (f.chatModal && c[f.chatModal] >= 0) {
      // what's said, not the options on offer (picking one is what moves a quest on)
      data.dialogue = texts(c[f.chatModal]).filter((t) => t.button !== 1).map((t) => t.text).join(' ');
    }
    // EASCape: ask the server to send each quest's variable as it changes (::appquests, app
    // only), then read them from the client: the quest's real stage, live.
    // (cfg.live: the varp ids, each guide's quest variable and the others its rules read)
    const want = (Array.isArray(cfg.live) ? cfg.live : []).join(',');
    const vars = f.varps ? c[f.varps] : null;
    if (!ll.loggedIn) {
      liveAsked = '';
      liveSince = 0;
      liveHere = false;
    } else if (want && liveAsked !== want) {
      if (!liveSince) liveSince = now;
      // a command is a chat line (80 characters at most), so the ids go a few at a time: the
      // first line replaces the list, the rest (+...) add to it
      const chunks = [];
      for (const id of want.split(',')) {
        const last = chunks[chunks.length - 1];
        if (last && last.length + id.length < 60) chunks[chunks.length - 1] = `${last},${id}`;
        else chunks.push(id);
      }
      if (now - liveSince >= 1500 && chunks.every((s, i) => command(`appquests ${i ? '+' : ''}${s}`))) {
        liveAsked = want;
        liveSince = now;
        liveHere = false;
        // (the client keeps its varps from before: what they were when asked, to see the answer come)
        liveBefore = vars ? want.split(',').map((id) => vars[id] | 0).join(',') : '';
      }
    }
    // The server answers within a tick or two, with every variable asked for. Until then the
    // client's copies are 0 (or the last account's), and reading them would put every quest back
    // to the start: wait until one changes, or 6 seconds (all 0 is then the real answer).
    if (liveAsked && vars && !liveHere) {
      const nowVals = liveAsked.split(',').map((id) => vars[id] | 0).join(',');
      if (nowVals !== liveBefore || now - liveSince >= 6000) liveHere = true;
    }
    if (liveAsked && vars && liveHere) {
      data.varps = {};
      for (const id of liveAsked.split(',')) data.varps[id] = vars[id] | 0;
    }
    const ids = new Set();
    for (const n of g.npcs()) ids.add(n.id);
    data.npcs = [...ids].sort((a, b) => a - b);
    const key = JSON.stringify(data);
    const msgs = newMessages(c);
    if (key !== lastSent || msgs.length) {
      lastSent = key;
      data.messages = msgs;
      window.postMessage({ __lostlite: true, type: 'questhelper-input', data }, '*');
    }
  }

  // ---------------------------------------------------------------- drawing

  function local(g, wx, wz) {
    return { x: (wx - g.baseX) * 128 + 64, z: (wz - g.baseZ) * 128 + 64 };
  }

  function inScene(g, wx, wz) {
    const sx = wx - g.baseX;
    const sz = wz - g.baseZ;
    return sx >= 0 && sz >= 0 && sx < 104 && sz < 104;
  }

  /** The route as a line on the ground, through the corners on this floor. */
  function drawRoute(g, colour) {
    const pts = cfg.route || [];
    const p0 = g.player();
    const me = p0 ? { x: g.baseX + (p0.x >> 7), z: g.baseZ + (p0.z >> 7) } : null;
    const reach = Math.max(10, (ll.radius || 25) - 2);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a.level !== g.level || b.level !== g.level) continue;
      if (a.via) continue; // stairs / ladder / trapdoor: a jump, not a walk
      if (!inScene(g, a.x, a.z) && !inScene(g, b.x, b.z)) continue;
      // walk the segment a few squares at a time, so it follows the ground's height
      const steps = Math.max(1, Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z)));
      let prev = null;
      for (let s = 0; s <= steps; s++) {
        const wx = a.x + ((b.x - a.x) * s) / steps;
        const wz = a.z + ((b.z - a.z) * s) / steps;
        // only where the game draws the ground (its draw distance), not out in the dark
        if (!inScene(g, Math.round(wx), Math.round(wz)) || !me || Math.max(Math.abs(wx - me.x), Math.abs(wz - me.z)) > reach) {
          prev = null;
          continue;
        }
        const l = local(g, wx, wz);
        const p = g.project(l.x, l.z, 0);
        if (p && prev) {
          g.line(prev.x, prev.y, p.x, p.y, colour);
          g.line(prev.x, prev.y + 1, p.x, p.y + 1, colour);
        }
        prev = p;
      }
    }
    // stairs and ladders on the way: outline the stairs / ladder / trapdoor itself (EASCape),
    // its squares only until the outline comes
    for (const p of pts) {
      if (!p.via || p.level !== g.level) continue;
      const at = p.viaAt || [p.x, p.z, p.level, 1, 1];
      if (at[2] !== g.level || !inScene(g, at[0], at[1])) continue;
      if (outlineVia(g, at, colour)) continue;
      for (let i = 0; i < at[3]; i++) {
        for (let j = 0; j < at[4]; j++) {
          const poly = g.tilePoly(at[0] - g.baseX + i, at[1] - g.baseZ + j);
          if (poly) g.polygon(poly, colour, { fillAlpha: 50, width: 1 });
        }
      }
    }
  }

  /** The loc standing at a route transport's square: scenery first, then a wall ladder. */
  function outlineVia(g, at, colour) {
    if (!g.locs || !g.hull) return false;
    const here = (g.locs(at[0] - g.baseX, at[1] - g.baseZ) || []).filter((l) => l.kind !== 'ground');
    const order = ['scenery', 'decor', 'wall'];
    here.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    for (const l of here) {
      const hull = g.hull(l.typecode);
      if (hull && hull.length > 2) {
        g.polygon(hull, colour, { fillAlpha: 30, width: 2 });
        return true;
      }
    }
    return false;
  }

  function frame(g) {
    poll(g);
    const s = cfg.step;
    if (!s) {
      if (marked.length) markOptions(g, { options: [] });
      if (cfg.hinted) {
        g.setHint(null);
        cfg.hinted = false;
      }
      return;
    }
    const colour = rgb(cfg.colour, 0x00ffff);
    if (cfg.showRoute) drawRoute(g, colour);
    let hint = null;
    const me = g.player();
    // NPCs to talk to / use something on
    if (s.npc && s.npc.length) {
      const ids = new Set(s.npc);
      let best = 1e9;
      for (const n of g.npcs()) {
        if (!ids.has(n.id)) continue;
        if (cfg.highlight) {
          const hull = g.hull(n.typecode);
          if (hull) g.polygon(hull, colour, { fillAlpha: 30, width: 2 });
          else {
            const poly = g.areaPoly(n.x, n.z, n.size);
            if (poly) g.polygon(poly, colour, { fillAlpha: 30, width: 2 });
          }
        }
        const d = me ? Math.hypot(n.x - me.x, n.z - me.z) : 0;
        if (d < best) {
          best = d;
          hint = { npc: n.index };
        }
      }
    }
    // Object (scenery) to use: its squares
    if (s.locAt && s.locAt[2] === g.level && inScene(g, s.locAt[0], s.locAt[1]) && cfg.highlight && !outlineLoc(g, s, colour)) {
      const size = s.locSize || [1, 1];
      for (let i = 0; i < size[0]; i++) {
        for (let j = 0; j < size[1]; j++) {
          const poly = g.tilePoly(s.locAt[0] - g.baseX + i, s.locAt[1] - g.baseZ + j);
          if (poly) g.polygon(poly, colour, { fillAlpha: 45, width: 2 });
        }
      }
    }
    // Ground item to pick up: every square it's lying on nearby
    if (s.obj && s.obj.length && cfg.highlight) {
      const want = new Set(s.obj);
      const cx = s.at ? s.at[0] - g.baseX : 52;
      const cz = s.at ? s.at[1] - g.baseZ : 52;
      for (let x = Math.max(0, cx - 12); x < Math.min(104, cx + 13); x++) {
        for (let z = Math.max(0, cz - 12); z < Math.min(104, cz + 13); z++) {
          const items = g.groundItems(x, z);
          if (!items || !items.some((it) => want.has(it.id))) continue;
          // EASCape: the item's own outline (its model as drawn: an item on a table too), the
          // square under it only until the outline comes
          const hull = g.hull((x + (z << 7) + 0x60000000) | 0);
          const poly = hull && hull.length > 2 ? hull : g.tilePoly(x, z);
          if (poly) g.polygon(poly, colour, { fillAlpha: hull ? 30 : 60, width: 2 });
          if (!hint) hint = { x: x + g.baseX, z: z + g.baseZ, height: 0 };
        }
      }
    }
    if (!hint && s.at && s.at[2] === g.level) hint = { x: s.at[0], z: s.at[1], height: 0 };
    // When the target is far away, point the arrow at where the route leaves the loaded area.
    if (hint && hint.x !== undefined && !inScene(g, hint.x, hint.z) && cfg.route) {
      const next = cfg.route.find((p) => p.level === g.level && inScene(g, p.x, p.z) && p !== cfg.route[0]);
      const far = [...cfg.route].reverse().find((p) => p.level === g.level && inScene(g, p.x, p.z));
      if (far || next) hint = { x: (far || next).x, z: (far || next).z, height: 0 };
    }
    if (cfg.hintArrow) {
      g.setHint(hint);
      cfg.hinted = true;
    } else if (cfg.hinted) {
      g.setHint(null);
      cfg.hinted = false;
    }
    if (s.dig && s.at && s.at[2] === g.level && inScene(g, s.at[0], s.at[1])) {
      const p = g.project(...Object.values(local(g, s.at[0], s.at[1])), 40);
      if (p) g.text('Dig here', p.x - (g.textWidth('Dig here') >> 1), p.y, colour);
    }
    markOptions(g, s);
  }

  /** EASCape: outline the step's object (scenery) itself, its model as drawn, like Object
   *  Markers; false when it can't (not found or not drawn yet), then its squares are shown. */
  function outlineLoc(g, s, colour) {
    if (!s.loc || !s.loc.length || !g.locs || !g.hull) return false;
    const want = new Set(s.loc);
    const size = s.locSize || [1, 1];
    let drew = false;
    for (let i = 0; i < size[0]; i++) {
      for (let j = 0; j < size[1]; j++) {
        for (const l of g.locs(s.locAt[0] - g.baseX + i, s.locAt[1] - g.baseZ + j) || []) {
          if (!want.has(l.id)) continue;
          const hull = g.hull(l.typecode);
          if (hull && hull.length > 2) {
            g.polygon(hull, colour, { fillAlpha: 30, width: 2 });
            drew = true;
          }
        }
      }
    }
    return drew;
  }

  /** The dialogue option(s) this step wants: shown in green, like Quest Helper does. */
  const MARK = '@gre@';
  let marked = [];
  function markOptions(g, s) {
    const f = ll.fields;
    const c = g.client;
    const want = cfg.markOptions ? (s.options || []).map((o) => norm(o)) : [];
    const plain = (t) => norm(t.replace(/^\d\. /, ''));
    // take marks off options this step doesn't want (any more)
    for (const m of marked) {
      const t = m.com[f.comText];
      if (typeof t === 'string' && t.includes(MARK) && !want.includes(plain(t.replace(MARK, '')))) {
        m.com[f.comText] = t.replace(MARK, '');
        if (f.redrawChat) c[f.redrawChat] = true;
      }
    }
    marked = marked.filter((m) => typeof m.com[f.comText] === 'string' && m.com[f.comText].includes(MARK));
    if (!want.length || !cfg.markOptions || !f.chatModal || !(c[f.chatModal] >= 0) || !f.comText) return;
    for (const t of texts(c[f.chatModal])) {
      if (t.button !== 1 || t.text.includes(MARK)) continue;
      if (!want.includes(plain(t.text))) continue;
      const num = /^(\d\. )/.exec(t.text);
      t.com[f.comText] = num ? num[1] + MARK + t.text.slice(num[1].length) : MARK + t.text;
      marked.push({ com: t.com });
      if (f.redrawChat) c[f.redrawChat] = true;
    }
  }

  function norm(s) {
    return String(s).replace(/@[a-z0-9]{3}@/gi, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  ll.registerPlugin('questhelper', {
    configure(config) {
      const hinted = cfg.hinted;
      cfg = config || {};
      cfg.hinted = hinted;
      if (!cfg.step && ll.client && hinted) {
        ll.setHint(ll.client, null);
        cfg.hinted = false;
      }
    },
    frame,
    stop() {
      if (ll.client && cfg.hinted) ll.setHint(ll.client, null);
      cfg = {};
    },
  });

  ll.__questHelper = { texts, newMessages, poll: (g) => { lastPoll = 0; poll(g); }, live: () => ({ asked: liveAsked, ids: (cfg.live || []).length, here: liveHere }) };
})();
