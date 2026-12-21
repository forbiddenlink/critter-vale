# Visual spec: the dreaming Vale

The target look for the overworld, and the rules new art and code follow. Gameplay truth stays
in the code; this file sets the bar the picture has to meet. Stamped at commit `49f794e`
(2026-12-21).

## Direction

**HD-2D in a painted 3D world.** Characters and critters stay as painterly 2D billboards. The
world comes up to their level instead: soft, textured surfaces, warm haze, a shallow
miniature-style focus, and light drifting in the air.

We keep 2D characters on purpose:

- Every summoned critter is an AI image. Full 3D would add an image-to-3D run, rigging and
  animation to every summon, which costs more and takes minutes.
- 2D characters in a lit 3D diorama is a proven look (HD-2D). It fails only when the world
  is flat and plastic next to painted sprites, which is the problem we had.

## Pillars

1. **Soft, not sharp.** Distance melts into haze and blur. Only the area around the player is
   fully crisp.
2. **Painted, not plastic.** No large flat-color surfaces. Ground, paths and grass carry
   brush-like variation and feathered edges.
3. **Light you can feel.** Every phase has a color temperature, and motes drift through it.
   Night is blue and readable, never black.
4. **Grounded characters.** Every billboard sits on a soft contact shadow and breathes.

## Problems in the baseline (commit `49f794e`)

- Ground and paths were single flat colors with hard rectangular edges.
- Tall-grass patches were dark rectangles with sparse, single-color blades.
- Flowers were large glowing spheres scattered evenly, which read as candy, not flowers.
- The whole frame was equally sharp, so the scene read as a flat board rather than a diorama.
- The Deep (night) phase crushed most of the frame to near-black.
- Sprites had no contact shadow, so characters looked pasted on.

## Light and color per phase

Sky, fog, light and grade all come from `src/world/skyLook.ts`, so they blend together when a
phase changes.

| Phase | Feel | Fog | Shadow tint (grade) | Motes |
|---|---|---|---|---|
| Dawn (Ember) | warm gold, clear | `#f4dcc0` | warm peach `#5a3d2e` | gold `#ffd98a` |
| Dusk (Leaf) | rose and violet haze | `#8f78b8` | violet `#3a2a55` | rose `#ffb3d9` |
| Deep (Aqua) | moonlit blue | `#22335c` | deep blue `#1c2a4a` | cyan `#9fe8ff` |

## Post-processing stack

In this order, after the scene and the selective lantern bloom:

1. **Tilt-shift blur** (horizontal and vertical passes, `src/world/dreamPost.ts`). A band of
   about 0.18 screen heights each side of the player (screen y 0.45 from the bottom) stays
   sharp. Outside it the blur ramps up over 0.32 screen heights, for the miniature look. Tap
   spacing is fixed in pixels (1.6 px, under 2 px so the taps do not show as dots), so phones
   and desktops blur the same amount.
2. **Output** (ACES tone mapping and sRGB conversion, as before).
3. **Dream grade**, one pass:
   - lift the shadows toward the phase's shadow tint (about 12%)
   - saturation 1.1
   - a soft vignette (about 0.3) to frame the player

Budget: these add three full-screen passes and no extra render of the scene.

## World surfaces

Textures are drawn once at load on a canvas from a seeded random generator. The look is the
same on every visit, and no image files ship.

- **Meadow ground:** a base green with layered soft blotches in 4-6 greens and yellow-greens,
  plus small stroke marks. It tiles about every 14 world units.
- **Paths:** warm dirt with pebbles and a ragged, feathered edge. Each path is wider than its
  walkable strip, so the edge fades into the grass.
- **Tall grass:** patch beds use a feathered, ragged-edge texture. Blades run dark at the root
  to bright at the tip, vary in color per blade, and grow denser than before.
- **Flowers:** smaller, flattened, in clusters, with low glow.

## Characters (billboards)

- A soft elliptical contact shadow under the player and every NPC.
- Idle breathing: a slight squash and stretch, about 1.2%, never in sync between characters.
  It is off when the system asks for reduced motion.
- The existing hover lift and glow stay.

## Atmosphere

- Fog starts close (about 28 units from the camera) and is complete by about 95 units, so the
  far town dissolves into the phase color.
- About 160 glowing motes float around the player. They rise slowly and wobble, wrap around the
  player as you walk, and take the phase color. With reduced motion they hold still.

## Performance budget

- No new scene renders. Particles are one draw call, and textures are built once.
- Frame time on the same machine stays within 15% of the baseline at p95.

## Later (not in this pass)

- Rim light on billboards picking up the phase color.
- Painted clouds and god rays.
- The same treatment for battle backdrops and building interiors.
- Area-specific palettes once there are areas beyond Sprout Hollow.

## Acceptance checks

- Before and after screenshots of all three phases at 1280x800 and 390x844.
- `pnpm test` and `pnpm run build` pass.
- Frame-time distribution (p50, p95, p99, worst) before and after, on the same machine.
