"""Run python tests/public_component.py with Edge, Playwright and npm dependencies.

Exercise the real public flight browser without starting a game or a relay.
The in-memory bundle includes its CSS. Resolve requests by hand to reproduce
responses arriving after a room menu has been reset.
"""
import json
from pathlib import Path
import subprocess

from playwright.sync_api import expect, sync_playwright


def component():
    script = """
      import {build} from 'esbuild';
      const result=await build({entryPoints:['src/ui/PublicFlights.ts'],bundle:true,
        format:'iife',globalName:'flights',outfile:'component.js',write:false});
      console.log(JSON.stringify(Object.fromEntries(
        result.outputFiles.map(f=>[f.path.split('.').at(-1),f.text]))));
    """
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', script], cwd=Path(__file__).resolve().parents[1]))


def exercise(page, bundle):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_content('<main id="link-start"></main><button id="elsewhere">Settings</button>')
    page.add_style_tag(content=bundle['css'])
    page.add_script_tag(content=bundle['js'])
    page.evaluate("""() => {
        window.pending = [];
        window.joined = [];
        window.browserUI = new flights.PublicFlights(document.querySelector('#link-start'),
          () => new Promise((resolve,reject) => pending.push({resolve,reject})),
          listing => joined.push(listing));
    }""")
    browse = page.locator('#public-browse')
    refresh = page.locator('#public-refresh')
    status = page.locator('#public-status')
    results = page.locator('#public-results')
    join = page.locator('[data-join-public]')
    room = dict(listing='c6a49639285d010334f1ad08', players=3, capacity=16,
                active=True, mode='teams', map='fjord')

    def resolve(index, rooms):
        page.evaluate('([index,rooms])=>pending[index].resolve(rooms)', [index, rooms])

    # Reopening must not let an earlier response replace the new empty list.
    browse.click()
    expect(results).to_have_attribute('aria-busy', 'true')
    page.evaluate('browserUI.reset()')
    expect(browse).to_have_attribute('aria-expanded', 'false')
    browse.click()
    resolve(1, [])
    expect(status).to_contain_text('No public flights')
    resolve(0, [room])
    expect(join).to_have_count(0)
    expect(status).to_contain_text('No public flights')

    # Repeated keyboard/controller activations share the same pending request.
    refresh.focus()
    refresh.press('Enter')
    refresh.press('Enter')
    assert page.evaluate('pending.length') == 3
    expect(refresh).to_be_focused()
    page.evaluate("pending[2].reject(new Error('private failure detail'))")
    expect(status).to_contain_text('Could not load')
    expect(status).not_to_contain_text('private failure detail')
    expect(results).to_have_attribute('aria-busy', 'false')
    expect(refresh).to_be_focused()

    # A retry recovers, without displaying the opaque listing as a room code.
    refresh.click()
    resolve(3, [dict(room, players=16), dict(room, players=0), room])
    expect(status).to_contain_text('1 public flight')
    expect(results).to_contain_text('Fjord Run')
    expect(results).not_to_contain_text(room['listing'])
    expect(join).to_have_count(1)
    expect(refresh).to_be_focused()
    assert room['listing'] not in results.inner_html()
    join.evaluate('button => {window.oldButton = button}')
    join.click()
    assert page.evaluate('joined') == [room['listing']]
    page.evaluate('browserUI.reset()')
    page.evaluate('oldButton.click()')
    assert page.evaluate('joined') == [room['listing']]
    expect(browse).to_be_focused()
    expect(join).to_have_count(0)

    # A stale error must not end the next refresh or steal unrelated focus.
    browse.click()
    page.locator('#elsewhere').focus()
    page.evaluate('browserUI.reset()')
    expect(page.locator('#elsewhere')).to_be_focused()
    browse.click()
    page.evaluate("pending[4].reject(new Error('obsolete'))")
    expect(results).to_have_attribute('aria-busy', 'true')
    resolve(5, [room])
    expect(join).to_be_visible()
    expect(results).to_have_attribute('aria-busy', 'false')
    assert not errors, errors


if __name__ == '__main__':
    assets = component()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge')
        exercise(browser.new_page(), assets)
        browser.close()
    print('Public browser stale responses, duplicate refresh, retry, join and focus passed')
