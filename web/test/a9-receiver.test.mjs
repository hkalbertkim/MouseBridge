import test from "node:test";
import assert from "node:assert/strict";
import {hasA9ReceiverConfiguration,hasSupportedA9Configuration,A9_DEVICE_FILTERS} from "../dist/devices.js";
import {readReceiverA9,readReceiverDpiCapabilities,canEditReceiverDpi,setReceiverInactiveDpi,setReceiverInactivePolling,setExperimentalReceiverActivePreset} from "../dist/a9-receiver.js";
const bytes=op=>{const a=new Uint8Array(31);a[0]=op;return a};
const id=(op,m,f)=>{const a=bytes(op),v=new DataView(a.buffer);v.setUint32(13,m);v.setUint16(17,f);return a};
class Receiver extends EventTarget{
 vendorId=0x32c2;productId=0x27;opened=false;frames=[];closed=0;peer=3;state=bytes(0x60);
 receiverModel=0x01660004;receiverFirmware=0x0902;mouseModel=0x00710107;mouseFirmware=0xeb02;
 caps=bytes(0x62);table=bytes(0x63);
 collections=[{usagePage:0xff0f,usage:1,inputReports:[{reportId:14,items:[{reportSize:8,reportCount:31}]}],outputReports:[{reportId:14,items:[{reportSize:8,reportCount:15}]}]}];
 constructor(){super();this.state.set([0xf4,0xf6,0xf2,0xf2],3);this.caps.set([14,30,46,62,94,254,255,255],2);this.caps[10]=2;const v=new DataView(this.table.buffer);v.setUint16(1,50,true);v.setUint16(3,255,true);v.setUint16(5,100,true);this.table[8]=1}
 async open(){this.opened=true}async close(){this.opened=false;this.closed++}
 get writes(){return this.frames.filter(a=>a[0]===0x60&&(a[1]!==0||a[2]!==0))}
 reply(a){
  switch(a[0]){
   case 0x21:return id(0x21,this.receiverModel,this.receiverFirmware);
   case 0x20:return bytes(0x20);
   case 0x2d:{const b=bytes(0x2d),v=new DataView(b.buffer);b[1]=this.peer;v.setUint16(7,this.mouseModel>>>16,true);v.setUint16(9,this.mouseModel&0xffff,true);v.setUint16(11,0x0402);return b;}
   case 0x61:return id(0x61,this.mouseModel,this.mouseFirmware);
   case 0x62:return this.caps.slice();
   case 0x63:return this.table.slice();
   case 0x60:{
    if((a[1]&0xfc)===0x20&&a[2]===0){assert.ok(a.slice(2).every(x=>x===0));this.state[1]=(this.state[1]&0xfc)|(a[1]&3)}
    else if(a[2]===15){for(let i=0;i<4;i++)this.state[3+i]=(this.state[3+i]&248)|a[3+i]}
    else if(a[2]===240){for(let i=0;i<4;i++)this.state[3+i]=(this.state[3+i]&15)|a[3+i]}
    else assert.ok(a.slice(1).every(x=>x===0));
    return this.state.slice();
   }
   default:throw Error("Unexpected op");
  }
 }
 async sendReport(report,a){
  assert.equal(report,14);assert.equal(a.length,15);
  this.frames.push(Array.from(a));const b=this.reply(a);if(!b)return;
  const e=new Event("inputreport");Object.assign(e,{reportId:14,data:new DataView(b.buffer)});this.dispatchEvent(e)
 }
}
test("only verified vendor descriptor and distinct cable/receiver chooser filters",()=>{
 const d=new Receiver;assert.ok(hasA9ReceiverConfiguration(d));assert.ok(hasSupportedA9Configuration(d));assert.deepEqual(A9_DEVICE_FILTERS.map(x=>x.productId),[0x24,0x27]);
 d.collections[0].outputReports[0].items[0].reportCount=31;assert.equal(hasA9ReceiverConfiguration(d),false);
 d.productId=0x26;assert.equal(hasSupportedA9Configuration(d),false);
});
test("receiver read gates identities, reads four presets and never exposes paired ID",async()=>{
 const d=new Receiver,s=await readReceiverA9(d),c=await readReceiverDpiCapabilities(d,s);
 assert.deepEqual(s.indices,[4,6,2,2]);assert.equal(s.activeMode,0);assert.equal(c.entries.length,255);
 assert.deepEqual(d.frames.slice(0,7).map(a=>a[0]),[0x21,0x20,0x2d,0x61,0x60,0x62,0x63]);
 assert.ok(!Object.keys(s).some(k=>/peer|pair/i.test(k)));assert.equal(d.writes.length,0);assert.equal(d.opened,false);
});
test("reject unknown receiver or paired mouse before settings reads",async()=>{
 for(const [field,val,last] of [["receiverFirmware",0x0903,0x21],["mouseModel",1,0x2d],["mouseFirmware",0xeb03,0x61]]){
  const d=new Receiver;d[field]=val;await assert.rejects(readReceiverA9(d),/not hardware-verified/);assert.equal(d.frames.at(-1)[0],last);assert.equal(d.opened,false);assert.equal(d.writes.length,0);
 }
});
test("only physically proven receiver DPI transition, exact readback and original restoration",async()=>{
 const d=new Receiver,original=await readReceiverA9(d);
 assert.equal(canEditReceiverDpi(original,1,3),false);assert.equal(canEditReceiverDpi(original,2,6),false);
 const changed=await setReceiverInactiveDpi(d,original,2,3);assert.deepEqual(changed.indices,[4,6,3,2]);const restored=await setReceiverInactiveDpi(d,changed,2,2);
 assert.deepEqual(restored.raw,original.raw);assert.deepEqual(d.writes.map(a=>a.slice(2,7)),[[15,4,6,3,2],[15,4,6,2,2]]);
 const fresh=await readReceiverA9(d,restored);assert.deepEqual(fresh.raw,original.raw);
});
test("receiver polling changes radio only, preserves DPI and wired fields",async()=>{
 const d=new Receiver,original=await readReceiverA9(d);let s=original;
 for(const target of [2,1,0,3]){s=await setReceiverInactivePolling(d,s,target);assert.equal((s.raw[5]>>4)&3,target);assert.equal(s.raw[5]>>6,3);assert.equal(s.raw[5]&7,2)}
 assert.deepEqual(s.raw,original.raw);assert.deepEqual(d.writes.map(a=>a.slice(2,7)),[[240,240,240,224,240],[240,240,240,208,240],[240,240,240,192,240],[240,240,240,240,240]]);
});
test("receiver active preset, unproven DPI and foreign snapshot fail closed",async()=>{
 const d=new Receiver,s=await readReceiverA9(d);
 await assert.rejects(setReceiverInactiveDpi(d,s,1,3));await assert.rejects(setReceiverInactiveDpi(d,s,2,6));
 await assert.rejects(setReceiverInactivePolling(d,{...s},2));
 d.state[1]=2;const active=await readReceiverA9(d);await assert.rejects(setReceiverInactivePolling(d,active,2));await assert.rejects(setReceiverInactiveDpi(d,active,2,3));
 assert.equal(d.writes.length,0);
});
test("changed peer, raw snapshot or capability bytes prevent every write",async()=>{
 for(const modify of [d=>d.peer++,d=>d.state[10]^=1,d=>d.caps[19]^=1,d=>d.table[20]^=1]){
  const d=new Receiver,s=await readReceiverA9(d);modify(d);await assert.rejects(setReceiverInactivePolling(d,s,2));assert.equal(d.writes.length,0);
 }
});
test("uncertain write stops without automatic retry or restore",async()=>{
 const d=new Receiver,s=await readReceiverA9(d),original=d.reply.bind(d);
 d.reply=a=>{const b=original(a);if(a[0]===0x60&&a[2]===240)d.state[10]^=1;return b};
 await assert.rejects(setReceiverInactivePolling(d,s,2),/^Error: UNCERTAIN:/);assert.equal(d.writes.length,1);assert.equal(d.opened,false);
});
test("timeout after wireless DPI command is uncertain and never retried",async()=>{
 const d=new Receiver,s=await readReceiverA9(d),original=d.reply.bind(d);
 d.reply=a=>{const b=original(a);return a[0]===0x60&&a[2]===15?null:b};
 await assert.rejects(setReceiverInactiveDpi(d,s,2,3),/UNCERTAIN:/);assert.equal(d.writes.length,1);assert.equal(d.opened,false);
});
test("fresh read rejects changed pair even when model and settings are identical",async()=>{
 const d=new Receiver,s=await readReceiverA9(d);d.peer++;
 await assert.rejects(readReceiverA9(d,s),/Paired mouse changed/);assert.equal(d.writes.length,0);
});


test("RF identity timeout restarts a fresh read-only session and reports recovery",async()=>{
 const d=new Receiver,original=d.reply.bind(d),attempts=[];let missed=false;
 d.reply=a=>{if(a[0]===0x61&&!missed){missed=true;return null;}return original(a)};
 const s=await readReceiverA9(d,undefined,(attempt,total)=>attempts.push([attempt,total]));
 assert.deepEqual(s.indices,[4,6,2,2]);assert.deepEqual(attempts,[[2,3]]);
 assert.equal(d.closed,2);assert.equal(d.opened,false);assert.equal(d.writes.length,0);
 assert.deepEqual(d.frames.slice(0,8).map(a=>a[0]),[0x21,0x20,0x2d,0x61,0x21,0x20,0x2d,0x61]);
});
test("persistent RF timeout ends after three read attempts; no configuration writes",async()=>{
 const d=new Receiver,original=d.reply.bind(d),attempts=[];
 d.reply=a=>a[0]===0x61?null:original(a);
 await assert.rejects(readReceiverA9(d,undefined,(n,total)=>attempts.push([n,total])),/Wireless receiver did not reply to 0x61/);
 assert.deepEqual(attempts,[[2,3],[3,3]]);assert.equal(d.closed,3);
 assert.equal(d.frames.filter(a=>a[0]===0x61).length,3);assert.equal(d.writes.length,0);
});
test("exclusive receiver lock stays held throughout retry backoff",async()=>{
 const d=new Receiver,original=d.reply.bind(d);let missed=false;let entered;
 const recovering=new Promise(r=>{entered=r});
 d.reply=a=>{if(a[0]===0x61&&!missed){missed=true;return null}return original(a)};
 const read=readReceiverA9(d,undefined,()=>entered());
 await recovering;
 await assert.rejects(readReceiverA9(d),/Device busy/);
 await read;
 assert.equal(d.closed,2);assert.equal(d.writes.length,0);
});
test("pre-write timeout can recover, but a successful write is sent exactly once",async()=>{
 const d=new Receiver,s=await readReceiverA9(d),original=d.reply.bind(d);let missed=false;
 d.reply=a=>{if(a[0]===0x61&&!missed){missed=true;return null}return original(a)};
 const after=await setReceiverInactiveDpi(d,s,2,3);
 assert.equal(after.indices[2],3);assert.equal(d.writes.length,1);
 assert.equal(d.closed,3);
});
test("post-write read timeout is uncertain and cannot replay the write or session",async()=>{
 const d=new Receiver,s=await readReceiverA9(d),original=d.reply.bind(d);
 d.reply=a=>a[0]===0x61&&d.writes.length?null:original(a);
 await assert.rejects(setReceiverInactiveDpi(d,s,2,3),/UNCERTAIN:/);
 assert.equal(d.writes.length,1);assert.equal(d.closed,2);
});
test("identity mismatch and refused transport never trigger a timeout recovery",async()=>{
 const d=new Receiver,attempts=[];
 d.receiverFirmware=0x0903;
 await assert.rejects(readReceiverA9(d,undefined,n=>attempts.push(n)),/not hardware-verified/);
 assert.equal(d.closed,1);assert.deepEqual(attempts,[]);assert.equal(d.writes.length,0);
});

test("experimental active-preset command selects each mode and preserves every other settings byte",async()=>{
 const d=new Receiver,s=await readReceiverA9(d);let a=s;
 for(const target of [3,1,2,0]){
  a=await setExperimentalReceiverActivePreset(d,a,target);
  const desired=s.raw.slice();desired[1]=(desired[1]&0xfc)|target;
  assert.deepEqual(a.raw,desired);
  assert.equal(a.activeMode,target);
  await readReceiverA9(d,a);
 }
 assert.deepEqual(d.writes.map(x=>x.slice(0,4)),[[0x60,0x23,0,0],[0x60,0x21,0,0],[0x60,0x22,0,0],[0x60,0x20,0,0]]);
 assert.deepEqual(a.raw,s.raw);assert.equal(d.opened,false);
});
test("active-preset rejects foreign or changed baseline and invalid targets",async()=>{
 const d=new Receiver,s=await readReceiverA9(d);
 await assert.rejects(setExperimentalReceiverActivePreset(d,s,4),/Invalid preset/);
 await assert.rejects(setExperimentalReceiverActivePreset(d,{...s},3),/Settings changed/);
 d.state[5]^=1;
 await assert.rejects(setExperimentalReceiverActivePreset(d,s,3),/Settings changed/);
 assert.equal(d.writes.length,0);
});
test("active-preset write timeout or unexpected collateral change never replays command",async()=>{
 for(const fail of ["timeout","collateral"]){
  const d=new Receiver,s=await readReceiverA9(d),original=d.reply.bind(d);
  d.reply=a=>{const r=original(a);if(a[0]===0x60&&(a[1]&0xfc)===0x20){if(fail==="timeout")return null;d.state[5]^=1;}return r};
  await assert.rejects(setExperimentalReceiverActivePreset(d,s,3),/UNCERTAIN:/);
  assert.equal(d.writes.length,1);assert.equal(d.opened,false);
 }
});
