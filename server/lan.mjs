// Serve the built game, without exposing Vite's development endpoints to the LAN.
import {preview} from 'vite';
import './relay.mjs';
await preview({preview:{host:'0.0.0.0',port:4173,strictPort:true}}).then(server=>server.printUrls());
