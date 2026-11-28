// Offline IN9 settings codec ported from the vendored MIT DeviceSettingsCodec.swift.
// These model-specific frames are fixtures only and are not routed to hardware.
import {buildFrame} from "./in9-frame.js";

function byte(value:number,name:string):number {
  if(!Number.isInteger(value)||value<0||value>0xff)throw new RangeError(`Invalid ${name}`);
  return value;
}
function colorBytes(color:number):number[] {
  if(!Number.isInteger(color)||color<0||color>0xffffff)throw new RangeError("Invalid IN9 DPI color");
  return [color&0xff,(color>>>8)&0xff,(color>>>16)&0xff];
}

export const buildIN9ReportRateFrame=(rateCode:number):Uint8Array=>
  buildFrame(0x02,[0,1,1],[byte(rateCode,"IN9 report-rate code")]);
export const buildIN9ReportRateResetStep1=():Uint8Array=>buildFrame(0x0d,[0,1,1],[1]);
export const buildIN9ReportRateResetStep2=():Uint8Array=>buildFrame(0x12,[0,1,0]);

export function buildIN9DpiColorsFrame(colors:readonly number[]):Uint8Array {
  if(colors.length>6)throw new RangeError("IN9 DPI colors accept at most six entries");
  const payload=Array.from({length:6},(_,i)=>i<colors.length?colorBytes(colors[i]!):[0,0,0]).flat();
  return buildFrame(0x04,[0,1,0x12],payload);
}

export function buildIN9SensorLiftFrame(liftoffHeight:number,sensorFlag:number):Uint8Array {
  const height=byte(liftoffHeight,"IN9 liftoff height");
  const flag=byte(sensorFlag,"IN9 sensor flag");
  return buildFrame(0x06,[0,1,5],[height,(flag&0x08)!==0?1:0,(flag&0x04)!==0?1:0]);
}

export function buildIN9SleepFrame(sleepLight:number,moveWakeup:number,moveCloseLight:number,buttonRespondTime:number):Uint8Array {
  return buildFrame(0x07,[0,1,4],[
    byte(sleepLight,"IN9 sleep-light value"),byte(moveWakeup,"IN9 move-wakeup value"),
    byte(moveCloseLight,"IN9 move-close-light value"),byte(buttonRespondTime,"IN9 button response time")
  ]);
}
