import { A9, hasA9Configuration } from "./devices.js";
import { buildInactivePollingChange, pollingReadbackMatches } from "./a9-polling-offline.js";
export const TESTED_MODEL = 0x00710107;
export const TESTED_FIRMWARE = 0xeb02;
export type Indices = [number,number,number,number];
export interface Snapshot { modelId:number; firmware:number; activeMode:number; indices:Indices; raw:Uint8Array }
export interface PollingRates { wiredIndices:Indices; radioIndices:Indices; wiredHz:Indices; radioHz:Indices }
export interface DpiInfo { headerValue:number; configuredCodes:readonly number[]; encoding:1|2; raw:Uint8Array }
export interface DpiEntry { level:number; cpi:number; value:number }
export interface DpiCapabilities { modelId:number; firmware:number; info:DpiInfo; entries:readonly DpiEntry[] }
function requireReply(data:Uint8Array, command:number) {
  if (data.length !== 31 || data[0] !== command) throw new Error("Unexpected HID response.");
}
export function parseModel(data:Uint8Array) {
  requireReply(data,0x21);
  const view = new DataView(data.buffer,data.byteOffset,data.byteLength);
  return {modelId:view.getUint32(13),firmware:view.getUint16(17)};
}
export function parseSettings(data:Uint8Array) {
  requireReply(data,0x20);
  return {activeMode:data[1]! & 3, indices:Array.from(data.slice(3,7),v=>v&7) as Indices,raw:data.slice()};
}
const POLLING_HZ=[125,250,500,1000] as const;
export function parsePollingRates(data:Uint8Array):PollingRates {
  requireReply(data,0x20);
  const encoded=Array.from(data.slice(3,7));
  const wiredIndices=encoded.map(value=>(value>>>6)&3) as Indices;
  const radioIndices=encoded.map(value=>(value>>>4)&3) as Indices;
  return {
    wiredIndices,
    radioIndices,
    wiredHz:wiredIndices.map(index=>POLLING_HZ[index]) as Indices,
    radioHz:radioIndices.map(index=>POLLING_HZ[index]) as Indices
  };
}
export function parseDpiInfo(data:Uint8Array):DpiInfo {
  requireReply(data,0x22);
  const encoding=data[10];
  if(encoding!==1&&encoding!==2)throw new Error("Unsupported DPI response encoding.");
  return {headerValue:data[1]!,configuredCodes:Array.from(data.slice(2,10)),encoding,raw:data.slice()};
}
export function parseDpis(data:Uint8Array,encoding:1|2):readonly DpiEntry[] {
  requireReply(data,0x23);
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  const entries:DpiEntry[]=[];
  if(encoding===1){
    for(let i=0;i<10;i++){
      const offset=1+i*3;
      const cpi=view.getUint16(offset,true);
      if(cpi===0)break;
      entries.push({level:i+1,cpi,value:data[offset+2]!});
    }
  }else{
    const cpiStep=view.getUint16(1,true);
    const count=view.getUint16(3,true);
    const cpiBase=view.getUint16(5,true);
    const valueBase=data[7]!;
    const valueStep=data[8]!;
    if(count>255)throw new Error("Unexpected DPI entry count.");
    for(let i=0;i<count;i++)entries.push({level:i+1,cpi:cpiBase+i*cpiStep,value:(valueBase+i*valueStep)&0xff});
  }
  if(entries.length===0)throw new Error("Empty DPI response.");
  return entries;
}
export function resolveConfiguredDpis(info:DpiInfo,entries:readonly DpiEntry[]):readonly DpiEntry[] {
  const byValue=new Map<number,DpiEntry>();
  for(const entry of entries){
    if(byValue.has(entry.value))throw new Error("Ambiguous DPI sensor code.");
    byValue.set(entry.value,entry);
  }
  const configured:DpiEntry[]=[];
  for(const code of info.configuredCodes){
    if(code===0xff)break;
    const entry=byValue.get(code);
    if(!entry)throw new Error("Configured DPI code is not supported by the sensor table.");
    configured.push(entry);
  }
  if(configured.length===0)throw new Error("No configured DPI slots.");
  return configured;
}
export function resolveModeDpi(configured:readonly DpiEntry[],index:number):DpiEntry {
  if(!Number.isInteger(index)||index<1||index>configured.length)throw new Error("DPI slot index is out of range.");
  return configured[index-1]!;
}
// Raw reads remain available for diagnosis; all writes require every saved
// preset to reference a valid, reported DPI slot. Do not repair by guessing.
export function requireValidPresetIndices(s:Snapshot,slotCount:number=6) {
  const raw=parseSettings(s.raw);
  if(raw.activeMode!==s.activeMode||raw.indices.some((v,i)=>v!==s.indices[i])||s.indices.length!==4)
    throw new Error("Settings changed. Snapshot fields do not match the raw reply.");
  const bad=s.indices.flatMap((v,i)=>Number.isInteger(v)&&v>=1&&v<=Math.min(6,slotCount)?[]:[`Preset ${i+1} (index ${v})`]);
  if(bad.length)throw new Error("Invalid saved DPI: "+bad.join(", ")+". All changes are blocked. Connect by USB and request recovery.");
}
export function dpiFrame(indices:Indices) {
  if(indices.length!==4 || indices.some(v=>!Number.isInteger(v)||v<1||v>6)) throw new Error("Invalid DPI indices.");
  const frame=new Uint8Array(31);frame[0]=0x20;frame[2]=0x0f;frame.set(indices,3);return frame;
}
const equal=(a:ArrayLike<number>,b:ArrayLike<number>)=>a.length===b.length && Array.from(a).every((v,i)=>v===b[i]);
function settingsMatchTarget(raw:Uint8Array,baseline:Uint8Array,target:Indices){
  if(raw.length!==baseline.length)return false;
  return Array.from(raw).every((value,index)=>index>=3&&index<=6
    ? (value&248)===(baseline[index]!&248)&&(value&7)===target[index-3]
    : value===baseline[index]);
}
const busy=new WeakSet<HIDDevice>();
async function session<T>(device:HIDDevice, work:(exchange:(frame:Uint8Array)=>Promise<Uint8Array>)=>Promise<T>):Promise<T>{
  if(!hasA9Configuration(device)) throw new Error("Unsupported device or descriptor.");
  if(device.opened || busy.has(device)) throw new Error("Device busy.");
  busy.add(device);
  let opened=false;
  try {
    await device.open();opened=true;
    const exchange=async(frame:Uint8Array)=>{
      let timer:ReturnType<typeof setTimeout>|undefined;
      let handler:((event:HIDInputReportEvent)=>void)|undefined;
      try {
        const reply=new Promise<Uint8Array>((resolve,reject)=>{
          handler=event=>{
            if(event.reportId!==A9.reportId||event.data.byteLength!==31||event.data.getUint8(0)!==frame[0])return;
            resolve(new Uint8Array(event.data.buffer,event.data.byteOffset,event.data.byteLength).slice());
          };
          device.addEventListener("inputreport",handler);
          timer=setTimeout(()=>reject(new Error("HID response timeout.")),1500);
        });
        void reply.catch(()=>{});
        await device.sendReport(A9.reportId,Uint8Array.from(frame));
        return await reply;
      } finally {
        clearTimeout(timer);if(handler)device.removeEventListener("inputreport",handler);
      }
    };
    return await work(exchange);
  } finally {try{if(opened)await device.close();}finally{busy.delete(device);}}
}
function query(command:0x20|0x21|0x22|0x23){const f=new Uint8Array(31);f[0]=command;return f;}
type Exchange=(frame:Uint8Array)=>Promise<Uint8Array>;
class UnverifiedIdentityError extends Error {}
function verifyIdentity(model:{modelId:number;firmware:number},commandKind:"settings"|"capability") {
  if(model.modelId!==TESTED_MODEL)throw new UnverifiedIdentityError("Model ID not hardware-verified; no "+commandKind+" commands sent.");
  if(model.firmware!==TESTED_FIRMWARE)throw new UnverifiedIdentityError("Firmware not hardware-verified; no "+commandKind+" commands sent.");
}
async function snapshot(exchange:Exchange):Promise<Snapshot>{
  const model=parseModel(await exchange(query(0x21)));
  verifyIdentity(model,"settings");
  return {...model,...parseSettings(await exchange(query(0x20)))};
}
export function readA9(device:HIDDevice){return session(device,snapshot);}
export function readA9DpiCapabilities(device:HIDDevice){
  return session(device,async exchange=>{
    const model=parseModel(await exchange(query(0x21)));
    verifyIdentity(model,"capability");
    const info=parseDpiInfo(await exchange(query(0x22)));
    const entries=parseDpis(await exchange(query(0x23)),info.encoding);
    return {...model,info,entries};
  });
}
export async function setInactiveDpi(device:HIDDevice, expected:Snapshot, mode:number, index:number){
  let sent=false;
  try{return await session(device,async exchange=>{
    const before=await snapshot(exchange);
    if(before.modelId!==expected.modelId||before.firmware!==expected.firmware||!equal(before.raw,expected.raw))throw new Error("Settings changed. Read again.");
    requireValidPresetIndices(before);
    if(!Number.isInteger(mode)||mode<0||mode>3||mode===before.activeMode)throw new Error("Select an inactive mode.");
    const dpiInfo=parseDpiInfo(await exchange(query(0x22)));
    const table=await exchange(query(0x23));
    const supported=resolveConfiguredDpis(dpiInfo,parseDpis(table,dpiInfo.encoding));
    requireValidPresetIndices(before,supported.length);
    if(!Number.isInteger(index)||index<1||index>Math.min(6,supported.length))throw new Error("Select a DPI slot reported by this device.");
    const target=[...before.indices] as Indices;target[mode]=index;
    if(equal(target,before.indices))return before;
    const fresh=await snapshot(exchange);
    if(!equal(fresh.raw,before.raw))throw new Error("Settings changed. Read again.");
    sent=true;await exchange(dpiFrame(target));
    const after=await snapshot(exchange);
    requireValidPresetIndices(after,supported.length);
    if(after.modelId!==before.modelId||after.firmware!==before.firmware||!settingsMatchTarget(after.raw,before.raw,target))throw new Error("Readback mismatch.");
    if(!equal(await exchange(query(0x22)),dpiInfo.raw)||!equal(await exchange(query(0x23)),table))throw new Error("DPI table changed.");
    return after;
  });}catch(error){
    if(sent)throw new Error("UNCERTAIN: DPI change could not be fully verified. Stop; do not retry or restore automatically. "+String(error));
    throw error;
  }
}

const PROVEN_POLLING_MODE=2;
const PROVEN_POLLING_INDICES=[0,1,2,3] as const;
export type ProvenPollingIndex=typeof PROVEN_POLLING_INDICES[number];
export async function setProvenInactiveWiredPolling(device:HIDDevice,expected:Snapshot,target:ProvenPollingIndex){
  let targetWasSent=false;
  try{return await session(device,async exchange=>{
    const before=await snapshot(exchange);
    if(before.modelId!==expected.modelId||before.firmware!==expected.firmware||!equal(before.raw,expected.raw))throw new Error("Settings changed. Read again.");
    requireValidPresetIndices(before);
    if(before.activeMode===PROVEN_POLLING_MODE)throw new Error("Preset 3 is active. Wired polling changes are disabled.");
    const current=(before.raw[3+PROVEN_POLLING_MODE]!>>>6)&3;
    if(!PROVEN_POLLING_INDICES.includes(current as ProvenPollingIndex)||!PROVEN_POLLING_INDICES.includes(target))throw new Error("Only the proven preset 3 values 125, 250, 500 and 1000 Hz are supported.");
    if(current===target)return before;
    const dpiInfo=parseDpiInfo(await exchange(query(0x22)));
    const table=await exchange(query(0x23));
    requireValidPresetIndices(before,resolveConfiguredDpis(dpiInfo,parseDpis(table,dpiInfo.encoding)).length);
    if(!equal((await snapshot(exchange)).raw,before.raw))throw new Error("Settings changed. Read again.");
    const change=buildInactivePollingChange(before.raw,"wired",PROVEN_POLLING_MODE,target);
    try{targetWasSent=true;await exchange(change.frame);}catch(error){throw new Error("UNCERTAIN: polling command was sent without a verified reply. Stop; do not retry. "+String(error));}
    let after:Snapshot;
    try{after=await snapshot(exchange);}catch(error){throw new Error("UNCERTAIN: identity and polling readback could not be freshly verified. Stop; do not retry. "+String(error));}
    if(after.modelId!==before.modelId||after.firmware!==before.firmware)throw new Error("UNCERTAIN: device identity changed after the polling write. Stop; do not retry.");
    if(!pollingReadbackMatches(after.raw,before.raw,"wired",PROVEN_POLLING_MODE,target))throw new Error("UNCERTAIN: polling target readback did not exactly match. Stop; do not retry.");
    requireValidPresetIndices(after);
    if(!equal(await exchange(query(0x22)),dpiInfo.raw)||!equal(await exchange(query(0x23)),table))throw new Error("DPI table changed.");
    return after;
  });}catch(error){
    if(targetWasSent&&!String(error).includes("UNCERTAIN:"))throw new Error("UNCERTAIN: polling transaction failed after the write. Stop; do not retry. "+String(error));
    throw error;
  }
}
