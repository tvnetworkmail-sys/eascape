// Fight Arena. Based on Quest Helper's FightArena (BSD 2-Clause, (c) 2020 Zoinkwiz).
// EASCape: steps, options and positions from our scripts (quest_arena: lady_servil,
// khazard_guard, khazard_barman, jeremy_servil, hengrad, general_khazard, the fights) and maps.
module.exports = {
  quest: 'arena',
  members: true,
  difficulty: 'Experienced',
  start: 'Talk to Lady Servil, north-west of the Fight Arena.',
  items: {
    helmet: { name: 'Khazard helmet', obj: 'khazard_helmet', worn: true, tip: 'In the chest in the guards\' house north of the arena' },
    armour: { name: 'Khazard armour', obj: 'khazard_platemail', worn: true, tip: 'In the chest in the guards\' house north of the arena' },
    coins: { name: 'Coins', obj: 'coins', qty: 5, tip: 'For a Khali brew' },
    brew: { name: 'Khali brew', obj: 'khali_brew', tip: 'The barman in the Khazard bar sells it' },
    keys: { name: 'Khazard cell keys', obj: 'khazard_cellkeys' },
  },
  required: ['coins'],
  skills: ['Able to defeat a level 64 scorpion, a level 63 ogre and a level 137 bouncer one after the other (and, optionally, General Khazard, level 112)'],
  // EASCape: the ogre only leaves its cage when Jeremy, in the arena, says this (as you come in,
  // or when you talk to him: quest_arena.rs2 arena_enter, jeremy_servil.rs2 ogre_attack_justin);
  // another ogre always stands in the cage, so its being about says nothing. A new login starts over.
  flags: {
    ogreOut: { on: ["Quick, help him! That beast will kill him. He's too old to fight."], off: ['Welcome to 2006RS.'] },
  },
  steps: {
    start: { text: 'Talk to Lady Servil, north-west of the Fight Arena.', npc: 'lady_servil', at: [2566, 3199, 0], options: ['Can I help you?'] },
    chest: { text: 'Search the chest in the guards\' house north of the arena for Khazard armour.', loc: 'arena_guard_chest_shut', at: [2613, 3189, 0] },
    guard: { text: 'Wear the Khazard helmet and armour and talk to the guard in the prison block.', npc: 'arena_guard2', at: [2615, 3141, 0], items: ['helmet', 'armour'] },
    brew: { text: 'Buy a Khali brew from the barman in the bar west of the arena.', npc: 'khazard_barman', at: [2566, 3140, 0], items: ['coins'], options: ["I'd like a Khali brew please."] },
    giveBrew: { text: 'Give the Khali brew to the guard by talking to him.', npc: 'arena_guard2', at: [2615, 3141, 0], items: ['brew', 'helmet', 'armour'] },
    jeremy: { text: 'Talk to Jeremy Servil in his cell with the keys to free him.', npc: 'jeremy_servil', at: [2616, 3168, 0], items: ['keys', 'helmet', 'armour'] },
    arenaJeremy: { text: 'Talk to Jeremy Servil in the arena; the ogre then comes out of its cage.', npc: 'jeremy_servil_arena', at: [2602, 3154, 0] },
    ogre: { text: 'Kill the ogre in the arena.', npc: 'arena_ogre', at: [2604, 3155, 0], spawned: true, keepAt: true },
    general: { text: 'Talk to General Khazard in the arena. You are thrown in jail.', npc: 'general_khazard', at: [2606, 3154, 0] },
    hengrad: { text: 'Talk to Hengrad in the cell; a guard takes you to fight a scorpion. Kill it, then the bouncer that follows.', npc: 'hengrad', at: [2598, 3142, 0] },
    scorpion: { text: 'Kill the scorpion in the arena.', npc: 'arena_scorpion', at: [2604, 3155, 0], spawned: true, keepAt: true },
    bouncer: { text: 'Kill the bouncer in the arena.', npc: 'arena_bouncer', at: [2604, 3155, 0], spawned: true, keepAt: true },
    generalFight: { text: 'Talk to General Khazard; he lets the Servils go and fights you (killing him is optional).', npc: 'general_khazard', at: [2606, 3154, 0] },
    finish: { text: 'Return to Lady Servil.', npc: 'lady_servil', at: [2566, 3199, 0] },
  },
  stages: {
    0: [[null, 'start']],
    1: [[null, 'chest']],
    2: [[null, 'guard']],
    '3-4': [
      ['have:brew', 'giveBrew'],
      [null, 'brew'],
    ],
    5: [[null, 'jeremy']],
    '6-7': [
      ['seen:ogreOut', 'ogre'],
      [null, 'arenaJeremy'],
    ],
    8: [[null, 'general']],
    9: [
      ['npc:arena_scorpion', 'scorpion'],
      [null, 'hengrad'],
    ],
    10: [[null, 'bouncer']],
    11: [[null, 'generalFight']],
    '12-13': [[null, 'finish']],
  },
  sections: [
    { title: 'Starting off', steps: ['start', 'chest'] },
    { title: 'The keys', steps: ['guard', 'brew', 'giveBrew', 'jeremy'], items: ['helmet', 'armour', 'coins'] },
    { title: 'The arena', steps: ['arenaJeremy', 'ogre', 'general', 'hengrad', 'scorpion', 'bouncer', 'generalFight'] },
    { title: 'Finishing up', steps: ['finish'] },
  ],
  rewards: ['2 Quest Points', '12,175 Attack experience', '2,175 Thieving experience', '1,000 coins'],
};
