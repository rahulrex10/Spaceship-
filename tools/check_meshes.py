"""Check the game asset contract without Blender or a GPU."""
import json
import struct
from pathlib import Path

binary = Path('web/frontier.glb').read_bytes()
magic, version, size, length, kind = struct.unpack_from('<4sIII4s', binary)
assert (magic, version, size, kind) == (b'glTF', 2, len(binary), b'JSON')
doc = json.loads(binary[20:20+length])
assert not doc.get('images') and not doc.get('textures')
names = {'Finch','Meridian','Pathfinder','Skiff','Atlas','Patrol','Moon','Guardian',
         'Sunstone','Nocturne','Lumen','Verrin','Jora','Cael','Lira','Astronomer','Taro'}
assert {node['name'] for node in doc['nodes']} == names
total = 0
for node in doc['nodes']:
    mesh = doc['meshes'][node['mesh']]
    assert mesh['primitives']
    for p in mesh['primitives']:
        assert {'POSITION','NORMAL'} <= p['attributes'].keys()
        assert p.get('mode',4)==4
        index = doc['accessors'][p['indices']]
        assert index['count'] % 3 == 0
        total += index['count']//3
print(f'{len(names)} models, {total:,} triangles, zero image textures')
