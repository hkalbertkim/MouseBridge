import test from "node:test";
import assert from "node:assert/strict";
import {parseSettings,parseDpiInfo,parseDpis} from "../dist/a9-protocol.js";
import {createSettingsBackup,readSettingsBackup,saveSettingsBackup,describeBackup} from "../dist/a9-backup.js";
const identity={modelId:0x00710107,firmware:0xeb02};
// Synthetic settings fixture: only documented preset and polling fields populated.
const raw=new Uint8Array(31);raw[0]=0x20;raw.set([0xd4,0xf6,0xf3,0xf2],3);
const info=parseDpiInfo(Uint8Array.from([34,16,14,30,46,62,94,254,255,255,2,32,3,64,6,96,9,128,12,0,0,0,0,0,0,0,0,0,0,0,0]));
const entries=parseDpis(Uint8Array.from([35,50,0,255,0,100,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]),2);
const snapshot=()=>({...identity,...parseSettings(raw)});
const caps={...identity,info,entries};
function memory(value=null){return {getItem(){return value},setItem(_k,v){value=v}}}
test("backup records the restored logical settings and omits raw reports and peer identity",()=>{
 const b=createSettingsBackup(snapshot(),caps,"wired");
 assert.deepEqual(b.presets.map(p=>p.dpi),[3200,12800,2400,1600]);
 assert.deepEqual(b.presets.map(p=>p.radioHz),[250,1000,1000,1000]);
 assert.equal(b.activePreset,1);
 assert.equal("raw" in b,false);assert.equal("peer" in b,false);
 const storage=memory();saveSettingsBackup(storage,b);assert.deepEqual(readSettingsBackup(storage),b);
});
test("backup rejects corrupt indices and mixed snapshot fields",()=>{
 const s=snapshot();s.raw[3]&=0xf8;s.indices[0]=0;
 assert.throws(()=>createSettingsBackup(s,caps,"wired"),/Invalid saved DPI/);
 const mixed=snapshot();mixed.indices[0]=1;
 assert.throws(()=>createSettingsBackup(mixed,caps,"receiver"),/Snapshot fields/);
 assert.throws(()=>createSettingsBackup(snapshot(),{...caps,firmware:0},"wired"),/identity mismatch/);
});
test("backup display handles malformed and untrusted storage without exposing extra fields",()=>{
 for(const v of ["{","null","[]",JSON.stringify({schema:1})])assert.equal(readSettingsBackup(memory(v)),undefined);
 const b=createSettingsBackup(snapshot(),caps,"receiver");
 const storage=memory(JSON.stringify({...b,peer:"not-displayable",presets:b.presets.map(p=>({...p,extra:"not-displayable"}))}));
 assert.deepEqual(readSettingsBackup(storage),b);
 b.presets[0].slot=0;assert.equal(readSettingsBackup(memory(JSON.stringify(b))),undefined);
});

test("future timestamps are rejected and older references explicitly marked stale",()=>{
 const b=createSettingsBackup(snapshot(),caps,"wired");
 assert.match(describeBackup(b),/Unverified local record.*different device/s);
 assert.doesNotMatch(describeBackup(b),/may be stale/);
 const stale={...b,capturedAt:new Date(Date.now()-48*60*60*1000).toISOString()};
 assert.match(describeBackup(stale),/may be stale/);
 assert.deepEqual(readSettingsBackup(memory(JSON.stringify(stale))),stale);
 const future={...b,capturedAt:new Date(Date.now()+60*60*1000).toISOString()};
 assert.equal(readSettingsBackup(memory(JSON.stringify(future))),undefined);
 assert.throws(()=>saveSettingsBackup(memory(),future),/Backup unavailable/);
});
