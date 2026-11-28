// Offline IN9 codec ported from the vendored MIT Swift KeyMapCodec.
// Entries remain raw and model-specific; no A9 routing or HID transport is exposed.
import {buildFrame} from "./in9-frame.js";

export interface IN9ButtonEntry {readonly type:number;readonly v1:number;readonly v2:number}
const DEFAULT:number[]=[0x10,1,0,0x10,2,0,0x10,4,0,0x10,8,0,0x10,0x10,0];
function byte(value:number):number {
  if(!Number.isInteger(value)||value<0||value>255)throw new RangeError("Invalid IN9 button byte");
  return value;
}
export function buildIN9ButtonMapFrame(entries:readonly IN9ButtonEntry[]):Uint8Array {
  if(entries.length<1||entries.length>9)throw new RangeError("IN9 button map requires 1 to 9 entries");
  const payload=entries.flatMap(e=>[byte(e.type),byte(e.v1),byte(e.v2)]);
  return buildFrame(0x09,[0,1,payload.length],payload);
}
export function buildDefaultIN9ButtonMapFrame():Uint8Array {
  return buildFrame(0x09,[0,1,DEFAULT.length],DEFAULT);
}
export function in9MouseButton(buttonBit:number):IN9ButtonEntry {
  return {type:0x10,v1:byte(buttonBit),v2:0};
}
export function in9MacroButton(slot:number,options:{repeatUntilRelease?:boolean;repeatCount?:number;untilAnyKey?:boolean}={}):IN9ButtonEntry {
  if(!Number.isInteger(slot)||slot<0||slot>14)throw new RangeError("Invalid IN9 macro slot");
  let v1=slot+1;
  const repeat=options.repeatCount??0;
  if(!Number.isInteger(repeat)||repeat<0||repeat>255)throw new RangeError("Invalid IN9 repeat count");
  if(repeat>0)return {type:0x90,v1:v1|0x20,v2:repeat};
  if(options.repeatUntilRelease)v1|=0x10;
  if(options.untilAnyKey)v1|=0x40;
  return {type:0x90,v1,v2:0};
}
