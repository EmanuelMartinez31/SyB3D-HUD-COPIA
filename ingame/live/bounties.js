'use strict';
// No confundir una lectura fallida con recompensa desaparecida.
const HOLD_MS=4000;
class BountyTracker {
 constructor(){this.readings=new Map();}
 reset(){this.readings.clear();}
 apply(players,vision,gameTime,now=Date.now()){
  const board=vision?.scoreboard,capture=vision?.capture?.at,capturedMs=Date.parse(capture);
  const age=now-capturedMs,fresh=Number.isFinite(age)&&age>=-5000&&age<=1800&&!vision?.capture?.stale;
  const order=['top','jungle','mid','bot','support'];
  for(const team of [1,2]){
   const members=players.filter(p=>p.team===team),roles=new Map(members.map(p=>[p.role,p]));
   const mapped=members.length===5&&roles.size===5&&order.every(r=>roles.has(r));
   for(const p of members){
    p.gold.givenOnDeath=null;
    const prev=this.readings.get(p.id),deaths=p.kda?.deaths;
    const changed=prev&&Number.isFinite(deaths)&&Number.isFinite(prev.deaths)&&deaths!==prev.deaths;
    const read={...(prev||{}),deaths};
    if(!mapped||p.alive!==true||changed){
     this.readings.set(p.id,{deaths,capture,count:0,absences:0});continue;
    }
    const raw=board?.[team===1?'blue':'red']?.[order.indexOf(p.role)]?.bounty;
    const available=fresh&&board?.visible===true&&raw?.source==='native-scoreboard-bounty';
    const valid=available&&Number.isInteger(raw.value)&&raw.value>=50&&raw.value<=2000;
    const newFrame=capture!==prev?.capture;
    if(valid){
     read.absences=0;
     read.count=prev?.candidate===raw.value?(prev.count||0)+(newFrame?1:0):1;
     read.candidate=raw.value;
     if(read.count>=2){read.confirmed=raw.value;read.confirmedMs=capturedMs;read.confirmedTime=gameTime;}
    }else if(available&&raw.status==='absent'){
     read.count=0;read.candidate=null;
     read.absences=(prev?.absences||0)+(newFrame?1:0);
     if(read.absences>=2){read.confirmed=null;read.confirmedMs=null;}
    }else{
     // Un fotograma ilegible no borra lo confirmado, ni prolonga su antigüedad.
     read.count=0;read.candidate=null;read.absences=0;
    }
    read.capture=capture;
    this.readings.set(p.id,read);
    const heldAge=now-read.confirmedMs;
    if(Number.isInteger(read.confirmed)&&Number.isFinite(read.confirmedMs)&&heldAge>=-5000&&heldAge<=HOLD_MS){
     p.gold.givenOnDeath=read.confirmed;
     p.provenance.bounty={source:'native-scoreboard-bounty',gameTime:read.confirmedTime,capturedAt:new Date(read.confirmedMs).toISOString(),stale:!valid||raw.value!==read.confirmed};
    }
   }
  }
 }
}
module.exports={BountyTracker};
