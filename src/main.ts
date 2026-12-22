import {installMenuNavigation} from './ui/MenuNavigation';
import './style.css';
import { CrewLink } from './ui/CrewLink';
import { RoomVoice } from './net/RoomVoice';
import { VoiceChat } from './ui/VoiceChat';

const crew = new CrewLink();
new VoiceChat(new RoomVoice());
// Invite links use the same live setup and room dock as the host.
void import('./startGame').then(game => game.startGame(crew));

installMenuNavigation();
