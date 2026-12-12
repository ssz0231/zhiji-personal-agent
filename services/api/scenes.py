import json
from pathlib import Path

_PATH = Path(__file__).with_name('scenes.json')


def load_scenes() -> list[dict]:
    data = json.loads(_PATH.read_text(encoding='utf-8'))
    return data['scenes']


SCENES = load_scenes()
_BY_ID = {scene['id']: scene for scene in SCENES}


def scene_by_id(scene_id: str) -> dict | None:
    return _BY_ID.get(scene_id)


def scene_catalog() -> list[dict]:
    return [
        {'id': s['id'], 'label': s['label'], 'category': s['category'], 'goal': s['goal'], 'situation': s['situation'], 'tags': s['tags']}
        for s in SCENES
    ]
