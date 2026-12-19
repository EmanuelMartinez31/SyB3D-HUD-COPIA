'use strict';
const key=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const name=value=>key(String(value??'').split('#')[0]);
function idKey(value){return String(value??'').replace(/^[A-Za-z0-9]+-(\d+)$/,'$1');}
function sameGameId(a,b){return Boolean(a&&b&&idKey(a)===idKey(b));}
function observedContext(state){
 const players=Array.isArray(state?.players)?state.players:[];
 const gameId=state?.meta?.gameId??null;
 if(!gameId&&players.length!==10)return null;
 return {gameId,observationId:state?.meta?.observationId||null,gameDuration:state?.meta?.gameTime??null,receivedAt:state?.meta?.receivedAt||null,gameCreation:null,ended:state?.meta?.ended===true,players};
}
function matchesObservation(summary,observed){
 if(!summary)return false;
 if(!observed)return true;
 if(observed.gameId&&!sameGameId(summary.gameId,observed.gameId))return false;
 if(observed.players?.length!==10)return Boolean(observed.gameId);
 if(Number.isFinite(observed.gameDuration)&&Number.isFinite(summary.gameDuration)&&summary.gameDuration+15<observed.gameDuration)return false;
 for(const [team,side]of [[1,'blue'],[2,'red']]){
  const expected=observed.players.filter(p=>p.team===team),actual=summary.teams?.[side]?.players||[];
  if(expected.length!==5||actual.length!==5)return false;
  const remaining=[...actual];
  for(const p of expected){
   const champs=[p.champion,p.championName].map(key).filter(Boolean),who=name(p.player||p.riotId||p.summonerName);
   // Exigir nombre Y campeón: no atribuir una partida solo por composición.
   if(!who||!champs.length)return false;
   const i=remaining.findIndex(q=>name(q.player)===who&&[q.champion,q.championAlias].map(key).some(c=>champs.includes(c)));
   if(i<0)return false;
   const candidate=remaining[i];
   // Las estadísticas finales no pueden ir por detrás de lo ya observado.
   // Tras GameEnd deben coincidir: distingue revanchas con igual composición.
   for(const field of ['kills','deaths','assists']){
    const live=p.kda?.[field],final=candidate.kda?.[field];
    if(Number.isFinite(live)&&(!Number.isFinite(final)||final<live||(observed.ended&&final!==live)))return false;
   }
   remaining.splice(i,1);
  }
 }
 return true;
}
module.exports={observedContext,matchesObservation,sameGameId};
