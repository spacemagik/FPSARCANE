// Single source of truth for every spoken dialogue line in the game.
//
// npc.js pulls its barks from here, and the voice system maps each line to a
// numbered audio file: /audio/voice/<characterId>/<NN>.mp3 (your ElevenLabs
// renders) with .m4a (the macOS `say` fallbacks) tried second.
//
// IMPORTANT: line NUMBERS are their position in allLines() — the flat order
// of the arrays below. If you add or reorder lines, file numbers shift, so
// always add new lines at the END of a character's last array and re-run
// scripts/generate-voices.mjs.
//
// This file must stay dependency-free: the node voice script imports it too.

// Values mirrored from quest.js (used to enumerate every dynamic variant
// of its templated lines)
export const QUEST_REWARD = 50
export const QUEST_TOTAL = 5

export const VOICE_LINES = {
  gizmo: {
    barks: [
      "Psst — friend! Lookin' to buy? Lookin' to sell? Gizmo don't judge.",
      "Keep your voice down, boss. Walls got ears, and ears got prices.",
      "That gun o' yours... fell off a cart, did it? Heh. I like you already.",
      "Two coins and I forget I ever saw you. Three, and I remember whatever you want.",
    ],
    quest: [
      `THEY'RE DOWN?! HA! Knew you was the real deal, boss. ${QUEST_REWARD} coin, like promised. ...Don't spend it all on bullets.`,
      `Boss, boss! You hear that buzzin'? The GUTTERWASPS are comin' — evil little clankers, shake down this alley every night! You got hardware... knock all ${QUEST_TOTAL} of 'em outta the sky an' Gizmo pays. REAL coin!`,
      `ONE left, boss! Gizmo can hear it buzzin' from here — go, go, go!`,
      // "N left" progress lines, N = 2..QUEST_TOTAL
      ...Array.from({ length: QUEST_TOTAL - 1 }, (_, i) =>
        `${i + 2} of them Gutterwasps still buzzin', boss. Gizmo's countin' — don't stop now!`),
    ],
  },
  lumenfox: {
    barks: [
      "Well now. A stray with a big gun and tired eyes. First bit of advice is free: stand up straighter, you're worth more that way.",
      "Company's by the hour, secrets are by the coin, and judgment is never on the menu. That's the whole shop, sweet thing.",
      "Everyone in this city pays for company one way or another. My clients are just honest about it.",
      "I know what the magistrate whispers, what the smugglers regret, and what you're pretending not to look for. One of those is expensive.",
      "The lanterns stay lit all night for a reason, stray. Come back when you've either got coin... or a truly interesting story.",
    ],
  },
  dex: {
    barks: [
      "Keep up or keep out the way — these streets don't slow down for nobody.",
      "You walk like you own the place. Cute. I RUN like I own the place.",
      "Seen the drones? Yeah. I outran two of 'em yesterday. Coulda been three but I got bored.",
      "New around here? Rule one: don't touch my stuff. Rule two: everything here is my stuff.",
    ],
  },
  barnaby: {
    barks: [
      "Ah! A prospective TENANT! Do you have references? Income? A pulse? Two out of three works.",
      "Prime undercity real estate, friend — cozy, defensible, and only mildly haunted.",
      "I'll have a room for you soon. The current occupant is... aging out. Of everything.",
      "Location, location, VENTILATION. You won't find better fog-proofing at this price.",
      "Keep your coin ready. Rooms in this district go faster than the tenants do.",
    ],
  },
  sable: {
    barks: [
      "You seen glim? Blue-green shine, sold in little glass beads. ...Forget I asked.",
      "Bufo's stock is watered down. The real glim comes from under the city. I've seen the veins.",
      "I'm not chasing it. I'm collecting it. Collectors walk all night too, turns out.",
      "The fog thins where glim burns. That's how you find the dens. That's how they find you.",
      "Every alley from the docks to the sump. Checked twice. It moves. Someone's moving it.",
    ],
  },
  scab: {
    barks: [
      "Watch your pockets around here, friend. Streets are full of... accidents.",
      "Nice gun. Shame if it went missing. Things go missing near the sewers ALL the time.",
      "That grate stays shut for a reason. What's down there pays me to keep it that way.",
      "Keep walking. Or don't. Either way, empty them pockets nice and slow.",
      "You smell like coin. Bad thing to smell like, this close to the drains.",
    ],
  },
  brand: {
    barks: [
      "I solve problems. Permanently. Rates depend on how loud the problem is.",
      "Not idle — between contracts. There's a difference. One of them's billable.",
      "Give me a name and a price, and I'll give you an alibi.",
      "That gun of yours is for show. Mine keeps appointments.",
      "No, I won't do it for less. Corpses have a fixed market rate.",
    ],
  },
  oma: {
    barks: [
      "Sit, child. The bones are restless tonight — they know something about you.",
      "Cross my palm and I'll tell you what the mist already whispers behind your back.",
      "I have read ten thousand fortunes, child. Yours keeps CHANGING. Fascinating.",
      "These goggles? For seeing. The third lens is for seeing what looks back.",
    ],
  },
  piston: {
    barks: [
      "You're standing in my corner. People who stand in my corner tend to leave it horizontal.",
      "Forty years swinging hammers in the tunnels. Your face looks like lighter work.",
      "The orb keeps my blood hot and my fists faster. Care to test it? Didn't think so.",
      "I don't start fights. I FINISH them. Starting them is just a hobby.",
      "Broke a man's jaw for snoring once. You're breathing awful loud, friend.",
    ],
  },
  hargrave: {
    barks: [
      "HA! A new face! First mug's on the house, second's on you, third one's on the floor!",
      "Try the Emberwhiskey! It bites back, but only out of love!",
      "You look FAR too sober for this district, friend. Sit down, we'll fix that!",
      "Drink up! The fog looks twice as pretty through the bottom of a glass!",
      "Nobody leaves my bar thirsty! Upright is optional, thirsty is FORBIDDEN!",
    ],
  },
  alistair: {
    barks: [
      "Blades, bolts, and instruments of tasteful violence. The Count deals only in quality.",
      "That pistol of yours is... charming. Allow me to show you something with PEDIGREE.",
      "This saber has opened three revolutions. It can be yours. Payment plans available. Collateral: organs.",
      "The Count once armed dukes and senators. Now he arms you. How the market humbles us all.",
      "Everything on this rack has a body count and a warranty. The two are unrelated. Mostly.",
    ],
  },
  bufo: {
    barks: [
      "Tonics! Tinctures! Things in jars that were DEFINITELY obtained legally!",
      "This one glows, this one hums, and this one I genuinely do not remember bottling. Half price.",
      "A frog knows quality, friend. We absorb everything through the skin. EVERYTHING.",
      "Drink the green one for luck. Or was it the... hm. Drink neither. Buy both.",
      "First taste is free. That's not a sales tactic, it's a liability waiver.",
    ],
  },
  nyx: {
    barks: [
      "Welcome to the Velvet Lantern, stray. Everyone leaves lighter — coin purse first.",
      "My lanterns burn all night, and my house keeps the finest company in the undercity.",
      "House rules: coin up front, hands where I can see them, and NOBODY makes my girls frown.",
      "Looking for Vesper? She's working. Everything in this house is working, darling.",
      "The fog brings all kinds to my door. The lonely ones tip best.",
    ],
  },
  grog: {
    barks: [
      "The ground keeps... MOVING. Cities didn't do that in my day. 'S very rude.",
      "One more. One more and I'll remember where I live. Two more and I won't care.",
      "I saw a fish in the fog last night. Swimmin'. In the AIR. Nobody believes ol' Grog.",
      "Don't touch the wall, it's load-bearing. So am I. We're very close, me and the wall.",
    ],
  },
  fitz: {
    barks: [
      "Sit! SIT! The stew has just turned the correct shade of purple!",
      "Caught a six-legged skitterer down by the drains this morning. Braised, he is DELIGHTFUL.",
      "The secret is fog mushrooms! Well — one of the secrets. The legal one.",
      "You look hungry, friend! Today we have wyrm tail, pickled blinkbat, and something that is still deciding what it is!",
      "Everyone says 'Fitz, you can't cook THAT.' And yet! And YET! Ha ha!",
    ],
  },
  sekhra: {
    barks: [
      "Gold in the thread, gold in the claw. Everything about me is an investment, darling.",
      "I enchant things. Blades, bangles, the occasional heart. Only one of those is refundable.",
      "These spots aren't paint, sweet thing. Look closer. ...Not THAT close.",
      "The city's magic is old and cranky. Mine is older and better dressed.",
    ],
  },
  cog: {
    barks: [
      "...UNIT COG. DORMANT. FOUR HUNDRED YEARS... AND SIX DAYS. WHO IS COUNTING. COG IS COUNTING.",
      "MASTER SAID: WAIT HERE. COG WAITS. MASTER IS... STATISTICALLY DECEASED. COG WAITS ANYWAY.",
      "SMALL SOFT UNIT. YOUR CHASSIS IS UNARMORED. COG RECOMMENDS: THICKER FRIENDS.",
      "COG'S FURNACE IS COLD. THE GREEN DOME REMEMBERS FIRE. DO NOT KNOCK ON THE DOME.",
    ],
  },
  vesper: {
    barks: [
      "Careful, stray. The last one who stared that long still owes the house for the privilege.",
      "I don't sit here because I'm tired. I sit here because the view keeps auditioning.",
      "Nyx runs the Lantern, I just glow in it. Appointments go through her. Everything goes through her.",
      "These heels have ended more arguments than that gun of yours. Sit. Or don't. You'll stand there either way.",
      "On the clock, sweet thing. Unless you're paying, admire faster.",
    ],
  },
  ghoul: {
    barks: [
      "You came BACK!! Marrow ATE you Tuesday and here you are, all... re-grown. The frost is so generous. So generous!",
      "Shh — shh shh shh — Teeth is talking. ...Teeth says you're not ripe. NOT RIPE. Lucky lucky lucky you.",
      "Want a tooth? This one's mine. Or yours! Hard to keep track when the drip keeps counting them wrong. TAKE IT, it's a GIFT.",
      "This skeleton isn't Marrow's, you know. Borrowed. Borrowed borrowed. When the owner comes back Marrow will need... yours is nice. What size?",
      "Mother Frost sang your name last night. Backwards. That usually means something WONDERFUL. Or the other thing. Hee hee. The other thing.",
      "Round and round the marrow goes, frost in the fingers, frost in the toes, one for the Drip and one for the— YOU'RE STILL HERE. Good. Goooood.",
    ],
  },
}

// Flat, ordered list of every line a character can say — the line's index
// here (1-based) is its voice file number
export function allLines(characterId) {
  const groups = VOICE_LINES[characterId]
  if (!groups) return []
  return Object.values(groups).flat()
}

// 1-based file number for a line, or 0 if the line is unknown
export function lineNumber(characterId, text) {
  return allLines(characterId).indexOf(text) + 1
}
