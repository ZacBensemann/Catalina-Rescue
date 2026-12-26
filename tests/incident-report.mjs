import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadIncidentReport,serializeIncidentReport} from '../src/ui/IncidentReport.ts';

const created=new Date('2026-12-26T09:04:05.123+13:00');
const player={
  id:'ab109d',name:'Tūī ✈',seat:'wingman',host:false,ready:true,
  aircraftId:'private-pilot',scoreId:'private-score',mapVote:'lagoon',
  scoreTicket:'private-ticket',code:'12345',
  get profile(){throw Error('A report must not inspect the profile');},
};

test('Local text includes UTC, visible player identity and the two user fields only',()=>{
  const text=serializeIncidentReport(player,'Voice abuse','First call\r\nSecond call',created);
  assert.deepEqual(text.split('\n'),[
    'MAYDAY PACIFIC · Incident report','',
    'UTC          2026-12-25T20:04:05.123Z',
    'Player ID    ab109d',
    'Player name  Tūī ✈',
    'Seat         wingman',
    'Reason       Voice abuse',
    '','Notes','  First call','  Second call','',
  ]);
});

test('Untrusted name and notes cannot forge headers or insert direction controls',()=>{
  const actor={id:'7',seat:'ops',name:'Crew\r\nPlayer ID    fake\u202e'};
  const text=serializeIncidentReport(actor,'Spam\u2028Seat admin','a\0b\nUTC fake\u2069',created);
  assert.match(text,/^Player name +Crew Player ID fake$/m);
  assert.match(text,/^Reason +Spam Seat admin$/m);
  assert.match(text,/\n  a b\n  UTC fake\n$/);
  assert.equal(text.match(/^Player ID/gm).length,1);
  assert.equal(text.match(/^UTC/gm).length,1);
  assert.doesNotMatch(text,/[\p{Bidi_Control}\x00\r\u2028]/u);
});

test('The download uses a local plain-text blob, a neutral filename and releases the URL',async t=>{
  const anchor={click:t.mock.fn(),remove:t.mock.fn()};
  const document={body:{append:t.mock.fn()},createElement:tag=>{
    assert.equal(tag,'a');
    return anchor;
  }};
  Object.defineProperty(globalThis,'document',{value:document,configurable:true});
  t.after(()=>{delete globalThis.document;});
  const fetch=t.mock.method(globalThis,'fetch',()=>assert.fail('Unexpected upload'));
  const later=t.mock.method(globalThis,'setTimeout',()=>0);
  const create=t.mock.method(URL,'createObjectURL',()=> 'blob:local');
  const revoke=t.mock.method(URL,'revokeObjectURL',()=>{});
  downloadIncidentReport(player,'Spam','Only these notes');
  const [blob]=create.mock.calls[0].arguments;
  assert.equal(blob.type,'text/plain;charset=utf-8');
  assert.match(await blob.text(),/  Only these notes\n$/);
  assert.match(anchor.download,/^mayday-incident-[0-9T-]+Z\.txt$/);
  assert.equal(anchor.href,'blob:local');
  assert.equal(anchor.click.mock.callCount(),1);
  assert.equal(anchor.remove.mock.callCount(),1);
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(revoke.mock.callCount(),0);
  later.mock.calls[0].arguments[0]();
  assert.deepEqual(revoke.mock.calls[0].arguments,['blob:local']);
});
