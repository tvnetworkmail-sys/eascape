// The Grand Tree. Based on Quest Helper's TheGrandTree (BSD 2-Clause, (c) 2020 Zoinkwiz).
// EASCape: steps, options and positions from our scripts (quest_grandtree: king_narnode,
// glough, charlie, foreman, shipyardworker, femi, anita; hazelmere.rs2, gnome_glider.rs2)
// and maps. The message for the King, the shipyard password (Ka Lu Min), the foreman's
// answers and the twig order (T U Z O on the pillars from west to east) are the ones the
// scripts check for. Which root hides the Daconia rock is random.
module.exports = {
  quest: 'grandtree',
  members: true,
  difficulty: 'Experienced',
  start: 'Talk to King Narnode Shareen in the Grand Tree, Tree Gnome Stronghold.',
  items: {
    bark: { name: 'Bark sample', obj: 'grandtree_barksample', tip: 'King Narnode gives it' },
    book: { name: 'Translation book', obj: 'grandtree_translationbook', tip: 'King Narnode gives it' },
    scroll: { name: "Hazelmere's scroll", obj: 'grandtree_scroll' },
    journal: { name: "Glough's journal", obj: 'grandtree_journal' },
    order: { name: 'Lumber order', obj: 'grandtree_order' },
    key: { name: "Glough's key", obj: 'grandtree_gloughskey', tip: 'Anita gives it' },
    plans: { name: 'Invasion plans', obj: 'grandtree_invasionplans' },
    twigs: { name: 'Twigs', obj: ['grandtree_twigt', 'grandtree_twigu', 'grandtree_twigz', 'grandtree_twigo'], qty: 4, tip: 'King Narnode gives them' },
    rock: { name: 'Daconia rock', obj: 'grandtree_daconiarock' },
  },
  skills: ['25 Agility', 'Able to defeat a Black Demon (level 172)'],
  zones: {
    karamja: [2880, 2944, 3071, 3135, 0],
    outside: [2400, 3300, 2520, 3382, 0],
    under: [2432, 9856, 2495, 9919, 0],
    // ours: inside the shipyard fence (its gate at 2945, 3041-3042) and inside the Stronghold's
    // walls (the gate at 2459, 3383), any floor
    shipyard: [2945, 3015, 3010, 3070, 0],
    stronghold: [2368, 3384, 2500, 3519, 0, 3],
  },
  steps: {
    start: { text: 'Talk to King Narnode Shareen on the ground floor of the Grand Tree.', npc: 'grandtree_narnode', at: [2466, 3497, 0], options: ["You seem worried, what's up?", "I'd be happy to help!"] },
    hazelmere: { text: 'Give the bark sample to Hazelmere on the island east of Yanille.', npc: 'grandtree_hazelmere', at: [2678, 3086, 1], items: ['bark', 'book'] },
    message: { text: "Tell King Narnode what Hazelmere's scroll says (the translation book gives the words).", npc: 'grandtree_narnode', at: [2466, 3497, 0], items: ['scroll'], options: ['I think so!', 'None of the above.', "A man came to me with the King's seal.", 'I gave the man Daconia rocks.', 'And Daconia rocks will kill the tree!'] },
    glough: { text: 'Tell Glough, in his tree house south-east of the Grand Tree, that the rocks were taken.', npc: 'grandtree_glough', at: [2478, 3463, 1] },
    narnode2: { text: 'Talk to King Narnode again.', npc: 'grandtree_narnode', at: [2466, 3497, 0] },
    charlie: { text: 'Talk to Charlie, the prisoner at the top of the Grand Tree.', npc: 'grandtree_charlie', at: [2464, 3495, 3], spawned: true },
    cupboard: { text: "Open and search the cupboard in Glough's house for his journal.", loc: ['grandtree_cupboardclosed', 'grandtree_cupboardopen'], at: [2476, 3465, 1] },
    confront: { text: 'Confront Glough about the journal. You are thrown in jail: talk to Charlie, and the King comes to let you out.', npc: 'grandtree_glough', at: [2478, 3463, 1], items: ['journal'] },
    jail: { text: 'Talk to Charlie or King Narnode at the top of the Grand Tree.', npc: ['grandtree_charlie', 'grandtree_narnode'], at: [2464, 3495, 3], spawned: true },
    glider: { text: 'Ask the glider pilot at the top of the Grand Tree to take you to Karamja.', npc: 'pilot_grand_tree', at: [2464, 3501, 3], options: ['Take me to Karamja please!'] },
    shipyard: { text: 'Go to the shipyard east of the landing site and talk your way past the worker at the gate (password Ka Lu Min).', npc: 'grandtree_shipyardguard', at: [2944, 3040, 0], options: ['Glough sent me.', 'Ka.', 'Lu.', 'Min.'] },
    foreman: { text: 'Talk to the foreman inside the shipyard and answer his questions.', npc: 'grandtree_foreman', at: [2999, 3043, 0], options: ['Sadly his wife is no longer with us!', 'He loves worm holes.', 'Anita.'] },
    femi: { text: 'No path leads out of the shipyard, so teleport out and go back to the Stronghold. The guards won\'t let you in: talk to Femi by the gate to be smuggled in (it costs 1,000 coins if you didn\'t help her with the barrel).', npc: 'grandtree_femi', at: [2459, 3382, 0], options: ["OK then, I'll pay."] },
    charlie2: { text: 'Talk to Charlie at the top of the Grand Tree.', npc: 'grandtree_charlie', at: [2464, 3495, 3], spawned: true },
    anita: { text: "Talk to Anita, Glough's girlfriend, in her tree house in the north-west of the Stronghold, for Glough's key.", npc: 'grandtree_anita', at: [2390, 3514, 1] },
    chest: { text: "Use the key on the chest in Glough's house for the invasion plans.", loc: 'grandtree_chestclosed', at: [2482, 3462, 1], items: ['key'] },
    plans: { text: 'Give the invasion plans to King Narnode.', npc: 'grandtree_narnode', at: [2466, 3497, 0], items: ['plans'] },
    pillars: { text: "Climb to the top of Glough's tree house and put the twigs on the pillars from west to east: T, U, Z, O.", loc: ['grandtree_pillart', 'grandtree_pillaru', 'grandtree_pillarz', 'grandtree_pillaro'], at: [2485, 3467, 2], items: ['twigs'] },
    trapdoor: { text: 'Go down the trapdoor and kill the black demon.', loc: 'grandtree_trapdoorclosed', at: [2487, 3464, 2] },
    narnode3: { text: 'Talk to King Narnode in the tunnels under the Grand Tree.', npc: 'grandtree_narnode', at: [2464, 9897, 0] },
    roots: { text: 'Search the roots in the tunnels under the Grand Tree until you find the Daconia rock, then give it to King Narnode.', npc: 'grandtree_narnode', at: [2464, 9897, 0] },
  },
  stages: {
    0: [[null, 'start']],
    10: [[null, 'hazelmere']],
    20: [[null, 'message']],
    30: [[null, 'glough']],
    40: [[null, 'narnode2']],
    50: [[null, 'charlie']],
    60: [[null, 'cupboard']],
    70: [
      ['level:3', 'jail'],
      [null, 'confront'],
    ],
    80: [
      ['in:shipyard', 'foreman'],
      ['in:karamja', 'shipyard'],
      [null, 'glider'],
    ],
    90: [
      ['in:stronghold', 'charlie2'],
      [null, 'femi'],
    ],
    100: [
      ['have:key', 'chest'],
      [null, 'anita'],
    ],
    110: [[null, 'plans']],
    120: [[null, 'pillars']],
    130: [[null, 'trapdoor']],
    140: [[null, 'narnode3']],
    150: [[null, 'roots']],
  },
  sections: [
    { title: 'Starting off', steps: ['start', 'hazelmere', 'message', 'glough', 'narnode2'] },
    { title: 'Glough', steps: ['charlie', 'cupboard', 'confront', 'jail'] },
    { title: 'Karamja', steps: ['glider', 'shipyard', 'foreman', 'femi', 'charlie2'] },
    { title: 'The invasion', steps: ['anita', 'chest', 'plans', 'pillars', 'trapdoor', 'narnode3', 'roots'] },
  ],
  rewards: ['5 Quest Points', '18,400 Attack experience', '7,900 Agility experience', '2,150 Magic experience', 'Use of the gnome gliders'],
};
