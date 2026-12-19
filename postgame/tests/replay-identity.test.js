'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const express=require('express'),{EventEmitter}=require('node:events');
const setup=require('../server');
const {normalizeHistory}=require('../lib/normalize');
const {matchesObservation}=require('../lib/replay-context');
const roles=['TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY'];
function history(id,offset=0){return {gameId:id,gameDuration:1800,teams:[{teamId:100,win:'Win'},{teamId:200,win:'Fail'}],participantIdentities:Array.from({length:10},(_,i)=>({participantId:i+1,player:{gameName:`Player${i+offset}`}})),participants:Array.from({length:10},(_,i)=>({participantId:i+1,teamId:i<5?100:200,championId:i+1,teamPosition:roles[i%5],stats:{kills:i,deaths:1,assists:2,totalDamageDealtToChampions:100+i,totalDamageDealt:200+i,totalDamageTaken:300+i}}))};}
const champions=new Map(Array.from({length:10},(_,i)=>[i+1,{name:`Champ${i}`,alias:`Champ${i}`}]))
function observation(){return {meta:{gameId:null,observationId:'replay-actual',gameTime:1700,source:'live-client'},players:Array.from({length:10},(_,i)=>({team:i<5?1:2,champion:`Champ${i}`,player:`Player${i}`}))};}
async function harness(run){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'postgame-replay-'));let observed=observation(),games=[history(222)];let eog={gameId:111,gameDuration:1800,teams:[100,200].map((teamId,t)=>({teamId,isWinningTeam:t===0,players:Array.from({length:5},(_,j)=>{const i=t*5+j;return {gameName:`OLD${i}`,championId:i+1,kills:1,deaths:1,assists:1,totalDamageDealtToChampions:10,totalDamageDealt:20,totalDamageTaken:30};})}))};
const pg=setup({app:express(),control:new EventEmitter(),port:3000,dataDir:dir,injectedReadLockfile:()=>({}),injectedChampionMap:champions,injectedLocalJson:async url=>url.endsWith('/ingame')?observed:{},injectedLcuGet:async(_,url)=>{
if(url==='/lol-gameflow/v1/session')return {gameData:{gameId:111,gameTime:1800}};
if(url.includes('current-summoner/matches'))return {games:{games}};
if(url.includes('eog-stats-block'))return eog;
if(url.includes('/lol-match-history/v1/games/'))return history(111,100);
throw Error('unexpected '+url);
}});
try{await run({pg,dir,setGames:v=>games=v,setObserved:v=>observed=v,setEog:v=>eog=v});}finally{pg.wss.close();fs.rmSync(dir,{recursive:true,force:true});}}
test('recapturar replay descarta EOG viejo y acepta el historial de sus diez jugadores',()=>harness(async({pg})=>{const s=await pg.captureSummary({recapture:true});assert.equal(String(s.gameId),'222');assert.equal(s.source,'lcu-match-history');assert.equal(s.observationId,'replay-actual');assert.equal(s.teams.blue.players.length,5);assert.equal(pg.publicState().summary.gameId,222+'');}));
test('sin coincidencia no anuncia captura ni guarda datos viejos como actuales',()=>harness(async({pg,dir,setGames})=>{setGames([]);await assert.rejects(pg.captureSummary({recapture:true}),/descartado/);assert.equal(pg.publicState().summary,null);assert.equal(fs.existsSync(path.join(dir,'latest-postgame.json')),false);}));
test('dos partidas con misma composicion y jugadores no se eligen arbitrariamente',()=>harness(async({pg,setGames})=>{setGames([history(222),history(333)]);await assert.rejects(pg.captureSummary(),/Hay varias partidas/);assert.equal(pg.publicState().summary,null);}));
test('comparacion exige nombre y campeon por lado y tolera orden/tag',()=>{const s=normalizeHistory(history(222),{championMap:champions});const o=observation();o.players.reverse();o.players[0].player+='#TAG';assert.equal(matchesObservation(s,{players:o.players,gameDuration:1700}),true);o.players[0].champion='Otro';assert.equal(matchesObservation(s,{players:o.players}),false);});

test('espectador: EOG correcto funciona sin partida en historial personal',()=>harness(async({pg,setGames,setEog})=>{
 setGames([]);
 setEog({gameId:444,gameDuration:1800,teams:[100,200].map((teamId,t)=>({teamId,isWinningTeam:t===0,players:Array.from({length:5},(_,j)=>{const i=t*5+j;return {gameName:`Player${i}`,championId:i+1,kills:1,deaths:1,assists:1,totalDamageDealtToChampions:10,totalDamageDealt:20,totalDamageTaken:30};})}))});
 const s=await pg.captureSummary();assert.equal(String(s.gameId),'444');assert.equal(s.source,'lcu-end-of-game');assert.equal(s.observationId,'replay-actual');
}));
test('sin observacion actual no acepta EOG antiguo solo porque gameflow tiene ID',()=>harness(async({pg,setObserved,setGames})=>{setObserved(null);setGames([]);await assert.rejects(pg.captureSummary(),/descartado/);assert.equal(pg.publicState().summary,null);}));
test('EOG sin ID propio no recibe prestado el ID antiguo de gameflow',()=>harness(async({pg,setGames,setEog})=>{setGames([]);setEog({teams:[]});await assert.rejects(pg.captureSummary(),/sin identificador propio/);}));
test('GameEnd rechaza una revancha vieja con mismo roster pero KDA distinto',()=>{
 const s=normalizeHistory(history(222),{championMap:champions});const o=observation();
 o.players.forEach((p,i)=>p.kda={kills:i,deaths:1,assists:2});
 assert.equal(matchesObservation(s,{players:o.players,ended:true}),true);
 o.players[0].kda.kills=1;
 assert.equal(matchesObservation(s,{players:o.players,ended:true}),false);
});
test('fallo de una captura nueva conserva en disco el ultimo resumen real',()=>harness(async({pg,dir,setGames,setObserved})=>{
 await pg.captureSummary();const previous=fs.readFileSync(path.join(dir,'latest-postgame.json'),'utf8');
 const next=observation();next.meta.observationId='otra-partida';next.players[0].player='OtroJugador';setObserved(next);setGames([]);
 await assert.rejects(pg.captureSummary({recapture:true}));
 assert.equal(fs.readFileSync(path.join(dir,'latest-postgame.json'),'utf8'),previous);
 assert.equal(pg.publicState().summary,null);
}));
