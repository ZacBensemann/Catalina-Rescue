"""Run against npm run lan. Requires Edge, Python Playwright, NumPy and OpenCV."""
import cv2
import numpy as np
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
base = os.getenv('GAME_URL','http://127.0.0.1:4173')
expect.set_options(timeout=30000)
with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
    host = b.new_context(viewport={'width':1280,'height':760}).new_page()
    errors = []
    host.on('pageerror', lambda e:errors.append(str(e)))
    host.on('console', lambda m:errors.append(m.text[:400]) if m.type=='error' else None)
    host.goto(base)
    host.click('#crew-link-open')
    launcher = host
    with launcher.expect_popup() as popup:
        launcher.click('#link-host')
    host = popup.value
    host.on('pageerror', lambda e:errors.append(str(e)))
    host.on('console', lambda m:errors.append(m.text[:400]) if m.type=='error' else None)
    launcher.close()
    expect(host.locator('#link-room-code')).to_be_visible()
    code = host.locator('#link-room-code').inner_text()
    Path('screenshots').mkdir(exist_ok=True)
    qr = host.locator('#link-qr')
    expect(qr).to_be_visible()
    host.screenshot(path='screenshots/qr-host.jpg')
    pixels = cv2.imdecode(np.frombuffer(qr.screenshot(), dtype=np.uint8), cv2.IMREAD_COLOR)
    invite = cv2.QRCodeDetector().detectAndDecode(pixels)[0]
    assert invite.endswith('/?crew=1&code='+code),invite
    assert 'localhost' not in invite and '127.0.0.1' not in invite
    print('Decoded QR invitation for',invite.split('?')[0])
    host.click('#link-back')
    clients=[]
    for role in ['gunner','ops']:
        phone=b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
        phone.on('pageerror',lambda e:errors.append(str(e)))
        if role == 'gunner':
            phone.goto(invite)
        else:
            phone.goto(base+'/?crew=1')
            phone.fill('#link-code',code)
            phone.tap('#link-join')
        expect(phone.locator('#link-room-code')).to_have_text(code)
        phone.tap('[data-station='+role+']')
        expect(phone.locator('#link-'+role)).to_be_visible()
        clients.append(phone)
    host.click('[data-sortie=tasman]')
    host.select_option('#nz-plane','catalina')
    host.select_option('#nz-start','abel')
    host.click('#btn-run')
    for phone in clients:
        expect(phone.locator('#link-objective')).to_contain_text('NZMK',timeout=30000)
    print('Both controllers receiving live Tasman telemetry')
    clients[1].get_by_role('button',name='Kaiteriteri').tap()
    expect(host.locator('#run-guide')).to_contain_text('Kaiteriteri')
    expect(clients[0].locator('#link-objective')).to_contain_text('Kaiteriteri')
    print('Navigator selected Kaiteriteri and all three devices updated')
    host.wait_for_timeout(2200)
    host.screenshot(path='screenshots/abel.jpg')
    clients[1].screenshot(path='screenshots/operations.jpg')
    host.keyboard.press('o')
    host.select_option('[name=weather]','tropical_squall')
    host.select_option('[name=side]','left')
    host.click('#flight-settings button[type=submit]')
    host.wait_for_timeout(5000)
    host.screenshot(path='screenshots/storm.jpg')
    host.close()
    for phone in clients:
        expect(phone.locator('#link-status')).to_contain_text('closed')
    assert not errors,errors
    print('Production flight and storm passed')
    b.close()
