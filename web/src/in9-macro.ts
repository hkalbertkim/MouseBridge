// Offline IN9 macro codec ported from the vendored MIT MacroCodec.swift.
// It constructs deterministic fixture bytes only and exposes no capture or HID transport.
import {buildFrame} from "./in9-frame.js";
import {getIN9SystemKeyCode,in9VkToHidUsage} from "./in9-key-codes.js";

export type IN9MacroEventType="delay"|"keyDown"|"keyUp"|"mouseDown"|"mouseUp";
export interface IN9MacroEvent {readonly type:IN9MacroEventType;readonly value:number}
const MAX_EVENTS_PER_FRAME=6;
const CHUNK_PAYLOAD=0x1b;

function integer(value:number,min:number,max:number,name:string):number {
  if(!Number.isInteger(value)||value<min||value>max)throw new RangeError(`Invalid ${name}`);
  return value;
}
function setDelay(action:number[],delay:number):void {action[1]=delay&0xff;action[2]=(delay>>>8)&0xff}
function action(event:IN9MacroEvent):number[] {
  const value=integer(event.value,0,0xff,"IN9 macro event value");
  const keyboardAction=(type:number):number[]=>{
    const usage=in9VkToHidUsage(value);
    if(value!==0&&usage===0)throw new RangeError("Unsupported IN9 macro virtual key");
    return [type,1,0,usage];
  };
  switch(event.type) {
    case "keyDown":return value>=0xa0&&value<=0xa7?[0x20,1,0,getIN9SystemKeyCode(value)]:keyboardAction(0x30);
    case "keyUp":
      if(value>=0xa0&&value<=0xa7)return [0xa0,1,0,getIN9SystemKeyCode(value)];
      if(value===0x5b||value===0x5d)return [0x20,1,0,getIN9SystemKeyCode(value)];
      return keyboardAction(0xb0);
    case "mouseDown":return [0x10,1,0,value];
    case "mouseUp":return [0x90,1,0,value];
    case "delay":throw new TypeError("IN9 delay cannot be encoded as an action");
    default:throw new TypeError("Invalid IN9 macro event type");
  }
}

export function buildIN9MacroFrames(macroSlot:number,events:readonly IN9MacroEvent[]):readonly Uint8Array[] {
  const slot=integer(macroSlot,0,14,"IN9 macro slot");
  const wire:number[][]=[];
  let pending=0;
  for(let i=0;i<events.length;i++) {
    const event=events[i]!;
    if(event.type==="delay") {
      pending+=integer(event.value,0,0xffff,"IN9 macro delay");
      if(pending>0xffff)throw new RangeError("IN9 macro accumulated delay exceeds 65535 ms");
      if(i===events.length-1&&wire.length>0)setDelay(wire[wire.length-1]!,pending);
      continue;
    }
    if(wire.length>0)setDelay(wire[wire.length-1]!,Math.max(pending,1));
    pending=0;
    wire.push(action(event));
  }
  const body=[slot+1,...wire.flat()];
  if(wire.length<=MAX_EVENTS_PER_FRAME)return [buildFrame(0x08,[0,1,body.length],body)];
  const blocks=Math.ceil(body.length/CHUNK_PAYLOAD);
  if(blocks>15)throw new RangeError("IN9 macro exceeds fifteen protocol blocks");
  return Array.from({length:blocks},(_,block)=>{
    const chunk=body.slice(block*CHUNK_PAYLOAD,(block+1)*CHUNK_PAYLOAD);
    return buildFrame(0x08,[0,(block<<4)|blocks,chunk.length],chunk);
  });
}
