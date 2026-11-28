// Derived from Uwith/inphic-mouse-macos DpiConversion.swift and DpiCodec.swift (MIT).
// See ../LICENSE-UPSTREAM.txt. Offline reference only: never route to A9 hardware.
import {buildFrame} from "./in9-frame.js";

function integer(value:number,min:number,max:number):number {
  if(!Number.isSafeInteger(value)||value<min||value>max)throw new RangeError("Invalid IN9 DPI value");
  return value;
}
const div=(n:number,d:number)=>Math.trunc(n/d);
export function toIn9DpiRegister(ic:number,dpi:number):number {
  integer(ic,0,255);integer(dpi,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER);
  const d=Math.min(26000,Math.max(50,dpi));
  let r:number;
  switch(ic){
    case 0x11:r=d>12999?div(d-13000,1000)+221:d<10001?div(d,50):div(d-10000,100)+200;break;
    case 0x05:r=d<6401?div(d,50):div(d-6400,100)+128;break;
    case 0x25:r=d>5000?div(d-5000,500)+50:div(d,100);break;
    case 0x26:r=d<5001?div(d,100)-1:div(d-5000,500)+50;break;
    case 0x31:r=d>12000?div(d-12000,1000)+120:div(d,100);break;
    case 0x04:case 0x10:case 0x12:case 0x35:r=div(d,100);break;
    default:r=div(d,50)-1;
  }
  return Math.max(0,r);
}
// Upstream formulas are not inverses for every register; do not infer hardware behavior.
export function fromIn9DpiRegister(ic:number,r:number):number {
  integer(ic,0,255);integer(r,0,65535);
  switch(ic){
    case 0x11:return r>0xdc?(r+1)*50:r>199?(r-100)*100:r*50;
    case 0x05:return r>0x80?(r-0x40)*100:r*50;
    case 0x25:return r>0x31?(r-0x28)*500:r*100;
    case 0x26:return r>0x31?(r-0x27)*500:r*100;
    case 0x31:return r>0x78?(r-0x6d)*1000:r*100;
    case 0x04:case 0x10:case 0x12:case 0x35:return r*100;
    default:return (r+1)*50;
  }
}
export function buildIn9DpiStages(ic:number,stages:readonly number[],currentIndex:number):Uint8Array {
  integer(stages.length,1,6);integer(currentIndex,0,stages.length-1);
  const payload=[(currentIndex<<4)|stages.length];
  for(const dpi of stages){
    const r=toIn9DpiRegister(ic,dpi);
    payload.push(r&255,r>>8,r&255,r>>8);
  }
  return buildFrame(0x03,[0,1,0x25],payload);
}
