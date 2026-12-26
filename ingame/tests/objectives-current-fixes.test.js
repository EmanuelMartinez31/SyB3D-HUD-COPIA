'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {LiveClientService}=require('../live/client');
const {LiveStateBuilder}=require('../live/state');
const {allGameData}=require('./helpers');
const {visualFrame}=require('./visual-fixtures');
const {detectAliveDragon,detectNextDragon,loadNextDragonTemplates}=require('../vision/dragons');

test('allgamedata no vacío y atrasado no oculta BaronKill de eventdata ni lo duplica',async()=>{
 const all=allGameData(1251);const start={EventID:0,EventName:'GameStart',EventTime:0};const kill={EventID:3,EventName:'BaronKill',EventTime:1250,KillerName:'Jugador 01'};
 all.events={Events:[start]};const calls=[];const svc=new LiveClientService({getJson:async path=>{calls.push(path);return path.endsWith('eventdata')?{Events:[start,kill]}:all;},log:()=>{}});
 svc.running=true;await svc.tick();await svc.tick();assert.ok(calls.includes('/liveclientdata/eventdata'));
 assert.equal(svc.lastState.teams[0].objectives.baron,1);assert.equal(svc.lastState.objectives.camps.find(c=>c.kind==='baron').spawnAt,1610);
 all.events={Events:[start,kill]};await svc.tick();assert.equal(svc.lastState.teams[0].objectives.baron,1);
});
test('fallo eventdata conserva BaronKill válido en allgamedata',async()=>{
 const all=allGameData(1300);all.events={Events:[{EventID:4,EventName:'BaronKill',EventTime:1290,KillerName:'Jugador 06'}]};const svc=new LiveClientService({getJson:async path=>{if(path.endsWith('eventdata'))throw Error('404');return all;},log:()=>{}});svc.running=true;await svc.tick();assert.equal(svc.lastState.teams[1].objectives.baron,1);assert.equal(svc.lastState.objectives.camps.find(c=>c.kind==='baron').spawnAt,1650);
});
test('reinicio explícito al pasar Heraldo→Barón no resta el Heraldo al primer Baron',()=>{
 const b=new LiveStateBuilder();const build=(t,pit)=>b.build({allGameData:allGameData(t),vision:{topbar:{blue:{pit},red:{pit:0}}}});
 build(980,0);build(990,1);build(1199,1);build(1200,0);const s=build(1250,1);
 assert.equal(s.teams[0].objectives.riftHerald,1);assert.equal(s.teams[0].objectives.baron,1);assert.equal(s.objectives.camps.find(c=>c.kind==='baron').spawnAt,1610);
});
test('contador acumulado sigue funcionando sin convertir Heraldo en Baron',()=>{
 const b=new LiveStateBuilder();const build=(t,pit)=>b.build({allGameData:allGameData(t),vision:{topbar:{blue:{pit},red:{pit:0}}}});
 build(980,0);build(990,1);let s=build(1200,1);assert.equal(s.teams[0].objectives.baron,0);s=build(1250,2);assert.equal(s.teams[0].objectives.baron,1);
});
test('Océano real se reconoce con el anillo centrado, controles no son respawn',()=>{
 const r=detectNextDragon(visualFrame('9',['next-dragon']));assert.equal(r.type,'Ocean');assert.equal(r.accepted,true);assert.ok(Math.abs(r.ring.x-1826)<=2);assert.ok(Math.abs(r.ring.y-991)<=2);
 for(const n of ['4','6','8'])assert.equal(detectNextDragon(visualFrame(n,['next-dragon'])),null);
 assert.equal(detectAliveDragon(visualFrame('8',['next-dragon'])).type,'Infernal');
});
test('los siete elementos sintéticos no se intercambian al comparar la misma máscara',()=>{
 const templates=loadNextDragonTemplates();
 for(const [type,sizes]of Object.entries(templates.templates)){
 const rgba=Buffer.from(sizes['16'],'base64'),frame={width:1919,height:1079,data:Buffer.alloc(1919*1079*3)};
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){const at=(y*16+x)*4,to=((983+y)*1919+1818+x)*3;for(let c=0;c<3;c++)frame.data[to+c]=rgba[at+c];}
 assert.equal(detectAliveDragon(frame)?.type,type,type);
 }
});
