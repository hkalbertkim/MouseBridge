// Offline IN9 codec ported from the vendored MIT Swift LightCodec.
// It is deliberately model-specific and is never imported by the A9 application.
import {buildFrame} from "./in9-frame.js";

function nibble(value:number,name:string):number {
  if(!Number.isInteger(value)||value<0||value>15)throw new RangeError(`Invalid ${name}`);
  return value;
}
function colorBytes(color:number):number[] {
  if(!Number.isInteger(color)||color<0||color>0xffffff)throw new RangeError("Invalid IN9 color");
  return [color&255,(color>>>8)&255,(color>>>16)&255];
}
export function buildIN9LightingFrame(modeId:number,brightness:number,speed:number,colors:readonly number[]=[]):Uint8Array {
  if(!Number.isInteger(modeId)||modeId<0||modeId>255)throw new RangeError("Invalid IN9 lighting mode");
  const level=(nibble(brightness,"brightness")<<4)|nibble(speed,"speed");
  if(modeId===2){
    if(colors.length!==7)throw new RangeError("IN9 mode 2 requires exactly seven colors");
    return buildFrame(0x05,[0,1,0x18],[2,level,7,...colors.flatMap(colorBytes)]);
  }
  if(modeId===3){
    if(colors.length!==1)throw new RangeError("IN9 mode 3 requires exactly one color");
    return buildFrame(0x05,[0,1,5],[3,level,...colorBytes(colors[0]!)])
  }
  if(colors.length!==0)throw new RangeError("This IN9 lighting mode does not accept colors");
  return modeId===1
    ?buildFrame(0x05,[0,1,3],[1,level,0])
    :buildFrame(0x05,[0,1,2],[modeId,level]);
}
export const buildIN9LightingResetStep1=()=>buildFrame(0x0e,[0,1,1],[1]);
export const buildIN9LightingResetStep2=()=>buildFrame(0x15,[0,1,0]);
