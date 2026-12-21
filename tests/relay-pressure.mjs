import assert from 'node:assert/strict';
import test from 'node:test';
import {writeTextFrame} from '../server/relay.mjs';

function sink(){
  return {writableLength:0,frames:[],write(frame){
    this.frames.push(frame);
    this.writableLength+=frame.length;
  }};
}

test('Count the framed UTF-8 payload before adding a second snapshot to a slow connection',()=>{
  const slow=sink(),fast=sink();
  const state='飛'.repeat(1200);
  const options={droppable:true,queueLimit:7200,shared:{}};
  assert.equal(writeTextFrame(slow,state,options),true);
  assert.equal(slow.writableLength,3604);
  assert.equal(writeTextFrame(slow,state,options),false);
  assert.equal(writeTextFrame(fast,state,options),true);
  assert.equal(fast.frames[0],slow.frames[0]);
  slow.writableLength=3596;
  assert.equal(writeTextFrame(slow,state,options),true);
  assert.equal(slow.writableLength,7200);
});

test('Drain drops only disposable packets and recovers with the latest state at normal cadence',()=>{
  const socket=sink();
  const state={droppable:true,queueLimit:12288};
  socket.writableNeedDrain=true;
  for(let i=0;i<20;i++)assert.equal(writeTextFrame(socket,'stale '+i,state),false);
  assert.equal(writeTextFrame(socket,'result'),true);
  assert.equal(socket.frames.length,1);
  socket.writableNeedDrain=false;
  for(let i=0;i<20;i++){
    socket.writableLength=0;
    assert.equal(writeTextFrame(socket,'live '+i,state),true);
  }
  assert.equal(socket.frames.length,21);
  socket.writableLength=0;
  assert.equal(writeTextFrame(socket,'x'.repeat(13000),state),true);
});
