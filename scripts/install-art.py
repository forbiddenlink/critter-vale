# Crop, pad and install generated art into public/sprites.
# Usage: uv run -q --with pillow python -I scripts/install-art.py <dir of 1024px PNGs> public/sprites
import sys
from PIL import Image
art, dst = sys.argv[1], sys.argv[2]
species = 'emberpup emberwulf tadmite torretoad leaflet thornmaw mothbit cindershrew brinefin scorchick pyrewing ripplet coralux sproutle bramblor'.split()
npcs = {'player':'player','npc-hollis':'villager','npc-maple':'maple','npc-finn':'finn','npc-bex':'bex',
        'npc-pyra':'keeper-dawn','npc-fern':'keeper-dusk','npc-marlow':'keeper-deep','npc-sol':'sol'}
def fit(src, size, pad=0.06):
    im = Image.open(f'{art}/{src}.png').convert('RGBA')
    # crop to visible content (alpha > 8) so every sprite fills its frame the same way
    box = im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
    im = im.crop(box)
    side = int(max(im.size) / (1 - 2 * pad))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    # centre horizontally, sit on the bottom margin so feet share one ground line
    canvas.alpha_composite(im, ((side - im.width) // 2, side - int(side * pad) - im.height))
    return canvas.resize((size, size), Image.LANCZOS)
for s in species:
    fit(s, 512).save(f'{dst}/{s}.png', optimize=True)
for out, src in npcs.items():
    fit(src, 512, 0.03).save(f'{dst}/{out}.png', optimize=True)
for s in ['emberpup', 'leaflet', 'tadmite']:
    fit(s, 440).save(f'{dst}/{s}-title.webp', quality=88, method=6)
print('ok')
