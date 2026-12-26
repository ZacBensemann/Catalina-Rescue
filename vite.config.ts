import { defineConfig } from 'vite';

import {pacificMaps,type PacificMap} from './src/world/PacificMaps';
import {islandArt} from './src/ui/ChartArt';

// Build the miniature only once. A menu change just selects eight SVG paths.
const charts=Object.fromEntries((Object.keys(pacificMaps) as PacificMap[]).map(map=>
  [map,pacificMaps[map].islands.map(island=>islandArt(map,island))]));

export default defineConfig({
  define:{__CHART_ART__:JSON.stringify(charts)},
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
  },
});
