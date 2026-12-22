import type {ArenaState} from '../src/game/Arena';

export function packArenaRows(rows: Readonly<ArenaState['rows']>): unknown[][];
export function unpackArenaRows(packed: unknown): ArenaState['rows'] | null;
