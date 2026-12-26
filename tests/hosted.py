"""Run local browser checks, optionally selecting scenarios by filename stem."""
from pathlib import Path
import os, subprocess, sys, urllib.request, urllib.error, json
from contextlib import closing
import socket
from argparse import ArgumentParser

default=['pilotfire','stations','standings','duel','mixedcrew']
parser=ArgumentParser()
parser.add_argument('--only',nargs='+',choices=default+['flood_smoke','flood_final','wingtip_smoke','timed_battle','contact_smoke','arena_wrecks','engine_smoke','control_smoke','sights','pilot_log','profiles','profile_transfer','view_switch','view_touch','panel_glance','gun_feedback','island_hop','menu_navigation','menu_joystick','menu_text','solo_dogfight','solo_arena','career_debrief','tasman_gallery','graphics_gallery','water_gallery','inspect_aircraft','held_fire','arena_pair','arena_silence','arena_motion','arena_jitter','menu_planes','shared_setup','return_lobby','exit_touch','exit_duel','duel_radial','exit_mission','volcano','nature_pair','forces','touch_layout','controller_chords','operations','public_flights','public_arena','removal_lobby','removal_arena','tasman_rescue','tasman_crew','tasman_approach','tasman_battle','tasman_tag','tasman_solo','skydive','skydive_touch','skydive_free','tasman_three','tasman_bail','tasman_pair','tasman_cover','sunk_pair','rescue_pair','nearby_voice','deck_check','deck_landing','flood_outcomes','flood_drill','flood_pair','naval_sight','naval_pair','kit_retry','kit_pad','prehost_kit','arena_frames','solo_kit','pilot_kit','online_kit','hosted_loadout','hosted_loadout_mobile','round_report','flag_run','arena_scores_mobile','respawn_kit','arena_aim','beta_cutoff','stall_cues','accounts','view_settings','profile_callsign','finish_flight','livery','menu_landing','mode_library','menu_gamepad','livery_touch','cockpits','crash_replay','breakwater','coastal','director','director_crew','crew_marks','cockpit_vr','pacific_charts','coop_paint','director_armed','director_return','coastal_home','coastal_disconnect','coastal_settings','arena_disconnect','radar','recon','corsair','zero','mustang','mitchell','bomberwing','arena','maps','crew_scroll','bot_roster','voice','team_voice','dogfight_bots','team_results','team_mobile','voting','debrief'],default=default)
scenarios=parser.parse_args().only

with closing(socket.socket()) as sock:
    sock.bind(('127.0.0.1',0))
    port=str(sock.getsockname()[1])
url='http://127.0.0.1:'+port
env=dict(os.environ, PORT=port, PUBLIC_ORIGIN=url, GAME_URL=url)
command=['node','server/hosted.mjs']
if 'beta_cutoff' in scenarios: env['MAYDAY_BETA_SECONDS']='40'
if 'accounts' in scenarios:
    from tempfile import TemporaryDirectory
    account_dir=TemporaryDirectory()
    env['MAYDAY_TEST_DB']=str(Path(account_dir.name)/'test.sqlite')
    command.append('--local-accounts')
server=subprocess.Popen(command,env=env,stdout=subprocess.PIPE,text=True)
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
    for scenario in scenarios:
        script='battle_smoke' if scenario in ('voting','debrief') else scenario
        flags=['--vote','--mobile-guest','--teams'] if script=='battle_smoke' else []
        if scenario in ('zero','mustang'):
            script='corsair'
            flags=['--aircraft',scenario]
        if scenario=='flood_final':
            script,flags='flood_smoke',['--final']
        if scenario=='timed_battle':flags=['--overtime']
        if scenario=='director_armed':script,flags='director_return',['--armed']
        if scenario=='coastal_settings':script,flags='coastal_disconnect',['--settings']
        if scenario=='coastal_home':script,flags='coastal',['--home']
        if scenario=='radar':
            script='breakwater'
            flags=['--radar']
        if scenario=='recon':
            script='breakwater'
            flags=['--recon']
        if scenario=='bomberwing':
            script='corsair'
            flags=['--aircraft','mitchell']
        if scenario=='crash_replay' and os.getenv('ARENA_ONLY')=='1':
            flags.append('--arena-only')
        if scenario=='debrief':
            flags.append('--debrief')
        subprocess.run([sys.executable,'-u',str(Path(__file__).with_name(script+'.py')),*flags],env=env,check=True)
finally:
    server.terminate()
    server.wait(timeout=10)
    if "accounts" in scenarios: account_dir.cleanup()
