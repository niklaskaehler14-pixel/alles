"""Lädt die CC0-Assets (Poly Haven) und die animierten Figuren (three.js-Beispiele) nach kasse/assets."""
import json, os, sys, urllib.request
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
UA = {'User-Agent': 'markt-sim-asset-fetch'}

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()

def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(data)

MODELS = ['food_apple_01', 'bananas', 'lemon', 'food_avocado_01', 'yellow_onion', 'sweet_potato', 'food_kiwi_01',
          'croissant', 'hamburger_buns', 'russian_food_cans_01', 'wine_bottles_01', 'plastic_crate_01', 'cardboard_box_01',
          'potted_plant_01', 'security_camera_01', 'metal_trash_can', 'street_lamp_01', 'fire_hydrant', 'shrub_01',
          'utility_box_01', 'wall_clock', 'korean_fire_extinguisher_01', 'steel_frame_shelves_01', 'hand_truck',
          'modular_street_seating', 'trashbag', 'tree_small_02', 'covered_car']
TEXTURES = {'floor': 'large_grey_tiles', 'ceiling': 'ceiling_interior', 'wall': 'painted_plaster_wall', 'asphalt': 'asphalt_02',
            'sidewalk': 'pavement_03', 'concrete': 'concrete_floor_02', 'brick': 'white_bricks', 'brick2': 'red_brick_plaster_patch_02',
            'facade': 'exterior_wall_cladding', 'grass': 'leafy_grass'}
HDRI = 'suburban_parking_area'
CHARS = ['Xbot.glb', 'Michelle.glb']

def model(mid, res='1k'):
    files = json.loads(get(f'https://api.polyhaven.com/files/{mid}'))
    g = files['gltf'].get(res) or files['gltf'][sorted(files['gltf'])[0]]
    g = g['gltf']
    d = os.path.join(ROOT, 'models', mid)
    save(os.path.join(d, os.path.basename(g['url'])), get(g['url']))
    for rel, info in g.get('include', {}).items():
        save(os.path.join(d, rel), get(info['url']))

def texture(key, tid):
    files = json.loads(get(f'https://api.polyhaven.com/files/{tid}'))
    for kind, name in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('Rough', 'rough')):
        if kind in files:
            save(os.path.join(ROOT, 'tex', f'{key}_{name}.jpg'), get(files[kind]['1k']['jpg']['url']))

if __name__ == '__main__':
    for k, t in TEXTURES.items():
        try: texture(k, t); print('tex', k)
        except Exception as e: print('FEHLT tex', k, e)
    for m in MODELS:
        try: model(m); print('model', m)
        except Exception as e: print('FEHLT model', m, e)
    files = json.loads(get(f'https://api.polyhaven.com/files/{HDRI}'))
    save(os.path.join(ROOT, 'hdri', 'sky.hdr'), get(files['hdri']['2k']['hdr']['url'])); print('hdri')
    for c in CHARS:
        save(os.path.join(ROOT, 'chars', c), get(f'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/{c}')); print('char', c)
