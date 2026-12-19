'use strict';
// Lector propio de metadatos ROFL. No interpreta el flujo de simulación.
const crypto=require('node:crypto'),path=require('node:path'),zlib=require('node:zlib');
const {normalizeEog}=require('./normalize');
const MAX_FILE=128*1024*1024,MAX_META=4*1024*1024;
function parseReplay(input){
 if(!Buffer.isBuffer(input)||input.length<32||input.length>MAX_FILE)throw Error('Replay vacía, incompleta o mayor de 128 MB');
 let b=input;
 if(b[0]===0x1f&&b[1]===0x8b)b=zlib.gunzipSync(b,{maxOutputLength:MAX_FILE});
 if(b.length<32||b.toString('ascii',0,4)!=='RIOT')throw Error('El archivo no es una replay RIOT');
 const format=b.readUInt16LE(4);let offset,length,version=null;
 if(format===2){
  const n=b[14];if(!n||15+n>b.length-4)throw Error('Cabecera ROFL2 incompleta');
  version=b.toString('utf8',15,15+n);length=b.readUInt32LE(b.length-4);offset=b.length-4-length;
  if(offset<15+n)throw Error('Metadatos fuera del archivo');
 }else if(format===0){
  if(b.length<288)throw Error('Cabecera ROFL antigua incompleta');
  offset=b.readUInt32LE(268);length=b.readUInt32LE(272);
  if(offset<288)throw Error('Metadatos antiguos fuera del archivo');
 }else throw Error(`Formato ROFL ${format} no compatible`);
 if(!length||length>MAX_META||offset<0||offset+length>b.length)throw Error('Longitud de metadatos inválida');
 let meta,rows;
 try{meta=JSON.parse(b.toString('utf8',offset,offset+length));rows=typeof meta.statsJson==='string'?JSON.parse(meta.statsJson):meta.statsJson;}catch{throw Error('Los metadatos de la replay no son JSON válido');}
 if(!Array.isArray(rows)||rows.length!==10||rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error('La replay no contiene estadísticas finales de diez jugadores (statsJson vacío o incompatible)');
 if(typeof meta.gameLength!=='number'||!Number.isFinite(meta.gameLength)||meta.gameLength<=0)throw Error('La replay no contiene una duración válida');
 return {rows,gameDuration:meta.gameLength/1000,version:version||meta.gameVersion||null,format,hash:crypto.createHash('sha256').update(input).digest('hex')};
}
const num=v=>v===null||v===undefined||v===''?null:(Number.isFinite(Number(v))?Number(v):null);
function replaySummary(input,{filename='',series=null,championMap=null,observed=null}={}){
 const parsed=parseReplay(input),rows=parsed.rows;
 const idMatch=/^([A-Z0-9]+)-(\d+)\.rofl$/i.exec(path.win32.basename(path.basename(filename)));
 const gameId=idMatch?`${idMatch[1].toUpperCase()}-${idMatch[2]}`:null;
 const teams=[100,200].map(teamId=>{
  const members=rows.filter(r=>num(r.TEAM)===teamId);
  if(members.length!==5)throw Error('La replay no tiene cinco jugadores por lado');
  const wins=members.map(r=>String(r.WIN||'').toLowerCase());
  if(!wins.every(w=>w===wins[0])||!['win','fail','loss'].includes(wins[0]))throw Error('Resultado de equipo ausente o contradictorio en la replay');
  return {teamId,isWinningTeam:wins[0]==='win',players:members.map(r=>{
   let who=String(r.RIOT_ID_GAME_NAME||r.NAME||'').trim();
   const champ=String(r.SKIN||'').trim();
   if(!champ)throw Error('Falta campeón; no se asignarán estadísticas por orden');
   // Si el archivo omite identidad, solo completar desde un campeón único del
   // mismo lado observado. Nunca asignar nombres por índice.
   if(!who&&observed?.players){
     const key=v=>String(v||'').replace(/[^a-z0-9]/gi,'').toLowerCase();
     const matches=observed.players.filter(p=>p.team===(teamId===100?1:2)&&key(p.champion)===key(champ));
     if(matches.length===1&&members.filter(p=>key(p.SKIN)===key(champ)).length===1)who=matches[0].player||'';
   }
   const fields={kills:'CHAMPIONS_KILLED',deaths:'NUM_DEATHS',assists:'ASSISTS',goldEarned:'GOLD_EARNED',totalMinionsKilled:'MINIONS_KILLED',neutralMinionsKilled:'NEUTRAL_MINIONS_KILLED',
    totalDamageDealtToChampions:'TOTAL_DAMAGE_DEALT_TO_CHAMPIONS',totalDamageDealt:'TOTAL_DAMAGE_DEALT',totalDamageTaken:'TOTAL_DAMAGE_TAKEN',damageSelfMitigated:'TOTAL_DAMAGE_SELF_MITIGATED',
    physicalDamageDealtToChampions:'PHYSICAL_DAMAGE_DEALT_TO_CHAMPIONS',magicDamageDealtToChampions:'MAGIC_DAMAGE_DEALT_TO_CHAMPIONS',trueDamageDealtToChampions:'TRUE_DAMAGE_DEALT_TO_CHAMPIONS',
    totalHeal:'TOTAL_HEAL',visionScore:'VISION_SCORE',wardsPlaced:'WARD_PLACED',wardsKilled:'WARD_KILLED',visionWardsBoughtInGame:'VISION_WARDS_BOUGHT_IN_GAME',timeCCingOthers:'TIME_CCING_OTHERS',champLevel:'LEVEL',perkPrimaryStyle:'PERK_PRIMARY_STYLE',perkSubStyle:'PERK_SUB_STYLE'};
   const stats={};for(const [out,field]of Object.entries(fields))stats[out]=num(r[field]);
   for(const field of ['kills','deaths','assists','goldEarned','totalMinionsKilled','neutralMinionsKilled','totalDamageDealtToChampions','totalDamageTaken'])if(stats[field]===null||stats[field]<0)throw Error(`Estadísticas finales incompletas: ${field}`);
   for(let i=0;i<7;i++)stats[`item${i}`]=num(r[`ITEM${i}`]);
   for(let i=0;i<6;i++)stats[`perk${i}`]=num(r[`PERK${i}`]);
   stats.statPerks={offense:num(r.STAT_PERK_0),flex:num(r.STAT_PERK_1),defense:num(r.STAT_PERK_2)};
   const mapped=championMap?[...championMap.entries()].find(([,c])=>[c.name,c.alias].some(v=>String(v).replace(/[^a-z0-9]/gi,'').toLowerCase()===champ.replace(/[^a-z0-9]/gi,'').toLowerCase())):null;
   return {gameName:who,tagLine:r.RIOT_ID_TAG_LINE||'',championName:mapped?.[1]?.name||champ,championAlias:champ,championId:mapped?.[0]??null,
    teamPosition:r.TEAM_POSITION||r.INDIVIDUAL_POSITION||'',spell1Id:num(r.SUMMONER_SPELL_1),spell2Id:num(r.SUMMONER_SPELL_2),stats};
  })};
 });
 if(teams[0].isWinningTeam===teams[1].isWinningTeam)throw Error('La replay no identifica un único equipo ganador');
 const captureId=`rofl-${parsed.hash}`;
 const summary=normalizeEog({gameId,gameDuration:parsed.gameDuration,teams},{source:'rofl-metadata',captureId,series,championMap});
 if(!summary?.winner)throw Error('No se pudo normalizar el resultado de la replay');
 return {...summary,captureId,gameId,replayFile:path.win32.basename(path.basename(filename)),gameVersion:parsed.version,replaySha256:parsed.hash,reduced:false,provisional:false};
}
module.exports={parseReplay,replaySummary};
