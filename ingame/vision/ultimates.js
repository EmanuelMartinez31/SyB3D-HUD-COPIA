'use strict';
const { scaleRect } = require('./calibration');
const { nativeIconDataUrl } = require('./spells');
// Calibración del panel nativo de cinco jugadores. Retransmite progreso,
// sin estimar duraciones ni interpretar el color de cada habilidad.
const INDICATORS = { blue: [61, 151, 29, 29], red: [1835, 151, 29, 29] };
const ROW_STEP = 103;
function inspectUltimateIndicator(bmp, side, row) {
  const base = INDICATORS[side];
  if (!base || !Number.isInteger(row) || row < 0 || row >= 5) return null;
  const rect = scaleRect([base[0],base[1]+row*ROW_STEP,base[2],base[3]],bmp.width,bmp.height);
  const {left,top,width,height}=rect;
  if(width<8 || height<8 || left<0 || top<0 || left+width>bmp.width || top+height>bmp.height)return null;
  // Evidencia del aro dorado en tres cuadrantes: no copiar un panel oculto.
  let pixels=0,matches=0;const quadrants=new Set();
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const dx=(x+.5-width/2)/(width/2),dy=(y+.5-height/2)/(height/2),radius=Math.hypot(dx,dy);
    if(radius<.68 || radius>1)continue;
    pixels++;
    const at=((top+y)*bmp.width+left+x)*3;
    const r=bmp.data[at],g=bmp.data[at+1],b=bmp.data[at+2];
    if(r>=65&&g>=48&&r>=g*.95&&b<g*.88){matches++;quadrants.add(`${dx>=0}:${dy>=0}`);}
  }
  if(matches<Math.max(6,pixels*.12)||quadrants.size<3)return null;
  return {nativeIndicator:nativeIconDataUrl(bmp,left,top,width,height),source:'native-ultimate-indicator',visualOnly:true,rect};
}
function detectUltimateIndicators(bmp,roster){
  if(!roster)return null;
  const result={blue:[],red:[]};
  for(const side of ['blue','red'])for(let row=0;row<5;row++)result[side][row]=roster[side]?.[row]?inspectUltimateIndicator(bmp,side,row):null;
  return result;
}
module.exports={INDICATORS,ROW_STEP,inspectUltimateIndicator,detectUltimateIndicators};
