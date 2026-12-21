# Dreamkeepers: the game's own identity

Status: design spec, frozen 2026-12-21 at branch `feat/dreamkeepers`. Code wins where they disagree.

Critter Vale was a creature-catcher with fire, water and grass types, balls and gyms. This spec gives it
its own rules and look. The title stays **Critter Vale**. The world story is the one in
`WORLD_BIBLE.md`: a valley whose Wellspring dreams creatures into being.

## The pitch

You are a **Dreamkeeper**. You carry a lantern through a valley where the Wellspring dreams up
**dreamlings**. You do not trap them. You **befriend** a dreamling by matching its hum. The sky runs
on its own clock, and each dreamling is strongest at its own time of day. When the Wellspring
stirs, some dreamlings turn into **Nightmares**, and you calm them instead of knocking them out.

## Types: Dawn, Dusk and Deep

Internal ids stay `Ember`, `Leaf`, `Aqua` and `Normal`, so old saves load unchanged. Only the names,
colors and lore change.

| Internal | Shown as | Color | Beats | Lore |
| --- | --- | --- | --- | --- |
| Ember | Dawn | `#f2a93b` gold | Dusk | First light burns the dusk away. |
| Leaf | Dusk | `#a77cf2` violet | Deep | Dusk settles over the deep and lulls it. |
| Aqua | Deep | `#2fb3c9` sea teal | Dawn | The deep swallows the morning sun. |
| Normal | Hum | `#c9b8a6` | none | Plain moves every dreamling knows. |

## The sky clock

The valley sky cycles through three phases, Dawn, Dusk and Deep (night), each lasting three minutes of
real time. The phase comes from the wall clock, so it keeps moving while the game is closed.

- A dreamling whose type matches the current phase deals **+25% damage**.
- The battle header and the HUD show the phase and the time left in it.
- The overworld lighting follows the phase: gold morning, violet sunset, dark blue night with stars.
  Lanterns light at Dusk and Deep, and the player's lantern lights the way at night.

## Befriending (replaces balls and catching)

On a wild encounter, choose **Befriend**. Pick a chime, then the dreamling hums: four to six notes as
rings that close in on it. Tap (Space, click or touch) as each ring meets it.

- Each tap is judged Perfect (within 90 ms), Good (within 180 ms) or Miss. A Star Chime widens both
  windows by half.
- Accuracy = (Perfect + 0.6 x Good) / notes.
- Befriend chance = base chance x chime power x (0.5 + accuracy), capped at 100%. The base chance
  is the old catch formula: it rises as the dreamling tires.
- The hum pattern comes from the species and its level, so each species has a recognizable song and
  stronger ones hum faster.

## Nightmares (replace trainer battles for Keepers)

The three Wardens become **Keepers** of the Dawn, Dusk and Deep shrines. The stirring Wellspring has
turned their dreamlings into Nightmares: dark, red-rimmed and twitching. You do not defeat a
Nightmare, you **calm** it. When its HP reaches zero, its colors return and it drifts free. Calming all
of a Keeper's dreamlings frees the Keeper and earns their Crest. Sol, the final opponent at the
Wellspring, is the **Waking Dreamer**. Ranger Bex stays a friendly sparring partner, not a Nightmare.

## Names

Species ids stay the same, so saves and the Dex carry over.

| id | Name | Type | Evolves to |
| --- | --- | --- | --- |
| emberpup | Lumkit | Dawn | Aurelynx at 12 |
| tadmite | Murmlet | Deep | Abyssong at 12 |
| leaflet | Hushling | Dusk | Vesperhorn at 12 |
| scorchick | Sunpip | Dawn | Zenithawk |
| ripplet | Glintfry | Deep | Lanternray |
| sproutle | Snoozle | Dusk | Slumberoot |
| cindershrew | Peeplight | Dawn | none |
| brinefin | Driftfin | Deep | none |
| mothbit | Dozemoth | Dusk | none |

Items keep their ids: Dew Potion is **Dewdrop**, Vale Ball is **Hum Chime**, Gilded Ball is **Star
Chime**, Revive is **Waking Bell**. The currency Sprigs is shown as **Motes**. The Critter-Dex is the
**Dreamdex**.

## Look

Dreamlings are built in code with the blender-pipeline: soft rounded bodies, big eyes and a glowing
core in their type color, rendered to transparent PNGs. The player is a hooded Dreamkeeper holding a
lantern. Villagers share that base model with their own colors and hats. Nothing reuses another
game's characters, items or art.
