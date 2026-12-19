'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const express=require('express'),{EventEmitter}=require('node:events');
const {replaySummary,parseReplay}=require('../lib/rofl-summary');
const {sanitizeProcessRows}=require('../lib/game-process');
const setup=require('../server');
const expected=require('./fixtures/real-rofl-expected.json');
function synthetic({rows=null,missing=false}={}){
 const stats=rows||Array.from({length:10},(_,i)=>({TEAM:i<5?'100':'200',WIN:i<5?'Win':'Fail',SKIN:'Champ'+i,RIOT_ID_GAME_NAME:'Jugador'+i,CHAMPIONS_KILLED:'2',NUM_DEATHS:'1',ASSISTS:'3',GOLD_EARNED:'10000',MINIONS_KILLED:'100',NEUTRAL_MINIONS_KILLED:'20',TOTAL_DAMAGE_DEALT_TO_CHAMPIONS:'15000',TOTAL_DAMAGE_DEALT:'40000',TOTAL_DAMAGE_TAKEN:'12000',ITEM0:'1001',PERK0:'8005'}));
 const version=Buffer.from('16.23.test'),h=Buffer.alloc(15);h.write('RIOT');h.writeUInt16LE(2,4);h[14]=version.length;
 const meta=Buffer.from(JSON.stringify({gameLength:1800000,statsJson:JSON.stringify(missing?[]:stats)})),tail=Buffer.alloc(4);tail.writeUInt32LE(meta.length);
 return Buffer.concat([h,version,Buffer.alloc(256),meta,tail]);
}
test('ROFL mapea daño, oro, CS real, resultado y siete objetos sin inventar ID de archivo renombrado',()=>{const s=replaySummary(synthetic(),{filename:'replay.rofl'});assert.equal(s.gameId,null);assert.match(s.captureId,/^rofl-[a-f0-9]{64}$/);assert.equal(s.winner,'blue');for(const side of ['blue','red'])for(const p of s.teams[side].players){assert.equal(p.gold,10000);assert.equal(p.cs,120);assert.equal(p.damage.champions,15000);assert.equal(p.items[0],1001);}});
test('ROFL rechaza statsJson vacío, daño ausente y resultado contradictorio',()=>{
 assert.throws(()=>replaySummary(synthetic({missing:true})),/statsJson/);
 const {rows}=parseReplay(synthetic());delete rows[0].TOTAL_DAMAGE_DEALT_TO_CHAMPIONS;
 assert.throws(()=>replaySummary(synthetic({rows})),/incompletas/);
 rows[0].TOTAL_DAMAGE_DEALT_TO_CHAMPIONS='1';rows[0].WIN='Fail';assert.throws(()=>replaySummary(synthetic({rows})),/contradictorio/);
});
test('metadatos corruptos no asignan memoria sin límite',()=>{const b=synthetic();b.writeUInt32LE(0xffffffff,b.length-4);assert.throws(()=>parseReplay(b));});
test('descubrimiento de proceso sanitizado: ruta/ID, sin claves ni selección entre varios procesos',()=>{
 const s=sanitizeProcessRows([{replayPath:'C:\\Users\\Public\\Replays\\LA1-123.rofl',gameId:null,secret:'no exportar'}]);assert.deepEqual(s,{replayPath:'C:\\Users\\Public\\Replays\\LA1-123.rofl',gameId:'LA1-123'});
 assert.equal(sanitizeProcessRows([{gameId:'LA1-1'},{gameId:'LA1-2'}]),null);
 assert.equal(sanitizeProcessRows([{replayPath:'relativo.rofl',gameId:'invalid'}]),null);
});
async function serverHarness(run,{observed=null,gameProcess=null}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rofl-postgame-')),app=express(),control=new EventEmitter(),events=[];control.on('postgame-summary-ready',e=>events.push(e));
 const pg=setup({app,control,port:3000,dataDir:dir,injectedReadLockfile:()=>null,injectedChampionMap:new Map(),injectedGameProcess:()=>gameProcess,injectedLocalJson:async u=>u.endsWith('/ingame')?observed:{},injectedLcuGet:()=>{throw Error('LCU 404');}});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{await run({pg,events,dir,url:`http://127.0.0.1:${server.address().port}`});}finally{pg.wss.close();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
}
test('HTTP: importar replay funciona sin lockfile, sin historial, sin LCU, guarda resultado completo',()=>serverHarness(async({url,dir,pg,events})=>{
 const response=await fetch(url+'/postgame/api/replay-file',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Replay-Name':'LA1-123.rofl'},body:synthetic()});assert.equal(response.status,200);
 const data=await response.json();assert.equal(data.state.visible,true);assert.equal(data.state.summary.winner,'blue');assert.equal(data.state.summary.reduced,false);assert.equal(events.length,0,'importación no avanza la serie');
 const stored=JSON.parse(fs.readFileSync(path.join(dir,'latest-postgame.json')));assert.equal(stored.source,'rofl-metadata');assert.equal(stored.teams.red.players[4].damage.champions,15000);assert.equal(pg.publicState().summary.gameId,'LA1-123');
}));
test('HTTP: origen externo rechazado y archivo corrupto no reemplaza resumen',()=>serverHarness(async({url,pg})=>{
 const headers={'Content-Type':'application/octet-stream','X-Replay-Name':'test.rofl'};
 const forbidden=await fetch(url+'/postgame/api/replay-file',{method:'POST',headers:{...headers,Origin:'https://example.org'},body:synthetic()});assert.equal(forbidden.status,403);
 const bad=await fetch(url+'/postgame/api/replay-file',{method:'POST',headers,body:Buffer.from('invalid')});assert.equal(bad.status,422);assert.equal(pg.publicState().summary,null);
}));
test('HTTP: replay de otra composición no reemplaza datos de la partida activa',()=>serverHarness(async({url,pg})=>{
 const r=await fetch(url+'/postgame/api/replay-file',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Replay-Name':'test.rofl'},body:synthetic()});assert.equal(r.status,422);assert.equal(pg.publicState().summary,null);
},{observed:{meta:{gameId:null,observationId:'otro',receivedAt:new Date().toISOString(),gameTime:1},players:Array.from({length:10},(_,i)=>({team:i<5?1:2,player:'Diferente'+i,champion:'Otro'+i,kda:{kills:0,deaths:0,assists:0}}))}}));
test('Capturar ahora usa archivo del proceso activo sin requerir LCU',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'active-replay-')),file=path.join(dir,'LA1-555.rofl');fs.writeFileSync(file,synthetic());
 try{await serverHarness(async({pg})=>{const s=await pg.captureSummary();assert.equal(s.gameId,'LA1-555');assert.equal(s.identityMethod,'active-process-replay');assert.equal(s.winner,'blue');},{gameProcess:{replayPath:file,gameId:'LA1-555'}});}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
for(const [filename,golden]of Object.entries(expected))test(`ARCHIVO REAL → HTTP → persistencia: ${filename}`,{skip:!process.env.SYB_REAL_ROFL_DIR},async()=>{
 const buffer=fs.readFileSync(path.join(process.env.SYB_REAL_ROFL_DIR,filename));assert.equal(crypto.createHash('sha256').update(buffer).digest('hex'),golden.sha256);
 const decoded=parseReplay(buffer);
 const observed={meta:{gameId:null,observationId:'observacion-prueba-real',receivedAt:new Date().toISOString(),gameTime:decoded.gameDuration,ended:true},players:decoded.rows.map(r=>({team:Number(r.TEAM)===100?1:2,player:String(r.RIOT_ID_GAME_NAME||r.NAME||'').split('#')[0],champion:r.SKIN,kda:{kills:Number(r.CHAMPIONS_KILLED),deaths:Number(r.NUM_DEATHS),assists:Number(r.ASSISTS)}}))};
 await serverHarness(async({url,dir})=>{
  const response=await fetch(url+'/postgame/api/replay-file',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Replay-Name':filename},body:buffer});assert.equal(response.status,200);
  const s=(await response.json()).state.summary;assert.equal(s.identityMethod,'selected-file-and-live-roster');assert.equal(s.gameVersion,golden.version);assert.equal(s.gameDuration,golden.gameLengthMs/1000);
  for(const g of golden.players){const side=g.team===100?'blue':'red',p=s.teams[side].players.find(p=>p.championAlias===g.champion);assert(p);assert.equal(p.kda.kills,g.kills);assert.equal(p.kda.deaths,g.deaths);assert.equal(p.kda.assists,g.assists);assert.equal(p.gold,g.goldEarned);assert.equal(p.cs,g.laneCs+g.neutralCs);assert.equal(p.damage.champions,g.damageToChampions);assert.equal(p.damage.taken,g.damageTaken);assert.deepEqual(p.items,g.items);assert.equal(p.runePage.keystone,g.runes[0]);assert.deepEqual(p.runePage.picks,g.runes.slice(1));assert.equal(s.winner===side,g.win);}
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'latest-postgame.json'))).replaySha256,golden.sha256);
  if(process.env.SYB_ROFL_PROOF_DIR)fs.writeFileSync(path.join(process.env.SYB_ROFL_PROOF_DIR,filename+'.summary.json'),JSON.stringify(s,null,2));
 },{observed});
});
