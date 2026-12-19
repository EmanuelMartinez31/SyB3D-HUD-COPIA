'use strict';
// Resumen reducido del estado Live Client ya recibido por ingame.
// No identifica una partida de Riot ni reconstruye estadísticas ausentes.
const {normalizeRole}=require('./normalize');
const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
function createLiveSummary(observed,{series=null,now=Date.now()}={}){
 if(!observed?.observationId||observed.players?.length!==10)return null;
 const age=now-Date.parse(observed.receivedAt);
 if(!Number.isFinite(age)||age< -5000||age>120000)return null;
 const teams={};
 for(const [team,side]of [[1,'blue'],[2,'red']]){
  const members=observed.players.filter(p=>p.team===team);
  if(members.length!==5||members.some(p=>!p.player||!p.champion||['kills','deaths','assists'].some(k=>finite(p.kda?.[k])===null)))return null;
  const players=members.map(p=>{
   const items=Array(7).fill(0);
   for(const item of p.items||[])if(Number.isInteger(item.slot)&&item.slot>=0&&item.slot<7&&finite(item.id)!==null)items[item.slot]=item.id;
   return {player:p.player,champion:p.champion,championAlias:p.champion,championId:null,role:normalizeRole(p.role),teamId:team===1?100:200,win:null,
    kda:{...p.kda},cs:p.cs?.exact===true?finite(p.cs.total):null,gold:finite(p.gold?.total),
    damage:{champions:null,total:null,taken:null},vision:{score:finite(p.visionScore)},items,spells:[],runes:[],runePage:null,
    level:finite(p.level),timeCCingOthers:null};
  });
  teams[side]={side,result:'',kills:players.reduce((n,p)=>n+p.kda.kills,0),players};
 }
 return {schemaVersion:1,gameId:observed.gameId||null,captureId:`live-${observed.observationId}`,observationId:observed.observationId,
  source:'live-client-snapshot',reduced:true,provisional:!observed.ended,observedAt:observed.receivedAt,
  notice:observed.ended?'RESUMEN REDUCIDO · SIN DAÑOS NI RESULTADO CONFIRMADO':'CAPTURA PROVISIONAL · PARTIDA SIN FINAL CONFIRMADO',
  capturedAt:new Date(now).toISOString(),gameDuration:finite(observed.gameDuration),gameCreation:null,
  gameNumber:Math.max(1,(series?.score?.blue||0)+(series?.score?.red||0)+1),format:series?.score?.format||'BO3',info:series?.info||null,sideTeams:series?.sideTeams||null,
  winner:null,teams};
}
module.exports={createLiveSummary};
