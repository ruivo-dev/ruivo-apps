import time
from pathlib import Path
from PIL import Image
from rdflow import Pipeline

out = Path('/tmp/opencode/rdflow/events')
out.mkdir(parents=True, exist_ok=True)
PROMPTS = {
    'lantern_fox': "A small white fox with soft cream fur and a bushy tail sits curled on a flat grey stone, facing left in three-quarter view. Its ears are tall and pointed with pale jade inner tips, its eyes are closed in a calm expression, and a tiny gold bell hangs from a red cord around its neck. Beside the fox on the right stands a small weathered paper lantern with a wooden frame and torn pale paper panels, a warm amber flame glowing inside it and a few tiny fireflies drifting above. A few green moss patches and small pink wildflowers grow on the stone around them. The fox and lantern are centered together and fill most of the frame. The whole scene is visible with a clear margin on every side and nothing cut off. The background is transparent. Clean dark plum outline, hard cel shading with warm golden light from the lantern on the right and cool blue highlights from the upper left, limited palette of cream white, warm amber, grey stone, jade green, and deep plum.",
    'moon_forge': "A heavy dark iron anvil rests on a block of grey stone at the centre of the frame, its horn pointing left and its face glowing with pale silver moonlight. Behind it rises a small stone forge chimney with a bed of molten orange coals, and a blacksmith hammer with a wooden handle rests diagonally against the anvil, its head traced with glowing gold runes. A single bright crescent moon shape is cut into the front of the anvil, and thin ribbons of white-gold moonlight curl down from the upper edge onto the hammer. A handful of small sparks and dark embers float around the anvil. The whole scene is visible with a clear margin on every side and nothing cut off. The background is transparent. Clean dark plum outline, hard cel shading with cool silver highlights from above and warm orange light from the coals below, limited palette of charcoal grey, silver white, pale gold, molten orange, and deep plum.",
    'mirror_bargain': "An ornate oval hand mirror stands upright on a small carved dark wooden stand at the centre of the frame, facing the viewer. Its frame is dark silver with curling filigree and a small pale blue gem at the top crest. The glass is cracked across the middle with thin bright lines, and inside the glass glows a faint ghostly pale-blue face with narrow eyes and a slight smile, looking out of the mirror. Thin ribbons of pale violet smoke curl from the edges of the glass and a few tiny shards of glass float beside it. The whole mirror and stand are visible with a clear margin on every side and nothing cut off. The background is transparent. Clean dark plum outline, hard cel shading with cool cyan highlights from the glass and pale violet glow around the cracks, limited palette of dark indigo, silver grey, pale cyan, violet, and deep plum.",
}
SEEDS = {'lantern_fox': 101, 'moon_forge': 111, 'mirror_bargain': 121}
t0 = time.time()
pipe = Pipeline.load()
print('LOADED', round(time.time() - t0, 1), flush=True)
for key, caption in PROMPTS.items():
    t = time.time()
    imgs = pipe(caption, n=4, seed=SEEDS[key])
    d = out / key
    d.mkdir(exist_ok=True)
    for i, im in enumerate(imgs):
        s = SEEDS[key] + i
        im.save(d / f'{key}-{s}.png')
        im.resize((512, 512), Image.NEAREST).save(d / f'{key}-{s}-x8.png')
    print('DONE', key, round(time.time() - t, 1), flush=True)
print('ALL DONE', round(time.time() - t0, 1), flush=True)
