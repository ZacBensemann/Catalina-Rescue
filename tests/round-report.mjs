import test from 'node:test';
import assert from 'node:assert/strict';
import {distinction,renderRoundReport} from '../src/ui/RoundReport.ts';
import {roundMedal} from '../src/ui/RoundMedal.ts';

test('Round distinctions use personal stats, with a plain flight report when none apply',()=>{
  const select=(kills,assists,deaths,won=false)=>distinction({kills,assists,deaths},won);
  assert.equal(select(0,0,0),'sortie');
  assert.equal(select(1,2,0,true),'victory');
  assert.equal(select(2,0,0),'survivor');
  assert.equal(select(4,2,1),'sortie');
  assert.equal(select(2,3,0,true),'support');
  assert.equal(select(5,3,0,true),'ace');
  assert.equal(new Set(['runner','ace','support','survivor','victory','sortie'].map(roundMedal)).size,6);
});

test('Flag Runner rewards personal captures even on a loss and keeps the three report columns',()=>{
  const pilot={kills:5,assists:3,deaths:1};
  const values=[{},{},{}];
  const panel={querySelectorAll:()=>values};
  function report(stats,won){
    renderRoundReport(panel,stats,won);
    const labels=[...panel.innerHTML.matchAll(/<dt>(\w+)<\/dt>/g)].map(m=>m[1]);
    assert.equal(labels.length,3);
    return Object.fromEntries(labels.map((label,i)=>[label,values[i].textContent]));
  }
  assert.deepEqual(report({...pilot,rescues:2},false),{Rescues:'2',Kills:'5',Losses:'1'});
  assert.match(panel.innerHTML,/<strong>Guardian Angel<\/strong>/);
  assert.deepEqual(report({...pilot,rescues:1,captures:2},true),{Rescues:'1',Captures:'2',Losses:'1'});
  assert.deepEqual(report({...pilot,captures:2},false),{Captures:'2',Kills:'5',Losses:'1'});
  assert.match(panel.innerHTML,/<strong>Flag Runner<\/strong>/);
  assert.deepEqual(report({...pilot,captures:0},true),{Captures:'0',Kills:'5',Losses:'1'});
  assert.match(panel.innerHTML,/<strong>Fighter ace<\/strong>/);
  assert.deepEqual(report(pilot,true),{Kills:'5',Assists:'3',Losses:'1'});
});
