'use strict';
// Solo metadatos del proceso Windows. Nunca memoria del juego ni inyección.
// PowerShell devuelve únicamente ruta ROFL/ID/región: NO imprime claves de espectador.
const {execFile}=require('node:child_process');
const path=require('node:path');
const SCRIPT=String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$rows=@(Get-CimInstance Win32_Process -Filter "Name='League of Legends.exe'" | ForEach-Object {
 $c=$_.CommandLine
 $r=[regex]::Match([string]$c,'(?i)"([^"]+\.rofl)"|(\S+\.rofl)')
 $s=[regex]::Match([string]$c,'(?i)spectator\s+\S+\s+\S+\s+(\d+)\s+([A-Z0-9]+)')
 $p=$null
 if($r.Success){ if($r.Groups[1].Success){$p=$r.Groups[1].Value}else{$p=$r.Groups[2].Value} }
 $id=$null
 if($s.Success){$id=$s.Groups[2].Value.ToUpper()+'-'+$s.Groups[1].Value}
 [PSCustomObject]@{replayPath=$p;gameId=$id;pid=$_.ProcessId}
})
ConvertTo-Json -InputObject $rows -Compress
`;
function sanitizeProcessRows(rows){
 if(!Array.isArray(rows))rows=rows?[rows]:[];
 if(rows.length!==1)return null;
 const row=rows[0];
 const replayPath=typeof row.replayPath==='string'&&path.win32.isAbsolute(row.replayPath)&&/\.rofl$/i.test(row.replayPath)?row.replayPath:null;
 let gameId=/^[A-Z0-9]+-\d+$/i.test(row.gameId||'')?String(row.gameId).toUpperCase():null;
 const name=replayPath&&path.win32.basename(replayPath),m=name&&/^([A-Z0-9]+)-(\d+)\.rofl$/i.exec(name);
 if(m)gameId=`${m[1].toUpperCase()}-${m[2]}`;
 return replayPath||gameId?{replayPath,gameId}:null;
}
let cached=null,checkedAt=0,inFlight=null;
async function currentGameProcess(){
 if(process.platform!=='win32')return null;
 if(Date.now()-checkedAt<8000)return cached;
 if(inFlight)return inFlight;
 inFlight=new Promise(resolve=>execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',SCRIPT],{windowsHide:true,timeout:4500,maxBuffer:16384},(error,out)=>{
  checkedAt=Date.now();cached=null;
  if(!error)try{cached=sanitizeProcessRows(JSON.parse(out.replace(/^\uFEFF/,'')));}catch{}
  resolve(cached);
 })).finally(()=>{inFlight=null;});
 return inFlight;
}
module.exports={currentGameProcess,sanitizeProcessRows};
