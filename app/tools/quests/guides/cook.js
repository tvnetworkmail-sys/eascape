// Cook's Assistant. Based on Quest Helper's CooksAssistant (BSD 2-Clause, (c) 2020 Zoinkwiz),
// EASCape: names are EASCape's where they differ from 274 (see names274.json for the rest)
// changed for 2004: the Cook takes all three ingredients at once.
module.exports = {
  quest: 'cook',
  // ours: %hopper_full, grain in the hopper not yet ground (windmills.rs2)
  vars: { flour: 'flour', hopper: 'hopper_full' },
  difficulty: 'Novice',
  start: "Talk to the Cook in Lumbridge Castle's kitchen.",
  items: {
    egg: { name: 'Egg', obj: 'egg' },
    milk: { name: 'Bucket of milk', obj: 'bucket_milk' },
    flour: { name: 'Pot of flour', obj: 'pot_flour' },
    bucket: { name: 'Bucket', obj: 'bucket_empty' },
    pot: { name: 'Pot', obj: 'pot_empty' },
    grain: { name: 'Grain', obj: 'grain' },
    coins: { name: 'Coins', obj: 'coins', qty: 3, tip: 'For a pot and a bucket, if you have neither' },
  },
  required: ['egg', 'flour', 'milk'],
  recommended: ['coins'],
  zones: {
    millMiddle: [3162, 3302, 3171, 3311, 1],
    millTop: [3162, 3302, 3171, 3311, 2],
  },
  flags: {
    // ours: grain in the hopper, not yet ground (the chat says so without the server)
    grainIn: { on: ['You put the grain in the hopper.'], off: ['The grain slides down the chute'], var: 'var:hopper=1' },
    hopper: { on: ['The grain slides down the chute'], off: ['You fill a pot with the last of the flour in the bin'], var: 'var:flour>=1' },
  },
  steps: {
    start: { text: "Talk to the Cook in Lumbridge Castle's kitchen to start the quest.", npc: 'cook', at: [3209, 3215, 0], options: ["What's wrong?", "Yes, I'll help you."] },
    getBucket: { text: 'Buy a bucket from the Lumbridge General Store.', npc: ['generalshopkeeper1', 'generalassistant1'], at: [3209, 3247, 0], items: ['coins'] },
    getPot: { text: 'Buy a pot from the Lumbridge General Store.', npc: ['generalshopkeeper1', 'generalassistant1'], at: [3209, 3247, 0], items: ['coins'] },
    getEgg: { text: 'Pick up an egg from the chicken farm north of Lumbridge, across the river.', obj: 'egg', at: [3226, 3301, 0] },
    getWheat: { text: 'Pick some wheat in the field north of Lumbridge.', loc: 'wheat', at: [3156, 3297, 0] },
    climbUp: { text: 'Climb the ladder in the mill to the top floor.', loc: 'qip_cook_ladder', at: [3164, 3307, 0], items: ['pot', 'grain'] },
    climbUpMiddle: { text: 'Climb up the ladder again to the top floor.', loc: 'qip_cook_ladder_middle', at: [3164, 3307, 1], items: ['pot', 'grain'], options: ['Climb Up.'] },
    fillHopper: { text: 'Use your grain on the hopper.', loc: 'hopper_lumbridge', at: [3166, 3307, 2], items: ['grain'] },
    operate: { text: 'Pull the hopper controls.', loc: 'hopperlevers1', at: [3166, 3305, 2] },
    climbDown: { text: 'Climb down the ladder to the ground floor.', loc: 'qip_cook_ladder_top', at: [3164, 3307, 2], items: ['pot'] },
    climbDownMiddle: { text: 'Climb down the ladder to the ground floor.', loc: 'qip_cook_ladder_middle', at: [3164, 3307, 1], items: ['pot'], options: ['Climb Down.'] },
    collectFlour: { text: 'Use your pot on the flour bin to collect the flour.', loc: ['millbase_flour', 'millbase'], at: [3166, 3307, 0], items: ['pot'] },
    // EASCape: our cows can't be milked ("Only dairy cows are suitable for milking."); the dairy cow by the gate can
    milkCow: { text: 'Use your bucket on the dairy cow in the field north of the mill.', loc: 'fat_cow', at: [3172, 3317, 0], items: ['bucket'] },
    finish: { text: "Bring the Cook the egg, the milk and the flour.", npc: 'cook', at: [3209, 3215, 0], items: ['egg', 'milk', 'flour'] },
  },
  stages: {
    0: [[null, 'start']],
    1: [
      ['have:egg & have:milk & have:flour', 'finish'],
      ['!have:milk & !have:bucket', 'getBucket'],
      ['!have:flour & !have:pot', 'getPot'],
      ['!have:egg', 'getEgg'],
      ['!have:flour & seen:hopper & in:millTop', 'climbDown'],
      ['!have:flour & seen:hopper & in:millMiddle', 'climbDownMiddle'],
      ['!have:flour & seen:hopper', 'collectFlour'],
      ['!have:flour & seen:grainIn & in:millTop', 'operate'],
      ['!have:flour & have:grain & in:millTop', 'fillHopper'],
      ['!have:flour & have:grain & in:millMiddle | !have:flour & seen:grainIn & in:millMiddle', 'climbUpMiddle'],
      ['!have:flour & have:grain | !have:flour & seen:grainIn', 'climbUp'],
      ['!have:flour', 'getWheat'],
      ['!have:milk', 'milkCow'],
      [null, 'finish'],
    ],
  },
  sections: [
    { title: 'Starting off', steps: ['start', 'getBucket', 'getPot'], items: ['coins'] },
    { title: 'Getting the egg', steps: ['getEgg'] },
    { title: 'Getting the flour', steps: ['getWheat', 'climbUp', 'fillHopper', 'operate', 'climbDown', 'collectFlour'], items: ['pot'] },
    { title: 'Getting the milk', steps: ['milkCow'], items: ['bucket'] },
    { title: 'Finishing up', steps: ['finish'], items: ['egg', 'flour', 'milk'] },
  ],
  rewards: ['1 Quest Point', '300 Cooking experience', "Permission to use the Cook's range"],
};
