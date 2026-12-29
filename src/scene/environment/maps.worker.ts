import {canopyAtlas} from './Roadside';
import {pavement} from './Pavement';
import type {SceneryMaps} from './Landscape';

const maps:SceneryMaps={atlas:canopyAtlas(),pavement:pavement()};
self.postMessage(maps,{transfer:[maps.atlas.pixels.buffer,maps.pavement.pixels.buffer]});
