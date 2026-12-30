import {canopyAtlas} from './Roadside';
import {woodlandAtlas} from './SpaWoodland';
import type {SceneryMaps} from './Landscape';

const maps:SceneryMaps={atlas:canopyAtlas(),crowns:woodlandAtlas()};
self.postMessage(maps,{transfer:[maps.atlas.pixels.buffer,maps.crowns.pixels.buffer]});
