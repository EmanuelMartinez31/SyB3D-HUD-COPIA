'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const express=require('express'),{EventEmitter}=require('node:events');
const {LiveStateBuilder}=require('../../ingame/live/state');
const {createLiveSummary}=require('../lib/live-summary');
const {observedContext}=require('../lib/replay-context');
const setup=require('../server');
function liveState(ended=true){
 const champs=['Aatrox','Ahri','Akali','Alistar','Amumu','Annie','Ashe','Bard','Braum','Caitlyn'];
 return new LiveStateBuilder().build({allGameData:{gameData:{gameTime:1800,gameMode:'CLASSIC',mapNumber:11},allPlayers:champs.map((championName,i)=>({riotId:`Jugador${i}#LAN`,championName,rawChampionName:`game_character_displayname_${championName}`,team:i<5?'ORDER':'CHAOS',position:['TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY'][i%5],level:15,scores:{kills:i,deaths:2,assists:3,creepScore:150,wardScore:10},items:[{itemID:1001,slot:0,count:1}]})),events:{Events:ended?[{EventID:10,EventName:'GameEnd',EventTime:1800}]:[]}}});
}
async function harness(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'reduced-')),control=new EventEmitter(),emitted=[];control.on('postgame-summary-ready',e=>emitted.push(e));let state=liveState();const app=express();const pg=setup({app,control,port:3000,dataDir:dir,injectedReadLockfile:()=>({}),injectedChampionMap:new Map(),injectedLocalJson:async url=>url.endsWith('/ingame')?state:{},injectedLcuGet:async(_,url)=>{if(url.includes('gameflow'))return {gameData:{gameId:999}};throw Error('LCU HTTP 404');}});try{await fn({pg,app,dir,emitted,setState:v=>state=v});}finally{pg.wss.close();fs.rmSync(dir,{recursive:true,force:true});}}
test('LiveStateBuilder → captura con EOG 404 e historial 404 → persiste diez jugadores sin inventar ID/daño/ganador',()=>harness(async({pg,dir,emitted})=>{
 const s=await pg.captureSummary({recapture:true});assert.equal(s.reduced,true);assert.equal(s.provisional,false);assert.equal(s.gameId,null);assert.equal(s.winner,null);assert.equal(s.source,'live-client-snapshot');
 assert.equal(pg.publicState().visible,true);assert.equal(pg.publicState().summary.captureId,s.captureId);assert.equal(emitted.length,0,'no avanza serie ni anuncia ganador');
 for(const side of ['blue','red']){assert.equal(s.teams[side].players.length,5);for(const p of s.teams[side].players){assert.equal(p.damage.champions,null);assert.equal(p.cs,null,'CS no exacto no se presenta como real');assert.equal(p.items[0],1001);assert.equal(p.kda.deaths,2);}}
 assert.equal(s.teams.blue.kills,10);assert.equal(s.teams.red.kills,35);assert.equal(fs.existsSync(path.join(dir,'latest-postgame.json')),false,'no pisa ultimo real completo');
 const saved=JSON.parse(fs.readFileSync(path.join(dir,'latest-live-postgame.json')));assert.deepEqual(saved,s);
 if (process.env.SYB_POSTGAME_PROOF_PATH) fs.writeFileSync(process.env.SYB_POSTGAME_PROOF_PATH,JSON.stringify(s,null,2));
}));
test('captura manual antes del nexo queda provisional, no final',()=>harness(async({pg,setState})=>{setState(liveState(false));const s=await pg.captureSummary();assert.equal(s.provisional,true);assert.match(s.notice,/PROVISIONAL/);}));
test('no convierte estado viejo de otra sesión en postpartida actual',()=>{const o=observedContext(liveState());o.receivedAt=new Date(Date.now()-180000).toISOString();assert.equal(createLiveSummary(o),null);});
test('no acepta resumen reducido sin KDA completo por jugador',()=>{const o=observedContext(liveState());o.players[0].kda.kills=null;assert.equal(createLiveSummary(o),null);});
module.exports={liveState};

test('boton Capturar ahora por HTTP devuelve 200 y estado reducido visible aun con LCU 404',()=>harness(async({app})=>{
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 try{const response=await fetch(`http://127.0.0.1:${server.address().port}/postgame/api/control`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'recapture'})});
  assert.equal(response.status,200);const data=await response.json();assert.equal(data.state.visible,true);assert.equal(data.state.summary.reduced,true);assert.equal(data.state.summary.teams.blue.players.length,5);
 }finally{await new Promise(resolve=>server.close(resolve));}
}));
