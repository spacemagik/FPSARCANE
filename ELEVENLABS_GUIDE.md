# ElevenLabs Shopping List

Everything you can generate on elevenlabs.io and drop into the game.
The game checks for these files automatically — no code changes needed.
Anything you don't make yet keeps using the current placeholder sound.

All files must be **MP3** (ElevenLabs' default download).

---

## Part 1 — Sound effects (ElevenLabs "Sound Effects" tool)

Save each file into: `game/public/audio/custom/`

Use the exact filename. For variety you can make up to 5 takes of the same
sound and name them `gunshot-1.mp3`, `gunshot-2.mp3`, ... — the game picks
one at random each time it plays. A single `gunshot.mp3` also works.

| Filename | Prompt to type into ElevenLabs | Length |
|---|---|---|
| `gunshot.mp3` | Sci-fi magic energy rifle single shot, punchy layered blast with arcane shimmer, tight low-end thump, short tail, cinematic game weapon | ~1s |
| `gunshot-punch.mp3` | (optional extra punch layer) Deep concussive weapon impact, bassy kick, very short | ~0.5s |
| `gun-empty.mp3` | Empty gun trigger click, dry mechanical clack, close-up | ~0.3s |
| `reload.mp3` | Magical energy swirling and charging up, arcane wisps gathering, ethereal rising shimmer loop | 2s |
| `reload-done.mp3` | Soft magical chime, crystal resolve, arcane weapon fully charged | ~1s |
| `drone-shot.mp3` | Small hostile drone firing rapid energy bolt, sharp zap, aggressive sci-fi laser | ~0.5s |
| `drone-hit.mp3` | Bullet striking metal drone, metallic clank with sparks, ricochet ping | ~0.5s |
| `drone-hum.mp3` | Menacing small drone hovering, rotor whir with electric undertone, seamless loop | 3–5s |
| `explosion.mp3` | Drone exploding and crashing, crunchy mechanical explosion with debris, cinematic | ~2s |
| `explosion-low.mp3` | (optional low layer) Deep sub-bass explosion rumble, distant boom | ~2s |
| `player-hit.mp3` | Player taking damage, dull heavy body impact with low whoosh, muffled internal thud | ~0.5s |
| `footstep.mp3` | Single footstep on wet stone alley, soft boot step | ~0.3s (make 3–5 takes!) |
| `coin.mp3` | Magical gold coin pickup, bright fantasy chime sparkle, satisfying | ~0.5s |
| `ambience.mp3` | Dark fantasy industrial alley at night ambience, distant machinery hum, dripping water, faint wind, eerie undercity atmosphere, seamless loop | 10–20s |

**Priority if you don't want to do them all:** `gunshot`, `explosion`,
`drone-hum`, `ambience` — those four carry most of the feel.

---

## Part 2 — Character voices (ElevenLabs "Text to Speech")

Save each file into the character's folder with the exact number shown:
`game/public/audio/voice/<character>/<NN>.mp3` (e.g. `.../gizmo/01.mp3`).

Generate the text **exactly as written** (caps and punctuation shape the
performance). Pick one ElevenLabs voice per character and keep it for all
their lines.

### Gizmo — goblin fence · `game/public/audio/voice/gizmo/`
Voice direction: scratchy, fast-talking male, streetwise hustler energy.

| File | Line |
|---|---|
| 01.mp3 | Psst — friend! Lookin' to buy? Lookin' to sell? Gizmo don't judge. |
| 02.mp3 | Keep your voice down, boss. Walls got ears, and ears got prices. |
| 03.mp3 | That gun o' yours... fell off a cart, did it? Heh. I like you already. |
| 04.mp3 | Two coins and I forget I ever saw you. Three, and I remember whatever you want. |
| 05.mp3 | THEY'RE DOWN?! HA! Knew you was the real deal, boss. 50 coin, like promised. ...Don't spend it all on bullets. |
| 06.mp3 | Boss, boss! You hear that buzzin'? The GUTTERWASPS are comin' — evil little clankers, shake down this alley every night! You got hardware... knock all 5 of 'em outta the sky an' Gizmo pays. REAL coin! |
| 07.mp3 | ONE left, boss! Gizmo can hear it buzzin' from here — go, go, go! |
| 08.mp3 | 2 of them Gutterwasps still buzzin', boss. Gizmo's countin' — don't stop now! |
| 09.mp3 | 3 of them Gutterwasps still buzzin', boss. Gizmo's countin' — don't stop now! |
| 10.mp3 | 4 of them Gutterwasps still buzzin', boss. Gizmo's countin' — don't stop now! |
| 11.mp3 | 5 of them Gutterwasps still buzzin', boss. Gizmo's countin' — don't stop now! |

### Ash — mean little rat · `game/public/audio/voice/nomad/`
Voice direction: nasal, sneering, fast and irritated. Small but loud.

| File | Line |
|---|---|
| 01.mp3 | Oh great. Another big hero with a glowy gun. What'd it cost, your whole personality? |
| 02.mp3 | You lost? You look lost. Face like that, I'd stay lost. |
| 03.mp3 | I run this alley, you know. Everything you see. ...The puddles too. ESPECIALLY the puddles. |
| 04.mp3 | Talk to the fox, talk to the goblin, I don't care. They'll rob you slower than I would, that's all. |
| 05.mp3 | What are you looking at? Never seen greatness at eye level with your kneecaps before? |
| 06.mp3 | Whoa whoa WHOA. Where d'you think YOU'RE going? This is MY alley — every puddle, every rat, MINE. Walking it costs 10 coin. Pay up, or take that embarrassing walk of yours somewhere else. |
| 07.mp3 | ...Huh. You actually PAID. Didn't think you had it in you. Or on you. ...Ugh, fine — there's shiny dust glittering behind me somewhere. Somebody's stash. Wasn't me who hid it. DON'T look at me like that. |
| 08.mp3 | 10 coin. You got NOTHING. Not one. I can smell an empty pocket from here, and yours REEK. Come back when you're somebody. |
| 09.mp3 | 10 coin, and you're waving 1 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |
| 10.mp3 | 10 coin, and you're waving 2 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |
| 11.mp3 | 10 coin, and you're waving 3 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |
| 12.mp3 | 10 coin, and you're waving 4 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |
| 13.mp3 | 10 coin, and you're waving 5 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |
| 14.mp3 | 10 coin, and you're waving 6 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |
| 15.mp3 | 10 coin, and you're waving 7 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |
| 16.mp3 | 10 coin, and you're waving 8 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |
| 17.mp3 | 10 coin, and you're waving 9 at me? That's called being BROKE where I'm from. Which is here. Where you're broke. |

(09–17 are the same line with a different number — if that's too many
credits, do 01–08 first; the game falls back fine for the rest.)

### Quill — lumenfox companion · `game/public/audio/voice/lumenfox/`
Voice direction: smooth, velvety, amused and unhurried. Confident purr.

| File | Line |
|---|---|
| 01.mp3 | Well now. A stray with a big gun and tired eyes. First bit of advice is free: stand up straighter, you're worth more that way. |
| 02.mp3 | Company's by the hour, secrets are by the coin, and judgment is never on the menu. That's the whole shop, sweet thing. |
| 03.mp3 | Everyone in this city pays for company one way or another. My clients are just honest about it. |
| 04.mp3 | I know what the magistrate whispers, what the smugglers regret, and what you're pretending not to look for. One of those is expensive. |
| 05.mp3 | The lanterns stay lit all night for a reason, stray. Come back when you've either got coin... or a truly interesting story. |

### Marrow — frostbound ghoul · `game/public/audio/voice/ghoul/`
Voice direction: broken whisper, unsettling, mood flips mid-sentence.
Slow and wet. (Try an eerie/whispery voice, or clone-style "creepy" preset.)

| File | Line |
|---|---|
| 01.mp3 | You came BACK!! Marrow ATE you Tuesday and here you are, all... re-grown. The frost is so generous. So generous! |
| 02.mp3 | Shh — shh shh shh — Teeth is talking. ...Teeth says you're not ripe. NOT RIPE. Lucky lucky lucky you. |
| 03.mp3 | Want a tooth? This one's mine. Or yours! Hard to keep track when the drip keeps counting them wrong. TAKE IT, it's a GIFT. |
| 04.mp3 | This skeleton isn't Marrow's, you know. Borrowed. Borrowed borrowed. When the owner comes back Marrow will need... yours is nice. What size? |
| 05.mp3 | Mother Frost sang your name last night. Backwards. That usually means something WONDERFUL. Or the other thing. Hee hee. The other thing. |
| 06.mp3 | Round and round the marrow goes, frost in the fingers, frost in the toes, one for the Drip and one for the— YOU'RE STILL HERE. Good. Goooood. |

---

## How it works

- The game tries the `.mp3` (yours) first, then falls back to the `.m4a`
  (auto-generated) — so you can add files one at a time and test as you go.
- After dropping files in, just refresh the browser. The console logs
  `Audio: using N custom "..." file(s)` for effects it found.
- If dialogue text ever changes in `src/lines.js`, the numbers can shift —
  check the tables here against `src/lines.js` if a voice stops matching.
