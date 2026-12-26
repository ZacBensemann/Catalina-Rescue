import test from 'node:test';
import assert from 'node:assert/strict';
import {aircraftLabel,modeLabel} from '../src/game/FlightLabels.ts';

const flight={region:'tasman',sortie:'free',start:'air',model:'cessna'};

for(const [wanaka,name] of [[false,'Motueka Skydive'],[true,'Wānaka Skydive']]){
  test(name+' shows the same location and Cessna for climb and exit starts',()=>{
    for(const jumpExit of [false,true]){
      const config={...flight,skydive:true,wanaka,jumpExit};
      assert.equal(modeLabel(config),name);
      assert.equal(aircraftLabel(config),'Cessna 172');
    }
  });
}

test('ordinary Free Flight keeps its regional title and selected aircraft',()=>{
  for(const [settings,title,aircraft] of [
    [{},'Tasman Bay','Cessna 172'],
    [{wanaka:true,model:'spitfire'},'Wānaka · Southern Lakes','Spitfire'],
    [{queenstown:true,model:'catalina'},'Queenstown · Lake Wakatipu','PBY Catalina'],
    [{region:'pacific',model:'corsair'},'Free Flight','F4U Corsair']
  ]){
    const config={...flight,...settings};
    assert.equal(modeLabel(config),title);
    assert.equal(aircraftLabel(config),aircraft);
  }
});
