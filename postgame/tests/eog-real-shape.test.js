'use strict';
// Forma derivada de fixture pública rmuratah/easylobby 16.22-pos-jogo/rest.json.
// Solo campos necesarios para normalizar; identidad y GameId sustituidos.
const test=require('node:test'),assert=require('node:assert/strict');
const {normalizeEog}=require('../lib/normalize');
const fixture=require('./fixtures/eog-16.22-anonymized.json');
test('formato EOG 16.22: conserva objetos, runas, nombres Riot y daño de diez jugadores',()=>{
 const s=normalizeEog(fixture,{championMap:new Map()});assert(s);
 for(const [teamId,side]of [[100,'blue'],[200,'red']])for(const p of s.teams[side].players){
  const raw=fixture.teams.find(t=>t.teamId===teamId).players.find(r=>r.riotIdGameName+'#TEST'===p.player);assert(raw);
  assert.deepEqual(p.items,raw.items);assert.equal(p.runePage.keystone,Number(raw.stats.PERK0));assert.equal(p.runePage.primary,Number(raw.stats.PERK_PRIMARY_STYLE));assert.equal(p.damage.champions,Number(raw.stats.TOTAL_DAMAGE_DEALT_TO_CHAMPIONS));
 }
});
