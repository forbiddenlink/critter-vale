# World look plan: "the Vale is dreaming"

Written 2026-12-21. Destination doc, frozen once building starts; progress lives in the PRs.

## Problem
The overworld reads as placeholder: three identical boxes with cone roofs that differ only in colour,
a flat green plane, flat tan path strips, a torus for a pond rim, white sky. Nothing tells the player
which building is the Lab, where the Wardens are, or that this valley is magical. The World Bible
promises "cobbled paths, cozy lantern-lit cottages, a pond ... golden-hour light" and a Wellspring
that dreams critters into being. None of that is on screen.

## Direction
A hand-built miniature valley at golden hour, seen through a tilt-shift lens, where the land is
visibly dreaming. Three things make it ours and not another low-poly town:

1. **Miniature diorama lens.** Tilt-shift blur at the top and bottom of the frame, warm low sun,
   long shadows. The town looks like a crafted model on a table.
2. **The Wellspring is on screen.** A glowing spring under a stone arch at the north edge, a soft
   light column, and dream motes that drift down the valley. Motes gather over tall grass, so the
   magic also shows the player where wild critters are.
3. **Every building says what it is.** Home has a chimney and smoke; the Lab has an observatory
   dome and brass pipes; the Trading Post has an awning, crates and a hanging sign. Each Warden
   stands at a gate in their element colour; Champion Sol guards the arch to the Wellspring.

## Phases (one PR each)
1. **Town and props** (blender-pipeline, group `critter_vale`): three buildings, lantern post,
   fence, healer shrine, pond stone rim with a dock, signpost, Warden gates (Ember, Aqua, Leaf),
   Champion arch, bench, well, crates. Footprints and door positions stay where the code expects
   them (`BUILDINGS`, `HEALER`, `NPCS`), so no gameplay change.
2. **Light and lens**: golden-hour sun and sky gradient, warm fog, tilt-shift pass, colour grade,
   cobbled path material, ground colour variation.
3. **Nature**: two or three stylised low-poly tree species, rocks, bushes, instanced 3D flowers.
4. **The Wellspring**: landmark model, light column, drifting motes, mote clusters over tall grass.
5. **Life**: chimney smoke, lantern flicker, butterflies, water ripples at the rim.
6. **Battle stage**: per-element arenas so battles stop happening in a void.

## Budgets
- All world GLBs together under 1.5 MB; flat colours only, matching the untextured style.
- Frame time p95 no worse than today on the gameplay Lighthouse harness.
- One draw-call group per model where possible (models are joined in Blender).

## Checks per phase
Before/after screenshots at 1440x900 and 390x844 from the same spawn and walk path,
`pnpm build`, `pnpm test`, and the blender-pipeline size check on every GLB.
