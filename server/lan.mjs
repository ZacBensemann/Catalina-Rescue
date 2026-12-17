// Serve the built game, without exposing Vite's development endpoints to the LAN.
import {preview} from 'vite';
import {networkInterfaces} from 'node:os';
import {createRelayServer} from './relay.mjs';

createRelayServer().listen(5174,'0.0.0.0', () => console.log('Crew relay listening on port 5174'));

// A pilot opening localhost needs a phone-reachable address for QR invites.
const crewAddresses = {
  name: 'crew-addresses',
  configurePreviewServer(server) {
    server.middlewares.use('/__crew-addresses.json', (req, res) => {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
        res.writeHead(404).end();
        return;
      }
      const addresses = Object.values(networkInterfaces()).flat()
        .filter(info => info && info.family === 'IPv4' && !info.internal &&
          /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(info.address))
        .map(info => info.address);
      res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(addresses));
    });
  }
};
await preview({plugins:[crewAddresses], preview:{host:'0.0.0.0',port:4173,strictPort:true,open:process.argv.includes('--open')}}).then(server=>server.printUrls());
