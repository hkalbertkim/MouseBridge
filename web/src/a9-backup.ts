import {parsePollingRates,requireValidPresetIndices,resolveConfiguredDpis,resolveModeDpi,TESTED_MODEL,TESTED_FIRMWARE,type Snapshot,type DpiCapabilities} from "./a9-protocol.js";

const KEY="mousebridge.pre-change-backup.v1";
const CLOCK_TOLERANCE_MS=5*60*1000;
const STALE_AFTER_MS=24*60*60*1000;
type BackupStorage=Pick<Storage,"getItem"|"setItem">;
export interface SettingsBackup {
  schema:1; capturedAt:string; modelId:number; firmware:number;
  transport:"wired"|"receiver"; activePreset:number;
  presets:{preset:number;slot:number;dpi:number;wiredHz:number;radioHz:number}[];
}
export function getBackupStorage():BackupStorage|null|undefined {
  try{return globalThis.localStorage;}catch{return undefined;}
}
export function createSettingsBackup(s:Snapshot,c:DpiCapabilities,transport:SettingsBackup["transport"]):SettingsBackup {
  if(s.modelId!==TESTED_MODEL||s.firmware!==TESTED_FIRMWARE||c.modelId!==s.modelId||c.firmware!==s.firmware)
    throw new Error("Settings changed. Backup identity mismatch.");
  const slots=resolveConfiguredDpis(c.info,c.entries);
  requireValidPresetIndices(s,slots.length);
  const rates=parsePollingRates(s.raw);
  return {schema:1,capturedAt:new Date().toISOString(),modelId:s.modelId,firmware:s.firmware,transport,activePreset:s.activeMode+1,
    presets:s.indices.map((slot,i)=>({preset:i+1,slot,dpi:resolveModeDpi(slots,slot).cpi,wiredHz:rates.wiredHz[i]!,radioHz:rates.radioHz[i]!}))};
}
// Storage is untrusted display data only; it cannot authorize or construct a write.
function valid(b:unknown):b is SettingsBackup{
  if(!b||typeof b!=="object")return false;
  const v=b as SettingsBackup;
  return v.schema===1&&v.modelId===TESTED_MODEL&&v.firmware===TESTED_FIRMWARE&&
    typeof v.capturedAt==="string"&&Number.isFinite(Date.parse(v.capturedAt))&&Date.parse(v.capturedAt)<=Date.now()+CLOCK_TOLERANCE_MS&&
    (v.transport==="wired"||v.transport==="receiver")&&Number.isInteger(v.activePreset)&&v.activePreset>=1&&v.activePreset<=4&&
    Array.isArray(v.presets)&&v.presets.length===4&&v.presets.every((p,i)=>p&&p.preset===i+1&&Number.isInteger(p.slot)&&p.slot>=1&&p.slot<=6&&Number.isInteger(p.dpi)&&p.dpi>0&&
    [125,250,500,1000].includes(p.wiredHz)&&[125,250,500,1000].includes(p.radioHz));
}
export function readSettingsBackup(storage:BackupStorage|null|undefined):SettingsBackup|undefined {
  try{
    const v:unknown=JSON.parse(storage?.getItem(KEY)??"null");
    if(!valid(v))return;
    // Copy only known logical fields; do not display injected metadata.
    return {schema:1,capturedAt:v.capturedAt,modelId:v.modelId,firmware:v.firmware,transport:v.transport,activePreset:v.activePreset,
      presets:v.presets.map(p=>({preset:p.preset,slot:p.slot,dpi:p.dpi,wiredHz:p.wiredHz,radioHz:p.radioHz}))};
  }catch{return undefined;}
}
export function saveSettingsBackup(storage:BackupStorage|null|undefined,b:SettingsBackup):void {
  try{
    if(!storage||!valid(b))throw new Error("Invalid or unavailable storage.");
    const data=JSON.stringify(b);
    storage.setItem(KEY,data);
    if(storage.getItem(KEY)!==data)throw new Error("Backup did not persist.");
  }catch{throw new Error("Backup unavailable: no settings change was sent.");}
}


// The saved logical values are a reference for the whole transaction, not
// current device readback. A timestamp cannot establish physical identity.
export function describeBackup(b:SettingsBackup):string {
  const age=Date.now()-Date.parse(b.capturedAt);
  return "Unverified local record from before a settings transaction. Captured: "+b.capturedAt+
    (age>STALE_AFTER_MS?" (may be stale).":".")+
    " It may be from a different device or an earlier transaction. For reference or support only; never automatically applied.";
}
