import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

const flight = {
  at: 1800000000000, aircraft: 'Catalina', mode: 'Rescue', result: 'Victory',
  seconds: 300, score: 500, kills: 0, assists: 0, deaths: 0, rescued: 1,
};
const archived = {
  flights: 4, seconds: 900, score: 2000, kills: 6, assists: 1, deaths: 3, rescued: 1, bestKills: 5,
};

function storage(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const rows = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: key => rows.get(key) ?? null,
    setItem: (key, value) => rows.set(key, String(value)),
    removeItem: key => rows.delete(key),
  }});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  return rows;
}

test('Pilot names are normalized and invalid edits leave the active roster intact', async t => {
  storage(t);
  const p = await import('../src/game/Profiles.ts?validation');
  assert.deepEqual(p.activeProfile(), {id:'default', name:'Pilot 1'});
  const pilot = p.createProfile('  Blue    Leader  ');
  assert.equal(pilot.name, 'Blue Leader');
  const before = p.listProfiles();
  for (const invalid of ['', '   ', 'x'.repeat(25), 'A\u0000B', 'pILOT  1']) {
    assert.throws(() => p.createProfile(invalid));
    assert.throws(() => p.renameProfile(invalid));
  }
  assert.throws(() => p.createProfile('blue leader'));
  assert.throws(() => p.selectProfile('unknown'));
  assert.deepEqual(p.listProfiles(), before);
  assert.deepEqual(p.activeProfile(), pilot);
});

test('Two tabs keep independent selections when either adds or renames a pilot', async t => {
  storage(t);
  const a = await import('../src/game/Profiles.ts?firstTab');
  const b = await import('../src/game/Profiles.ts?secondTab');
  const lead = a.createProfile('Lead');
  // A tab left open while the same pilot is renamed should pick up the
  // new name on the next export without switching to a newly selected pilot.
  b.selectProfile(lead.id);
  b.renameProfile('Falcon');
  const wing = b.createProfile('Wing');
  assert.deepEqual(a.activeProfile(),{id:lead.id,name:'Falcon'});
  assert.equal(b.activeProfile().id, wing.id);
  assert.deepEqual(b.listProfiles().map(p => p.name), ['Pilot 1', 'Falcon', 'Wing']);
  assert.notEqual(a.profileKey('paint'), b.profileKey('paint'));
});

// Each failed import puts that tab into session-only mode. Give all the
// modules it imports the same fresh instance suffix to simulate a new browser.
for(const fail of ['pilotLog','pilotArchive','circuit.best.spires','livery','dogfightKit','profiles']){
  test('A failed '+fail+' write keeps the imported pilot in this tab only',async t=>{
    const rows=storage(t);
    const suffix='?quota='+fail;
    const hook=registerHooks({resolve(specifier,context,next){
      const result=next(specifier,context);
      if(context.parentURL?.endsWith(suffix) && result.url.endsWith('.ts')){
        return {...result,url:result.url+suffix};
      }
      return result;
    }});
    t.after(()=>hook.deregister());
    const p=await import('../src/game/Profiles.ts'+suffix);
    const log=await import('../src/game/PilotLog.ts'+suffix);
    const paint=await import('../src/game/Livery.ts'+suffix);
    const equipment=await import('../src/game/PilotKit.ts'+suffix);
    const {restoreProfile,serializeProfile}=await import('../src/game/ProfileBackup.ts'+suffix);
    const original=p.renameProfile('Before');
    log.recordFlight(flight);
    const previousKit=equipment.savePilotKit('zero','autocannon');
    const persisted=new Map(rows);
    const write=localStorage.setItem;
    let failed=false;
    localStorage.setItem=(key,value)=>{
      if(key.startsWith('mayday.'+fail+'.')){
        failed=true;
        throw new Error('Quota exceeded');
      }
      write(key,value);
    };
    const bests={orangeSmoke:{lagoon:88},circuit:{spires:91.5}};
    const kit={model:'mitchell',weapon:'heavy'};
    const save={format:'mayday.pilot',version:1,name:'Imported',livery:'night',log:{flights:[flight],archived},bests,kit};
    const pilot=restoreProfile(JSON.stringify(save));
    assert.ok(failed);
    assert.deepEqual(rows,persisted);
    assert.deepEqual(JSON.parse(serializeProfile()),save);
    assert.ok(log.logSessionOnly(pilot.id));
    assert.ok(equipment.pilotKitSessionOnly(pilot.id));
    assert.deepEqual(equipment.readPilotKit(pilot.id),kit);
    assert.deepEqual(equipment.readPilotKit(original.id),previousKit);
    assert.equal(paint.getLivery(120,pilot.id).id,'night');
    assert.deepEqual(log.readFlights(original.id),[flight]);
    const fresh=await import('../src/game/Profiles.ts?reopen='+fail);
    assert.deepEqual(fresh.listProfiles(),[original]);
    assert.deepEqual(fresh.activeProfile(),original);
  });
}

test('Saved pilot choice survives reload and failed writes stay local to that session', async t => {
  const rows = storage(t);
  const p = await import('../src/game/Profiles.ts?initial');
  const pilot = p.createProfile('Raven');
  const persisted = new Map(rows);
  const next = await import('../src/game/Profiles.ts?reload');
  assert.deepEqual(next.activeProfile(), pilot);
  localStorage.setItem = () => { throw Error('Storage full'); };
  next.renameProfile('Falcon');
  next.selectProfile('default');
  assert.equal(next.selectProfile(pilot.id).name, 'Falcon');
  assert.deepEqual(rows, persisted);
  assert.deepEqual((await import('../src/game/Profiles.ts?afterQuota')).activeProfile(), pilot);
});

test('Legacy pilot keeps history, career and paint as the active pilot changes', async t => {
  const rows = storage(t);
  rows.set('mayday.pilotLog.v1', JSON.stringify([flight]));
  rows.set('mayday.pilotArchive.v1', JSON.stringify(archived));
  rows.set('mayday.livery.v1', 'night');
  // Import one shared profile module so the logbook and paint observe the same switches.
  const p = await import('../src/game/Profiles.ts');
  const {readFlights, readCareer, recordFlight} = await import('../src/game/PilotLog.ts');
  const {getLivery, setLivery} = await import('../src/game/Livery.ts');
  assert.deepEqual(readFlights(), [flight]);
  const career = readCareer();
  assert.equal(career.flights, 5);
  assert.equal(career.bestKills, 5);
  assert.equal(getLivery(120).id, 'night');

  const wing = p.createProfile('Wing');
  assert.deepEqual(readFlights(), []);
  assert.equal(readCareer().flights, 0);
  assert.equal(getLivery(120).id, 'stock');
  assert.ok(setLivery('rescue', 0));
  const other = {...flight, rescued:0, seconds:20};
  recordFlight(other);
  assert.equal(p.renameProfile('Scout').id, wing.id);
  assert.deepEqual(readFlights(), [other]);
  assert.equal(getLivery(120).id, 'rescue');
  p.selectProfile('default');
  assert.deepEqual(readCareer(), career);
  assert.equal(getLivery(120).id, 'night');
  // Finish a flight started by Scout after the menu has switched back.
  const final = {...other, at:other.at + 1, seconds:10};
  recordFlight(final, wing.id);
  assert.deepEqual(readFlights(), [flight]);
  p.selectProfile(wing.id);
  assert.deepEqual(readFlights(), [final, other]);
  assert.equal(readCareer().seconds, 30);
  assert.equal(readCareer().bestKills, 0);

  await t.test('Backup omits match identifiers and restores a distinct career with earned paint', async () => {
    const {serializeProfile, restoreProfile} = await import('../src/game/ProfileBackup.ts');
    const {importLog} = await import('../src/game/PilotLog.ts');
    const {careerRank} = await import('../src/game/Career.ts');
    const {readPilotKit,savePilotKit} = await import('../src/game/PilotKit.ts');
    const original = p.selectProfile('default');
    const match = 'e4d9834b-61d2-49c4-af3b-69c2aed5c780:abcdef123456';
    const battle = {...flight, mode:'Flag Run', captures:2, rescued:0, at:flight.at + 10};
    recordFlight({...battle, match});
    const fullCareer = readCareer();
    const rank = careerRank(fullCareer);
    assert.ok(rank.xp >= 120);
    const raw = serializeProfile();
    const save = JSON.parse(raw);
    assert.deepEqual(save, {
      format:'mayday.pilot', version:1, name:original.name, livery:'night',
      log:{flights:[battle, flight], archived},
    });
    const before = new Map(rows);
    for (const occupied of [original.id, wing.id, 'unknown']) {
      assert.throws(() => importLog(save.log, occupied));
    }
    for (const invalid of [
      '{', 'null', { ...save, version:2 }, { ...save, format:'other' },
      { ...save, name:'  ' }, { ...save, livery:'unknown' },
      { ...save, bests:{orangeSmoke:{lagoon:0}} },
      ...[null,[],{}, {model:'zero'}, {weapon:'heavy'}, {model:'cessna',weapon:'heavy'},
        {model:'corsair',weapon:'flak'}].map(kit=>({...save,kit})),
      { ...save, log:{...save.log, flights:[{...flight, kills:-1}]} },
      { ...save, log:{...save.log, archived:{...archived, seconds:-1}} },
    ]) {
      assert.throws(() => restoreProfile(typeof invalid === 'string' ? invalid : JSON.stringify(invalid)));
    }
    assert.deepEqual(rows, before);
    assert.deepEqual(p.activeProfile(), original);
    const copy = restoreProfile(raw);
    assert.notEqual(copy.id, original.id);
    assert.equal(copy.name, original.name + ' (2)');
    assert.deepEqual(readCareer(copy.id), fullCareer);
    assert.deepEqual(careerRank(readCareer(copy.id)), rank);
    assert.equal(getLivery(rank.xp, copy.id).id, 'night');
    assert.deepEqual(readPilotKit(copy.id),{model:'catalina',weapon:'fifty_cal'});
    assert.deepEqual(readFlights(original.id), [{...battle, match}, flight]);
    assert.deepEqual(readFlights(copy.id), [battle, flight]);
    const kit=savePilotKit('corsair','heavy');
    const equipped=JSON.parse(serializeProfile());
    assert.deepEqual(equipped.kit,kit);
    const imported=restoreProfile(JSON.stringify({...equipped,kit:{...kit,localBoost:true,damage:999}}));
    assert.notEqual(imported.id,copy.id);
    assert.deepEqual(JSON.parse(serializeProfile()).kit,kit);
    savePilotKit('spitfire','autocannon');
    assert.deepEqual(readPilotKit(copy.id),kit);
    p.selectProfile(wing.id);
    const unearned = {...JSON.parse(serializeProfile()), livery:'night'};
    assert.throws(() => restoreProfile(JSON.stringify(unearned)));
    assert.equal(p.activeProfile().id, wing.id);
  });

  // Losing storage must never copy another pilot's cached flights or paint.
  const persisted = new Map(rows);
  localStorage.getItem = localStorage.setItem = () => { throw Error('Storage denied'); };
  const guest = p.createProfile('Visitor');
  assert.equal(readCareer().flights, 0);
  assert.equal(getLivery(120).id, 'stock');
  recordFlight(flight);
  assert.ok(setLivery('lagoon', 30));
  p.selectProfile(wing.id);
  assert.deepEqual(readFlights(), [final, other]);
  assert.equal(getLivery(120).id, 'rescue');
  p.selectProfile(guest.id);
  assert.deepEqual(readFlights(), [flight]);
  assert.equal(getLivery(120).id, 'lagoon');
  assert.deepEqual(rows, persisted);
});
