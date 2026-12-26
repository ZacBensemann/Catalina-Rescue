"""Run local browser checks, optionally selecting scenarios by filename stem."""
from pathlib import Path
import os, subprocess, sys, urllib.request, urllib.error, json
from contextlib import closing
import socket
from argparse import ArgumentParser

default=['pilotfire','stations','standings','duel','mixedcrew']
parser=ArgumentParser()
fjord_views={'fjord':['--hold'], 'fjord_touch':['--touch','--route','1'], 'fjord_fpv':['--fpv','--route','2'], 'fjord_storm':['--storm']}
milford_views={'milford':[], 'milford_dusk':['--only','falls','--dusk'], 'milford_storm':['--only','bay','--storm'], 'milford_falls':['--only','falls'], 'milford_fpv':['--cockpit'], 'milford_touch':['--touch'], 'milford_cold':['--only','cold'], 'milford_perf':['--only','falls','--fps']}
wanaka_views={'wanaka':[], 'wanaka_fpv':['--cockpit'], 'wanaka_touch':['--touch'], 'wanaka_cold':['--only','cold'], 'wanaka_perf':['--only','hawea','--fps']}
shared_flights={region+'_'+scenario:(region,scenario) for region in ('wanaka','milford')
                for scenario in ('crew','late','ops','public')}
wanaka_battles={'wanaka_battle':'queenstown_battle','wanaka_tag':'queenstown_tag','wanaka_solo':'tasman_solo'}
parser.add_argument('--only',nargs='+',choices=default+list(fjord_views)+['fjord_pair']+list(milford_views)+list(wanaka_battles)+['wanaka_switch','milford_switch']+list(wanaka_views)+list(shared_flights)+['queenstown_mission','alpine_preview','alpine_full','alpine_final','alpine_pair_final','queenstown_public','queenstown_ops','queenstown_crew','queenstown_late','queenstown_battle','queenstown_tag','queenstown_solo','queenstown','queenstown_touch','queenstown_fpv','queenstown_cold','blackout_solo','blackout_touch','landscape','photo_sky','flood_smoke','flood_final','wingtip_smoke','timed_battle','contact_smoke','arena_wrecks','engine_smoke','control_smoke','sights','pilot_log','profiles','profile_transfer','view_switch','view_touch','panel_glance','gun_feedback','island_hop','menu_navigation','menu_joystick','menu_text','solo_dogfight','solo_arena','career_debrief','tasman_gallery','graphics_gallery','water_gallery','inspect_aircraft','held_fire','arena_pair','arena_silence','arena_motion','arena_jitter','menu_planes','shared_setup','return_lobby','exit_touch','exit_duel','duel_radial','exit_mission','volcano','nature_pair','forces','touch_layout','controller_chords','operations','public_flights','public_arena','removal_lobby','removal_arena','tasman_rescue','tasman_crew','tasman_approach','tasman_battle','tasman_tag','tasman_solo','skydive','skydive_touch','skydive_free','wanaka_jump','wanaka_preview','wanaka_free_jump','wanaka_climb','wanaka_jump_touch','tasman_three','tasman_bail','tasman_pair','tasman_cover','sunk_pair','rescue_pair','nearby_voice','deck_check','deck_landing','flood_outcomes','flood_drill','flood_pair','naval_sight','naval_pair','kit_retry','kit_pad','prehost_kit','arena_frames','solo_kit','pilot_kit','online_kit','hosted_loadout','hosted_loadout_mobile','round_report','flag_run','arena_scores_mobile','respawn_kit','arena_aim','beta_cutoff','stall_cues','accounts','view_settings','profile_callsign','finish_flight','livery','menu_landing','mode_library','menu_gamepad','livery_touch','cockpits','crash_replay','breakwater','coastal','director','director_crew','crew_marks','cockpit_vr','pacific_charts','coop_paint','director_armed','director_return','coastal_home','coastal_disconnect','coastal_settings','arena_disconnect','radar','recon','corsair','zero','mustang','mitchell','bomberwing','arena','maps','crew_scroll','bot_roster','voice','team_voice','dogfight_bots','team_results','team_mobile','voting','debrief'],default=default)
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
    sky='lighting/noordhoek_sunset_4k.hdr'
    built_sky=Path('dist')/sky
    if 'photo_sky' in scenarios or built_sky.is_file():
        assert built_sky.is_file(), 'Build the photo sky before running this scenario'
        request=urllib.request.Request(url+'/'+sky,method='HEAD',headers={'Accept-Encoding':'gzip'})
        with urllib.request.urlopen(request) as response:
            assert response.headers.get_content_type()=='image/vnd.radiance'
            assert int(response.headers['Content-Length'])==built_sky.stat().st_size>0
            assert not response.headers.get('Content-Encoding') and not response.read()
            assert 'max-age=86400' in response.headers['Cache-Control']
            request.add_header('If-None-Match',response.headers['ETag'])
        try:
            urllib.request.urlopen(request)
            raise AssertionError('Sky cache revalidation missed')
        except urllib.error.HTTPError as error:
            assert error.code==304
    for path in ['/rooms','/server/relay.mjs','/__crew-addresses.json','/lighting/unlisted.hdr']:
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
        if scenario=='alpine_preview':script,flags='queenstown_mission',['--solo']
        if scenario=='alpine_full':script,flags='queenstown_mission',['--solo','--full']
        if scenario=='alpine_final':script,flags='queenstown_mission',['--solo','--final']
        if scenario=='alpine_pair_final':script,flags='queenstown_mission',['--final']
        if scenario=='queenstown_ops':script,flags='queenstown_crew',['--ops']
        if scenario=='queenstown_late':script,flags='queenstown_crew',['--late']
        if scenario=='queenstown_solo':script,flags='tasman_solo',['--queenstown']
        if scenario=='queenstown_touch':script,flags='queenstown',['--touch']
        if scenario=='queenstown_fpv':script,flags='queenstown',['--cockpit']
        if scenario=='queenstown_cold':script,flags='queenstown',['--only','cold']
        if scenario=='wanaka_preview':script,flags='wanaka_jump',['--preview']
        if scenario=='wanaka_free_jump':script,flags='skydive_free',['--wanaka']
        if scenario in ('wanaka_climb','wanaka_jump_touch'):
            script,flags='skydive' if scenario=='wanaka_climb' else 'skydive_touch',['--wanaka']
        if scenario in fjord_views:script,flags='fjord',fjord_views[scenario]
        if scenario in milford_views:script,flags='milford',milford_views[scenario]
        if scenario in wanaka_views:script,flags='queenstown',['--wanaka',*wanaka_views[scenario]]
        if scenario in wanaka_battles:script,flags=wanaka_battles[scenario],['--wanaka']
        if scenario in shared_flights:
            region,kind=shared_flights[scenario]
            script='queenstown_public' if kind=='public' else 'queenstown_crew'
            flags=['--'+region]
            if kind in ('ops','late'):flags.append('--'+kind)
        if scenario=='blackout_touch':script,flags='blackout_solo',['--touch']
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
