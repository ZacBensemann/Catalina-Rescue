import './style.css';
import { CrewLink } from './ui/CrewLink';

const crew = new CrewLink();
let started=false;
function openGame(){
  if(started)return;
  started=true;
  void import('./startGame').then(game => game.startGame(crew));
}
window.addEventListener('crew-pilot',openGame);
if (new URLSearchParams(location.search).get('crew') !== '1') openGame();
else document.getElementById('lobby-root')!.innerHTML = '<p>Open Multiplayer to join the pilot.</p>';
