// Clock Tower. Based on Quest Helper's ClockTower (BSD 2-Clause, (c) 2020 Zoinkwiz).
// EASCape: steps, options and positions from our scripts (quest_cog: brother_kojo, cogs,
// spindles, gates and levers, food trough) and maps.
// EASCape: the stage is bits 0-3 of %cogquest (quest_cog.rs2 get_cog_progress), counting the cogs
// placed in any order; which cogs are placed is in %cog_bits, and the rats' poisoned food is bit 4
// of %cogquest. All come live from the server; the journal and the game's messages are only
// used without them.
module.exports = {
  quest: 'cog',
  varp: 'cogquest:0:3',
  complete: '^quest_cog_complete',
  vars: { cogs: 'cog_bits', main: 'cogquest' },
  members: true,
  difficulty: 'Novice',
  start: 'Talk to Brother Kojo in the Clock Tower south of Ardougne.',
  items: {
    black: { name: 'Black cog', obj: 'blackcog' },
    blue: { name: 'Blue cog', obj: 'bluecog' },
    red: { name: 'Red cog', obj: 'redcog' },
    white: { name: 'White cog', obj: 'whitecog' },
    water: { name: 'Bucket of water', obj: 'bucket_water', tip: 'To cool the black cog (or wear ice gloves)' },
    poison: { name: 'Rat poison', obj: 'rat_poison', tip: 'Lies in the dungeon under the Clock Tower' },
  },
  required: ['water'],
  journal: [
    { lo: 0, texts: ['I can start this quest by talking to Brother Kojo at the', 'Clock Tower which is located South of Ardougne'] },
    { lo: 1, hi: 4, texts: ['I spoke to Brother Kojo at the Clock Tower South of', 'Argougne and agreed to help him repair the clock.', 'To repair the clock I need to find the four coloured cogs', 'and place them on the four correctly coloured spindles.'] },
    { lo: 5, hi: 7, texts: ['I spoke to Brother Kojo at the Clock Tower South of', 'Argougne and agreed to help him repair the clock.', 'I have placed all four cogs successfully on the spindles.', 'I should speak to Brother Kojo and claim my reward'] },
    { lo: 8, hi: 1000000, texts: ['I have placed all four cogs successfully on the spindles.', 'Brother Kojo was grateful for all my help and rewarded me.', 'QUEST COMPLETE!'] },
  ],
  flags: {
    blackDone: { on: ['I have successfully placed the Black Cog on its spindle'], off: ["I haven't placed the Black Cog on its spindle yet"], var: 'bit:cogs:^quest_cog_black' },
    blueDone: { on: ['I have successfully placed the Blue Cog on its spindle'], off: ["I haven't placed the Blue Cog on its spindle yet"], var: 'bit:cogs:^quest_cog_blue' },
    redDone: { on: ['I have successfully placed the Red Cog on its spindle'], off: ["I haven't placed the Red Cog on its spindle yet"], var: 'bit:cogs:^quest_cog_red' },
    whiteDone: { on: ['I have successfully placed the White Cog on its spindle'], off: ["I haven't placed the White Cog on its spindle yet"], var: 'bit:cogs:^quest_cog_white' },
    poisoned: { on: ['The rats swarm towards the poisoned food...'], var: 'bit:main:^quest_cog_rat_door_bit' },
  },
  steps: {
    start: { text: 'Talk to Brother Kojo in the Clock Tower south of Ardougne.', npc: 'brother_kojo', at: [2569, 3249, 0], options: ['OK old monk, what can I do?'] },
    getBlack: { text: 'In the dungeon under the tower, use a bucket of water on the red-hot black cog, then pick it up.', obj: 'blackcog', at: [2613, 9639, 0], items: ['water'] },
    placeBlack: { text: 'Use the black cog on the spindle in the basement of the tower.', loc: 'brokeclockpole_black', at: [2571, 9642, 0], keepAt: true, items: ['black'] },
    getBlue: { text: 'Pick up the blue cog in the dungeon under the tower.', obj: 'bluecog', at: [2574, 9633, 0] },
    placeBlue: { text: 'Use the blue cog on the spindle on the first floor of the tower.', loc: 'brokeclockpole_blue', at: [2569, 3240, 1], items: ['blue'] },
    getRed: { text: 'Pick up the red cog in the dungeon under the tower.', obj: 'redcog', at: [2583, 9613, 0] },
    placeRed: { text: 'Use the red cog on the spindle on the ground floor of the tower.', loc: 'brokeclockpole_red', at: [2568, 3243, 0], items: ['red'] },
    getPoison: { text: 'Pick up the rat poison in the dungeon under the tower.', obj: 'rat_poison', at: [2564, 9662, 0] },
    trough: { text: 'Use the rat poison on the rats\' food trough; once the rats die, go through their cage door.', loc: 'ctfoodtrough', at: [2586, 9654, 0], items: ['poison'] },
    getWhite: { text: 'Pick up the white cog in the rats\' cage.', obj: 'whitecog', at: [2577, 9655, 0] },
    placeWhite: { text: 'Use the white cog on the spindle on the top floor of the tower.', loc: 'brokeclockpole_white', at: [2567, 3241, 2], items: ['white'] },
    finish: { text: 'Talk to Brother Kojo for your reward.', npc: 'brother_kojo', at: [2569, 3249, 0] },
  },
  stages: {
    0: [[null, 'start']],
    // (the cogs go on in any order: a cog you carry whose spindle is still empty first, then the
    // next cog still to place; a cog already placed is never asked for again)
    '1-4': [
      ['have:black & !seen:blackDone', 'placeBlack'],
      ['have:blue & !seen:blueDone', 'placeBlue'],
      ['have:red & !seen:redDone', 'placeRed'],
      ['have:white & !seen:whiteDone', 'placeWhite'],
      ['!seen:blackDone', 'getBlack'],
      ['!seen:blueDone', 'getBlue'],
      ['!seen:redDone', 'getRed'],
      ['!seen:whiteDone & seen:poisoned', 'getWhite'],
      ['!seen:whiteDone & have:poison', 'trough'],
      ['!seen:whiteDone', 'getPoison'],
      [null, 'finish'],
    ],
    '5-7': [[null, 'finish']],
  },
  sections: [
    { title: 'Starting off', steps: ['start'] },
    { title: 'The black cog', steps: ['getBlack', 'placeBlack'], items: ['water'] },
    { title: 'The blue cog', steps: ['getBlue', 'placeBlue'] },
    { title: 'The red cog', steps: ['getRed', 'placeRed'] },
    { title: 'The white cog', steps: ['getPoison', 'trough', 'getWhite', 'placeWhite'] },
    { title: 'Finishing up', steps: ['finish'] },
  ],
  rewards: ['1 Quest Point', '500 coins'],
};
