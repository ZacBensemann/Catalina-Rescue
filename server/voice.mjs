// Voice is opt-in per room. Audio travels between browsers, never via this relay.
export function parseIceServers(raw) {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return list.map(({urls, username, credential}) => {
      const entries = Array.isArray(urls) ? urls : [urls];
      if (!entries.length || !entries.every(url =>
        typeof url === 'string' && /^(stun|turn|turns):[^\s/]+$/i.test(url))) throw Error();
      if (!entries.some(url => /^turns?:/i.test(url))) return {urls};
      if (typeof username !== 'string' || !username ||
          typeof credential !== 'string' || !credential) throw Error();
      return {urls, username, credential};
    });
  } catch {
    console.warn('Invalid VOICE_ICE_SERVERS. Continuing without configured STUN/TURN.');
    return [];
  }
}

const iceServers = parseIceServers(process.env.VOICE_ICE_SERVERS);

function presence(peer, from, enabled) {
  peer.sendJson({t:'evt', kind:'voicePresence', from, data:{enabled}});
}

export function leaveVoice(room, client) {
  if (!room.voice?.delete(client.id)) return;
  for (const id of room.voice) presence(room.players.get(id), client.id, false);
}

function signalData(data) {
  const {description, candidate} = data ?? {};
  if (description && candidate === undefined) {
    const {type, sdp} = description;
    if ((type === 'offer' || type === 'answer') &&
        typeof sdp === 'string' && sdp.length && sdp.length <= 32768) {
      return {description:{type, sdp}};
    }
  } else if (candidate && description === undefined) {
    const {candidate:line, sdpMid, sdpMLineIndex, usernameFragment} = candidate;
    if (typeof line === 'string' && line.length <= 4096 &&
        (sdpMid == null || (typeof sdpMid === 'string' && sdpMid.length <= 256)) &&
        (usernameFragment == null || (typeof usernameFragment === 'string' && usernameFragment.length <= 256)) &&
        (sdpMLineIndex == null || (Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex <= 65535))) {
      return {candidate:{candidate:line, sdpMid, sdpMLineIndex, usernameFragment}};
    }
  }
}

export function voiceEvent(room, client, {kind, data, to}) {
  // Reserve all voice events, including server-only config, before generic forwarding.
  if (typeof kind !== 'string' || !kind.startsWith('voice')) return false;
  if (kind === 'voicePresence' && typeof data?.enabled === 'boolean') {
    if (!data.enabled) leaveVoice(room, client);
    else {
      room.voice ??= new Set();
      if (room.voice.has(client.id)) return true;
      room.voice.add(client.id);
      client.sendJson({t:'evt', kind:'voiceConfig', from:'relay', data:{iceServers}});
      for (const id of room.voice) {
        if (id === client.id) continue;
        presence(client, id, true);
        presence(room.players.get(id), client.id, true);
      }
    }
  } else if (kind === 'voiceSignal' && client.id !== to &&
             room.voice?.has(client.id) && room.voice.has(to)) {
    const signal = signalData(data);
    if (signal) room.players.get(to).sendJson({t:'evt', kind, from:client.id, to, data:signal});
  }
  return true;
}
