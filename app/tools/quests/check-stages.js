#!/usr/bin/env node
'use strict';
// Checks every guide's stages against our quest scripts (content/scripts): each value the scripts
// give the quest's variable must have a stage table in the guide that always picks a step (a rule
// with no condition last), so the helper never says "no step for where you are"; and each stage
// table should be a value the scripts can set.
//
// The values are found where the scripts set the variable: %var = N / ^constant, %var =
// setbit_range_toint(%var, N, lo, hi) over the guide's bits, and calls of a proc that sets it
// from one of its parameters (~quest_stage(^constant)). A variable the scripts count up
// (%var = calc(%var + 1), or such a proc called with calc(...)) takes every value from 1 up.
// From 2007RS's check (app2/tools/quests/check-stages.js), with the setter procs added.
//
// Usage: node app/tools/quests/check-stages.js [<content>] [--verbose]    (exit 1 on a gap)
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const verbose = args.includes('--verbose');
const content = args.find((a) => !a.startsWith('--')) || path.join(__dirname, '..', '..', '..', 'content');
const guides = require('../../src/plugins/questhelper/guides.json');

const varpNames = new Map();
for (const l of fs.readFileSync(path.join(content, 'pack', 'varp.pack'), 'utf8').split('\n')) {
  const m = /^(\d+)=(\S+)/.exec(l.trim());
  if (m) varpNames.set(+m[1], m[2]);
}
const constants = new Map();
const varbits = new Map(); // name -> {basevar, startbit, endbit}
const sources = [];
(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== '_test') scan(p);
    } else if (p.endsWith('.constant')) {
      for (const raw of fs.readFileSync(p, 'utf8').split('\n')) {
        const m = /^\^(\w+)\s*=\s*(-?\d+)/.exec(raw.trim());
        if (m) constants.set(m[1], +m[2]);
      }
    } else if (p.endsWith('.varbit')) {
      let cur = null;
      for (const raw of fs.readFileSync(p, 'utf8').split('\n')) {
        const t = raw.trim();
        const m = /^\[(\w+)\]$/.exec(t);
        if (m) varbits.set((cur = m[1]), {});
        else if (cur && t.includes('=')) varbits.get(cur)[t.slice(0, t.indexOf('='))] = t.slice(t.indexOf('=') + 1);
      }
    } else if (p.endsWith('.rs2')) sources.push(fs.readFileSync(p, 'utf8').replace(/\/\/[^\n]*/g, ''));
  }
})(path.join(content, 'scripts'));

const val = (t) => (/^-?\d+$/.test(t) ? +t : constants.get(t.replace(/^\^/, '')));

// every script block: [trigger,name](params) ... up to the next block
const blocks = [];
for (const src of sources) {
  const re = /^\[(\w+),(\w+)\]\s*(\(([^)]*)\))?/gm;
  const heads = [...src.matchAll(re)];
  heads.forEach((m, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].index : src.length;
    const params = (m[4] || '').split(',').map((s) => s.trim().split(/\s+/).pop()).filter(Boolean);
    blocks.push({ trigger: m[1], name: m[2], params, body: src.slice(m.index, end) });
  });
}
// (cheats, ::debugprocs, don't count: they set any stage)
const all = blocks.filter((b) => b.trigger !== 'debugproc').map((b) => b.body).join('\n');

/** The script names that hold a guide's quest variable, with how the bits are written there:
 * [{ name, lo, hi }] (lo/hi: the bits within that name a setbit_range_toint must write). */
function names(live) {
  const out = [];
  const vp = varpNames.get(live.id);
  if (vp) out.push({ name: vp, lo: live.lo, hi: live.hi, whole: live.lo === 0 && live.hi === 31 });
  for (const [n, b] of varbits) if (b.basevar === vp && +b.startbit === live.lo && +b.endbit === live.hi) out.push({ name: n, lo: 0, hi: 31, whole: true });
  return out;
}

/** A setbit_range_toint over bits lo-hi writes the guide's variable: its very bits, or the low
 * bits of a whole varp the guide reads whole (the rest unused). */
const fits = (n, lo, hi) => (lo === n.lo && hi === n.hi) || (n.whole && lo === 0);

/** The values the scripts give one of those names: { values: Set, counted: bool }. */
function valuesOf(ns) {
  const values = new Set([0]);
  const steps = new Set(); // %var = calc(%var + N): counted up by N
  let counted = false;
  let bitwise = false;
  // a value written as an expression: a constant, a number, or calc(...) (counted up)
  const add = (expr) => {
    expr = expr.trim();
    const v = val(expr);
    if (v !== undefined) values.add(v);
    else if (/^calc\(/.test(expr) || /^add\(/.test(expr)) counted = true;
  };
  const setters = []; // { proc, arg }
  for (const n of ns) {
    const N = n.name;
    if (n.whole) {
      for (const m of all.matchAll(new RegExp(`%${N}\\s*=\\s*([\\^\\w]+)\\s*;`, 'g'))) add(m[1]);
      for (const m of all.matchAll(new RegExp(`%${N}\\s*=\\s*(?:calc\\(\\s*%${N}\\s*\\+\\s*|add\\(\\s*%${N}\\s*,\\s*)(\\^?\\w+)\\s*\\)`, 'g'))) {
        const k = val(m[1]);
        if (k !== undefined) steps.add(k);
        else counted = true;
      }
      if (new RegExp(`%${N}\\s*=\\s*(setbit|clearbit)\\(`).test(all)) bitwise = true;
    }
    for (const m of all.matchAll(new RegExp(`%${N}\\s*=\\s*setbit_range_toint\\(\\s*%${N}\\s*,\\s*([^,]+),\\s*(\\^?\\w+)\\s*,\\s*(\\^?\\w+)\\s*\\)`, 'g'))) {
      if (fits(n, val(m[2]), val(m[3]))) add(m[1]);
    }
    // procs that set it from a parameter
    for (const b of blocks) {
      if (b.trigger !== 'proc') continue;
      b.params.forEach((p, i) => {
        const P = p.replace('$', '\\$');
        const direct = new RegExp(`%${N}\\s*=\\s*${P}\\s*;`).test(b.body) && n.whole;
        const ranged = [...b.body.matchAll(new RegExp(`%${N}\\s*=\\s*setbit_range_toint\\(\\s*%${N}\\s*,\\s*${P}\\s*,\\s*(\\^?\\w+)\\s*,\\s*(\\^?\\w+)\\s*\\)`, 'g'))].some((m) => fits(n, val(m[1]), val(m[2])));
        if (direct || ranged) setters.push({ proc: b.name, arg: i });
      });
    }
  }
  for (const s of setters) {
    for (const m of all.matchAll(new RegExp(`~${s.proc}\\(`, 'g'))) {
      // the call's arguments, up to its closing bracket
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < all.length && depth) {
        if (all[i] === '(') depth++;
        else if (all[i] === ')') depth--;
        i++;
      }
      const argsText = all.slice(start, i - 1);
      const parts = [];
      let d = 0;
      let cur = '';
      for (const ch of argsText) {
        if (ch === ',' && d === 0) {
          parts.push(cur);
          cur = '';
          continue;
        }
        if (ch === '(') d++;
        if (ch === ')') d--;
        cur += ch;
      }
      parts.push(cur);
      if (parts[s.arg] !== undefined) add(parts[s.arg]);
    }
  }
  return { values, counted, bitwise, setters, steps };
}

let gaps = 0;
const report = [];
for (const [key, g] of Object.entries(guides)) {
  if (g.notInGame || !g.live) continue;
  const ns = names(g.live);
  if (!ns.length) {
    report.push(`${key}: its variable (varp ${g.live.id} bits ${g.live.lo}-${g.live.hi}) has no name in the scripts: not checked`);
    continue;
  }
  const { values, counted, bitwise, setters, steps } = valuesOf(ns);
  if (bitwise) {
    report.push(`${key}: kept in bits (its rules go by bits): not checked`);
    continue;
  }
  const set = new Set(values);
  // counted up by N from any value it can have
  for (let grew = true; grew;) {
    grew = false;
    for (const v of [...set]) for (const k of steps) if (v + k <= g.complete && !set.has(v + k)) {
      set.add(v + k);
      grew = true;
    }
  }
  if (counted) {
    const lo = Math.min(...g.stages.map((s) => s.lo).filter((x) => x > 0), 1);
    for (let v = lo; v < g.complete; v++) set.add(v);
  }
  // (the values the scripts set straight out must have a step; the ones only reached by counting
  // up from another value may not happen at all: a note)
  const missing = [];
  const maybe = [];
  for (const v of [...set].sort((a, b) => a - b)) {
    if (v >= g.complete) continue;
    const t = g.stages.find((s) => v >= s.lo && v <= s.hi);
    const why = !t ? 'no stage table' : !t.rules.some((r) => r.if === null) ? 'no fallback step' : null;
    if (!why) continue;
    if (values.has(v)) missing.push(`${v} (${why})`);
    else maybe.push(v);
  }
  const unused = g.stages.filter((s) => s.lo < g.complete && ![...set].some((v) => v >= s.lo && v <= s.hi)).map((s) => (s.lo === s.hi ? s.lo : `${s.lo}-${s.hi}`));
  if (missing.length) {
    gaps++;
    report.push(`${key}: the scripts set ${ns.map((n) => n.name).join('/')} to ${missing.join(', ')}`);
  }
  if (maybe.length) report.push(`${key}: counting up could reach ${maybe.join(', ')}, which have no step (note only)`);
  if (unused.length) report.push(`${key}: stage tables the scripts never reach: ${unused.join(', ')} (note only)`);
  if (verbose) report.push(`  ${key}: ${ns.map((n) => n.name).join('/')} = ${[...set].sort((a, b) => a - b).join(', ')}${counted ? ' (counted up)' : ''}; done ${g.complete}${setters.length ? `; via ${setters.map((s) => `~${s.proc}`).join(', ')}` : ''}`);
}
console.log(report.join('\n') || 'every stage the scripts set has a step');
process.exit(gaps ? 1 : 0);
