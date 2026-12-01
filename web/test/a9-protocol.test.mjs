import test from "node:test";
import assert from "node:assert/strict";
import {parseModel,parseSettings,parsePollingRates,parseDpiInfo,parseDpis,resolveConfiguredDpis,resolveModeDpi,dpiFrame,requireValidPresetIndices,readA9,readA9DpiCapabilities,setInactiveDpi,setProvenInactiveWiredPolling} from "../dist/a9-protocol.js";
import {pollingFrame,buildInactivePollingChange,pollingReadbackMatches} from "../dist/a9-polling-offline.js";
const model=Uint8Array.from([33,0,0,0,0,0,0,0,0,0,0,0,0,0,113,1,7,235,2,0,4,66,89,75,67,45,86,49,48,0,0]);
const info=Uint8Array.from([32,0,131,243,242,242,242,67,0,19,7,18,18,1,0,108,100,0,0,0,0,0,2,3,62,235,7,241,228,4,235]);
const physicalDpiInfo=Uint8Array.from([34,16,14,30,46,62,94,254,255,255,2,32,3,64,6,96,9,128,12,0,0,0,0,0,0,0,0,0,0,0,0]);
const physicalDpis=Uint8Array.from([35,50,0,255,0,100,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]);
class Device extends EventTarget{
  vendorId=0x32c2;productId=0x24;opened=false;frames=[];settings=info.slice();model=model.slice();ignoreWrite=false;
  firmwareAfterWrite=undefined;dropIdentityAfterWrite=false;writeSent=false;timeoutPolling=false;pollingMismatch=false;closeFailureAfterPolling=false;
  dpiInfo=physicalDpiInfo.slice();dpis=physicalDpis.slice();
  collections=[{usagePage:0xff0f,usage:1,inputReports:[{reportId:14,items:[{reportSize:8,reportCount:31}]}],outputReports:[{reportId:14,items:[{reportSize:8,reportCount:31}]}]}];
  async open(){this.opened=true;} async close(){this.opened=false;if(this.closeFailureAfterPolling&&this.writeSent)throw new Error("mock close failed");}
  async sendReport(id,f){assert.equal(id,14);this.frames.push([...f]);if(f[0]===32&&f[2]===15){this.writeSent=true;if(!this.ignoreWrite)for(let i=0;i<4;i++)this.settings[i+3]=(this.settings[i+3]&248)|f[i+3];if(this.firmwareAfterWrite!==undefined)this.model[18]=this.firmwareAfterWrite;}if(f[0]===32&&f[2]===240){this.writeSent=true;if(this.timeoutPolling)return;if(!this.ignoreWrite)for(let i=0;i<4;i++)this.settings[i+3]=(this.settings[i+3]&15)|f[i+3];if(this.pollingMismatch)this.settings[5]=(this.settings[5]&63)|(1<<6);if(this.firmwareAfterWrite!==undefined)this.model[18]=this.firmwareAfterWrite;}if(this.dropIdentityAfterWrite&&this.writeSent&&f[0]===33)return;const bytes=f[0]===33?this.model:f[0]===34?this.dpiInfo:f[0]===35?this.dpis:this.settings;const e=new Event("inputreport");Object.assign(e,{reportId:14,data:new DataView(bytes.slice().buffer)});this.dispatchEvent(e);}
}
test("physical model fixture",()=>assert.deepEqual(parseModel(model),{modelId:0x00710107,firmware:0xeb02}));
test("physical settings fixture",()=>{const s=parseSettings(info);assert.equal(s.activeMode,0);assert.deepEqual(s.indices,[3,2,2,2]);});
test("physical settings keep wired and radio polling encodings separate",()=>{
  const rates=parsePollingRates(info);
  assert.deepEqual(rates.wiredIndices,[3,3,3,3]);
  assert.deepEqual(rates.radioIndices,[3,3,3,3]);
  assert.equal(rates.wiredHz[0],1000);
  assert.equal(rates.radioHz[0],1000);
});
test("official report-rate packing preserves both logical banks in one offline frame",()=>{
  const frame=pollingFrame([3,2,1,0],[0,1,2,3]);
  assert.deepEqual([...frame.slice(0,8)],[0x20,0,0xf0,0xc0,0x90,0x60,0x30,0]);
  assert.equal(frame.slice(7).every(value=>value===0),true);
  assert.throws(()=>pollingFrame([3,4,1,0],[0,1,2,3]),/Invalid polling/);
});
test("bounded inactive polling readback permits only the proven bank masks",()=>{
  const baseline=info.slice();
  const change=buildInactivePollingChange(baseline,"wired",1,2);
  assert.deepEqual(change.wired,[3,2,3,3]);assert.deepEqual(change.radio,[3,3,3,3]);
  assert.deepEqual([...change.frame.slice(3,7)],[0xf0,0xb0,0xf0,0xf0]);
  const after=baseline.slice();after[4]=(after[4]&0x3f)|(2<<6);
  assert.equal(pollingReadbackMatches(after,baseline,"wired",1,2),true);
  const changedOther=after.slice();changedOther[7]^=1;
  assert.equal(pollingReadbackMatches(changedOther,baseline,"wired",1,2),false);
  const changedDpi=after.slice();changedDpi[4]^=1;
  assert.equal(pollingReadbackMatches(changedDpi,baseline,"wired",1,2),false);
  const changedSecond=after.slice();changedSecond[5]=(changedSecond[5]&0x3f)|(1<<6);
  assert.equal(pollingReadbackMatches(changedSecond,baseline,"wired",1,2),false);
  const changedOtherBank=after.slice();changedOtherBank[4]=(changedOtherBank[4]&0xcf)|(2<<4);
  assert.equal(pollingReadbackMatches(changedOtherBank,baseline,"wired",1,2),false);
  assert.throws(()=>buildInactivePollingChange(baseline,"wired",0,2),/inactive/);
  assert.equal(pollingReadbackMatches(after,baseline,"wired",0,2),false);
});
test("offline manufacturer packing matrix covers every inactive field and rate without production routing",()=>{
  for(const bank of ["wired","radio"])for(const mode of [1,2,3])for(const target of [0,1,2,3]){
    const change=buildInactivePollingChange(info,bank,mode,target);
    const shift=bank==="wired"?6:4;
    const expected=info.slice();expected[3+mode]=(expected[3+mode]&~(3<<shift))|(target<<shift);
    assert.equal(pollingReadbackMatches(expected,info,bank,mode,target),true);
    assert.equal(change.frame[3+mode],(change.wired[mode]<<6)|(change.radio[mode]<<4));
    assert.equal(change.frame.slice(7).every(value=>value===0),true);
  }
});
test("physical eb02 DPI info selects type 2 independently of header byte",()=>{
  assert.deepEqual(parseDpiInfo(physicalDpiInfo),{headerValue:16,configuredCodes:[14,30,46,62,94,254,255,255],encoding:2,raw:physicalDpiInfo});
});
test("static-analysis type-1 DPI reply layout",()=>{
  const dpis=new Uint8Array(31);dpis[0]=0x23;
  [[800,8],[1600,16],[2400,24],[3200,32],[4800,48],[12800,128]].forEach(([cpi,value],i)=>{new DataView(dpis.buffer).setUint16(1+i*3,cpi,true);dpis[3+i*3]=value;});
  assert.deepEqual(parseDpis(dpis,1),[
    {level:1,cpi:800,value:8},{level:2,cpi:1600,value:16},{level:3,cpi:2400,value:24},
    {level:4,cpi:3200,value:32},{level:5,cpi:4800,value:48},{level:6,cpi:12800,value:128}
  ]);
});
test("static-analysis type-2 DPI reply layout",()=>{
  const dpis=new Uint8Array(31);dpis[0]=0x23;const view=new DataView(dpis.buffer);
  view.setUint16(1,100,true);view.setUint16(3,4,true);view.setUint16(5,400,true);dpis[7]=4;dpis[8]=1;
  assert.deepEqual(parseDpis(dpis,2),[
    {level:1,cpi:400,value:4},{level:2,cpi:500,value:5},{level:3,cpi:600,value:6},{level:4,cpi:700,value:7}
  ]);
  dpis[7]=250;dpis[8]=10;view.setUint16(3,2,true);assert.deepEqual(parseDpis(dpis,2).map(entry=>entry.value),[250,4]);
  view.setUint16(3,256,true);assert.throws(()=>parseDpis(dpis,2),/entry count/);
});
test("physical eb02 type-2 reply expands all 255 supported sensor codes",()=>{
  const entries=parseDpis(physicalDpis,2);
  assert.equal(entries.length,255);assert.deepEqual(entries[0],{level:1,cpi:100,value:0});assert.deepEqual(entries[254],{level:255,cpi:12800,value:254});
});
test("physical eb02 configured slots resolve through supported sensor codes",()=>{
  const entries=parseDpis(physicalDpis,2);const slots=resolveConfiguredDpis(parseDpiInfo(physicalDpiInfo),entries);
  assert.deepEqual(slots.map(entry=>entry.cpi),[800,1600,2400,3200,4800,12800]);
  assert.equal(resolveModeDpi(slots,3).cpi,2400);assert.throws(()=>resolveModeDpi(slots,0),/out of range/);
  assert.throws(()=>resolveConfiguredDpis({...parseDpiInfo(physicalDpiInfo),configuredCodes:[14]},entries.slice(15)),/not supported/);
});
test("DPI parsers reject wrong, unknown and empty replies",()=>{
  assert.throws(()=>parseDpiInfo(info));
  const unknown=new Uint8Array(31);unknown[0]=0x22;unknown[10]=3;assert.throws(()=>parseDpiInfo(unknown),/encoding/);
  const empty=new Uint8Array(31);empty[0]=0x23;assert.throws(()=>parseDpis(empty,1),/Empty/);
});
test("reject truncated/wrong response",()=>{assert.throws(()=>parseModel(info));assert.throws(()=>parseSettings(info.slice(0,10)));});
test("verified frame",()=>{const f=dpiFrame([3,3,2,2]);assert.equal(f.length,31);assert.deepEqual([...f.slice(0,7)],[32,0,15,3,3,2,2]);assert.throws(()=>dpiFrame([3,8,2,2]));});
test("read and close",async()=>{const d=new Device();assert.deepEqual((await readA9(d)).indices,[3,2,2,2]);assert.equal(d.opened,false);assert.equal(d.frames.length,2);});
test("read-only DPI capabilities and close",async()=>{
  const d=new Device();const result=await readA9DpiCapabilities(d);
  assert.equal(result.info.encoding,2);assert.equal(result.entries.length,255);assert.equal(result.entries[0].cpi,100);assert.equal(result.entries[254].cpi,12800);
  assert.deepEqual(d.frames.map(frame=>frame[0]),[0x21,0x22,0x23]);assert.equal(d.frames.some(frame=>frame[2]===0x0f),false);assert.equal(d.opened,false);
});
test("wrong model blocks settings",async()=>{const d=new Device();d.model[16]=8;await assert.rejects(readA9(d),/not hardware-verified/);assert.equal(d.frames.length,1);assert.equal(d.opened,false);});
test("unknown firmware blocks every command after identity",async()=>{
  const d=new Device();d.model[18]=3;
  await assert.rejects(readA9(d),/Firmware not hardware-verified/);
  assert.deepEqual(d.frames.map(frame=>frame[0]),[0x21]);
  d.frames=[];
  await assert.rejects(readA9DpiCapabilities(d),/Firmware not hardware-verified/);
  assert.deepEqual(d.frames.map(frame=>frame[0]),[0x21]);
});
test("change/read/restore inactive mode",async()=>{const d=new Device();const b=await readA9(d);const c=await setInactiveDpi(d,b,1,3);assert.deepEqual(c.indices,[3,3,2,2]);const a=await setInactiveDpi(d,c,1,2);assert.deepEqual(a.raw,b.raw);});
test("fresh capabilities permit an inactive preset to select any of six physical slots",async()=>{const d=new Device();const b=await readA9(d);d.frames=[];const c=await setInactiveDpi(d,b,1,6);assert.deepEqual(c.indices,[3,6,2,2]);assert.deepEqual(d.frames.slice(0,7).map(f=>f[0]),[0x21,0x20,0x22,0x23,0x21,0x20,0x20]);assert.equal(d.frames[6][2],0x0f);});
test("active mode and invalid supported-slot inputs are blocked before a setter",async()=>{for(const [mode,index,message] of [[0,2,/inactive/],[1,0,/reported/],[1,7,/reported/],[1,2.5,/reported/]]){const d=new Device();const b=await readA9(d);d.frames=[];await assert.rejects(setInactiveDpi(d,b,mode,index),message);assert.equal(d.frames.filter(f=>f[2]===15).length,0);}});
test("stale snapshot blocked",async()=>{const d=new Device();const b=await readA9(d);d.settings[4]=243;await assert.rejects(setInactiveDpi(d,b,2,3),/changed/);assert.equal(d.frames.filter(f=>f[2]===15).length,0);});
test("firmware identity change stops after exactly one DPI write",async()=>{const d=new Device();const b=await readA9(d);d.firmwareAfterWrite=3;await assert.rejects(setInactiveDpi(d,b,1,3),/UNCERTAIN: DPI change.*not retry or restore automatically.*Firmware not hardware-verified/s);assert.equal(d.frames.filter(f=>f[2]===15).length,1);});
test("identity timeout after write never sends an unverified restore",async()=>{const d=new Device();const b=await readA9(d);d.dropIdentityAfterWrite=true;await assert.rejects(setInactiveDpi(d,b,1,3),/UNCERTAIN: DPI change.*not retry or restore automatically.*timeout/s);assert.equal(d.frames.filter(f=>f[2]===15).length,1);assert.equal(d.opened,false);});
test("failed DPI readback preserves baseline when write ignored and never sends a second setter",async()=>{
 const d=new Device(),b=await readA9(d);d.ignoreWrite=true;d.frames=[];
 await assert.rejects(setInactiveDpi(d,b,1,3),/UNCERTAIN: DPI change.*Readback mismatch/);
 assert.deepEqual(d.settings,b.raw);assert.equal(d.frames.filter(f=>f[2]===15).length,1);assert.equal(d.opened,false);
});
test("untested firmware blocks writes before settings read",async()=>{const d=new Device();d.model[18]=3;await assert.rejects(readA9(d),/Firmware not/);assert.deepEqual(d.frames.map(frame=>frame[0]),[0x21]);});
test("full fresh baseline detects unrelated settings changes before capability or setter traffic",async()=>{const d=new Device();const b=await readA9(d);d.settings[10]^=1;d.frames=[];await assert.rejects(setInactiveDpi(d,b,1,3),/changed/);assert.deepEqual(d.frames.map(f=>f[0]),[0x21,0x20]);assert.equal(d.frames.filter(f=>f[2]===15).length,0);});
test("proven production polling derives both banks and verifies every physically proven target",async()=>{for(const [target,packed] of [[0,48],[1,112],[2,176],[3,240]]){const d=new Device();if(target===3)d.settings[5]=(d.settings[5]&63)|(2<<6);const b=await readA9(d);d.frames=[];const after=await setProvenInactiveWiredPolling(d,b,target);assert.equal(parsePollingRates(after.raw).wiredIndices[2],target);const writes=d.frames.filter(f=>f[2]===240);assert.equal(writes.length,1);assert.deepEqual(writes[0].slice(3,7),[240,240,packed,240]);}});
test("production polling blocks stale baseline, active preset, invalid target, and unknown identity before write",async()=>{for(const [configure,target] of [[d=>{d.settings[10]^=1;},0],[d=>{d.settings[1]=2;},0],[()=>{},-1],[()=>{},4],[d=>{d.model[18]=3;},0],[d=>{d.model[16]=8;},0]]){const d=new Device();const b=await readA9(d);configure(d);d.frames=[];await assert.rejects(setProvenInactiveWiredPolling(d,b,target));assert.equal(d.frames.filter(f=>f[2]===240).length,0);}});
test("production polling timeout and target mismatch stop without retry",async()=>{for(const configure of [d=>{d.timeoutPolling=true;},d=>{d.pollingMismatch=true;}]){const d=new Device();const b=await readA9(d);configure(d);d.frames=[];await assert.rejects(setProvenInactiveWiredPolling(d,b,2),/UNCERTAIN/);assert.equal(d.frames.filter(f=>f[2]===240).length,1);}});
test("production polling identity change stops without retry",async()=>{const d=new Device();const b=await readA9(d);d.firmwareAfterWrite=3;d.frames=[];await assert.rejects(setProvenInactiveWiredPolling(d,b,2),/UNCERTAIN/);assert.equal(d.frames.filter(f=>f[2]===240).length,1);});
test("production polling session-close failure after write is uncertain and does not retry",async()=>{const d=new Device();const b=await readA9(d);d.closeFailureAfterPolling=true;d.frames=[];await assert.rejects(setProvenInactiveWiredPolling(d,b,2),/UNCERTAIN: polling transaction failed after the write/);assert.equal(d.frames.filter(f=>f[2]===240).length,1);});

test("invalid slot zero or seven in any saved preset blocks all wired setters",async()=>{
 for(const slot of [0,7])for(let p=0;p<4;p++){
  const d=new Device();d.settings[3+p]=(d.settings[3+p]&0xf8)|slot;
  const b=await readA9(d);assert.equal(b.indices[p],slot);
  assert.throws(()=>requireValidPresetIndices(b),new RegExp("Invalid saved DPI: Preset "+(p+1)));
  await assert.rejects(setInactiveDpi(d,b,1,3),/Invalid saved DPI/);
  await assert.rejects(setProvenInactiveWiredPolling(d,b,2),/Invalid saved DPI/);
  assert.equal(d.frames.filter(f=>f[2]!==0).length,0);
 }
 assert.throws(()=>dpiFrame([0,6,3,2]),/Invalid DPI/);
 assert.throws(()=>dpiFrame([4,7,3,2]),/Invalid DPI/);
});
test("all saved slots must exist in actual capability table before either wired setter",async()=>{
 const d=new Device();d.settings[4]=(d.settings[4]&0xf8)|6;
 d.dpiInfo[7]=255;
 const b=await readA9(d);
 await assert.rejects(setInactiveDpi(d,b,1,3),/Invalid saved DPI/);
 await assert.rejects(setProvenInactiveWiredPolling(d,b,2),/Invalid saved DPI/);
 assert.equal(d.frames.filter(f=>f[2]!==0).length,0);
});
test("fresh baseline change during capability query blocks wired DPI and polling",async()=>{
 for(const write of [setInactiveDpi,setProvenInactiveWiredPolling]){
  const d=new Device(),b=await readA9(d),original=d.sendReport.bind(d);
  d.sendReport=async(id,f)=>{await original(id,f);if(f[0]===0x23)d.settings[10]^=1;};
  await assert.rejects(write===setInactiveDpi?write(d,b,1,3):write(d,b,2),/Settings changed/);
  assert.equal(d.frames.filter(f=>f[2]!==0).length,0);
 }
});
test("post-write capability change remains uncertain and never repeats a wired setter",async()=>{
 for(const write of [setInactiveDpi,setProvenInactiveWiredPolling]){
  const d=new Device(),b=await readA9(d),original=d.sendReport.bind(d);
  d.sendReport=async(id,f)=>{await original(id,f);if(f[2]===15||f[2]===240)d.dpiInfo[19]^=1;};
  await assert.rejects(write===setInactiveDpi?write(d,b,1,3):write(d,b,2),/UNCERTAIN:.*DPI table changed/);
  assert.equal(d.frames.filter(f=>f[2]!==0).length,1);
 }
});
