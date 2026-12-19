# Self-hosting crew voice

The game server introduces voice participants over the room WebSocket. Each pair of browsers then exchanges WebRTC audio directly or through a TURN service. **Join voice only with trusted players.** [ICE candidates can expose a participant's public IP address](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidate/address) to other voice peers. Adding TURN alone does not force relay-only connections.

## Choose who hears you

After joining voice, **Room** sends your voice to all connected voice participants by default. In Team Deathmatch, check **Team transmit only** in the Voice panel to send push-to-talk and open mic audio only to teammates. Each pilot chooses their own audience. Ask teammates to check Team before replying with tactics.

Switching audiences releases push-to-talk and turns off open mic. Press again to speak. The Team setting carries into rematches, with the mic off. If the team roster stops updating for three seconds, the game stops Team transmission until updates resume and you press to talk again.

Your browser keeps its WebRTC connections to both sides so you still hear Room calls. The same IP address considerations apply in Team mode. If your team assignment becomes unavailable, Team stays checked and your browser stops sending microphone audio until it knows your team again. Uncheck Team to resume Room transmissions.

## Host an Internet room

1. With Node 24, run `npm ci` and `npm run build`. Forward HTTPS and WebSocket upgrades at the site root to one game process on port 8080. Set `PUBLIC_ORIGIN` to the exact public HTTPS origin. Browsers require [a secure context and microphone permission](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). Localhost works for development. Use HTTPS for phones, even on home Wi-Fi.
2. Provision ICE services. [STUN discovers an external address and TURN relays traffic](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols) when direct connections fail. For Internet rooms, offer both. If the relay supplies an empty list, opted-in browsers use Google's public STUN service at `stun:stun.l.google.com:19302`. No TURN service is provided by default, so some pairs may be unable to connect.
3. Set `VOICE_ICE_SERVERS` to a JSON array in the server environment before startup. Each `urls` accepts a string or list. Supply both `username` and `credential` strings for TURN. Replace all placeholders in this PowerShell example with values from your service.

```powershell
$env:PUBLIC_ORIGIN = 'https://game.example.org'
$env:VOICE_ICE_SERVERS = '[{"urls":"stun:ice.example.org:3478"},{"urls":["turn:ice.example.org:3478?transport=udp","turns:ice.example.org:5349?transport=tcp"],"username":"TEMPORARY_USER","credential":"TEMPORARY_PASSWORD"}]'
npm start
```

Browsers that opt into room voice receive these credentials. Use limited, expiring TURN credentials valid for the planned session. Keep provider API keys and TURN signing secrets out of this list. Rotate credentials between sessions. Restarting the game process ends active rooms.

## Check a session

After building, run `python -u tests/hosted.py --only voice` with Edge and Playwright installed. To exercise 16 synthetic microphones across four browser instances, set `$env:VOICE_FULL_ROOM='1'` first. These local checks do not measure real Internet latency or TURN coverage.

- **No microphone prompt** — Check HTTPS, browser site permissions, OS microphone access and the selected input device. Have both players join voice and test in both directions with headsets.
- **Only some pairs can hear each other** — Test across different networks. Check startup warnings for malformed JSON, which falls back to an empty list. Verify TURN credentials and that your provider supports the configured transports. A working game connection alone does not establish an audio path.
- **Audio breaks up as players join** — A full mesh of 16 voice participants has 120 pairs. Each player can send and receive up to 15 streams. At an illustrative 32 kbit/s per stream, that is 480 kbit/s in each direction per player before packet overhead, game traffic and crew video. Check upload capacity, CPU load and TURN quotas. Compare with fewer voice participants and crew video off.
