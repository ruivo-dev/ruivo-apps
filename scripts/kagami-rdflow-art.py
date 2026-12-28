#!/usr/bin/env python3
"""Generate KAGAMI 9.0 pixel-art key art with RD Flow 64 (free, non-commercial weights).

Model: https://huggingface.co/Retro-Diffusion/rd-flow-64  (code MIT; weights
RD Flow 64 Model License — non-commercial use, outputs are yours, no training
on outputs). Runs locally on Apple Silicon via MPS (M1 16 GB: ~60 s for 4
images once loaded; first load downloads ~6.8 GB from Hugging Face).

Setup:
  git clone https://github.com/Retro-Diffusion/rd-flow-64 ~/tools/rd-flow-64
  cd ~/tools/rd-flow-64 && python3.12 -m venv .venv
  .venv/bin/pip install torch && .venv/bin/pip install -r requirements.txt

Usage:
  ~/tools/rd-flow-64/.venv/bin/python scripts/kagami-rdflow-art.py [--out DIR] [--only KEY]

Candidates are saved as 64x64 PNGs (+ 8x nearest preview). The curated subset
actually shipped lives in apps/kagami/assets/rdflow/.
"""
import argparse, time
from pathlib import Path
from PIL import Image
from rdflow import Pipeline

PROMPTS = {
    'kiku': ("A small full-body guardian fox spirit sits upright in the centre of the frame, facing forward with her head turned slightly to the left. She has long flowing silver-white hair that falls past her shoulders, two tall white fox ears tipped with pale jade, and a calm narrow face with bright emerald eyes. She wears a short white shrine robe with wide sleeves and a deep vermilion-red hakama, tied with a thick jade-green sash and a small round gold bell at her chest. A large fluffy white fox tail curls up behind her to the right, its tip tinted pale green-gold. Her left hand holds a folded white paper charm, and a faint warm lantern glow surrounds her feet. The whole figure is visible with a clear margin on every side and nothing cut off. The background is transparent. The figure has a clean dark plum outline, crisp hard cel shading with bright warm highlights from the upper left, and a limited palette of silver-white, vermilion red, jade green, warm gold and deep plum.", 11),
    'mirror': ("A small full-body moon spirit priestess stands upright in the centre of the frame, facing forward, her head turned slightly to the right. She has long straight midnight-blue hair that reaches her waist, a tall pale crescent-moon crown of silver and pearl, and a calm half-lidded face with ice-blue eyes. She wears layered indigo and violet robes with wide sleeves, silver trim and a dark sash embroidered with a small round mirror at her chest. In her raised right hand she holds a round polished silver hand mirror that catches a bright cold white glint, and a few pale blue spirit flames float around her shoulders. The whole figure is visible with a clear margin on every side and nothing cut off. The background is transparent. The figure has a clean dark plum outline, crisp hard cel shading with bright cool highlights from the upper left, and a limited palette of midnight blue, violet, silver-white, pale cyan and deep plum.", 31),
    'widow': ("A small full-body spider-bell goddess stands upright in the centre of the frame, facing forward, her chin raised. She has long glossy black hair cascading over her shoulders, a crown of small golden bells and dark lacquer spider ornaments, and a pale porcelain face with sharp crimson eyes. She wears a layered crimson and black kimono with gold edging, wide sleeves, a thick golden obi and a large round bronze bell hanging at her chest. Behind her shoulders rise four slender black spider legs with golden joints, curved like a dark halo. A thin pale web pattern glows faintly behind her back. The whole figure is visible with a clear margin on every side and nothing cut off. The background is transparent. The figure has a clean dark plum outline, crisp hard cel shading with warm gold highlights from the upper left, and a limited palette of crimson, black, antique gold, cream and deep plum.", 51),
    'hina': ("A small full-body shrine maiden swordswoman stands in a wide fighting stance slightly to the left of centre, facing right in three-quarter view. She has long silver-white hair tied in a high flowing ponytail with a vermilion ribbon, sharp crimson eyes and a calm determined expression. She wears a white kimono top with wide sleeves, a deep crimson haori with gold trim, navy pleated hakama and white socks with wooden sandals. She grips a long katana with both hands, the blade angled down and to the right, its steel edge gleaming with a thin bright highlight. A few pale pink sakura petals drift around her feet. The whole figure is visible with a clear margin on every side and nothing cut off. The background is transparent. The figure has a clean dark plum outline, crisp hard cel shading with bright warm highlights from the upper left, and a limited palette of silver-white, vermilion red, deep navy, pale steel blue, warm gold and deep plum.", 71),
    'lantern_fox': ("A small white fox with soft cream fur and a bushy tail sits curled on a flat grey stone, facing left in three-quarter view. Its ears are tall and pointed with pale jade inner tips, its eyes are closed in a calm expression, and a tiny gold bell hangs from a red cord around its neck. Beside the fox on the right stands a small weathered paper lantern with a wooden frame and torn pale paper panels, a warm amber flame glowing inside it and a few tiny fireflies drifting above. A few green moss patches and small pink wildflowers grow on the stone around them. The fox and lantern are centered together and fill most of the frame. The whole scene is visible with a clear margin on every side and nothing cut off. The background is transparent. Clean dark plum outline, hard cel shading with warm golden light from the lantern on the right and cool blue highlights from the upper left, limited palette of cream white, warm amber, grey stone, jade green, and deep plum.", 101),
    'moon_forge': ("A heavy dark iron anvil rests on a block of grey stone at the centre of the frame, its horn pointing left and its face glowing with pale silver moonlight. Behind it rises a small stone forge chimney with a bed of molten orange coals, and a blacksmith hammer with a wooden handle rests diagonally against the anvil, its head traced with glowing gold runes. A single bright crescent moon shape is cut into the front of the anvil, and thin ribbons of white-gold moonlight curl down from the upper edge onto the hammer. A handful of small sparks and dark embers float around the anvil. The whole scene is visible with a clear margin on every side and nothing cut off. The background is transparent. Clean dark plum outline, hard cel shading with cool silver highlights from above and warm orange light from the coals below, limited palette of charcoal grey, silver white, pale gold, molten orange, and deep plum.", 111),
    'mirror_bargain': ("An ornate oval hand mirror stands upright on a small carved dark wooden stand at the centre of the frame, facing the viewer. Its frame is dark silver with curling filigree and a small pale blue gem at the top crest. The glass is cracked across the middle with thin bright lines, and inside the glass glows a faint ghostly pale-blue face with narrow eyes and a slight smile, looking out of the mirror. Thin ribbons of pale violet smoke curl from the edges of the glass and a few tiny shards of glass float beside it. The whole mirror and stand are visible with a clear margin on every side and nothing cut off. The background is transparent. Clean dark plum outline, hard cel shading with cool cyan highlights from the glass and pale violet glow around the cracks, limited palette of dark indigo, silver grey, pale cyan, violet, and deep plum.", 121),
}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/tmp/kagami-rdflow')
    ap.add_argument('--only', default='')
    ap.add_argument('--n', type=int, default=4)
    args = ap.parse_args()
    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
    keys = [k for k in PROMPTS if (not args.only or k == args.only)]
    pipe = Pipeline.load()
    for key in keys:
        caption, seed = PROMPTS[key]
        t = time.time()
        imgs = pipe(caption, n=args.n, seed=seed)
        d = out / key; d.mkdir(exist_ok=True)
        for i, im in enumerate(imgs):
            im.save(d / f'{key}-{seed + i}.png')
            im.resize((512, 512), Image.NEAREST).save(d / f'{key}-{seed + i}-x8.png')
        (d / 'caption.txt').write_text(caption)
        print(f'{key}: {len(imgs)} images in {time.time() - t:.0f}s -> {d}', flush=True)

if __name__ == '__main__':
    main()
