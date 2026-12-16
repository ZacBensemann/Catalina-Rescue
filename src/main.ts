import './style.css';
import { MissionConfig } from './types';
import { GameEngine } from './game/GameEngine';
import { LobbyUI } from './ui/LobbyUI';
import { HudUI } from './ui/HudUI';

const defaultConfig: MissionConfig = {
  seats: {
    pilot: { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' },
    gunner: { role: 'gunner', control: 'keyboard', gamepadIndex: -1, label: 'MOUSE' },
    ops: { role: 'ops', control: 'ai', gamepadIndex: -1, label: 'AI' },
  },
  loadout: {
    airframe: 'rescue',
    turret: 'fifty_cal',
    engines: 'standard',
    opsGear: 'fast_winch',
  },
  enemyFighters: 3,
  enemyGunboats: 1,
  rescueCount: 2,
  mineCount: 2,
  difficulty: 'veteran',
  weather: 'golden_clear',
  invertPitch: false,
};

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const lobbyRoot = document.getElementById('lobby-root') as HTMLElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

let lastConfig = structuredClone(defaultConfig);

const hud = new HudUI(hudRoot, {
  onToggleCam: () => engine.toggleCameraMode(),
  onOpenLobby: () => {
    engine.setPaused(true);
    hud.hide();
    lobby.show(engine.canResume());
  },
  onToggleMute: () => engine.toggleMute(),
  onRestart: () => {
    engine.startMission(lastConfig);
  },
});

const lobby = new LobbyUI(lobbyRoot, defaultConfig, (cfg) => {
  lastConfig = cfg;
  lobby.hide();
  hud.show();
  engine.startMission(cfg);
});

const engine = new GameEngine(canvas, {
  onHudUpdate: (snap, islands) => hud.update(snap, islands),
  onGamepadPoll: (pads) => lobby.updateGamepads(pads),
  onPauseRequest: () => {
    if (!engine.canResume()) return;
    if (lobby.isVisible()) {
      lobby.hide();
      hud.show();
      engine.setPaused(false);
    } else {
      engine.setPaused(true);
      hud.hide();
      lobby.show(true);
    }
  },
});

hud.hide();
lobby.show();
