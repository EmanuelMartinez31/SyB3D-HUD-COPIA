'use strict';
const templates=require('./bounty-templates.json');
const {scaleRect,clampRect}=require('./calibration');
function readBounty(bmp,team,row){
 // Franja dorada SOBRE KDA; nunca leer el CS ni el oro total del jugador.
 const reference=[team===1?790:1055,851+row*44,95,20];
 const rect=clampRect(scaleRect(reference,bmp.width,bmp.height),bmp.width,bmp.height);
 const data=Buffer.alloc(rect.width*rect.height*3);
 let colored=0;
 for(let y=0;y<rect.height;y++)for(let x=0;x<rect.width;x++){
 const from=((rect.top+y)*bmp.width+rect.left+x)*3,r=bmp.data[from],g=bmp.data[from+1],b=bmp.data[from+2];
 const on=r>=120&&g>=90&&r>b*1.3&&g>b*1.15;if(on){colored++;data.fill(255,(y*rect.width+x)*3,(y*rect.width+x)*3+3);}}
 // require en tiempo de llamada para no crear una dependencia circular al cargar recognize.
 const {findGlyphs,glyphDistance,normalizeMask}=require('./recognize');
 const field={left:0,top:0,width:rect.width,height:rect.height};
 const gs=findGlyphs({width:rect.width,height:rect.height,data},field,'score');
 // El 2 dorado puede venir partido en dos componentes por el antialias.
 // Unir solo fragmentos superpuestos en X, nunca dígitos vecinos.
 for(let i=0;i<gs.length-1;i++){
  const a=gs[i],b=gs[i+1],x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
  const w=Math.max(a.x+a.w,b.x+b.w)-x,h=Math.max(a.y+a.h,b.y+b.h)-y;
  const overlap=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
  const gap=Math.max(a.y,b.y)-Math.min(a.y+a.h,b.y+b.h);
  if(overlap<=0||gap>2*bmp.height/1079||h>rect.height*.8)continue;
  const mask=new Uint8Array(w*h);let area=0;
  for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++)if(data[((y+yy)*rect.width+x+xx)*3]){mask[yy*w+xx]=1;area++;}
  gs.splice(i,2,{x,y,w,h,area,normalized:normalizeMask(mask,w,h)});i--;
 }
 const distance=(g,c)=>Math.min(...(templates.symbols[c]||[]).map(t=>glyphDistance(g,t,field)));
 for(let start=0;start<gs.length;start++){
  if(distance(gs[start],'bag')>.17)continue;
  for(const length of [2,3,4]){
   const digits=gs.slice(start+1,start+1+length),suffix=gs.slice(start+1+length,start+4+length);
   if(digits.length!==length||suffix.length!==3)continue;
   if(suffix.some((g,i)=>distance(g,'oro'[i])>.20))continue;
   const line=gs.slice(start,start+length+4);
   if(line.some((g,i)=>i&&g.x-(line[i-1].x+line[i-1].w)>8*bmp.height/1079))continue;
   let text='',confidence=1;
   for(const g of digits){
    const ranked=[...'0123456789'].map(c=>({c,d:distance(g,c)})).sort((a,b)=>a.d-b.d);
    if(ranked[0].d>.23||ranked[1].d-ranked[0].d<.02){text='';break;}
    text+=ranked[0].c;confidence=Math.min(confidence,1-ranked[0].d);
   }
   const value=Number(text);
   if(text&&!text.startsWith('0')&&value>=50&&value<=2000)return {value,confidence,source:'native-scoreboard-bounty',rect};
  }
 }
 return {value:null,source:'native-scoreboard-bounty',rect,readable:false,colored,
   status:colored===0?'absent':'unreadable'};
}
module.exports={readBounty};
