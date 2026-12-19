'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ObjectiveTracker } = require('../live/objectives');

test('2–2 no es alma: quinto y sexto elementales siguen aceptados', () => {
 const t = new ObjectiveTracker();
 for (const [i,team] of [1,2,1,2,1,2].entries()) {
  assert.equal(t.recordDragonKill({team,at:310+i*310,dragonType:'Infernal',id:i,source:'live-client'}),true);
 }
 assert.equal(t.scores[1].dragon,3); assert.equal(t.scores[2].dragon,3);
 assert.equal(t.dragon.nextSpawnAt,2160);
 assert.equal(t.observeNextDragon('Infernal',1900),true);
});
test('Ancestral antes de 30:00 se registra y una captura vieja no lo resucita', () => {
 const t = new ObjectiveTracker();
 for(let i=0;i<4;i++) t.recordDragonKill({team:1,at:301+i*301,dragonType:'Infernal',id:i,source:'live-client'});
 assert.equal(t.observeDragonSpawn('Elder',1570),true);
 assert.equal(t.recordDragonKill({team:2,at:1580,dragonType:'Elder',id:'elder',source:'live-client'}),true);
 assert.equal(t.observeDragonSpawn('Elder',1583),false);
 const s=t.snapshot(1583);
 assert.equal(s.active.dragon,false); assert.equal(s.notices.dragon.dragonType,'Elder');
 assert.equal(s.camps.find(c=>c.kind==='dragon').spawnAt,1940);
 assert.equal(s.buffs[2].kind,'elder');
});
test('Elder explícito con historial incompleto no pierde la muerte ni inventa alma', () => {
 const t=new ObjectiveTracker();
 assert.equal(t.recordDragonKill({team:2,at:1900,dragonType:'Elder',id:1,source:'live-client'}),true);
 assert.equal(t.scores[1].dragon,0); assert.equal(t.scores[2].dragon,1);
 assert.equal(t.snapshot(1901).active.dragon,false);
});
test('el timer sigue presente en los últimos milisegundos antes del spawn', () => {
 const t=new ObjectiveTracker();
 assert.ok(t.snapshot(299.98).camps.some(c=>c.kind==='dragon'));
 assert.equal(t.snapshot(300).unknown.dragon,true);
});
