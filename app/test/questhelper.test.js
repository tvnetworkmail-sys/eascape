'use strict';
// EASCape: copied from LostLite; ladders are named per area here (qip_cook_ladder), so any ladder counts
// Quest Helper: the progress data and guides built from Lost City's content, the engine
// (stages from the quest list, the journal and conversations; picking the step), the route
// finder over the world's collision map, and the page side against a fake client.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'src', 'plugins', 'questhelper');
const progress = require(path.join(dir, 'progress.json'));
const guides = require(path.join(dir, 'guides.json'));
const { QuestEngine } = require(path.join(dir, 'engine.js'));
const { load, corners, smooth } = require(path.join(dir, 'route.js'));

// ---- data
assert.ok(Object.keys(progress.quests).length >= 40, 'quest list read');
for (const k of ['cook', 'sheep', 'runemysteries', 'romeojuliet', 'priest', 'imp', 'doric', 'hetty']) {
  assert.ok(guides[k], `${k} guide`);
  assert.ok(progress.quests[k].com > 0, `${k} quest list entry`);
  for (const st of guides[k].stages) for (const r of st.rules) assert.ok(guides[k].steps[r.step], `${k} rule step`);
  for (const [id, s] of Object.entries(guides[k].steps)) assert.ok(s.text && (s.at || s.npc), `${k}.${id} has text and a place`);
}
assert.ok(progress.journal.root > 0 && progress.journal.lines.length >= 20, 'journal interface');
// EASCape: options from @multiN menus too (the scripts' other way of offering choices)
assert.ok(guides.runemysteries.steps.aubury.options.includes('I have been sent here with a package for you.'), 'Aubury: the package option');
assert.ok(guides.dragon.steps.ned.options.includes('So are you going to take me to Crandor Island now then?'), 'Ned hired before the ship was fixed');
assert.ok(guides.dragon.steps.klarense.options.includes("I don't suppose I could buy it?"), 'Klarense: buying the ship');
assert.ok(guides.imp.steps.start.options[0] === 'Give me a quest!', 'Mizgog: the first menu');
assert.ok(guides.itwatchtower.steps.start.options.includes('Can I be of help?'));
{
  const m = new QuestEngine({ progress, guides });
  m.live({ [guides.mortton.live.id]: 60 });
  const at = { x: 3496, z: 3289, level: 0 };
  assert.strictEqual(m.current('mortton', { inv: {}, worn: {}, pos: at, npcs: new Set() }).id, 'getOil', "Mort'ton: no olive oil, ask Ulsquire");
  const oil = guides.mortton.items.oil.ids[1];
  assert.strictEqual(m.current('mortton', { inv: { [oil]: 1 }, worn: {}, pos: at, npcs: new Set() }).id, 'oil');
}
console.log(`quest data: ok (${Object.keys(guides).length} guides)`);

// ---- engine
const e = new QuestEngine({ progress, guides });
const have = (inv = {}, pos = { x: 3222, z: 3218, level: 0 }, worn = {}) => ({ inv, worn, pos, npcs: new Set() });
// nothing read yet: no guessing
assert.ok(e.current('imp', have()).waiting, 'waits for the quest list');
// quest list: red = not started
e.questList({ cook: 'red', sheep: 'red', romeojuliet: 'yellow', doric: 'green' });
assert.strictEqual(e.status('cook'), 'not started');
assert.strictEqual(e.current('cook', have()).id, 'start');
assert.strictEqual(e.status('doric'), 'done');
assert.ok(e.current('doric', have()).done);
// yellow without knowing more: the first stage, not sure
assert.strictEqual(e.quest('romeojuliet').stage, 10);
assert.strictEqual(e.quest('romeojuliet').sure, false);
// conversation: starting the Cook's quest
assert.deepStrictEqual(e.dialogue("Cook Oh thank you, thank you. I need milk, an egg and flour. I'd be very grateful if you can get them to me."), ['cook']);
assert.strictEqual(e.quest('cook').stage, 1);
assert.strictEqual(e.current('cook', have()).id, 'getBucket');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1931: 1 })).id, 'getEgg', 'bucket and pot: egg next');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1931: 1, 1944: 1 })).id, 'getWheat');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1931: 1, 1944: 1, 1947: 1 })).id, 'climbUp');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1931: 1, 1944: 1, 1947: 1 }, { x: 3165, z: 3306, level: 2 })).id, 'fillHopper');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1931: 1, 1944: 1 }, { x: 3165, z: 3306, level: 2 })).id, 'getWheat', 'no grain in the hopper: wheat first');
e.message('You put the grain in the hopper.');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1931: 1, 1944: 1 }, { x: 3165, z: 3306, level: 2 })).id, 'operate');
e.message('You operate the hopper. The grain slides down the chute.');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1931: 1, 1944: 1 }, { x: 3165, z: 3306, level: 2 })).id, 'climbDown', 'flag from a game message');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1931: 1, 1944: 1 }, { x: 3165, z: 3306, level: 0 })).id, 'collectFlour');
assert.strictEqual(e.current('cook', have({ 1925: 1, 1933: 1, 1944: 1 })).id, 'milkCow');
assert.strictEqual(e.current('cook', have({ 1927: 1, 1933: 1, 1944: 1 })).id, 'finish');
// journal: Romeo & Juliet, waiting on the cadava berries
const RJ = ["@str@I have agreed to find Juliet for Romeo and tell her how he", "@str@feels. For some reason he can't just do this himself.", '@str@I found Juliet on the Western edge of Varrock, and told', '@str@her about Romeo. She gave me a message to take back.',
  '@str@I delivered the message to Romeo, and he was sad to hear', "@str@that Juliet's father opposed their marriage. However, he", '@str@said that Father Lawrence might be able to overcome this.',
  '@str@I found Father Lawrence and he suggested the use of a', "@str@potion to fool Juliet's father that she is dead so that", '@str@Romeo and Juliet can be together in peace.',
  '@str@I went to the Apothecary regarding making this cadava', '@str@potion, and he told me to bring him some cadava berries.', '@dbl@I will have to find some @dre@cadava berries@dbl@.'];
const rj = e.journal(RJ);
assert.ok(rj && rj.quest === 'romeojuliet', JSON.stringify(rj));
assert.strictEqual(e.quest('romeojuliet').stage, 50);
assert.ok(e.quest('romeojuliet').sure);
assert.strictEqual(e.current('romeojuliet', have()).id, 'berries');
// Sheep Shearer: the journal says how many balls are left
e.journal(['@str@I asked Farmer Fred, near Lumbridge, for a quest. Fred', "@str@said he'd pay me for shearing his sheep for him!", '', '@dbl@I need to collect 15 more @dre@balls of wool.']);
assert.strictEqual(e.quest('sheep').stage, 6);
assert.strictEqual(e.itemList('sheep', ['balls'], have())[0].need, 15);
assert.strictEqual(e.current('sheep', have({ 1735: 1 })).id, 'shear');
assert.strictEqual(e.current('sheep', have({ 1759: 15 })).id, 'handIn');
// quest list turning green finishes it
e.questList({ cook: 'green' });
assert.ok(e.current('cook', have()).done);
// red again (a reset on the server): back to the start
e.questList({ cook: 'red' });
assert.strictEqual(e.current('cook', have()).id, 'start');
// pinning a step
e.pin('cook', 'milkCow');
assert.strictEqual(e.current('cook', have()).id, 'milkCow');
e.dialogue('Oh thank you, thank you. I need milk, an egg and flour. I\'d be very grateful if you can get them to me.');
assert.notStrictEqual(e.current('cook', have()).pinned, true, 'a pin lasts until the stage moves');
// EASCape: a pin lets go as soon as the step the guide works out itself moves on, within the stage
// too (Biohazard 6: pinned on the cupboard, the gown in your pack: the next step, not the cupboard)
{
  const bio = new QuestEngine({ progress, guides });
  bio.live({ [guides.biohazard.live.id]: 6 });
  const west = { x: 2530, z: 3290, level: 0 };
  assert.strictEqual(bio.current('biohazard', have({}, west)).id, 'gown');
  bio.pin('biohazard', 'gown', have({}, west));
  assert.strictEqual(bio.current('biohazard', have({}, west)).pinned, true, 'pinned while nothing changed');
  assert.strictEqual(bio.current('biohazard', have({}, { x: 2531, z: 3290, level: 0 })).pinned, true, 'a step or two away: still pinned');
  const r = bio.current('biohazard', have({ 430: 1 }, west));
  assert.strictEqual(r.id, 'enter', 'the gown in your pack: the pin lets go');
  assert.ok(!r.pinned && !bio.quest('biohazard').pinned && bio.pinReleased, 'the pin is gone (and saved)');
  assert.strictEqual(bio.current('biohazard', have({}, west)).id, 'gown', 'and stays gone');
  // a step pinned ahead of the guide: kept until the guide moves on by itself
  bio.pin('biohazard', 'mourner', have({ 430: 1 }, west));
  assert.strictEqual(bio.current('biohazard', have({ 430: 1 }, west)).id, 'mourner');
  assert.strictEqual(bio.current('biohazard', have({ 430: 1 }, { x: 2551, z: 3324, level: 1 })).id, 'mourner', 'upstairs: the guide gives the same step, no longer a pin');
  assert.ok(!bio.quest('biohazard').pinned);
  // stage 7: back over the wall, the step moves on even when pinned on Kilron
  bio.live({ [guides.biohazard.live.id]: 7 });
  bio.pin('biohazard', 'kilron', have({}, { x: 2554, z: 3267, level: 0 }));
  assert.strictEqual(bio.current('biohazard', have({}, { x: 2554, z: 3267, level: 0 })).id, 'kilron');
  assert.strictEqual(bio.current('biohazard', have({}, { x: 2559, z: 3267, level: 0 })).id, 'elena', 'over the wall: Elena next');
  // a pin saved before this (no pinnedFrom) holds until the guide's own step changes
  bio.live({ [guides.biohazard.live.id]: 6 });
  Object.assign(bio.quest('biohazard'), { pinned: 'gown', pinnedStage: 6 });
  assert.strictEqual(bio.current('biohazard', have({}, west)).pinned, true);
  assert.strictEqual(bio.current('biohazard', have({ 430: 1 }, west)).id, 'enter', 'an old pin lets go too');
}
// worn items count: the ghostspeak amulet
e.dialogue('Father Urhney hands you an amulet.');
assert.strictEqual(e.quest('priest').stage, 2);
assert.strictEqual(e.itemList('priest', ['amulet'], have({}, undefined, { 552: true }))[0].have, 1);
// Horror from the Deep: part-steps from game messages, the lighthouse copy, the wall
e.questList({ horror: 'red' });
assert.strictEqual(e.current('horror', have({}, { x: 2540, z: 3570, level: 0 })).id, 'start');
e.dialogue("Oh thank you so much! I know my darling would never have left with the lighthouse lights off and without even telling me where he's gone!");
assert.strictEqual(e.quest('horror').stage, 1);
assert.strictEqual(e.current('horror', have()).id, 'plank1');
e.dialogue('You create half a makeshift walkway out of the plank.');
assert.strictEqual(e.current('horror', have()).id, 'plank2');
e.dialogue('You have now made a makeshift walkway over the bridge.');
assert.strictEqual(e.current('horror', have()).id, 'gunnjorn');
assert.strictEqual(e.current('horror', have({ 3848: 1 })).id === 'unlock' || e.current('horror', have({ [guides.horror.items.key.ids[0]]: 1 })).id === 'unlock', true);
e.message('You unlock the Lighthouse front door.');
assert.strictEqual(e.current('horror', have()).id, 'enter');
e.journal(['@str@I repaired the bridge leading to Rellekka and got a key @str@from Gunnjorn so I could enter the lighthouse.', '@dbl@Now I need to find some way of @dre@fixing@dbl@ the @dre@lighthouse @dre@lamp@dbl@.']);
assert.strictEqual(e.quest('horror').stage, 2, 'own journal stages');
assert.strictEqual(e.current('horror', have({}, { x: 2445, z: 4598, level: 0 })).id, 'up1');
assert.strictEqual(e.current('horror', have({}, { x: 2443, z: 4600, level: 2 })).id, 'useTar');
e.message('You use the swamp tar to make the torch flammable again.');
e.message('You light the torch with your tinderbox.');
assert.strictEqual(e.current('horror', have({}, { x: 2443, z: 4600, level: 2 })).id, 'useGlass');
e.journal(['@str@I repaired the bridge leading to Rellekka and got a key @str@from Gunnjorn so I could enter the lighthouse.', '@str@I managed to repair the lighthouse light with some molten @str@glass, some swamp tar and a tinderbox.', "@dbl@I must @dre@search this place@dbl@ and find out what has happened to @dbl@Larrissa's boyfriend @dre@Jossik@dbl@!"]);
assert.strictEqual(e.quest('horror').stage, 4);
assert.strictEqual(e.current('horror', have({}, { x: 2507, z: 3639, level: 2 })).id, 'downTop');
assert.strictEqual(e.current('horror', have({}, { x: 2518, z: 4618, level: 1 })).id, 'wallFire');
for (const m of ['You place a fire rune into the slot in the wall.', 'You place a water rune into the slot in the wall.', 'You place an earth rune into the slot in the wall.', 'You place an air rune into the slot in the wall.', 'You place a sword into the slot in the wall.']) e.message(m);
assert.strictEqual(e.current('horror', have({}, { x: 2518, z: 4618, level: 1 })).id, 'wallArrow');
e.message('You place an arrow into the slot in the wall.');
e.message('You hear the sound of something moving within the wall.');
assert.strictEqual(e.current('horror', have({}, { x: 2518, z: 4618, level: 1 })).id, 'throughWall');
assert.strictEqual(e.current('horror', have({}, { x: 2518, z: 4633, level: 0 })).id, 'jossik');
e.dialogue("Okay, now that the creature's dead we can get you out of here.");
assert.strictEqual(e.current('horror', have({}, { x: 2518, z: 4633, level: 0 })).id, 'mother');

// saving and loading
const saved = JSON.parse(JSON.stringify(e.save()));
const e2 = new QuestEngine({ progress, guides });
e2.load(saved);
assert.strictEqual(e2.quest('sheep').stage, 6);
console.log('quest engine: ok');

// ---- EASCape: live quest variables (::appquests). The server's values are played through the
// engine as the quest scripts set them (content/scripts), and the step must follow them: on as
// soon as a step is done, never back.
const content = path.join(__dirname, '..', '..', 'content', 'scripts');
/** A quest's constants (^name = N) from its .constant files. */
function constantsOf(...files) {
  const out = {};
  for (const f of files) {
    for (const l of fs.readFileSync(path.join(content, f), 'utf8').split('\n')) {
      const m = /^\^(\w+)\s*=\s*(-?\d+)/.exec(l.trim());
      if (m) out[m[1]] = +m[2];
    }
  }
  return out;
}
/** Live varps as the server holds them: set a variable's bits ({ id, lo, hi }) to a value. */
class Varps {
  constructor() {
    this.v = {};
  }
  set(v, value) {
    assert.ok(Number.isInteger(value), `a value for varp ${v.id}`);
    const bits = v.hi - v.lo + 1;
    const mask = bits >= 32 ? -1 : ((1 << bits) - 1) << v.lo;
    this.v[v.id] = ((this.v[v.id] | 0) & ~mask) | ((value << v.lo) & mask);
    return this;
  }
  setbit(v, bit) {
    this.v[v.id] = (this.v[v.id] | 0) | (1 << (v.lo + bit));
    return this;
  }
  raw() {
    return { ...this.v };
  }
}
const ids = (key, item) => guides[key].items[item].ids;
const inv = (...pairs) => {
  const o = {};
  for (const [id, n] of pairs) o[id] = (o[id] || 0) + (n || 1);
  return o;
};

{
  // Clock Tower: %cogquest bits 0-3 count the cogs placed, in any order (quest_cog.rs2); which
  // cogs are placed is %cog_bits; bit 4 of %cogquest is the rats' poisoned food.
  const C = constantsOf('quests/quest_cog/configs/quest_cog.constant', 'general/configs/quest.constant');
  const g = guides.cog;
  assert.deepStrictEqual(g.live, { id: 10, lo: 0, hi: 3 }, 'Clock Tower follows bits 0-3 of %cogquest');
  assert.strictEqual(g.complete, C.quest_cog_complete);
  const lv = new QuestEngine({ progress, guides });
  const vp = new Varps();
  const cogs = g.vars.cogs;
  const main = g.vars.main;
  const black = ids('cog', 'black')[0];
  const blue = ids('cog', 'blue')[0];
  const red = ids('cog', 'red')[0];
  const white = ids('cog', 'white')[0];
  const poison = ids('cog', 'poison')[0];
  const seen = [];
  const step = (inventory) => {
    const c = lv.current('cog', have(inventory || {}));
    seen.push(c.done ? 'done' : c.id);
    return c.done ? 'done' : c.id;
  };
  const live = () => lv.live(vp.raw());
  vp.set(g.live, 0).set(cogs, 0); // (the server sends every variable asked for, 0s too)
  live();
  assert.strictEqual(step(), 'start', 'not started');
  // Brother Kojo: ~cog_update_main_quest_step(^quest_cog_tasked_with_placing_cogs)
  vp.set(g.live, C.quest_cog_tasked_with_placing_cogs);
  assert.deepStrictEqual(live(), ['cog'], 'the live value moves the quest');
  assert.strictEqual(lv.status('cog'), 'started');
  assert.strictEqual(step(), 'getBlack');
  // the bucket of water on the black cog: %cog_bits bit ^quest_cog_cooled; then picked up
  vp.setbit(cogs, C.quest_cog_cooled);
  live();
  assert.strictEqual(step(), 'getBlack', 'cooled, not picked up yet');
  assert.strictEqual(step(inv([black])), 'placeBlack');
  // the black cog on its spindle: its bit, the count +1, the cog taken (quest_cog_spindles.rs2)
  vp.setbit(cogs, C.quest_cog_black).set(g.live, 2);
  live();
  assert.strictEqual(step(), 'getBlue', 'placed: on to the next cog, not back to the black one');
  // the red cog first (any order)
  assert.strictEqual(step(inv([red])), 'placeRed');
  vp.setbit(cogs, C.quest_cog_red).set(g.live, 3);
  live();
  assert.strictEqual(step(), 'getBlue');
  assert.strictEqual(step(inv([black], [red])), 'getBlue', 'a spare cog of one already placed is not asked for again');
  vp.setbit(cogs, C.quest_cog_blue).set(g.live, 4);
  live();
  assert.strictEqual(step(), 'getPoison');
  assert.strictEqual(step(inv([poison])), 'trough');
  // the poison in the trough: bit ^quest_cog_rat_door_bit of %cogquest, the poison taken; the
  // stage (bits 0-3) stays 4
  vp.setbit(main, C.quest_cog_rat_door_bit);
  assert.deepStrictEqual(live(), [], 'the rat door bit is not a stage');
  assert.strictEqual(lv.quest('cog').stage, 4);
  assert.strictEqual(step(), 'getWhite', 'poisoned: the white cog, not more poison');
  assert.strictEqual(step(inv([white])), 'placeWhite');
  vp.setbit(cogs, C.quest_cog_white).set(g.live, C.quest_cog_no_remaining_cogs);
  live();
  assert.strictEqual(step(), 'finish');
  // the quest list or the journal can't move a live stage
  lv.questList({ cog: 'yellow' });
  lv.journal(['I spoke to Brother Kojo at the Clock Tower South of', 'Argougne and agreed to help him repair the clock.', 'To repair the clock I need to find the four coloured cogs', 'and place them on the four correctly coloured spindles.']);
  assert.strictEqual(lv.quest('cog').stage, C.quest_cog_no_remaining_cogs, 'journal and list leave the live stage alone');
  vp.set(g.live, C.quest_cog_complete);
  live();
  assert.strictEqual(step(), 'done');
  assert.strictEqual(lv.status('cog'), 'done');
  // the steps only ever moved on through the guide (the cogs in the order played)
  assert.deepStrictEqual(seen.filter((s, i) => s !== seen[i - 1]), ['start', 'getBlack', 'placeBlack', 'getBlue', 'placeRed', 'getBlue', 'getPoison', 'trough', 'getWhite', 'placeWhite', 'finish', 'done']);
  // without the server (an older one), the journal's lines still tell which cogs are placed
  const old = new QuestEngine({ progress, guides });
  old.questList({ cog: 'yellow' });
  old.journal(['I spoke to Brother Kojo at the Clock Tower South of', 'Argougne and agreed to help him repair the clock.', 'To repair the clock I need to find the four coloured cogs', 'and place them on the four correctly coloured spindles.',
    "I haven't placed the Blue Cog on its spindle yet", 'I have successfully placed the Black Cog on its spindle', "I haven't placed the White Cog on its spindle yet", "I haven't placed the Red Cog on its spindle yet"]);
  assert.strictEqual(old.current('cog', have()).id, 'getBlue', 'journal flags without the server');
}

{
  // Goblin Diplomacy: 5 (the brown armour given) has its step until the quest completes
  const C = constantsOf('quests/quest_gobdip/configs/quest_gobdip.constant');
  const lv = new QuestEngine({ progress, guides });
  const vp = new Varps();
  for (const [stage, want] of [[C.gobdip_not_started, 'start'], [C.gobdip_gave_blue, null], [C.gobdip_gave_brown, null]]) {
    vp.set(guides.gobdip.live, stage);
    lv.live(vp.raw());
    const c = lv.current('gobdip', have());
    assert.ok(c.id, `gobdip ${stage}: a step (${JSON.stringify(c)})`);
    if (want) assert.strictEqual(c.id, want);
  }
}

{
  // Shield of Arrav: two ways through; the guide follows %phoenixgang, and a finished Black Arm
  // Gang (%blackarmgang) counts as done too
  const C = constantsOf('quests/quest_blackarmgang/configs/quest_blackarmgang.constant', 'general/configs/quest.constant');
  const g = guides.blackarmgang;
  const lv = new QuestEngine({ progress, guides });
  const vp = new Varps();
  vp.set(g.live, 0).set(g.vars.blackarm, C.blackarmgang_started);
  lv.live(vp.raw());
  assert.strictEqual(lv.current('blackarmgang', have()).id, 'katrine', 'the Black Arm Gang way');
  vp.set(g.vars.blackarm, C.blackarmgang_complete);
  lv.live(vp.raw());
  assert.ok(lv.current('blackarmgang', have()).done, 'done by the Black Arm Gang');
  assert.strictEqual(lv.status('blackarmgang'), 'done');
}

{
  // Dwarf Cannon: each railing mended is a bit of %mcannonmulti (railings.rs2: bits 5-10); the
  // next one is asked for, never one already mended
  const g = guides.mcannon;
  const C = constantsOf('quests/quest_mcannon/configs/quest_mcannon.constant');
  const lv = new QuestEngine({ progress, guides });
  const vp = new Varps().set(g.live, C.mcannon_tasked_with_fixing_railings);
  const order = [];
  for (let bit = 5; bit <= 10; bit++) {
    lv.live(vp.raw());
    order.push(lv.current('mcannon', have(inv([ids('mcannon', 'railing')[0], 6], [ids('mcannon', 'hammer')[0]]))).id);
    vp.setbit(g.vars.multi, bit);
  }
  assert.deepStrictEqual(order, ['r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
}

{
  // Cook's Assistant: the flour in the bin is %flour, live; the hopper's message only counts
  // without the server
  const g = guides.cook;
  const lv = new QuestEngine({ progress, guides });
  const vp = new Varps().set(g.live, 1);
  lv.live(vp.raw());
  const top = { x: 3165, z: 3306, level: 2 };
  const carry = inv([1925], [1931], [1944]);
  assert.strictEqual(lv.current('cook', have(carry, top)).id, 'getWheat', 'nothing in the hopper (%hopper_full 0): wheat');
  // the grain in the hopper (%hopper_full, windmills.rs2): pull the controls, wherever you are
  vp.set(g.vars.hopper, 1);
  lv.live(vp.raw());
  assert.strictEqual(lv.current('cook', have(carry, top)).id, 'operate');
  assert.strictEqual(lv.current('cook', have(carry)).id, 'climbUp', 'gone downstairs with the grain in the hopper: back up, not more wheat');
  lv.message('You operate the hopper. The grain slides down the chute.');
  assert.strictEqual(lv.current('cook', have(carry, top)).id, 'operate', 'the server says the bin is still empty');
  vp.set(g.vars.hopper, 0);
  vp.set(g.vars.flour, 1);
  lv.live(vp.raw());
  assert.strictEqual(lv.current('cook', have(carry, top)).id, 'climbDown', 'flour in the bin: on');
}

{
  // Every guide: each stage table always picks a step (no "no step for where you are"), and
  // nothing but the server moves a live stage: not the quest list, the journal or conversations.
  for (const [key, g] of Object.entries(guides)) {
    assert.ok(g.live && Number.isInteger(g.live.id), `${key}: has a live quest variable`);
    assert.ok(Number.isFinite(g.complete), `${key}: has a "complete" value`);
    for (const t of g.stages) {
      if (t.lo >= g.complete) continue;
      assert.ok(t.rules.some((r) => r.if === null), `${key} ${t.lo}-${t.hi}: a last rule with no condition`);
      const lv = new QuestEngine({ progress, guides });
      lv.live(new Varps().set(g.live, t.lo).raw());
      const c = lv.current(key, have());
      assert.ok(c.id || c.done, `${key} at ${t.lo}: a step (${JSON.stringify(c)})`);
      const p = progress.quests[key];
      // (a live 0 is the one value the list may stand in for: tested below)
      if (t.lo !== 0) {
        lv.questList({ [key]: 'red' });
        lv.questList({ [key]: 'yellow' });
        lv.questList({ [key]: 'green' });
      }
      for (const b of (g.journal || (p && p.journal) || []).slice(0, 6)) lv.journal(b.texts);
      for (const t2 of Object.keys((p && p.dialogue) || {}).slice(0, 20)) lv.dialogue(t2);
      assert.strictEqual(lv.quest(key).stage, t.lo, `${key} at ${t.lo}: only the server moves a live stage`);
    }
  }
}

{
  // A live 0 with the quest list yellow or green: the server's value hasn't really come (the page
  // read the client's copy before the answer), so the list says where the quest is; red keeps 0.
  // Plague City started, dwellberries carried: the owner's report (28 Nov 2026).
  const lv = new QuestEngine({ progress, guides });
  lv.live(new Varps().set(guides.elena.live, 0).raw());
  lv.questList({ elena: 'yellow' });
  assert.strictEqual(lv.status('elena'), 'started', 'a live 0 and a yellow entry: started');
  assert.strictEqual(lv.current('elena', have(inv([ids('elena', 'dwellberries')[0]]))).id, 'alrena');
  lv.live(new Varps().set(guides.elena.live, 0).raw());
  assert.strictEqual(lv.status('elena'), 'started', 'the same 0 again leaves it');
  lv.live(new Varps().set(guides.elena.live, 2).raw());
  assert.strictEqual(lv.current('elena', have()).id, 'edmond', 'the real value takes over');
  const red = new QuestEngine({ progress, guides });
  red.live(new Varps().set(guides.elena.live, 0).raw());
  red.questList({ elena: 'red' });
  assert.strictEqual(red.status('elena'), 'not started');
  const green = new QuestEngine({ progress, guides });
  green.live(new Varps().set(guides.elena.live, 0).raw());
  green.questList({ elena: 'green' });
  assert.strictEqual(green.status('elena'), 'done');
}

{
  // A live value going down (the quest reset on the server) is followed too: the server is right
  const lv = new QuestEngine({ progress, guides });
  const vp = new Varps().set(guides.cook.live, 1);
  lv.live(vp.raw());
  vp.set(guides.cook.live, 0);
  assert.deepStrictEqual(lv.live(vp.raw()), ['cook']);
  assert.strictEqual(lv.current('cook', have()).id, 'start');
  // a new login: the saved stages stand until the server's values come again (the game's own
  // signs count meanwhile)
  const saved2 = JSON.parse(JSON.stringify(lv.save()));
  const re = new QuestEngine({ progress, guides });
  re.load(saved2);
  assert.ok(!re.quest('cook').live, 'live is for one login');
  const asked = re.liveIds();
  assert.ok(asked.includes(guides.cog.live.id) && asked.includes(guides.cog.vars.cogs.id), 'asks for the quest variables and the guides\' other variables');
  assert.strictEqual(new Set(asked).size, asked.length, 'each once');
}
console.log('quest engine, live values: ok');

// ---- The guides checked against their quests' scripts (28 Nov 2026): each problem class played
// through the engine with the values the scripts really set.
/** A quest played on the live values: q.set(var, n), q.bit(var, b) / q.clear(var, b), q.step(inv). */
function quest(key, ...constFiles) {
  const g = guides[key];
  const C = constantsOf(...constFiles);
  const lv = new QuestEngine({ progress, guides });
  const vp = new Varps();
  const q = {
    g, C, lv, vp,
    v: (name) => (name === 'stage' ? g.live : g.vars[name]),
    set(name, n) { vp.set(q.v(name), typeof n === 'string' ? C[n] : n); lv.live(vp.raw()); return q; },
    bit(name, b) { vp.setbit(q.v(name), typeof b === 'string' ? C[b] : b); lv.live(vp.raw()); return q; },
    clear(name, b) { const v = q.v(name); vp.v[v.id] = (vp.v[v.id] | 0) & ~(1 << (v.lo + (typeof b === 'string' ? C[b] : b))); lv.live(vp.raw()); return q; },
    /** items: [itemKey | [itemKey, n]]; pos, worn: as have() */
    step(items = [], pos, worn = {}) {
      const o = {};
      for (const it of items) { const [k, n] = [].concat(it); o[ids(key, k)[0]] = (o[ids(key, k)[0]] || 0) + (n || 1); }
      const c = lv.current(key, have(o, pos, worn));
      return c.done ? 'done' : c.id;
    },
  };
  for (const v of Object.values(g.vars || {})) vp.set(v, 0);
  vp.set(g.live, 0);
  lv.live(vp.raw());
  return q;
}

{
  // Biohazard: a courier given the wrong vial has his _given bit set and the vial is gone; collecting
  // clears the bits (hops.rs2, chancy.rs2, devinci.rs2). Elena hands out what's missing (elena.rs2).
  const q = quest('biohazard', 'quests/quest_biohazard/configs/quest_biohazard.constant');
  q.set('stage', 'biohazard_spoken_chemist');
  const all = ['sample', 'paper', 'broline', 'honey', 'ethenea'];
  assert.strictEqual(q.step(all), 'hops');
  // the honey to Hops by mistake: it's gone, Hops takes nothing more till he's seen in Varrock
  q.bit('errand', 'hops_given').bit('errand', 'hops_wrong');
  assert.strictEqual(q.step(['sample', 'paper', 'broline', 'ethenea']), 'devinci', 'Da Vinci still free');
  q.bit('errand', 'devinci_given').bit('errand', 'devinci_correct');
  assert.strictEqual(q.step(['sample', 'paper', 'broline']), 'lost', 'the honey is gone: Elena, not "collect it from Chancy"');
  assert.strictEqual(q.step(['sample', 'paper', 'broline', 'honey']), 'chancy', 'a new honey: to Chancy');
  q.bit('errand', 'chancy_given').bit('errand', 'chancy_correct');
  assert.strictEqual(q.step(['sample', 'paper', 'broline']), 'hopsWrong', 'Hops must be freed in Varrock');
  q.clear('errand', 'hops_given').clear('errand', 'hops_wrong');
  assert.strictEqual(q.step(['sample', 'paper', 'broline']), 'hops', 'then he takes the broline');
  q.bit('errand', 'hops_given').bit('errand', 'hops_correct');
  assert.strictEqual(q.step(['sample', 'paper']), 'hops2');
  // collecting clears the bits, the vial back in the pack: on to the next courier, not back
  q.lv.message('He gives you the vial of sulphuric broline.');
  q.clear('errand', 'hops_given').clear('errand', 'hops_correct');
  assert.strictEqual(q.step(['sample', 'paper', 'broline']), 'chancy2');
  q.lv.message('He gives you the vial of liquid honey.');
  q.clear('errand', 'chancy_given').clear('errand', 'chancy_correct');
  q.lv.message('He gives you the vial of ethenea.');
  q.clear('errand', 'devinci_given').clear('errand', 'devinci_correct');
  assert.strictEqual(q.step(all), 'priest');
  assert.strictEqual(q.step(['sample', 'paper', 'broline', 'honey']), 'lost', 'a vial the gate guard took: Elena again');
  assert.strictEqual(q.step(['sample', 'broline', 'honey', 'ethenea']), 'paper');
}
// Fight Arena: the ogre only comes out when Jeremy, in the arena, calls for help (another ogre
// always stands in the cage)
{
  const q = quest('arena', 'quests/quest_arena/configs/quest_arena.constant');
  q.set('stage', 'arena_entered_ogre_fight');
  assert.strictEqual(q.step(), 'arenaJeremy', 'talk to Jeremy in the arena first');
  q.lv.dialogue("Jeremy Servil Quick, help him! That beast will kill him. He's too old to fight. Click here to continue");
  assert.strictEqual(q.step(), 'ogre', 'then kill the ogre');
  q.lv.message('Welcome to 2006RS.');
  assert.strictEqual(q.step(), 'arenaJeremy', 'a new login: Jeremy again');
  q.set('stage', 'arena_defeated_ogre');
  assert.strictEqual(q.step(), 'general');
}
{
  // Ghosts Ahoy: the bone key is used up on the temple door (%ahoy_templedoor_unlocked), and the toy
  // boat goes to the old man once its flag matches the mast's (same:, ahoy_correct_boat)
  const q = quest('ahoy', 'quests/quest_ahoy/configs/ahoy.constant');
  q.set('stage', 4).set('sigs', 'ahoy_petition_burned');
  assert.strictEqual(q.step(['boneKey']), 'coffin');
  q.set('door', 1);
  assert.strictEqual(q.step(), 'coffin', 'the key is gone into the door: still the coffin, not "give Necrovarus the petition"');
  q.set('robes', 1).set('manual', 1).set('boat', 1).set('mastTop', 3).set('mastSkull', 5).set('mastBottom', 1);
  assert.strictEqual(q.step(['repaired']), 'mast', 'the flag still white');
  q.set('toyTop', 3).set('toySkull', 5);
  assert.strictEqual(q.step(['repaired']), 'mast', 'two of three dyed');
  q.set('toyBottom', 1);
  assert.strictEqual(q.step(['repaired']), 'oldman', 'dyed like the mast: show the old man');
}
{
  // Items wielded or worn still count as carried (worn: true): Merlin's Crystal with Excalibur
  // wielded doesn't send you back to the Lady of the Lake
  const q = quest('arthur', 'quests/quest_arthur/configs/quest_arthur.constant');
  q.set('stage', 4);
  const exc = ids('arthur', 'excalibur')[0];
  assert.strictEqual(q.lv.current('arthur', have({}, undefined, { [exc]: true })).id, 'candleMaker', 'Excalibur wielded: on to the candle');
}

{
  // Elemental Workshop I: the right water control only turns while the left is off (valve_1), so
  // the guide has you turn the right one first, and the left back off if it's on alone
  const q = quest('elemental_workshop', 'quests/quest_elemental_workshop/configs/quest_elemental_workshop.constant');
  const at = { x: 2720, z: 9900, level: 0 };
  q.bit('stage', 'elemental_workshop_read_book').bit('stage', 'elemental_workshop_entered');
  assert.strictEqual(q.step([], at), 'valveRight');
  q.bit('stage', 'elemental_workshop_water_controls_left');
  assert.strictEqual(q.step([], at), 'valveLeftOff', 'the left one on alone: back off first');
  q.clear('stage', 'elemental_workshop_water_controls_left').bit('stage', 'elemental_workshop_water_controls_right');
  assert.strictEqual(q.step([], at), 'valveLeft');
  q.bit('stage', 'elemental_workshop_water_controls_left');
  assert.strictEqual(q.step([], at), 'waterLever');
  // with ore but the bellows not blowing, smelting can't work yet
  q.bit('stage', 'elemental_workshop_water_flowing').bit('stage', 'elemental_workshop_bellows_repaired').bit('stage', 'elemental_workshop_furnace_lit');
  assert.strictEqual(q.step(['ore'], at), 'airLever');
  q.bit('stage', 'elemental_workshop_air_blowing');
  assert.strictEqual(q.step(['ore'], at), 'smelt');
}

{
  // Dragon Slayer: the magic door stays locked until the Oracle is asked (%dragon_oracle)
  const q = quest('dragon', 'quests/quest_dragon/configs/quest_dragon.constant');
  q.set('stage', 'quest_dragon_spoken_to_oziach');
  const parts = ['shield', 'part1', 'part2'];
  const shield = ids('dragon', 'shield')[0];
  const step = () => q.lv.current('dragon', have(inv([ids('dragon', 'part1')[0]], [ids('dragon', 'part2')[0]]), undefined, { [shield]: true })).id;
  assert.ok(parts);
  assert.strictEqual(step(), 'oracle');
  q.set('oracle', 'quest_dragon_has_spoken_to_oracle');
  assert.strictEqual(step(), 'magicDoor');
  q.set('oracle', 'quest_dragon_gone_through_oracle_door');
  assert.strictEqual(step(), 'oracleChest', 'through the door: the chest, not the door again');
}

{
  // Items handed over one at a time, each kept in a variable: The Giant Dwarf's Riki
  // (%giantdwarf_model_state), Rum Deal's barrel (%deal_barrel), Fenkenstrain's body parts
  const q = quest('giantdwarf', 'quests/quest_giant_dwarf/configs/giant_dwarf.constant');
  q.set('stage', 30);
  assert.strictEqual(q.step(['boots']), 'riki');
  q.bit('model', 0);
  assert.strictEqual(q.step(), 'clothesGet', 'boots on Riki: the clothes next, not the boots again');
  const d = quest('deal', 'quests/quest_deal/configs/deal.constant');
  d.set('stage', 11);
  assert.strictEqual(d.step([['creatures', 3]]), 'fish');
  d.set('barrel', 2);
  assert.strictEqual(d.step([['creatures', 3]]), 'pressure', 'two in the barrel and three in the pack');
  const f = quest('creatureoffenkenstrain', 'quests/quest_fenkenstrain/configs/fenk.constant');
  f.set('stage', 1).set('torso', 1).set('arms', 1).set('legs', 1);
  assert.strictEqual(f.step(), 'gardener', 'three parts given: the head next, not the graves');
  f.set('directions', 1);
  assert.strictEqual(f.step(), 'head');
  f.set('headGiven', 1);
  assert.strictEqual(f.step(), 'giveParts');
  f.set('torso', 0).set('arms', 0).set('legs', 0).set('headGiven', 0).set('coffin', 1);
  assert.strictEqual(f.step(), 'down', 'the star amulet in the memorial: down into the caves');
}
{
  // Progress the script keeps in a variable rather than in the pack: Pirate's Treasure's rum in the
  // banana crate (%crate_rum 1) and the two jobs (%hunt_store_employed), Sheep Herder's burnt sheep
  // (%sheepherdervar), the Observatory's unlocked gate (%itkeepgatelock, the key used up), the
  // Digsite students' answers (%itexam_errands)
  const h = quest('hunt', 'quests/quest_hunt/configs/quest_hunt.constant');
  const karamja = { x: 2940, z: 3150, level: 0 };
  h.set('stage', 1);
  assert.strictEqual(h.step(['rum'], karamja), 'luthas', 'not yet employed on the plantation');
  h.bit('emp', 0);
  assert.strictEqual(h.step(['rum'], karamja), 'stash');
  h.set('crateRum', 1);
  assert.strictEqual(h.step([], karamja), 'bananas', 'the rum is in the crate: bananas and Luthas, not "buy rum"');
  h.set('crateRum', 2);
  assert.strictEqual(h.step(), 'wydin', 'shipped: a job at Wydin\'s first');
  h.bit('emp', 1);
  assert.strictEqual(h.step(), 'crate');
  const sh = quest('sheepherder', 'quests/quest_sheepherder/configs/quest_sheepherder.constant');
  sh.set('stage', 2).set('s1', 6).set('s2', 6).set('s3', 6);
  assert.strictEqual(sh.step(['prod']), 'sheep');
  sh.set('s4', 6);
  assert.strictEqual(sh.step(['prod']), 'finish', 'all four burnt: back to the councillor');
  const ob = quest('itgronigen', 'quests/quest_itgronigen/configs/quest_itgronigen.constant');
  ob.set('stage', 4);
  assert.strictEqual(ob.step(), 'key');
  ob.set('gate', 1);
  assert.strictEqual(ob.step(), 'mould', 'the gate unlocked (the key used up): the sack, not the chests again');
  const ex = quest('itexam', 'quests/quest_itexam/configs/quest_itexam.constant');
  ex.set('stage', 3).set('s1', 2).set('s2', 2);
  assert.strictEqual(ex.step(), 'askS3');
  ex.set('s3', 2);
  assert.strictEqual(ex.step(), 'exam2', 'all three answers: the exam');
  // Murder Mystery: dusting the dagger uses up the flour; then the flypaper, not more flour
  const mu = quest('murder', 'quests/quest_murder/configs/quest_murder.constant');
  mu.set('stage', 1);
  assert.strictEqual(mu.step(['thread', 'dusted']), 'printDagger');
}
{
  // A Tail of Two Cats: each of Bob's chores by its varbit; Tribal Totem: the combination door
  // opened for good (%handelmort_traps_disabled bit 0) leads on to the stairs
  const tc = quest('twocats', 'quests/quest_twocats/configs/twocats.constant');
  tc.set('stage', 'ttc_chores');
  assert.strictEqual(tc.step(), 'bed');
  tc.set('house', 'ttc_bed_made').set('warm', 'ttc_fire_lit').set('feed', 'ttc_table_full');
  assert.strictEqual(tc.step(), 'hair', 'bed, fire and table done: the haircut next');
  const tt = quest('totem', 'quests/quest_totem/configs/quest_totem.constant');
  tt.set('stage', 4);
  assert.strictEqual(tt.step(), 'door');
  tt.bit('traps', 0);
  assert.strictEqual(tt.step(), 'stairs');
}
{
  // The Hand in the Sand (quest_handsand): %handsand_quest's stages; the truth serum by
  // %handsand_serum (handsand.rs2, handsand_npcs.rs2's Betty) and Betty's vial on the counter by
  // %handsand_counter_multi. A lost bottle or lens: Betty's new bottle puts the serum back to 1.
  const h = quest('handsand', 'quests/quest_handsand/configs/handsand.constant');
  assert.strictEqual(h.step(), 'start');
  h.set('stage', 'hand_investigate');
  assert.strictEqual(h.step(['hand']), 'beer');
  assert.strictEqual(h.step(['hand', 'beer']), 'captain');
  h.set('stage', 'hand_ask_wizards');
  assert.strictEqual(h.step(['beerhand']), 'hand');
  h.set('stage', 'hand_bert_hours');
  assert.strictEqual(h.step(), 'bert');
  h.set('stage', 'hand_visit_sandy');
  assert.strictEqual(h.step(['rotabert']), 'sandy');
  h.set('stage', 'hand_confront_bert');
  assert.strictEqual(h.step(['rotabert', 'rotasandy']), 'pickpocket');
  assert.strictEqual(h.step(['rotabert', 'rotasandy', 'sand']), 'rotas');
  h.set('stage', 'hand_deliver_scroll');
  assert.strictEqual(h.step(['scroll', 'sand']), 'scroll');
  h.set('stage', 'hand_make_serum');
  assert.strictEqual(h.step(['orb', 'vial', 'sand']), 'betty');
  h.set('serum', 'hand_serum_bottle');
  assert.strictEqual(h.step(['orb', 'water', 'redberries']), 'juice');
  h.set('serum', 'hand_serum_juice');
  assert.strictEqual(h.step(['orb', 'juice', 'whiteberries']), 'dyestep');
  h.set('serum', 'hand_serum_dye');
  assert.strictEqual(h.step(['orb', 'dye', 'lantern']), 'lensstep');
  h.set('serum', 'hand_serum_lens');
  assert.strictEqual(h.step(['orb', 'lens']), 'counter');
  h.set('counter', 1);
  assert.strictEqual(h.step(['orb', 'lens']), 'doorway', 'the vial on the counter: the doorway');
  assert.strictEqual(h.step(['orb']), 'lostbottle', 'the lens lost: Betty starts the dye again');
  h.set('serum', 'hand_serum_bottle');
  assert.strictEqual(h.step(['orb', 'water']), 'juice', 'a new bottle: back to the redberries');
  assert.strictEqual(h.step(['orb']), 'lostbottle');
  h.set('serum', 'hand_serum_made').set('counter', 0);
  assert.strictEqual(h.step(['orb', 'serum']), 'sand2');
  assert.strictEqual(h.step(['orb', 'serum', 'sand']), 'bettysand');
  h.set('stage', 'hand_distract_sandy').set('serum', 'hand_serum_finished');
  assert.strictEqual(h.step(['orb', 'serum']), 'distract');
  h.set('stage', 'hand_drug_coffee');
  assert.strictEqual(h.step(['orb', 'serum']), 'coffee');
  h.set('stage', 'hand_activate_orb');
  assert.strictEqual(h.step(['orb']), 'activate');
  h.set('stage', 'hand_interrogate_sandy');
  assert.strictEqual(h.step(['orba']), 'interrogate');
  h.set('stage', 'hand_return_orb');
  assert.strictEqual(h.step(['orba']), 'orb');
  h.set('stage', 'hand_gather_runes');
  assert.strictEqual(h.step(['earth', 'bucket']), 'runes');
  h.set('stage', 'hand_search_entrana');
  assert.strictEqual(h.step(), 'mazion');
  h.set('stage', 'hand_return_head');
  assert.strictEqual(h.step(['head']), 'finish');
  h.set('stage', 'hand_complete');
  assert.strictEqual(h.step(), 'done');
}
{
  // Options that lead to the stage being set are on their steps (and none sit on items, where the
  // helper never reads them): Legends' Quest's Gujuo, Romeo, Caleb, Vanstrom, Clivet
  assert.ok(guides.legends.steps.bullroarer.options.includes('I will release Ungadulu...'));
  assert.ok(guides.legends.steps.gujuo.options.includes('Where is the pool of sacred water?'));
  assert.ok(guides.romeojuliet.steps.romeo.options.includes('Yes, I will tell her.'));
  assert.ok(guides.crest.steps.calebWhere.options.includes('Uh... what happened to the rest of it?'));
  assert.ok(guides.routequest.steps.start.options.includes("Yes, I'll do it!"));
  assert.ok(guides.hazeelcult.steps.cave.options.includes('What do you mean?'));
  const srcDir = path.join(__dirname, '..', 'tools', 'quests', 'guides');
  for (const f of fs.readdirSync(srcDir).filter((x) => x.endsWith('.js'))) {
    const src = require(path.join(srcDir, f));
    for (const [k, it] of Object.entries(src.items || {})) assert.ok(!it.options, `${f} item ${k}: options on an item`);
  }
}
console.log('guides against their scripts: ok');

// ---- routes
const t0 = Date.now();
const w = load(dir);
const loadMs = Date.now() - t0;
const r1 = w.find({ x: 3222, z: 3218, level: 0 }, { x: 3166, z: 3307, level: 2 }, { near: 1 });
assert.ok(r1 && r1.some((p) => /ladder/.test(p.via || '')) && r1[r1.length - 1].level === 2, 'up the mill ladders');
for (const p of r1.filter((q) => q.via)) {
  const [tx, tz, tl, tw, th] = p.viaAt || [];
  assert.ok(tl === p.level && p.x >= tx - 1 && p.x <= tx + tw && p.z >= tz - 1 && p.z <= tz + th, 'the ladder itself is next to where you climb it (outlined on screen)');
}
const r2 = w.find({ x: 3222, z: 3218, level: 0 }, { x: 3103, z: 9571, level: 0 }, { near: 1 });
assert.ok(r2 && r2.some((p) => p.via === 'wizards_tower_laddertop'), "down into the Wizards' Tower basement");
const r3 = w.find({ x: 3222, z: 3218, level: 0 }, { x: 3212, z: 3428, level: 0 });
assert.ok(r3 && r3.length > 150, 'to Varrock square, ending beside the fountain');
for (let i = 1; i < r3.length; i++) {
  const a = r3[i - 1];
  const b = r3[i];
  assert.ok(a.via || Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) === 1, 'one square at a time');
  if (!a.via) assert.ok(w.canStep(a.x, a.z, a.level, b.x - a.x, b.z - a.z), 'every step walkable');
}
const r4 = w.find({ x: 2540, z: 3570, level: 0 }, { x: 2508, z: 3635, level: 0 }, { near: 1, maxNodes: 300000, weight: 2 });
assert.ok(r4 && r4.some((p) => /jumping_spot/.test(p.via || '')), 'Barbarian Outpost to the lighthouse, over the basalt rocks');
const r5 = w.find({ x: 3012, z: 3355, level: 0 }, { x: 2508, z: 3635, level: 0 }, { near: 1, maxNodes: 3000000, weight: 2 });
assert.ok(r5 && r5.length > 600, 'Falador to the lighthouse, the long way round on foot');
assert.ok(r5.filter((p) => p.level > 0).length < 40, 'no walking through the air on upper floors');
assert.ok(!w.walkable(2700, 3500, 1), 'open air above the ground is not walkable');
const c3 = smooth(w, r3);
assert.ok(c3.length < r3.length / 5 && c3[0] === r3[0] && c3[c3.length - 1] === r3[r3.length - 1], `smoothed ${r3.length} -> ${c3.length}`);
const s1 = smooth(w, r1);
assert.ok(s1.some((p) => /ladder/.test(p.via || '')), 'smoothing keeps the ladders');
assert.strictEqual(w.find({ x: 3222, z: 3218, level: 0 }, { x: 3212, z: 3215, level: 3 }, { maxNodes: 20000 }), null, 'no route: null');
console.log(`routes: ok (loaded in ${loadMs} ms)`);

// ---- page side
const posted = [];
const handlers = {};
const win = { postMessage: (m) => posted.push(m), addEventListener: (t, fn) => { (handlers[t] = handlers[t] || []).push(fn); } };
let clock = 1000;
const ctx = vm.createContext({ window: win, document: { getElementById: () => null }, setInterval() {}, setTimeout() {}, clearTimeout() {}, performance: { now: () => clock }, Int32Array, Math, String, Array, Object, RegExp, Proxy, Map, Set, JSON, Number, isFinite, parseInt });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'runtime', 'runtime.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'page.js'), 'utf8'), ctx);
const ll = vm.runInContext('window.__lostlite', ctx);
const cmd = (c) => handlers.message.forEach((fn) => fn({ source: win, data: { __lostliteCmd: c } }));
const texts = [];
const font = { tag(str, x, y, rgb) { texts.push({ str, x, y, rgb }); }, wid(str) { return String(str).length * 6; } };
const L = [];
const com = (id, extra) => { L[id] = { cid: id, bt: 0, hd: false, kids: null, txt: '', col: 0, ...extra }; return L[id]; };
const cookCom = progress.quests.cook.com;
com(cookCom, { col: 0xf8f800 }); // as the server sends it: 5 bits per channel
com(progress.quests.sheep.com, { col: 0xff0000 });
com(progress.quests.doric.com, { col: 0x00f800 });
// a conversation with options
com(2490, { kids: [2491, 2492, 2493] });
com(2491, { txt: 'Select an Option' });
com(2492, { txt: "What's wrong?", bt: 1 });
com(2493, { txt: 'Nice hat!', bt: 1 });
const cook = { t: { nm: 'Cook', lv: 0, id: 278 }, ex: 10 * 128 + 64, ez: 30 * 128 + 64, sz: 1, ht: 80, rx: new Int32Array([10]), rz: new Int32Array([30]), anim: -1, cc: -1000, hp: 0, th: 0, face: -1 };
const client = {
  lp: { ex: 12 * 128 + 64, ez: 30 * 128 + 64 }, lvl: 0, bx: 3199, bz: 3185, p11: font, p12: font, b12: font, px: -1, py: -1,
  proj(x, z, h) { this.px = 256 + (x - 12 * 128) / 4; this.py = 167 - (z - 30 * 128) / 4 - h; },
  npcList: [], npcIds: new Int32Array([4]), npcN: 1, plist: [], pids: new Int32Array(0), pN: 0,
  ht: 0, hn: -1, hox: 0, hoz: 0, htx: 0, htz: 0, hh: 0, chat: -1, modal: -1, rc: false,
  ctype: [0, 0, 0], ctext: ['Welcome to RuneScape.', '', ''],
};
client.npcList[4] = cook;
const pixels = new Int32Array(512 * 334);
ll.configure({ fields: {
  localPlayer: 'lp', entityX: 'ex', entityZ: 'ez', entitySize: 'sz', entityHeight: 'ht2', routeX: 'rx', routeZ: 'rz', primaryAnim: 'anim',
  combatCycle: 'cc', health: 'hp', totalHealth: 'th', faceEntity: 'face', level: 'lvl', baseX: 'bx', baseZ: 'bz',
  npcs: 'npcList', npcIds: 'npcIds', npcCount: 'npcN', npcType: 't', npcName: 'nm', npcLevel: 'lv', npcId: 'id',
  players: 'plist', playerIds: 'pids', playerCount: 'pN', playerName: 'pn', combatLevel: 'pl',
  fontP11: 'p11', fontP12: 'p12', fontB12: 'b12', fontDrawTag: 'tag', fontWidth: 'wid', project: 'proj', projectX: 'px', projectY: 'py',
  hintType: 'ht', hintNpc: 'hn', hintOffsetX: 'hox', hintOffsetZ: 'hoz', hintTileX: 'htx', hintTileZ: 'htz', hintHeight: 'hh',
  chatModal: 'chat', mainModal: 'modal', redrawChat: 'rc', chatType: 'ctype', chatText: 'ctext',
  comId: 'cid', comButtonType: 'bt', comHide: 'hd', comChildren: 'kids', comText: 'txt', comColour: 'col',
}, features: {} });
ll.setApi({ pix: () => ({ pixels, width: 512, height: 334 }), loopCycle: () => 0, ifList: () => L });
const config = {
  listComs: { cook: cookCom, sheep: progress.quests.sheep.com, doric: progress.quests.doric.com }, journal: progress.journal,
  step: { npc: [278], at: [3209, 3215, 0], options: ["What's wrong?"] },
  route: [{ x: 3211, z: 3215, level: 0 }, { x: 3209, z: 3215, level: 0 }],
  showRoute: true, hintArrow: true, highlight: true, markOptions: true, colour: '#00FFFF',
};
cmd({ type: 'plugin-config', id: 'questhelper', enabled: true, config });
const frame = () => { clock += 300; texts.length = 0; ll.__questHelper.poll({ client, npcs: () => ll.readNpcs(client) }); ll.frame(client); };
ll.loggedIn = true;
frame();
let input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.ok(input, 'input sent');
assert.deepStrictEqual({ ...input.data.list }, {}, 'quest list not trusted straight after login');
clock += 7000;
frame();
input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.deepStrictEqual({ ...input.data.list }, { cook: 'yellow', sheep: 'red', doric: 'green' });
assert.deepStrictEqual([...input.data.npcs], [278]);
assert.strictEqual(client.ht, 1, 'hint arrow on the Cook');
assert.ok(pixels.some((p) => p !== 0), 'drew something');
// a conversation: its text is sent, the wanted option goes green
client.chat = 2490;
frame();
input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.ok(/Select an Option/.test(input.data.dialogue) && !/What's wrong/.test(input.data.dialogue), 'options on offer are not sent as dialogue');
assert.strictEqual(L[2492].txt, "@gre@What's wrong?", 'option marked');
assert.strictEqual(L[2493].txt, 'Nice hat!');
frame();
assert.strictEqual(L[2492].txt, "@gre@What's wrong?", 'marked once');
// a numbered option (Dialogue Keys): the colour goes after the number
L[2493].txt = '2. Nice hat!';
cmd({ type: 'plugin-config', id: 'questhelper', enabled: true, config: { ...config, step: { ...config.step, options: ['Nice hat!'] } } });
frame();
assert.strictEqual(L[2493].txt, '2. @gre@Nice hat!');
assert.strictEqual(L[2492].txt, "What's wrong?", 'old mark removed');
// the journal
client.chat = -1;
client.modal = progress.journal.root;
com(progress.journal.lines[0], { txt: '@dbl@I can start this quest by speaking to the @dre@Cook@dbl@ in the' });
frame();
input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.ok(input.data.journal && /I can start this quest/.test(input.data.journal.lines[0]));
// game messages
client.ctext = ['You operate the hopper. The grain slides down the chute.', 'Welcome to RuneScape.', '', ''];
client.ctype = [0, 0, 0, 0];
frame();
input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.deepStrictEqual([...input.data.messages], ['You operate the hopper. The grain slides down the chute.']);
// EASCape: the quest variables, live: asked for with ::appquests (a few ids per line), and read
// only once the server's answer has come (until then the client's copies are 0, which would put
// every quest back to the start)
const cmds = [];
ll.setApi({ command: (t) => { cmds.push(t); return true; } });
ll.configure({ fields: { ...ll.fields, varps: 'vp' }, features: {} });
client.vp = new Int32Array(2000);
const liveIds = new QuestEngine({ progress, guides }).liveIds();
cmd({ type: 'plugin-config', id: 'questhelper', enabled: true, config: { ...config, live: liveIds } });
ll.loggedIn = false;
frame();
ll.loggedIn = true;
for (let i = 0; i < 8; i++) frame();
assert.ok(cmds.length >= 2 && /^appquests \d/.test(cmds[0]) && cmds.slice(1).every((c) => /^appquests \+\d/.test(c)), `asked in lines: ${cmds.join(' / ')}`);
assert.ok(cmds.every((c) => c.length <= 78), 'each line fits a chat line');
assert.deepStrictEqual(cmds.flatMap((c) => c.split(' ')[1].replace('+', '').split(',')).map(Number), liveIds, 'every id asked for once');
input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.ok(!input.data.varps, 'no values before the answer');
client.vp[guides.cog.live.id] = 2; // the answer: Clock Tower at 2
frame();
input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.strictEqual(input.data.varps[guides.cog.live.id], 2, 'read once the answer came');
assert.strictEqual(input.data.varps[guides.cog.vars.cogs.id], 0);
assert.strictEqual(Object.keys(input.data.varps).length, liveIds.length);
// EASCape: logging out and in again on the same page. The page only runs while the game is drawn,
// so it never sees you logged out: the runtime counts the logins, and a new one asks the server
// again (a new login has no quest values asked for: they stopped coming, and the steps stopped
// following the quest) and waits before reading the quest list (all red just after login).
ll.client = client;
ll.fields.inGame = 'ig';
client.ig = true;
ll.loggedIn = false;
ll.lastTick = clock;
const loginsBefore = ll.logins | 0;
ll.poll();
assert.strictEqual(ll.loggedIn, true);
assert.strictEqual(ll.logins, loginsBefore + 1, 'the runtime counts the login');
cmds.length = 0;
L[cookCom].col = 0xff0000; // just after login the quest list is all red
for (let i = 0; i < 8; i++) frame();
assert.ok(cmds.length >= 2 && /^appquests \d/.test(cmds[0]), `asked again after logging in again: ${cmds.join(' / ')}`);
input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.ok(!input.data.list.cook, 'the quest list is not read straight after logging in again');
assert.ok(!input.data.varps, 'no values until the new answer comes');
client.vp[guides.cog.live.id] = 3;
frame();
input = posted.filter((m) => m.type === 'questhelper-input').pop();
assert.strictEqual(input.data.varps[guides.cog.live.id], 3, 'read once the new answer came');
L[cookCom].col = 0xf8f800;
// no step: arrow removed
cmd({ type: 'plugin-config', id: 'questhelper', enabled: true, config: { ...config, step: null } });
frame();
assert.strictEqual(client.ht, 0, 'arrow cleared');
console.log('quest helper overlay: ok');

// ---- EASCape: the game side, wired as the app's plugin host wires it (preload/game.js contextFor)
{
  const hadWindow = 'window' in global;
  const oldWindow = global.window;
  global.window = { dispatchEvent() {} };
  global.CustomEvent = global.CustomEvent || function CustomEvent(type, init) { this.type = type; this.detail = init && init.detail; };
  const timers = [];
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  const runTimers = () => { while (timers.length) timers.shift()(); };
  const cfgQ = { autoStart: true, selected: 'biohazard', showRoute: false, showMapRoute: false, highlight: true, markOptions: true };
  const store = {};
  const toGame = [];
  let reported = null;
  let listener = null;
  const qctx = {
    config: (k) => cfgQ[k],
    state: (k, d) => (store[k] === undefined ? d : store[k]),
    setState: (k, v) => { if (k === 'selected') cfgQ.selected = v; else store[k] = v; },
    sendToGame: (m) => toGame.push(m),
    onRuntime: (fn) => { listener = fn; return () => { listener = null; }; },
    invoke: () => Promise.resolve(null),
    report: (s) => { reported = s; },
    log() {},
  };
  const qp = require(path.join(dir, 'game.js'))(qctx);
  qp.start();
  assert.ok(toGame.some((m) => m.type === 'resend-state'), 'switched on: asks the runtime for where you are and what you carry');
  listener('player', { name: 'Tester', x: 2530, y: 3290, plane: 0 });
  runTimers();
  listener('questhelper-input', { list: {}, varps: { [guides.biohazard.live.id]: 6 }, npcs: [] });
  assert.strictEqual(reported.view.current, 'gown');
  // "I'm on this step", then the gown arrives in your pack: the next step
  cfgQ.command = { action: 'pin', step: 'gown', t: 1 };
  qp.configChanged('command');
  assert.ok(reported.view.pinned, 'pinned');
  listener('items', { inventory: [{ id: 430, quantity: 1 }], equipment: {} });
  assert.strictEqual(reported.view.current, 'enter', 'the gown in your pack: the pin lets go');
  assert.ok(!reported.view.pinned);
  runTimers(); // the save
  assert.ok(!store.progress.tester.quests.biohazard.pinned, 'the pin is gone from the save too');
  const cfgSent = toGame.filter((m) => m.type === 'plugin-config' && m.config && m.config.step).pop();
  assert.deepStrictEqual(cfgSent.config.step.loc, guides.biohazard.steps.enter.loc, 'the step\'s object ids reach the page (its outline)');
  // a new login on the page: asks again for the runtime's state
  toGame.length = 0;
  qp.gameReady();
  assert.ok(toGame.some((m) => m.type === 'resend-state'));
  qp.stop();
  global.setTimeout = realSetTimeout;
  if (hadWindow) global.window = oldWindow;
  else delete global.window;
  console.log('quest helper game side: ok');
}

{
  // EASCape: a pin behind the guide's own step lets go when anything the guide goes by changes.
  // The owner pinned Biohazard's chemist step at stage 12 (the guide already on the errands), got
  // more touch paper, and the pin held for good (28 Nov 2026).
  const { QuestEngine: QE } = require('../src/plugins/questhelper/engine.js');
  const prog = require('../src/plugins/questhelper/progress.json');
  const gs = require('../src/plugins/questhelper/guides.json');
  const e = new QE({ progress: prog, guides: gs });
  const raw = new Array(200).fill(0);
  raw[gs.biohazard.live.id] = 12;
  e.live(raw);
  const id = (n) => gs.biohazard.items[n].ids[0];
  const h = (inv) => ({ inv, worn: {}, pos: { x: 2934, z: 3210, level: 0 }, npcs: new Set() });
  const vials = { [id('broline')]: 1, [id('honey')]: 1, [id('ethenea')]: 1 };
  e.pin('biohazard', 'chemist', h(vials));
  assert.strictEqual(e.current('biohazard', h(vials)).id, 'chemist', 'the pin holds while nothing changes');
  assert.strictEqual(e.current('biohazard', h({ ...vials, [id('paper')]: 1 })).id, 'hops', 'the touch paper lets it go');
}

{
  // EASCape: every quest in the game has a guide (the owner, 28 Nov 2026: each quest added
  // going forward gets the same treatment). A new quest's progress.json entry (extract.py) with
  // no guide fails here until its guide is written and checked against its scripts.
  const prog = require('../src/plugins/questhelper/progress.json').quests;
  const gs = require('../src/plugins/questhelper/guides.json');
  const missing = Object.keys(prog).filter((k) => !gs[k]);
  assert.deepStrictEqual(missing, [], `quests with no Quest Helper guide: ${missing.join(', ')}`);
}

{
  // EASCape: Mountain Daughter (1 Dec 2026). Brundt has the half rock (%mdaughter_brundt_done) but
  // the safety guarantee was lost: back to Brundt for another (mdaughter_step2.rs2), not to the
  // ancient rock, which has nothing more to give. Food done, so only the Rellekka steps are left.
  const q = quest('mdaughter', 'quests/quest_mdaughter/configs/mdaughter.constant');
  q.set('stage', 'md_asleif_tasks').set('food', 3);
  q.set('rel', 30);
  assert.strictEqual(q.step(), 'rock', 'Brundt wants the rock');
  assert.strictEqual(q.step(['halfRock']), 'brundt2', 'half a rock: to Brundt');
  q.set('brundt', 1);
  assert.strictEqual(q.step(['guarantee']), 'svidi2', 'the guarantee: to Svidi');
  assert.strictEqual(q.step(), 'brundt3', 'the guarantee lost: Brundt gives another');
  q.set('rel', 50);
  assert.strictEqual(q.step(), 'hamalDone', 'Svidi has it: back to Hamal');
}

{
  // EASCape: Spirits of the Elid (1 Dec 2026). The northern cupboard gives each robe you don't
  // have, torn or mended (elid_nardah.rs2): with only the top, the cupboard again for the bottoms.
  const q = quest('elid', 'quests/quest_elid/configs/elid.constant');
  q.set('stage', 'elid_read_ballad');
  assert.strictEqual(q.step(), 'cupboard');
  assert.strictEqual(q.step(['tornTop']), 'cupboard', 'only the top: search again for the bottoms');
  assert.strictEqual(q.step(['tornTop', 'tornBottom']), 'mend');
  assert.strictEqual(q.step(['robeTop', 'tornBottom']), 'mend', 'one mended, one still torn');
  assert.strictEqual(q.step(['robeTop', 'robeBottom']), 'key');
}
console.log('Mountain Daughter and Spirits of the Elid guides: ok');
