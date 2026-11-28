import {A9_RECEIVER,hasA9ReceiverConfiguration} from "./devices.js";
import {parseModel,parseSettings,parseDpiInfo,parseDpis,resolveConfiguredDpis,dpiFrame,TESTED_MODEL,TESTED_FIRMWARE,type Snapshot,type DpiCapabilities,type Indices,type ProvenPollingIndex} from "./a9-protocol.js";
import {buildInactivePollingChange,pollingReadbackMatches} from "./a9-polling-offline.js";

const RECEIVER_MODEL=0x01660004,RECEIVER_FIRMWARE=0x0902;
const equal=(a:ArrayLike<number>,b:ArrayLike<number>)=>a.length===b.length&&Array.from(a).every((v,i)=>v===b[i]);
const busy=new WeakSet<HIDDevice>();
const MAX_READ_ATTEMPTS=3;
const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
class ReceiverReadTimeout extends Error {
  constructor(op:number){super("Wireless receiver did not reply to 0x"+op.toString(16)+". Wake the mouse, select 2.4G, and refresh settings.");}
}
type RetryNotice=(attempt:number,total:number)=>void;
// Pair identity and complete capability bytes stay in memory, never in UI or logs.
interface Binding {device:HIDDevice;peer:Uint8Array;raw:Uint8Array;info:Uint8Array;table:Uint8Array}
const bindings=new WeakMap<Snapshot,Binding>();
function normalize(raw:Uint8Array,op:number,command:number){
  if(raw.length!==31||raw[0]!==op)throw Error("Unexpected receiver reply.");
  const copy=raw.slice();copy[0]=command;return copy;
}
function model(raw:Uint8Array,op:number){return parseModel(normalize(raw,op,0x21));}
type Cap=DpiCapabilities&{table:Uint8Array};
interface Session {
  identity:()=>Promise<Uint8Array>;
  settings:()=>Promise<Snapshot>;
  capabilities:()=>Promise<Cap>;
  writeActiveMode:(mode:number)=>Promise<Uint8Array>;
  writeDpi:(indices:Indices)=>Promise<Uint8Array>;
  writePolling:(frame:Uint8Array)=>Promise<Uint8Array>;
}
// Keep the exclusive lock across the complete recovery sequence. Only a
// timed-out read may restart; never restart an attempted configuration write.
async function session<T>(d:HIDDevice,work:(s:Session)=>Promise<T>,canRetry:()=>boolean=()=>false,onRetry?:RetryNotice){
  if(!hasA9ReceiverConfiguration(d))throw Error("Unsupported device or descriptor.");
  if(d.opened||busy.has(d))throw Error("Device busy.");
  busy.add(d);
  try{
    for(let attempt=1;;attempt++){
      try{return await sessionOnce(d,work);}
      catch(e){
        if(!(e instanceof ReceiverReadTimeout)||!canRetry()||d.opened||attempt>=MAX_READ_ATTEMPTS)throw e;
        onRetry?.(attempt+1,MAX_READ_ATTEMPTS);
        await delay(250*attempt);
      }
    }
  }finally{busy.delete(d)}
}
async function sessionOnce<T>(d:HIDDevice,work:(s:Session)=>Promise<T>){
  let opened=false;
  try{
    await d.open();opened=true;
    async function exchange(frame:Uint8Array,isRead=false){
      // Match the successful native inspection: let the receiver settle between
      // reports. This is a delay before transmission, never a write retry.
      await delay(50);
      let timer:ReturnType<typeof setTimeout>|undefined,handler:((e:HIDInputReportEvent)=>void)|undefined;
      try{
        const reply=new Promise<Uint8Array>((resolve,reject)=>{
          handler=e=>{if(e.reportId===A9_RECEIVER.reportId&&e.data.byteLength===31&&e.data.getUint8(0)===frame[0])resolve(new Uint8Array(e.data.buffer,e.data.byteOffset,e.data.byteLength).slice())};
          d.addEventListener("inputreport",handler);timer=setTimeout(()=>reject(isRead?new ReceiverReadTimeout(frame[0]!):Error("Wireless write reply timeout.")),1800);
        });
        void reply.catch(()=>{});
        await d.sendReport(A9_RECEIVER.reportId,Uint8Array.from(frame));
        return await reply;
      }finally{clearTimeout(timer);if(handler)d.removeEventListener("inputreport",handler)}
    }
    const query=(op:0x21|0x20|0x2d|0x61|0x60|0x62|0x63)=>{
      const a=new Uint8Array(15);a[0]=op;return exchange(a,true);
    };
    const identity=async()=>{
      const r=model(await query(0x21),0x21);
      if(r.modelId!==RECEIVER_MODEL||r.firmware!==RECEIVER_FIRMWARE)throw Error("Receiver model or firmware not hardware-verified.");
      await query(0x20);
      const p=await query(0x2d),v=new DataView(p.buffer,p.byteOffset,p.byteLength);
      if(v.getUint16(7,true)*65536+v.getUint16(9,true)!==TESTED_MODEL)throw Error("Paired mouse model not hardware-verified.");
      const m=model(await query(0x61),0x61);
      if(m.modelId!==TESTED_MODEL||m.firmware!==TESTED_FIRMWARE)throw Error("Wireless mouse model or firmware not hardware-verified.");
      return p.slice(1,13);
    };
    const settings=async()=>({modelId:TESTED_MODEL,firmware:TESTED_FIRMWARE,...parseSettings(normalize(await query(0x60),0x60,0x20))});
    const capabilities=async()=>{
      const info=parseDpiInfo(normalize(await query(0x62),0x62,0x22));
      if(info.encoding!==2)throw Error("Wireless DPI encoding not hardware-verified.");
      const table=normalize(await query(0x63),0x63,0x23);
      const entries=parseDpis(table,info.encoding);
      const slots=resolveConfiguredDpis(info,entries);
      if(!equal(slots.map(x=>x.cpi),[800,1600,2400,3200,4800,12800]))throw Error("Wireless DPI table not hardware-verified.");
      return {modelId:TESTED_MODEL,firmware:TESTED_FIRMWARE,info,entries,table};
    };
    const writeActiveMode=(mode:number)=>{
      if(!Number.isInteger(mode)||mode<0||mode>3)throw Error("Invalid preset.");
      const frame=new Uint8Array(15);frame[0]=0x60;frame[1]=0x20|mode;
      return exchange(frame);
    };
    const writeDpi=(indices:Indices)=>{
      const frame=dpiFrame(indices).slice(0,15);frame[0]=0x60;return exchange(frame);
    };
    const writePolling=(payload:Uint8Array)=>{
      const frame=payload.slice(0,15);frame[0]=0x60;return exchange(frame);
    };
    return await work({identity,settings,capabilities,writeActiveMode,writeDpi,writePolling});
  }finally{if(opened)await d.close()}
}
function remember(snapshot:Snapshot,device:HIDDevice,peer:Uint8Array,cap:Cap){
  bindings.set(snapshot,{device,peer:peer.slice(),raw:snapshot.raw.slice(),info:cap.info.raw.slice(),table:cap.table.slice()});
  return snapshot;
}
function binding(d:HIDDevice,s:Snapshot){
  const b=bindings.get(s);
  if(!b||b.device!==d||s.modelId!==TESTED_MODEL||s.firmware!==TESTED_FIRMWARE||!equal(b.raw,s.raw))throw Error("Settings changed. Read again.");
  return b;
}
function checkCap(cap:Cap,b:Binding){
  if(!equal(cap.info.raw,b.info)||!equal(cap.table,b.table))throw Error("DPI table changed. Read again.");
}
function checkPeer(peer:Uint8Array,b:Binding){
  if(!equal(peer,b.peer))throw Error("Paired mouse changed. Read again.");
}
function checkSnapshot(s:Snapshot,b:Binding){
  if(!equal(s.raw,b.raw))throw Error("Settings changed. Read again.");
}
function slotsValid(s:Snapshot){if(s.indices.some(v=>v<1||v>6))throw Error("Unsupported wireless DPI index.");}
export function canEditReceiverDpi(snapshot:Snapshot,mode:number,index?:number){
  return mode===2&&snapshot.activeMode!==2&&[2,3].includes(snapshot.indices[2])&&(index===undefined||index===2||index===3);
}
export async function readReceiverA9(d:HIDDevice,expected?:Snapshot,onRetry?:RetryNotice){
  const old=expected?binding(d,expected):undefined;
  return session(d,async s=>{
    const peer=await s.identity();if(old)checkPeer(peer,old);
    const a=await s.settings(),cap=await s.capabilities();
    if(old){checkSnapshot(a,old);checkCap(cap,old);}
    if(!equal(await s.identity(),peer))throw Error("Paired mouse changed. Read again.");
    const b=await s.settings();slotsValid(b);
    if(!equal(a.raw,b.raw))throw Error("Settings changed. Read again.");
    return remember(b,d,peer,cap);
  },()=>true,onRetry);
}
export function receiverDisplayCapabilities(d:HIDDevice,expected:Snapshot):DpiCapabilities {
  const b=binding(d,expected),info=parseDpiInfo(b.info.slice());
  return {modelId:TESTED_MODEL,firmware:TESTED_FIRMWARE,info,entries:parseDpis(b.table.slice(),info.encoding)};
}
export async function readReceiverDpiCapabilities(d:HIDDevice,expected:Snapshot){
  const b=binding(d,expected);
  return session(d,async s=>{
    checkPeer(await s.identity(),b);checkSnapshot(await s.settings(),b);
    const cap=await s.capabilities();checkCap(cap,b);
    checkPeer(await s.identity(),b);checkSnapshot(await s.settings(),b);
    return cap;
  },()=>true);
}
async function change(d:HIDDevice,expected:Snapshot,kind:"dpi"|"radio",mode:number,target:number){
  const b=binding(d,expected);
  let sent=false;
  try{
    return await session(d,async s=>{
      checkPeer(await s.identity(),b);
      const before=await s.settings();checkSnapshot(before,b);slotsValid(before);
      const cap=await s.capabilities();checkCap(cap,b);
      if(mode!==2||before.activeMode===2)throw Error("Preset 3 is active or unsupported. Select an inactive mode.");
      if(kind==="dpi"&&!canEditReceiverDpi(before,mode,target))throw Error("Wireless DPI supports only inactive preset 3 at 1600 or 2400 DPI.");
      if(kind==="radio"&&(!Number.isInteger(target)||target<0||target>3))throw Error("Unsupported wireless polling rate.");
      if(kind==="dpi"?before.indices[2]===target:((before.raw[5]!>>4)&3)===target)return remember(before,d,b.peer,cap);
      checkPeer(await s.identity(),b);checkSnapshot(await s.settings(),b);
      const desired=before.raw.slice();
      if(kind==="dpi"){
        const indices=[...before.indices] as Indices;indices[2]=target;desired[5]=(desired[5]!&0xf8)|target;
        sent=true;await s.writeDpi(indices);
      }else{
        const plan=buildInactivePollingChange(before.raw,"radio",2,target);
        desired[5]=(desired[5]!&0xcf)|(target<<4);
        sent=true;await s.writePolling(plan.frame);
      }
      checkPeer(await s.identity(),b);
      const after=await s.settings(),afterCap=await s.capabilities();
      checkCap(afterCap,b);
      if(!equal(after.raw,desired)||(kind==="radio"&&!pollingReadbackMatches(after.raw,b.raw,"radio",2,target)))throw Error("Exact target readback mismatch.");
      return remember(after,d,b.peer,afterCap);
    },()=>!sent);
  }catch(e){
    if(sent)throw Error("UNCERTAIN: Wireless change could not be fully verified. Stop; do not retry. "+String(e));
    throw e;
  }
}
export function setReceiverInactiveDpi(d:HIDDevice,expected:Snapshot,mode:number,index:number){return change(d,expected,"dpi",mode,index);}
export function setReceiverInactivePolling(d:HIDDevice,expected:Snapshot,index:ProvenPollingIndex){return change(d,expected,"radio",2,index);}

// Local hardware QA only. The vendor's SetMode call supplies 0x20 | mode
// and a zero secondary selector. Physical proof is required before release.
// Readbacks must differ only in the two active-mode bits; no automatic replay.
export async function setExperimentalReceiverActivePreset(d:HIDDevice,expected:Snapshot,target:number){
  if(!Number.isInteger(target)||target<0||target>3)throw Error("Invalid preset.");
  const b=binding(d,expected);
  let sent=false;
  try{
    return await session(d,async s=>{
      checkPeer(await s.identity(),b);
      const before=await s.settings();checkSnapshot(before,b);slotsValid(before);
      const cap=await s.capabilities();checkCap(cap,b);
      if(before.activeMode===target)return remember(before,d,b.peer,cap);
      checkPeer(await s.identity(),b);checkSnapshot(await s.settings(),b);
      const desired=before.raw.slice();desired[1]=(desired[1]!&0xfc)|target;
      sent=true;await s.writeActiveMode(target);
      checkPeer(await s.identity(),b);
      const after=await s.settings(),afterCap=await s.capabilities();
      checkCap(afterCap,b);
      if(!equal(after.raw,desired)||after.activeMode!==target)throw Error("Active preset readback mismatch.");
      return remember(after,d,b.peer,afterCap);
    },()=>!sent);
  }catch(e){
    if(sent)throw Error("UNCERTAIN: Active preset change could not be fully verified. Stop; do not retry. "+String(e));
    throw e;
  }
}
