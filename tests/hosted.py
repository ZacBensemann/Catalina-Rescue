"""Run the four-player browser scenario against the production listener in isolation."""
from pathlib import Path
import os, subprocess, sys, urllib.request, urllib.error, json
from contextlib import closing
import socket

with closing(socket.socket()) as sock:
    sock.bind(('127.0.0.1',0))
    port=str(sock.getsockname()[1])
url='http://127.0.0.1:'+port
env=dict(os.environ, PORT=port, PUBLIC_ORIGIN=url, GAME_URL=url)
server=subprocess.Popen(['node','server/hosted.mjs'],env=env,stdout=subprocess.PIPE,text=True)
try:
    assert url in server.stdout.readline()
    with urllib.request.urlopen(url+'/health') as response:
        assert json.load(response)['ok']
    with urllib.request.urlopen(url+'/?host=1') as response:
        assert b'crew-same-origin' in response.read()
    for path in ['/rooms','/server/relay.mjs','/__crew-addresses.json']:
        try:
            urllib.request.urlopen(url+path)
            raise AssertionError(path)
        except urllib.error.HTTPError as error:
            assert error.code==404
    with closing(socket.create_connection(('127.0.0.1',int(port)),timeout=3)) as connection:
        connection.sendall(b'GET / HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nOrigin: https://example.org\r\n\r\n')
        assert connection.recv(256).startswith(b'HTTP/1.1 403')
    print('Hosted routing, health and origin checks passed',flush=True)
    subprocess.run([sys.executable,'-u',str(Path(__file__).with_name('pilotfire.py'))],env=env,check=True)
    subprocess.run([sys.executable,'-u',str(Path(__file__).with_name('stations.py'))],env=env,check=True)
    subprocess.run([sys.executable,'-u',str(Path(__file__).with_name('standings.py'))],env=env,check=True)
    subprocess.run([sys.executable,'-u',str(Path(__file__).with_name('duel.py'))],env=env,check=True)
    subprocess.run([sys.executable,'-u',str(Path(__file__).with_name('mixedcrew.py'))],env=env,check=True)
finally:
    server.terminate()
    server.wait(timeout=10)
