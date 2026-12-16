import './style.css';
import { CrewLink } from './ui/CrewLink';

const crew = new CrewLink();
if (new URLSearchParams(location.search).get('crew') !== '1') void import('./startGame').then(game => game.startGame(crew));
else document.getElementById('lobby-root')!.innerHTML = '<p>Use Crew link to join the pilot.</p>';
