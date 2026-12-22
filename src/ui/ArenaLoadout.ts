import {arenaWeapons, type ArenaModelId} from '../../server/weapons.mjs';
import {fighters} from '../types';
import './arena-loadout.css';

const aircraft:Record<ArenaModelId,string> = {
  catalina: 'PBY Catalina',
  spitfire: fighters.spitfire.label,
  zero: fighters.zero.label,
  corsair: fighters.corsair.label,
  mustang: fighters.mustang.label,
};

export function arenaLoadoutHtml():string {
  return `<section id="link-arena-loadout" aria-labelledby="link-arena-title" hidden>
    <strong id="link-arena-title">Launch loadout</strong>
    <label>Aircraft
      <select id="link-arena-model" aria-describedby="link-arena-note">
        ${Object.entries(aircraft).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}
      </select>
    </label>
    <label>Weapon
      <select id="link-arena-weapon" aria-describedby="link-arena-note">
        ${Object.values(arenaWeapons).map(({id,label})=>`<option value="${id}">${label}</option>`).join('')}
      </select>
    </label>
    <small id="link-arena-note" aria-live="polite"></small>
  </section>`;
}
