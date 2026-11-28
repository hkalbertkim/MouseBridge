// Derived from Uwith/inphic-mouse-macos MouseReport.swift (MIT).
// Original license: ../../vendor/inphic-mouse-macos/LICENSE.
// This is an offline reference codec only. Do not send these frames to A9.
const LENGTH = 33;
function byte(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 255) throw new RangeError("Invalid byte");
  return value;
}
export function checksum(frame: Uint8Array): number {
  return frame.slice(5, 32).reduce((sum, b) => (sum + b) & 255, 0);
}
export function buildFrame(command: number, header: readonly number[] = [],
  payload: readonly number[] = [], reportId = 0): Uint8Array {
  if (header.length > 3 || payload.length > 27) throw new RangeError("Frame exceeds protocol size");
  const frame = new Uint8Array(LENGTH);
  frame[0] = byte(reportId);
  frame[1] = byte(command);
  frame.set(header.map(byte), 2);
  frame.set(payload.map(byte), 5);
  frame[32] = checksum(frame);
  return frame;
}
export function verifyFrame(frame: Uint8Array): boolean {
  return frame.length === LENGTH && frame[32] === checksum(frame);
}
export interface In9DeviceInfo {
  firmwareVersion:number;
  icType:number;
  reportRateMaxIndex:number;
  isCharging:boolean;
  batteryPercent:number;
  isOnline:boolean;
}
export function buildDeviceInfoRequest():Uint8Array {
  return buildFrame(0x10,[0x00,0x01,0x00]);
}
export function parseDeviceInfo(bytes:Uint8Array):In9DeviceInfo|undefined {
  if(bytes.length<0x0f)return undefined;
  const rateMarker=bytes[0x0b];
  const reportRateMaxIndex=rateMarker===0x10?5:rateMarker===0x20?6:rateMarker===0x40?7:4;
  return {
    firmwareVersion:(bytes[9]!<<8)|bytes[8]!,
    icType:bytes[0x0a]!,
    reportRateMaxIndex,
    isCharging:bytes[0x0c]!==0,
    batteryPercent:bytes[0x0d]!,
    isOnline:bytes[0x0e]!==0
  };
}
export function parseDeviceInfoAnyOffset(bytes:Uint8Array):{offset:number;info:In9DeviceInfo}|undefined {
  const offsets=bytes.length>1&&bytes[0]===0&&bytes[1]!==0?[1,0]:[0,1];
  for(const offset of offsets){
    const info=parseDeviceInfo(bytes.slice(offset));
    if(info)return {offset,info};
  }
  return undefined;
}
