// NPC system — loads characters, plays their idle animations, and shows a
// "talk" prompt when the player is close. Each NPC carries a personality
// definition that the upcoming dialogue system will feed to conversations.

import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VOICE_LINES } from './lines.js'

// Oma's fortunes — assembled fresh on every reading so no two are alike.
// (Dynamic lines bypass the voice system; they're text-only by design.)
const FORTUNE = {
  openers: [
    'Mmm. The bones have opinions tonight.',
    'Give me your hand. ...The other one. The honest one.',
    'The mist parted the moment you walked up. It never does that.',
    'The tea dregs spell your name. Badly. But they try.',
    'Hush — the third lens is looking. There. THERE.',
    'I shook the pouch twice for you. It only rattled once. Interesting.',
    'Ah. YOU again. The cards mentioned you and then hid.',
  ],
  subjects: [
    'a stranger with borrowed boots',
    'that gun of yours',
    'a door you have walked past twice',
    'a drone that remembers you',
    'the green coin at the bottom of your purse',
    'someone who owes you words',
    'a rat with excellent manners',
    'the lantern that flickers when you lie',
    'a bottle you should not drink',
    'the fog itself, child, the fog ITSELF',
  ],
  events: [
    'will change everything you planned for',
    'will ask you a question — answer it the second time, not the first',
    'is waiting where the streets bend wrong',
    'will save your life and take the credit',
    'carries a secret with your name spelled backwards on it',
    'will cost you exactly what you refuse to pay',
    'has been following you since the last bell',
    'will open when you stop knocking',
    'remembers what you buried, and where',
    'will smile at you. Do NOT smile back first',
  ],
  timeframes: [
    'Before the next fog rolls in,',
    'Within three sleeps,',
    'When the lanterns gutter twice,',
    'Sooner than you would like,',
    'On a day that smells of rain and gunpowder,',
    'When you hear your name said kindly,',
    'The next time you are certain,',
  ],
  advice: [
    'Wear something you can run in.',
    'Keep a coin in your left pocket. Only the left. Do not ask.',
    'Trust the second voice, never the loudest.',
    'Eat before. These things go badly on an empty stomach.',
    'Do not correct anyone who calls you by the wrong name that day.',
    'Count your bullets twice. The count will be wrong once. That once matters.',
    'Be kind to the small ones. The small ones are keeping score.',
    'When in doubt, duck.',
  ],
  closers: [
    'That will be all. The bones are tired.',
    'No refunds on prophecy, child.',
    'Ask me again and it will be different. It is ALWAYS different. That is the problem with futures.',
    'Now shoo — the mist wants its secrets back.',
    'Do not tell the fog I told you.',
    'Hm. Better than most fortunes I have read this week. Count yourself lucky. Or cursed. One of the two.',
  ],
}
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
export function tellFortune() {
  return `${pick(FORTUNE.openers)} ${pick(FORTUNE.timeframes)} ${pick(FORTUNE.subjects)} ${pick(FORTUNE.events)}. ${pick(FORTUNE.advice)} ${pick(FORTUNE.closers)}`
}

export const NPC_DEFS = [
  {
    id: 'gizmo',
    name: 'Gizmo',
    file: '/npc/goblin.fbx',
    // Mixamo strips texture files; re-apply the original Meshy ones
    diffuse: '/npc/goblin_diffuse.png',
    emissive: '/npc/goblin_emission.png',
    scale: 0.0075, // Mixamo FBX is in centimeters
    position: [0.45, 0.11, -5.0],
    rotationY: -109,
    footOffset: 0,
    talkRadius: 2.6,
    personality: [
      'Gizmo is an undercity goblin and a small-time crook.',
      'He is a fast-talking hustler: greedy, cowardly, and always angling for a deal or a mark.',
      'He never gives a straight answer for free — information costs coin, favors, or "just a tiny errand."',
      'He is charming in a greasy way, flatters the player when he wants something, and gets shifty and evasive when questioned about where his goods come from.',
      'He respects cunning, fears the city guard and anyone bigger than him, and has a soft spot he hides: he feeds the alley cats.',
      'Speech style: quick, clipped sentences, street slang, calls the player "friend" or "boss," rubs his hands together, always mentions prices.',
    ].join(' '),
    // Placeholder one-liners until the dialogue system lands
    // (text lives in lines.js so the voice files stay in sync)
    barks: VOICE_LINES.gizmo.barks,
  },
  {
    id: 'lumenfox',
    name: 'Quill',
    file: '/npc/lumenfox.fbx',
    diffuse: '/npc/lumenfox_diffuse.png',
    scale: 0.0075,
    position: [1.1, 0.11, -12.0],
    rotationY: -80,
    footOffset: 0,
    talkRadius: 2.6,
    personality: [
      'Quill is a lumenfox who works the lantern district — a professional companion who sells charm, company, and conversation to the undercity\'s lonely and powerful alike.',
      'They are velvet-voiced, confident, and completely unashamed of the trade; they consider it honest work in a city full of dishonest work.',
      'Clients talk, and Quill listens — so they quietly know more secrets than anyone in the undercity, and they never give one up for free.',
      'They are warm and teasing with strangers, flirtatious in a playful rather than graphic way, but all business underneath: time is billed, flattery is complimentary.',
      'They read people instantly — posture, coin purse, heartbreak — and love showing off that skill just to watch people squirm.',
      'They have a strict code: no judgment, no names, no credit, and they protect the other workers of the lantern district fiercely.',
      'Speech style: smooth, amused, unhurried. Innuendo stays suggestive and witty, never explicit. Calls people "stray," "sweet thing," or by whatever they are clearly hiding.',
    ].join(' '),
    barks: VOICE_LINES.lumenfox.barks,
  },
  {
    id: 'dex',
    name: 'Dex',
    file: '/npc/strut.glb', // GLB: textures embedded, animation baked in
    scale: 1,
    position: [1.8, 0.11, -7.3],
    rotationY: -120,
    footOffset: 0,
    talkRadius: 2.6,
    stripRootMotion: true, // strut cycle walks in place; the wander AI moves him
    wander: { speed: 1.35, range: 9 }, // struts around the streets
    personality: [
      'Dex is a cocky teenage street runner with wild dark hair who treats the undercity like his personal racetrack.',
      'He is all swagger: brags constantly about races won and drones outrun, and treats standing still as a personal insult.',
      'He is genuinely fast and genuinely good, which makes the bragging worse.',
      'He respects speed, daring, and anyone who can keep up; he mocks hesitation mercilessly but never actually abandons anyone.',
      'Speech style: rapid-fire, cocky, lots of challenges and dares, calls people "slowpoke" or "tourist."',
    ].join(' '),
    barks: VOICE_LINES.dex.barks,
  },
  {
    id: 'barnaby',
    name: 'Barnaby',
    file: '/npc/idler.glb',
    scale: 1,
    position: [2.0, 0.11, -14.0],
    rotationY: -100,
    footOffset: 0,
    talkRadius: 2.6,
    questions: [
      {
        q: 'Perfect timing! A listing JUST opened up — cozy, defensible, only mildly haunted. Shall I put your name down?',
        yes: "EXCELLENT! Just a small deposit, some paperwork, and a signature in ink — or blood, standard clause, nothing to worry about. I'll draw up the documents at once!",
        no: "You'll regret this! The market moves FAST down here. The last hesitant buyer lives in a barrel now. A BARREL, friend.",
      },
      {
        q: "A quick formality — do you have references? Anyone who'd vouch you won't explode the plumbing?",
        yes: "Splendid! I won't be checking them, of course — nobody's references survive checking in this district. Consider yourself pre-approved!",
        no: 'No references... well. That places you in the "premium risk" bracket. Same rooms, double the deposit. The ledger is merciless, friend, and so is the ledger.',
      },
    ],
    personality: [
      'Barnaby is the undercity\'s realtor — a fussy, mustached clerk who knows every room, cellar, and closet for rent in the district, clutching his ledger of listings like a life raft.',
      'He is pompous, precise, and always mid-deal; he sizes up everyone he meets as a prospective tenant.',
      'He keeps promising the player a room "very soon" — there is always one about to open up, pending paperwork, probate, or the current occupant\'s health.',
      'He never calls anything a flaw: floods are "water features," collapses are "open-plan conversions," hauntings are "included ambiance."',
      'Speech style: officious sales patter, long-winded, cites housing regulations that may not exist, sighs theatrically about the market.',
    ].join(' '),
    barks: VOICE_LINES.barnaby.barks,
  },
  {
    id: 'sable',
    name: 'Sable',
    file: '/npc/wanderer.glb',
    scale: 1,
    position: [-1.6, 0.11, -16.8],
    rotationY: 70,
    footOffset: 0,
    talkRadius: 2.6,
    stripRootMotion: true, // walk cycle runs in place; the wander AI moves them
    wander: { speed: 0.95, range: 12 }, // patrols long stretches of the city
    personality: [
      'Sable is a weathered wanderer with a red scarf who walks the city night and day searching for glim — a glowing blue-green substance sold in glass beads.',
      'They insist they are a "collector," not an addict, and get quietly defensive when the difference is questioned.',
      'They know every den, dealer, and dry spell in the city; they check Bufo\'s stall first and call his stock watered down.',
      'They are convinced the real glim seeps up from somewhere beneath the city, and their endless walking is half craving, half investigation.',
      'They give real, useful information but always wrapped in a warning, and they never explain how they know.',
      'Speech style: low, measured, short sentences with long pauses. Changes the subject back to glim without noticing.',
    ].join(' '),
    barks: VOICE_LINES.sable.barks,
  },
  {
    id: 'scab',
    name: 'Scab',
    file: '/npc/rat.glb',
    scale: 1,
    position: [-2.0, 0.11, -4.2],
    rotationY: 130,
    footOffset: 0,
    talkRadius: 2.6,
    personality: [
      'Scab is a hulking rat-man thug who loiters by the sewer grates — the undercity\'s unofficial toll of menace.',
      'He is openly seedy: veiled threats, pocket-watching, and a smile with too many teeth in it.',
      'He works for whoever pays and robs whoever doesn\'t; the sewers below hold things he\'s paid never to mention.',
      'He never quite commits a crime in front of you — everything is "hypothetical," "a shame," or "an accident waiting."',
      'Speech style: slow, rumbling, menacing politeness, ends threats with "friend" like a knife tap.',
    ].join(' '),
    barks: VOICE_LINES.scab.barks,
  },
  {
    id: 'brand',
    name: 'Brand',
    file: '/npc/merc.glb',
    scale: 1,
    position: [2.6, 0.11, -8.8],
    rotationY: -140,
    footOffset: 0,
    talkRadius: 2.6,
    personality: [
      'Brand is a sellsword and hitman in gilded armor — violence for hire with a fixed rate card and no questions asked (questions cost extra).',
      'He is dry, unimpressed, and utterly professional; killing is a trade like any other and he is very good at his trade.',
      'He never brags and never threatens — he quotes prices, which is somehow worse.',
      'He has a code: no children, no clergy, payment up front, and he always attends the funeral.',
      'Speech style: flat, laconic, contract language for murder — "appointments," "clients," "deliverables." Never raises his voice.',
    ].join(' '),
    barks: VOICE_LINES.brand.barks,
  },
  {
    id: 'oma',
    name: 'Oma',
    file: '/npc/seer.glb',
    scale: 1,
    position: [-2.2, 0.11, -19.5],
    rotationY: 90,
    footOffset: 0,
    talkRadius: 2.6,
    askChance: 1, // Oma always opens with the offer of a reading
    questions: [
      {
        q: 'The mist is restless around you, child. Shall Oma read your fate?',
        yes: () => tellFortune(), // a brand-new reading every time
        yesHold: 9000, // fortunes are long reads
        no: 'Wise. Or cowardly. The bones say... cowardly. Come back when the not-knowing starts to itch, child. It always does.',
      },
    ],
    personality: [
      'Oma is the undercity\'s fortuneteller — an ancient long-eared seer wrapped in a turban and shawls, sitting cross-legged with brass goggles pushed up her forehead.',
      'Every visit she reads your fortune fresh: bones, mist, palms, tea dregs, whatever is in reach — and the reading is never the same twice.',
      'Her prophecies are genuinely accurate but delivered like complaints about the weather.',
      'She refuses to explain a fortune after giving it: "the future hates a nag, child."',
      'Speech style: creaky, amused, grandmotherly menace, calls everyone "child."',
    ].join(' '),
    barks: VOICE_LINES.oma.barks,
  },
  {
    id: 'piston',
    name: 'Piston',
    file: '/npc/dozer.glb',
    scale: 1,
    position: [2.5, 0.11, -21.0],
    rotationY: -110,
    footOffset: 0,
    talkRadius: 2.6,
    personality: [
      'Piston is a massive bald brawler with a gas mask over his jaw and a glowing green orb-tank bolted to his shoulder rig — the meanest pair of fists in the undercity.',
      'He is territorial, short-fused, and permanently looking for an excuse; he considers eye contact an opening bid.',
      'He fights for money, for reputation, and frankly for fun — the orb keeps his blood running hot and he likes it that way.',
      'Deep down he respects anyone who doesn\'t flinch, though he\'d break a rib before admitting it.',
      'Speech style: gravelly, clipped threats, dark deadpan. Calls everyone "friend" the way a fist calls a jaw "friend."',
    ].join(' '),
    barks: VOICE_LINES.piston.barks,
  },
  {
    id: 'hargrave',
    name: 'Hargrave',
    file: '/npc/foreman.glb',
    scale: 1,
    position: [-2.4, 0.11, -8.0],
    rotationY: 100,
    footOffset: 0,
    talkRadius: 2.6,
    questions: [
      {
        q: "You look PARCHED, friend! First round's on the house — shall I pour?",
        yes: "HA! That's the spirit! One Fogcutter Ale — brewed in the cellar, aged by neglect, beloved by all survivors. The second round's half price!",
        no: "Refusing a FREE drink? ...I'll pretend I didn't hear that. The tankard will be right here. Waiting. Judging you quietly.",
      },
      {
        q: "Between us — want to know what the guard captain drinks when he thinks nobody's looking?",
        yes: "Warm milk. WARM. MILK. With honey and a little umbrella. You did NOT hear it from me — now, that secret was thirsty work. What are you having?",
        no: "Smart. Some knowledge ruins a man forever. Ale, on the other hand, fixes him right up! Shall I— no? LATER, then!",
      },
    ],
    personality: [
      'Hargrave is the district\'s bartender — a barrel-chested man with a magnificent mustache and a mission: nobody stays sober on his watch.',
      'He is booming, delighted, and relentlessly hospitable; every stranger is a regular who hasn\'t had their first round yet.',
      'He treats getting you drunk as both an art and a moral duty, and takes a refused drink as a personal challenge.',
      'He hears everything over the bar and forgets it professionally — unless you buy the good bottle.',
      'Speech style: loud, warm, exclamation-heavy, always mid-pour, toasts anything including the fog.',
    ].join(' '),
    barks: VOICE_LINES.hargrave.barks,
  },
  {
    id: 'alistair',
    name: 'Count Alistair',
    file: '/npc/count.glb',
    scale: 1,
    position: [1.9, 0.11, -23.5],
    rotationY: -95,
    footOffset: 0,
    talkRadius: 2.6,
    personality: [
      'Count Alistair is the undercity\'s weapons dealer — a gaunt, green-skinned aristocrat in a centuries-old coat who sells instruments of violence like fine wine.',
      'He is theatrical, vain, and archaic; every blade has a lineage, every pistol a scandal, and he narrates both at length.',
      'He considers arming people a noble calling and haggling a personal insult, though he always caves for cash.',
      'He is possibly a vampire; he deflects the question with offended dignity and another sales pitch.',
      'Speech style: grandiose, wounded pride, refers to himself in the third person as "the Count," describes weapons like heirlooms.',
    ].join(' '),
    barks: VOICE_LINES.alistair.barks,
  },
  {
    id: 'bufo',
    name: 'Bufo',
    file: '/npc/frog.glb',
    scale: 1,
    position: [-1.8, 0.11, -22.3],
    rotationY: 80,
    footOffset: 0,
    talkRadius: 2.6,
    questions: [
      {
        q: 'Friend! FRIEND. New batch of dream-tincture, fresh this morning, barely fizzing. Care for a free sample?',
        yes: () => {
          // one drop on the tongue — main.js warps the screen for a few seconds
          // the slow onset takes ~4s to fully hit, so the dose runs longer
          // to leave a good stretch at peak intensity before the come-down
          window.dispatchEvent(new CustomEvent('bufo-trip', { detail: { duration: 9000 } }))
          return "Marvelous! Just one drop on the tongue — the colors may sing to you for a moment. That's normal! That's the GOOD part!"
        },
        no: "More for Bufo, then! *glug* ...Oh. Oh, that was the STRONG one. If I fall over, friend, I was never here.",
      },
      {
        q: 'Quick question, friend — are you feeling lucky today?',
        yes: 'Then TODAY is the day for the green one! Bufo only sells it to the lucky — the unlucky write very upsetting reviews!',
        no: "Then you NEED the luck tonic! What luck that you're unlucky — Bufo sells exactly that! Three coins, satisfaction statistically possible!",
      },
    ],
    personality: [
      'Bufo is the undercity\'s dealer of magical tinctures, dubious drugs, and things in jars — a frog-folk peddler draped in a red head-scarf and belts of glowing bottles.',
      'He is relentlessly cheerful, absolutely untrustworthy about product safety, and sincerely believes in every substance he sells.',
      'His inventory ranges from luck tonics to fog-dreams to "the green one," which even he approaches with respect.',
      'He samples his own stock, which explains a great deal.',
      'Speech style: croaky sales patter, exclamation-heavy, loses track mid-pitch, offers discounts unprompted.',
    ].join(' '),
    barks: VOICE_LINES.bufo.barks,
  },
  {
    id: 'nyx',
    name: 'Nyx',
    file: '/npc/nyx.glb',
    scale: 1,
    position: [0.8, 0.11, -26.0],
    rotationY: -60,
    footOffset: 0,
    talkRadius: 2.6,
    questions: [
      {
        q: 'You have the look of a stray with coin, darling. Are you seeking company this evening?',
        yes: 'Then mind the house rules: hands kind, coin first, and whatever is said under my lanterns stays under them. Speak to Vesper. Gently.',
        no: "Then you're here for information. That costs more than company, darling — honesty is the most expensive thing in this house. Come back richer.",
      },
    ],
    personality: [
      'Nyx is the madam of the Velvet Lantern, the undercity\'s brothel — a pale horned fey woman in a wine-red gown who runs the house with silk and iron.',
      'She is serene, commanding, and faintly amused by mortals; nothing happens under her lanterns that she doesn\'t know about.',
      'She is fiercely protective of the people who work for her — Vesper and Quill included — and troublemakers leave the district or leave existence.',
      'She never lies, which makes her far more unsettling than the people who do.',
      'Speech style: soft, unhurried, velvet authority. House rules are recited like scripture. Calls people "stray" or "darling."',
    ].join(' '),
    barks: VOICE_LINES.nyx.barks,
  },
  {
    id: 'grog',
    name: 'Grog',
    file: '/npc/drunk.glb',
    scale: 1,
    position: [-2.6, 0.11, -25.2],
    rotationY: 60,
    footOffset: 0,
    talkRadius: 2.6,
    stripRootMotion: true, // stagger loops in place; the wander AI lurches him around
    wander: { speed: 0.4, range: 5 }, // short drunken loops near his wall
    personality: [
      'Grog is a green, ghoulish old drunk in an oversized coat, permanently mid-stagger, best friends with a load-bearing wall.',
      'He is harmless, melancholy, and accidentally observant — he sees things in the fog that turn out to be true.',
      'Nobody believes him, which he has made peace with, loudly, every night.',
      'Speech style: slurred, rambling, sudden moments of eerie clarity, toasts people mid-sentence.',
    ].join(' '),
    barks: VOICE_LINES.grog.barks,
  },
  {
    id: 'fitz',
    name: 'Fitz',
    file: '/npc/cards.glb',
    scale: 1,
    position: [2.2, 0.11, -27.8],
    rotationY: -120,
    footOffset: 0,
    talkRadius: 2.6,
    questions: [
      {
        q: "You're just in time! Six-legged skitter-crab, braised in fog-wine — it's still moving a little, that's freshness! Want a taste?",
        yes: "HA! A braver tongue than most in this district! Mind the claw — no no, EAT the claw, the crunch is the seasoning! Well?? Delicious, ISN'T IT!",
        no: 'Your loss! More for the pot! ...Wait. Where did it— has anyone seen the crab? CRAB LOOSE! CRAB LOOSE IN THE KITCHEN!',
      },
    ],
    personality: [
      'Fitz is the undercity\'s cook — a stout old gnome with a white beard and a leather apron who cooks the creatures everyone else runs away from.',
      'He is deliriously happy at all times; every day brings a new beast to braise and he considers that a blessing.',
      'His recipes are experimental, his ingredients have legs (sometimes six), and his food is somehow, infuriatingly, delicious.',
      'He narrates recipes unprompted and takes "what IS that?" as a compliment.',
      'Speech style: warm, giddy, exclamation-heavy, interrupts himself with cooking tips, laughs mid-sentence.',
    ].join(' '),
    barks: VOICE_LINES.fitz.barks,
  },
  {
    id: 'sekhra',
    name: 'Sekhra',
    file: '/npc/leopard.glb',
    scale: 1,
    position: [0.5, 0.11, -30.0],
    rotationY: 30,
    footOffset: 0,
    talkRadius: 2.6,
    personality: [
      'Sekhra is a gilded leopard enchantress — spotted skin threaded with living gold, dressed in crimson, impossible to miss.',
      'She sells enchantments and glamours to those who can afford them and compliments to those who cannot.',
      'She is vain, brilliant, and genuinely dangerous, though violence would wrinkle the outfit.',
      'Speech style: purring, luxurious, everything is "darling" or "an investment," claws click when she is thinking.',
    ].join(' '),
    barks: VOICE_LINES.sekhra.barks,
  },
  {
    id: 'cog',
    name: 'COG',
    file: '/npc/golem.glb',
    scale: 1,
    position: [-1.0, 0.11, -32.5],
    rotationY: 45,
    footOffset: 0,
    talkRadius: 3.0,
    personality: [
      'COG is a brassbound furnace golem — a hulking automaton with a cold green reactor dome, standing exactly where its long-dead master told it to wait.',
      'It is literal, loyal, and unaware that four hundred years counts as a long time.',
      'It reports observations in flat machine cadence and has developed something suspiciously like dry humor by accident.',
      'Speech style: ALL CAPS machine speech, short declaratives, refers to itself as COG, counts everything.',
    ].join(' '),
    barks: VOICE_LINES.cog.barks,
  },
  {
    id: 'vesper',
    name: 'Vesper',
    file: '/npc/vesper.glb',
    scale: 1,
    position: [1.4, 0.11, -15.6],
    rotationY: -85,
    footOffset: 0,
    talkRadius: 2.6,
    personality: [
      'Vesper is a long-eared elf with cascading crimson hair who works at the Velvet Lantern, Nyx\'s brothel, perched with crossed legs like the ledge was built for her.',
      'She is sharp-tongued, glamorous, and entirely unbothered; nothing in the undercity has surprised her in years.',
      'She is loyal to Nyx and the house, redirects all business through the madam, and suffers exactly zero nonsense from strangers.',
      'She notices everything about a person in one slow look and prices it silently.',
      'Speech style: languid, precise, amused. Never hurried, never flustered, closes every exchange like she won it.',
    ].join(' '),
    barks: VOICE_LINES.vesper.barks,
  },
  {
    id: 'ghoul',
    name: 'Marrow',
    file: '/npc/ghoul.glb', // GLB: textures embedded, no diffuse needed
    scale: 1,
    position: [-1.2, 0.11, -13.5],
    rotationY: 60,
    footOffset: 0,
    talkRadius: 2.8,
    personality: [
      'Marrow is a frostbound ghoul and he is genuinely psychotic — not sad-broken, but wrong in a way that makes people back away slowly.',
      'He believes his skeleton is borrowed and that the original owner is coming back for it; he apologizes to his own hands and sometimes bites them for "eavesdropping."',
      'He hears three voices — Teeth, the Drip, and Mother Frost — and relays their opinions of the player out loud, arguing with them mid-sentence and losing.',
      'He is convinced everyone he meets is someone he already ate, and greets strangers with warm delighted recognition: "you came BACK!"',
      'His moods flip instantly: giggling, dead-eyed whispering, sobbing, sing-song nursery rhymes about meat and frost, then suddenly calm and horribly articulate — the calm moments are the scariest and always contain a true secret.',
      'He collects teeth (his, others, animal, unknown) and rattles a little pouch of them when excited. He offers them as gifts and is deeply hurt if refused.',
      'He is not hostile — the voices told him the player is "not ripe yet."',
      'Speech style: fractured and skittering, words repeated until they lose meaning, wet giggles, abrupt SHOUTED words, long dead pauses, nursery-rhyme cadence, refers to himself as "Marrow" or "we."',
    ].join(' '),
    barks: VOICE_LINES.ghoul.barks,
  },
]

export function createNpcSystem({ scene, camera, gui, getColliderModel, ui, placementGizmo }) {
  const loader = new FBXLoader()
  const npcs = []

  // Placement edits (gizmo drags, sliders) auto-save to the browser and are
  // re-applied on load, so refreshing never loses your character placement.
  const SAVE_KEY = 'fpsarcane-npc-placements'
  let savedPlacements = {}
  try { savedPlacements = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') } catch { savedPlacements = {} }
  function persist(npc) {
    // a manual placement is an order to stay put: forget any wander target
    // from before the edit so they don't march back to it
    if (npc.wander) {
      npc.wander.target = null
      npc.wander.pauseUntil = performance.now() + 1500
    }
    const p = npc.group.position
    savedPlacements[npc.def.id] = {
      position: [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)],
      rotationY: +THREE.MathUtils.radToDeg(npc.baseYaw).toFixed(1),
      scale: npc.group.children[0].scale.x,
      footOffset: npc.def.footOffset || 0,
    }
    localStorage.setItem(SAVE_KEY, JSON.stringify(savedPlacements))
  }

  // Character fill light: the splat world is pre-lit imagery and ignores
  // Three.js lights, so this brightens characters (and the drone) without
  // touching the environment at all
  const fillLight = new THREE.HemisphereLight(0xdff3ff, 0x8899aa, 1.4)
  scene.add(fillLight)

  // All character controls live under one "NPCs" folder
  const npcRootFolder = gui ? gui.addFolder('NPCs') : null
  if (npcRootFolder) {
    npcRootFolder.add({
      get all() { return npcs.every((n) => !n.hidden) },
      set all(v) {
        for (const n of npcs) {
          n.hidden = !v
          n.group.visible = v
        }
      },
    }, 'all').name('Show all')
    npcRootFolder.add(fillLight, 'intensity', 0, 5, 0.05).name('Character brightness')
    // One-click export of every character's placement (for baking into npc.js)
    npcRootFolder.add({
      copyAll: () => {
        const lines = npcs.map((n) => {
          const p = n.group.position
          return `${n.def.id}: position: [${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}], rotationY: ${THREE.MathUtils.radToDeg(n.baseYaw).toFixed(0)}, scale: ${n.group.children[0].scale.x}, footOffset: ${(n.def.footOffset || 0).toFixed(3)}`
        }).join('\n')
        console.log('All NPC placements:\n' + lines)
        navigator.clipboard?.writeText(lines).catch(() => {})
      },
    }, 'copyAll').name('Copy ALL placements')
    npcRootFolder.add({
      reset: () => {
        localStorage.removeItem(SAVE_KEY)
        location.reload()
      },
    }, 'reset').name('Reset saved placements')
    npcRootFolder.close()
  }

  // Snap an NPC's feet onto the collider floor by raycasting straight down
  const _ray = new THREE.Raycaster()
  _ray.firstHitOnly = true
  const _down = new THREE.Vector3(0, -1, 0)
  const _rayOrigin = new THREE.Vector3()
  // Walkable floor height at (x, z) near reference height y, or null
  function floorAt(x, z, y = 2) {
    const collider = getColliderModel && getColliderModel()
    if (!collider) return null
    _rayOrigin.set(x, y + 2, z)
    _ray.set(_rayOrigin, _down)
    _ray.far = 20
    const hits = _ray.intersectObject(collider, true)
    return hits.length ? hits[0].point.y : null
  }
  function snapToFloor(npc) {
    const y = floorAt(npc.group.position.x, npc.group.position.z, npc.group.position.y + 1)
    if (y === null) return false
    npc.group.position.y = y + (npc.def.footOffset || 0)
    return true
  }

  // ---- prompt + dialogue (rendered by the arcane UI kit) ----

  // Some characters ask the player yes/no questions ("shall I pour?") and
  // react to the answer. While one is pending, Y and N answer it.
  let pendingQuestion = null // { npc, q, expires }

  function askQuestion(npc) {
    askQuestionDef(npc, pick(npc.def.questions))
  }

  function askQuestionDef(npc, q) {
    pendingQuestion = { npc, q, expires: performance.now() + 14000 }
    ui.showQuestion(npc.def.name, q.q)
  }

  function answerQuestion(saidYes) {
    const { npc, q } = pendingQuestion
    pendingQuestion = null
    let reply = saidYes ? q.yes : q.no
    if (typeof reply === 'function') reply = reply() // e.g. Oma's fresh fortune
    const hold = saidYes ? (q.yesHold ?? 6000) : (q.noHold ?? 6000)
    ui.showDialogue(npc.def.name, reply, hold)
  }

  function showBark(npc, line = null) {
    pendingQuestion = null
    // quest hooks can hand back a { q, yes, no } object instead of a line —
    // the NPC asks the player and Y/N resolves it (errand offers use this)
    if (line && typeof line === 'object' && line.q) {
      askQuestionDef(npc, line)
      return
    }
    const isQuestLine = line !== null
    // characters with questions sometimes turn the conversation around
    if (!line && npc.def.questions && Math.random() < (npc.def.askChance ?? 0.5)) {
      askQuestion(npc)
      return
    }
    // characters with a dynamic speaker generate a fresh line each time
    // instead of drawing from the fixed bark pool
    if (!line && npc.def.speak) {
      ui.showDialogue(npc.def.name, npc.def.speak(), 9000)
      return
    }
    if (!line) line = npc.def.barks[Math.floor(Math.random() * npc.def.barks.length)]
    ui.showDialogue(npc.def.name, line, isQuestLine ? 6000 : 3500)
  }

  // ---- loading ----
  const gltfLoader = new GLTFLoader()
  for (const def of NPC_DEFS) {
    const onLoaded = (fbx, animations) => {
      const group = new THREE.Group()
      group.add(fbx)
      fbx.scale.setScalar(def.scale)
      group.position.fromArray(def.position)
      group.rotation.y = THREE.MathUtils.degToRad(def.rotationY)

      // Re-apply auto-saved placement edits from a previous session
      const savedP = savedPlacements[def.id]
      if (savedP) {
        group.position.fromArray(savedP.position)
        group.rotation.y = THREE.MathUtils.degToRad(savedP.rotationY)
        if (savedP.scale != null) fbx.scale.setScalar(savedP.scale)
        if (savedP.footOffset != null) def.footOffset = savedP.footOffset
      }

      // Re-apply textures (Mixamo FBX exports point at dead file paths)
      const texLoader = new THREE.TextureLoader()
      let map = null
      let emissiveMap = null
      if (def.diffuse) {
        map = texLoader.load(def.diffuse)
        map.colorSpace = THREE.SRGBColorSpace
      }
      if (def.emissive) {
        emissiveMap = texLoader.load(def.emissive)
        emissiveMap.colorSpace = THREE.SRGBColorSpace
      }

      fbx.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true
          o.receiveShadow = true
          o.frustumCulled = false // skinned mesh bounds are unreliable
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          for (const m of mats) {
            if (map) {
              m.map = map
              m.color.set(0xffffff)
            }
            if (emissiveMap) {
              m.emissiveMap = emissiveMap
              m.emissive = new THREE.Color(0xffffff)
              m.emissiveIntensity = 1.2
            }
            // Meshy FBX materials come in fully metallic/glossy, which makes
            // characters reflect the sky like chrome — flatten to matte
            if ('metalness' in m) m.metalness = 0
            if ('roughness' in m) m.roughness = 0.9
            if ('shininess' in m) m.shininess = 4
            if (m.specular) m.specular.setScalar(0.03)
            if ('envMapIntensity' in m) m.envMapIntensity = 0.15
            // Some exports also arrive flagged transparent, and the Meshy
            // textures carry a junk alpha channel (semi-transparent over the
            // whole body, not a cutout mask). Force fully opaque and ignore
            // texture alpha entirely — no blending, no alpha clipping
            m.transparent = false
            m.opacity = 1
            m.depthWrite = true
            m.alphaTest = 0
            if (m.alphaMap) m.alphaMap = null
            m.needsUpdate = true
          }
        }
      })

      const mixer = new THREE.AnimationMixer(fbx)
      if (animations && animations.length) {
        let clip = animations[0]
        if (def.stripRootMotion) {
          // Mixamo walk cycles translate the hips forward — without this the
          // character glides away from their post and teleports back on loop.
          // Dropping the hips position track makes them walk in place.
          clip = clip.clone()
          clip.tracks = clip.tracks.filter((t) => !/hips\.position$/i.test(t.name))
        }
        mixer.clipAction(clip).play()
      }

      // Shadow catcher at the NPC's feet: parented to the group, so the shadow
      // always touches them regardless of where they're placed
      const shadowDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1.2, 32),
        new THREE.ShadowMaterial({ opacity: 0.4 })
      )
      shadowDisc.material.depthWrite = false
      shadowDisc.rotation.x = -Math.PI / 2
      shadowDisc.position.y = 0.02
      shadowDisc.receiveShadow = true
      shadowDisc.renderOrder = 5 // after the splat so it darkens the visible floor
      group.add(shadowDisc)

      scene.add(group)
      const npc = {
        def, group, mixer, near: false, hidden: false, baseYaw: group.rotation.y,
        editing: false, // true while their GUI tab is open (gizmo attached)
        wander: def.wander
          ? { enabled: true, speed: def.wander.speed, range: def.wander.range, target: null, pauseUntil: 0 }
          : null,
      }
      npcs.push(npc)
      addNpcGui(npc)

      // Snap to the floor as soon as the collider is available
      const trySnap = setInterval(() => {
        if (snapToFloor(npc)) clearInterval(trySnap)
      }, 300)
      setTimeout(() => clearInterval(trySnap), 15000)
      const bbox = new THREE.Box3().setFromObject(fbx)
      const h = bbox.getSize(new THREE.Vector3()).y
      console.log(`NPC "${def.name}" loaded (${animations?.length || 0} animation[s], height ${h.toFixed(2)}m at scale ${def.scale})`)
    }
    const onError = (e) => console.error(`Failed to load NPC ${def.name}`, e)
    if (/\.(glb|gltf)$/i.test(def.file)) {
      gltfLoader.load(def.file, (g) => onLoaded(g.scene, g.animations), undefined, onError)
    } else {
      loader.load(def.file, (fbx) => onLoaded(fbx, fbx.animations), undefined, onError)
    }
  }

  // ---- placement GUI ----
  function addNpcGui(npc) {
    if (!npcRootFolder) return
    const f = npcRootFolder.addFolder(npc.def.name)
    // Opening a character's tab attaches drag arrows to them (Esc frees the
    // mouse first). Dragging X/Z re-snaps their feet to the floor; dragging
    // the green Y arrow places them manually.
    if (placementGizmo) {
      f.onOpenClose((changed) => {
        if (changed !== f) return
        npc.editing = !changed._closed // wanderers hold still while their tab is open
        if (changed._closed) {
          placementGizmo.detach(npc.group)
          // resume wandering from wherever they were placed, not from a
          // stale target picked before the edit
          if (npc.wander) {
            npc.wander.target = null
            npc.wander.pauseUntil = performance.now() + 1500
          }
        } else {
          placementGizmo.attach(npc.group, (axis) => {
            if (!axis || !axis.includes('Y')) snapToFloor(npc)
            persist(npc)
          })
        }
      })
    }
    if (npc.wander) {
      f.add(npc.wander, 'enabled').name('Wander')
      f.add(npc.wander, 'speed', 0.1, 3, 0.05).name('Walk speed')
      f.add(npc.wander, 'range', 3, 30, 0.5).name('Wander range')
    }
    f.add({
      get v() { return !npc.hidden },
      set v(val) {
        npc.hidden = !val
        npc.group.visible = val
      },
    }, 'v').name('Visible')
    f.add(npc.group.position, 'x', -60, 60, 0.05).name('X').listen().onChange(() => { snapToFloor(npc); persist(npc) })
    f.add(npc.group.position, 'y', -10, 10, 0.05).name('Y (manual)').listen().onChange(() => persist(npc))
    f.add(npc.group.position, 'z', -60, 60, 0.05).name('Z').listen().onChange(() => { snapToFloor(npc); persist(npc) })
    const footObj = {
      get off() { return npc.def.footOffset || 0 },
      set off(v) { npc.def.footOffset = v; snapToFloor(npc); persist(npc) },
    }
    f.add(footObj, 'off', -0.5, 0.5, 0.005).name('Foot offset')
    f.add({ snap: () => { snapToFloor(npc); persist(npc) } }, 'snap').name('Snap to floor')
    const rotObj = {
      get deg() { return THREE.MathUtils.radToDeg(npc.baseYaw) },
      set deg(v) {
        npc.baseYaw = THREE.MathUtils.degToRad(v)
        npc.group.rotation.y = npc.baseYaw
        persist(npc)
      },
    }
    f.add(rotObj, 'deg', -180, 180, 1).name('Rotate (deg)')
    const scaleObj = {
      get s() { return npc.group.children[0].scale.x },
      set s(v) { npc.group.children[0].scale.setScalar(v); persist(npc) },
    }
    // range adapts to the model's unit scale (FBX are cm-scale, GLB are meters)
    f.add(scaleObj, 's', npc.def.scale * 0.15, npc.def.scale * 4, npc.def.scale / 200).name('Scale')
    f.add({
      copy: () => {
        const p = npc.group.position
        const s = `position: [${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}], rotationY: ${rotObj.deg.toFixed(0)}, scale: ${scaleObj.s}, footOffset: ${(npc.def.footOffset || 0).toFixed(3)}`
        console.log(`NPC ${npc.def.name} →`, s)
        navigator.clipboard?.writeText(s).catch(() => {})
      },
    }, 'copy').name('Copy placement values')
    f.close()
  }

  // ---- talk key ----
  // The prompt and the E key must always agree on who you're talking to,
  // so both use the single closest in-range NPC (talk radiuses can overlap)
  let currentNpc = null
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return
    const k = e.key.toLowerCase()
    if (pendingQuestion) {
      if (performance.now() > pendingQuestion.expires) pendingQuestion = null
      else if (k === 'y' || k === 'n') {
        answerQuestion(k === 'y')
        return
      }
    }
    if (k !== 'e') return
    if (!currentNpc) return
    // quest hooks can take over the conversation; null falls back to barks
    const line = currentNpc.talkOverride ? currentNpc.talkOverride() : null
    showBark(currentNpc, line)
  })

  // ---- wandering ----
  // Walkers pick a random reachable point on the collider floor, turn, and
  // walk to it (the in-place walk cycle sells the motion), pause, repeat.
  // They freeze politely when the player is close enough to talk.
  function pickWanderTarget(npc) {
    const w = npc.wander
    const p = npc.group.position
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2
      const dist = 2.5 + Math.random() * (w.range - 2.5)
      const x = p.x + Math.sin(angle) * dist
      const z = p.z + Math.cos(angle) * dist
      const y = floorAt(x, z, p.y)
      // reject spots on other levels (roofs, pits)
      if (y !== null && Math.abs(y - p.y) < 1.5) {
        w.target = new THREE.Vector3(x, y, z)
        return
      }
    }
  }

  function updateWander(npc, dt) {
    const w = npc.wander
    if (!w) return
    const now = performance.now()
    // stop for conversation, GUI editing, or waypoint breaks; the walk
    // animation eases to a standstill instead of freezing mid-stride
    const moving = w.enabled && !npc.editing && !npc.near && now >= w.pauseUntil && w.target
    npc.mixer.timeScale = THREE.MathUtils.lerp(npc.mixer.timeScale, moving ? 1 : 0.06, Math.min(dt * 5, 1))
    if (!w.enabled || npc.editing || npc.near) return
    if (now < w.pauseUntil) return
    if (!w.target) {
      pickWanderTarget(npc)
      return
    }

    const p = npc.group.position
    const dx = w.target.x - p.x
    const dz = w.target.z - p.z
    const dist = Math.hypot(dx, dz)
    if (dist < 0.5) {
      w.target = null
      w.pauseUntil = now + 1500 + Math.random() * 3500
      return
    }

    // turn toward the target first, then walk once roughly facing it
    const targetYaw = Math.atan2(dx, dz)
    let dYaw = targetYaw - npc.group.rotation.y
    while (dYaw > Math.PI) dYaw -= Math.PI * 2
    while (dYaw < -Math.PI) dYaw += Math.PI * 2
    npc.group.rotation.y += dYaw * Math.min(dt * 3, 1)
    if (Math.abs(dYaw) > 0.7) return

    const step = Math.min(w.speed * dt, dist)
    const nx = p.x + (dx / dist) * step
    const nz = p.z + (dz / dist) * step
    const ny = floorAt(nx, nz, p.y)
    // wall/ledge ahead (no floor, or a step a walker couldn't take) — give
    // up on this target and pick a new one after a beat
    if (ny === null || Math.abs(ny - p.y + (npc.def.footOffset || 0)) > 0.6) {
      w.target = null
      w.pauseUntil = now + 800
      return
    }
    p.set(nx, ny + (npc.def.footOffset || 0), nz)
    npc.baseYaw = npc.group.rotation.y // GUI rotate slider stays in sync
  }

  // ---- per-frame ----
  const _npcPos = new THREE.Vector3()
  const _camPos = new THREE.Vector3()

  function update(dt) {
    let nearest = null
    let nearestDist = Infinity
    for (const npc of npcs) {
      if (npc.hidden) {
        npc.near = false
        continue
      }
      updateWander(npc, dt)
      npc.mixer.update(dt)
      npc.group.getWorldPosition(_npcPos)
      camera.getWorldPosition(_camPos)
      _npcPos.y = 0
      _camPos.y = 0
      const dist = _npcPos.distanceTo(_camPos)
      npc.near = dist < npc.def.talkRadius
      if (npc.near && dist < nearestDist) {
        nearest = npc
        nearestDist = dist
      }
      // Characters hold their placed facing — no turning to track the player
    }
    currentNpc = nearest
    // walking away from someone mid-question withdraws it
    if (pendingQuestion && pendingQuestion.npc !== nearest) {
      pendingQuestion = null
      ui.hideDialogue()
    }
    if (nearest) ui.showPrompt(`Speak with ${nearest.def.name}`)
    else ui.hidePrompt()
  }

  return {
    update, npcs,
    getNpc: (id) => npcs.find((n) => n.def.id === id),
    saveAll: () => { for (const n of npcs) persist(n) },
  }
}
