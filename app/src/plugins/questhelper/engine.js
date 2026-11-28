'use strict';
// Quest Helper engine: works out how far you are in each quest and which step comes next.
//
// Lost City doesn't send quest progress to the game (only the quest list colour), so the
// stage is pieced together from what the game shows, and saved per account:
//   - the quest list colour: red not started, yellow started, green done
//   - the quest journal, when you open it: its text belongs to one stage (or a few)
//   - conversations: lines that are only said as the stage moves on (progress.json)
// Then the guide's rules for that stage pick the step from what you carry, wear and where
// you are, like Quest Helper's ConditionalStep.
//
// EASCape: the app asks the server for each quest's variables (::appquests) and gets them live
// (live()). The quest's own variable is its real stage, so while it comes live the quest list,
// the journal and conversations can't move the stage (they only set flags): the step follows
// the server, and never goes back because of something the game showed. The guides' other
// variables (vars: the bits a quest keeps, such as Clock Tower's placed cogs) are read by their
// var:/bit:/count: rules and by flags that have a var rule.

const COMPLETE = 1e6;

function norm(s) {
  return String(s == null ? '' : s)
    .replace(/@[a-z0-9]{3}@/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

class QuestEngine {
  constructor({ progress, guides }) {
    this.progress = progress; // { quests: { key: { name, com, complete, journal, dialogue } } }
    this.guides = guides; // { key: guide }
    this.state = { quests: {}, bank: null };
    this.raw = null; // the live varps ({ id: value }), not saved
  }

  /** The variable that holds a quest's stage ({ id, lo, hi }): the guide's, else progress.json's. */
  variable(key) {
    const g = this.guides[key];
    if (g && g.live) return g.live;
    const p = this.progress.quests[key];
    return (p && p.live) || null;
  }

  /** A variable's value from the live varps ({ id, lo, hi }: its bits), or undefined. */
  value(v) {
    if (!v || !this.raw || this.raw[v.id] === undefined) return undefined;
    const raw = this.raw[v.id] | 0;
    const bits = v.hi - v.lo + 1;
    return bits >= 32 ? raw : (raw >>> v.lo) & ((1 << bits) - 1);
  }

  /** Every varp id the guides read: each quest's variable and the guides' other variables. */
  liveIds() {
    const ids = new Set();
    for (const key of new Set([...Object.keys(this.progress.quests), ...Object.keys(this.guides)])) {
      const v = this.variable(key);
      if (v) ids.add(v.id);
      const g = this.guides[key];
      for (const x of Object.values((g && g.vars) || {})) if (x) ids.add(x.id);
    }
    return [...ids].sort((a, b) => a - b);
  }

  load(saved) {
    this.state = saved && typeof saved === 'object' ? { quests: saved.quests || {}, bank: saved.bank || null } : { quests: {}, bank: null };
    // (live is for this login: until the server's values come again, the game's own signs count)
    for (const q of Object.values(this.state.quests)) if (q) delete q.live;
    this.raw = null;
  }

  save() {
    return this.state;
  }

  quest(key) {
    if (!this.state.quests[key]) this.state.quests[key] = { stage: 0, sure: false, flags: {} };
    return this.state.quests[key];
  }

  completeStage(key) {
    const g = this.guides[key];
    if (g && Number.isFinite(g.complete)) return g.complete;
    const p = this.progress.quests[key];
    return p && Number.isFinite(p.complete) ? p.complete : COMPLETE;
  }

  /** Done by the quest's variable, or by the guide's done rule (a quest with two ways through,
   * each with its own variable: Shield of Arrav). */
  isDone(key) {
    const q = this.state.quests[key];
    if (!q) return false;
    if (q.stage >= this.completeStage(key)) return true;
    const g = this.guides[key];
    return !!(g && g.done && q.live && this.raw && this.check(key, g.done, { inv: {}, worn: {}, pos: null, npcs: new Set() }));
  }

  /** The first stage after "not started" (Romeo & Juliet counts in tens). */
  firstStage(key) {
    const p = this.progress.quests[key];
    let best = Infinity;
    for (const b of (p && p.journal) || []) if (b.lo > 0 && b.lo < best) best = b.lo;
    const g = this.guides[key];
    for (const s of (g && g.stages) || []) if (s.lo > 0 && s.lo < best) best = s.lo;
    return Number.isFinite(best) ? best : 1;
  }

  status(key) {
    const q = this.state.quests[key];
    if (!q) return 'unknown';
    if (this.isDone(key)) return 'done';
    return q.stage > 0 ? 'started' : q.listed ? 'not started' : 'unknown';
  }

  // ---------------------------------------------------------------- inputs

  /** Quest list colours: { key: 'red' | 'yellow' | 'green' }. Returns the keys that changed. */
  questList(colours) {
    const changed = [];
    for (const [key, colour] of Object.entries(colours)) {
      if (!this.progress.quests[key]) continue;
      const q = this.quest(key);
      const before = `${q.stage}|${q.sure}`;
      q.listed = true;
      const done = this.completeStage(key);
      // EASCape: the server's live value is the real stage; the list's colour mustn't move it
      // (Shield of Arrav's list goes by both gangs, the live value by the Black Arm Gang's only,
      // so they flipped back and forth and kept auto starting the guide)
      q.colour = colour;
      if (q.live) {
        if (this.settleLive(key)) changed.push(key);
        continue;
      }
      if (colour === 'red') {
        if (q.stage !== 0) q.flags = {};
        q.stage = 0;
        q.sure = true;
      } else if (colour === 'green') {
        q.stage = Math.max(q.stage, done);
        q.sure = true;
      } else if (colour === 'yellow') {
        if (q.stage <= 0 || q.stage >= done) {
          q.stage = this.firstStage(key);
          q.sure = false; // somewhere in the quest: the journal will tell
        }
      }
      if (`${q.stage}|${q.sure}` !== before) changed.push(key);
    }
    return changed;
  }

  /** The quest journal's text (all lines), and what you carry (id -> qty, optional).
   * Returns { quest, stage } or null. */
  journal(lines, inv) {
    const shown = ` ${norm([].concat(lines).join(' '))} `;
    if (shown.trim().length < 10) return null;
    let best = null;
    for (const [key, p] of Object.entries(this.progress.quests)) {
      // A guide can give its own journal stages (journals Lost City builds up piece by piece)
      const g0 = this.guides[key];
      const branches = g0 && g0.journal ? g0.journal : p.journal || [];
      for (const b of branches) {
        const texts = b.texts || [];
        if (!texts.length) continue;
        let hit = 0;
        let len = 0;
        for (const t of texts) {
          if (shown.includes(` ${t} `)) {
            hit++;
            len += t.length;
          }
        }
        if (!hit || len < 18) continue;
        // The branch that accounts for most of the text wins (earlier stages share their
        // opening paragraphs with later ones); ties go to the one with fewer texts missing.
        const score = len + hit / texts.length;
        if (!best || score > best.score) best = { key, b, score, len };
      }
    }
    if (!best || best.len < 0.4 * shown.trim().length) return null;
    this.flagsFrom(shown, []);
    const { key, b } = best;
    const q = this.quest(key);
    const g = this.guides[key];
    // EASCape: while the stage comes live, the journal only gives its flags (above)
    if (q.live) return { quest: key, stage: q.stage };
    let stage;
    if (g && g.journalCount) {
      const m = new RegExp(g.journalCount.re).exec(shown);
      if (m) stage = g.journalCount.a * Number(m[1]) + g.journalCount.b;
      // EASCape: our journal counts what you carry as well ("N more balls" = still to hand in
      // minus the balls you hold), so take those off to get what you've handed in
      const extra = m && g.journalCount.minusHave && g.items[g.journalCount.minusHave];
      if (extra && inv) for (const id of extra.ids) stage -= inv[id] || 0;
    }
    if (stage === undefined) {
      const lo = Math.max(b.lo, b.lo <= 0 && b.hi > 0 ? this.firstStage(key) : b.lo);
      const hi = Math.min(b.hi, COMPLETE);
      if (lo === hi) stage = lo;
      else if (q.stage >= lo && q.stage <= hi) stage = q.stage;
      else stage = lo;
      q.sure = lo === hi || hi >= this.completeStage(key);
    } else {
      q.sure = true;
    }
    if (b.lo === b.hi) q.sure = true;
    if (stage !== q.stage) q.flags = q.flags || {};
    q.stage = stage;
    q.listed = true;
    return { quest: key, stage };
  }

  /** Text shown in a conversation (all lines joined). Returns the quests whose stage moved. */
  dialogue(text) {
    const shown = ` ${norm(text)} `;
    if (shown.trim().length < 6) return [];
    const changed = [];
    for (const [key, p] of Object.entries(this.progress.quests)) {
      for (const [t, stage] of Object.entries(p.dialogue || {})) {
        if (!shown.includes(` ${t} `)) continue;
        const q = this.quest(key);
        if (q.live) continue; // EASCape: the server's value is the stage
        if (stage > q.stage || (!q.sure && stage === q.stage)) {
          q.stage = stage;
          q.sure = true;
          changed.push(key);
        }
      }
    }
    this.flagsFrom(shown, changed);
    return changed;
  }

  /** A game message in the chat box. */
  message(text) {
    const changed = [];
    this.flagsFrom(` ${norm(text)} `, changed);
    return changed;
  }

  /** EASCape: the varps the server sends live ({ id: value }, ::appquests). Each quest's own
   * variable is its real stage, so it wins over the quest list, journal and conversations; the
   * rest are for the guides' var: rules. Returns the quests whose stage moved. */
  live(raw) {
    this.raw = { ...(this.raw || {}), ...raw };
    const changed = [];
    for (const key of new Set([...Object.keys(this.progress.quests), ...Object.keys(this.guides)])) {
      const value = this.value(this.variable(key));
      if (!Number.isFinite(value)) continue;
      const q = this.quest(key);
      q.liveValue = value;
      q.live = true;
      if (this.settleLive(key)) changed.push(key);
    }
    return changed;
  }

  // EASCape: a quest's stage from its live value. A live 0 alongside a yellow or green quest list
  // entry means the server's value hasn't really come (the page reads the client's copy, still 0,
  // when the server is slow to answer or the app's request didn't reach it): then the list says
  // where the quest is, as it did before live values. Any other live value is the stage.
  settleLive(key) {
    const q = this.quest(key);
    let stage = q.liveValue;
    if (stage === 0 && q.colour === 'green') stage = this.completeStage(key);
    else if (stage === 0 && q.colour === 'yellow') stage = Math.max(q.stage, this.firstStage(key));
    const before = `${q.stage}|${q.sure}`;
    if (q.stage !== stage) {
      if (stage < q.stage || stage === 0) q.flags = {};
      q.stage = stage;
    }
    q.sure = q.liveValue !== 0 || q.colour !== 'yellow';
    q.listed = true;
    return `${q.stage}|${q.sure}` !== before;
  }

  flagsFrom(shown, changed) {
    for (const [key, g] of Object.entries(this.guides)) {
      for (const [name, f] of Object.entries(g.flags || {})) {
        const q = this.state.quests[key];
        if (!q) continue;
        q.flags = q.flags || {};
        if (f.on.some((t) => shown.includes(` ${t} `)) && !q.flags[name]) {
          q.flags[name] = true;
          changed.push(key);
        }
        if (f.off.some((t) => shown.includes(` ${t} `)) && q.flags[name]) {
          delete q.flags[name];
          changed.push(key);
        }
      }
    }
  }

  /** Bank contents (when the bank is open): [{id, quantity}]. */
  bank(items) {
    const m = {};
    for (const it of items || []) if (it && it.id >= 0) m[it.id] = (m[it.id] || 0) + (it.quantity || 1);
    this.state.bank = m;
  }

  /** Lets you correct the stage by hand from the sidebar. */
  setStage(key, stage) {
    const q = this.quest(key);
    q.stage = stage;
    q.sure = true;
    q.flags = {};
  }

  // ---------------------------------------------------------------- guide

  count(item, have) {
    let n = 0;
    for (const id of item.ids) n += have.inv[id] || 0;
    if (item.worn) for (const id of item.ids) if (have.worn[id]) n++;
    return n;
  }

  need(key, item) {
    const q = this.state.quests[key];
    if (item.qtyFromStage && q && q.stage > 0) return Math.max(1, item.qtyFromStage[0] * q.stage + item.qtyFromStage[1]);
    return item.qty || 1;
  }

  check(key, cond, have) {
    if (!cond) return true;
    const g = this.guides[key];
    const q = this.quest(key);
    if (cond.not) return !this.check(key, cond.not, have);
    if (cond.or) return cond.or.some((c) => this.check(key, c, have));
    if (cond.and) return cond.and.every((c) => this.check(key, c, have));
    if (cond.have) {
      const it = g.items[cond.have];
      return this.count(it, have) >= (cond.qty || 1);
    }
    if (cond.wear) return g.items[cond.wear].ids.some((id) => have.worn[id]);
    if (cond.in) {
      // (a 6th number: the zone takes in the levels from the 5th to it)
      const [x1, z1, x2, z2, level, top = level] = g.zones[cond.in];
      const p = have.pos;
      return !!p && p.level >= level && p.level <= top &&p.x >= Math.min(x1, x2) && p.x <= Math.max(x1, x2) && p.z >= Math.min(z1, z2) && p.z <= Math.max(z1, z2);
    }
    if (cond.seen) {
      // EASCape: a flag the game keeps in the quest's variables is read from them while they come
      // live from the server; the chat text only counts without them, or for the part no variable
      // holds (text: true). Text flags are saved per account, so they last over relogs.
      const f = g.flags && g.flags[cond.seen];
      if (f && f.var && q.live && this.raw) {
        if (this.check(key, f.var, have)) return true;
        if (!f.text) return false;
      }
      return !!(q.flags && q.flags[cond.seen]);
    }
    if (cond.var) {
      // one of the quest's other variables, live from the server (unknown without it: not met)
      const v = this.value(g.vars && g.vars[cond.var]);
      if (v === undefined) return false;
      if (cond.bit !== undefined) return ((v >>> cond.bit) & 1) === 1;
      let x = v;
      if (cond.count) {
        x = 0;
        for (let b = v >>> 0; b; b >>>= 1) x += b & 1;
      }
      return { '>=': x >= cond.n, '<=': x <= cond.n, '=': x === cond.n, '<': x < cond.n, '>': x > cond.n }[cond.op];
    }
    if (cond.same) {
      // EASCape: two of the quest's other variables hold the same value (Ghosts Ahoy: the toy
      // boat's flag dyed like the ghost ship's); unknown without them: not met
      const [a, b] = cond.same.map((k) => this.value(g.vars && g.vars[k]));
      return a !== undefined && b !== undefined && a === b;
    }
    if (cond.npc) return cond.npc.some((id) => have.npcs && have.npcs.has(id));
    if (cond.level !== undefined) return !!have.pos && have.pos.level === cond.level;
    if (cond.stage) {
      const s = q.stage;
      return { '>=': s >= cond.n, '<=': s <= cond.n, '=': s === cond.n, '<': s < cond.n, '>': s > cond.n }[cond.stage];
    }
    return false;
  }

  /**
   * The step to do now. have: { inv: {id: qty}, worn: {id: true}, pos: {x, z, level},
   * npcs: Set(npc ids in the scene) }. Returns { id, step, stage, sure } or a status.
   */
  current(key, have) {
    const g = this.guides[key];
    if (!g) return null;
    const q = this.quest(key);
    if (this.isDone(key)) return { done: true, stage: q.stage, sure: q.sure };
    // Nothing known yet (the quest list hasn't been read): don't guess "not started".
    if (!q.listed && !q.sure && q.stage === 0) return { waiting: true, stage: 0, sure: false };
    const auto = this.ruleStep(key, have);
    // EASCape: "I'm on this step" holds only while the guide itself would still show the step it
    // showed when you pinned: once the step it works out moves on (you picked up the item, went
    // over the wall) or the stage does, the guide follows the quest again. (A pin that stayed for
    // the whole stage kept the helper on a step you'd done; pins saved before this take the step
    // the guide works out now as theirs.)
    if (q.pinned) {
      if (q.pinnedFrom === undefined) q.pinnedFrom = auto.id || null;
      // and once anything the guide goes by changes (an item of the quest's gained or lost, a
      // zone entered or left, a flag): a pin behind the guide's own step (the touch paper again,
      // with the guide already on the errands) otherwise never let go
      const sig = this.pinSig(key, have);
      if (q.pinnedSig === undefined) q.pinnedSig = sig;
      if (g.steps[q.pinned] && q.pinnedStage === q.stage && (auto.id || null) === q.pinnedFrom && sig === q.pinnedSig) return { id: q.pinned, step: g.steps[q.pinned], stage: q.stage, sure: q.sure, pinned: true };
      this.pin(key, null);
      this.pinReleased = true;
    }
    return auto;
  }

  /** The step the guide's rules give for the stage and what you have (no pin). */
  ruleStep(key, have) {
    const g = this.guides[key];
    const q = this.quest(key);
    const table = g.stages.find((s) => q.stage >= s.lo && q.stage <= s.hi);
    if (!table) return { unknown: true, stage: q.stage, sure: q.sure };
    for (const r of table.rules) {
      if (this.check(key, r.if, have)) return { id: r.step, step: g.steps[r.step], stage: q.stage, sure: q.sure };
    }
    return { unknown: true, stage: q.stage, sure: q.sure };
  }

  /** "I'm on this step": keep showing it until the guide's own step or the stage moves on.
   * have: what you carry, wear and where you are now (as for current()). */
  pin(key, stepId, have) {
    const q = this.quest(key);
    if (!stepId) {
      delete q.pinned;
      delete q.pinnedStage;
      delete q.pinnedFrom;
      delete q.pinnedSig;
      return;
    }
    q.pinned = stepId;
    q.pinnedStage = q.stage;
    q.pinnedFrom = have && this.guides[key] ? this.ruleStep(key, have).id || null : undefined;
    q.pinnedSig = have && this.guides[key] ? this.pinSig(key, have) : undefined;
  }

  /** EASCape: what a guide goes by, as one string: its items' counts, the zones you're in, the
   * quest's flags. A pin lets go when it changes. */
  pinSig(key, have) {
    const g = this.guides[key];
    const q = this.quest(key);
    if (!g || !have) return '';
    const items = Object.keys(g.items || {}).map((k) => this.count(g.items[k], have)).join(',');
    const zones = Object.keys(g.zones || {}).filter((z) => { try { return this.check(key, { in: z }, have); } catch { return false; } }).join(',');
    const flags = Object.keys(q.flags || {}).filter((f) => q.flags[f]).sort().join(',');
    return `${items}|${zones}|${flags}`;
  }

  /** Item list for the sidebar: [{key, name, need, have, bank, tip}]. */
  itemList(key, keys, have) {
    const g = this.guides[key];
    const bank = this.state.bank;
    return keys.map((k) => {
      const it = g.items[k];
      const need = this.need(key, it);
      let inBank = null;
      if (bank) {
        inBank = 0;
        for (const id of it.ids) inBank += bank[id] || 0;
      }
      return { key: k, name: it.name, need, have: this.count(it, have), bank: inBank, tip: it.tip, ids: it.ids };
    });
  }
}

module.exports = { QuestEngine, norm, COMPLETE };
