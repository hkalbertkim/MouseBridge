import test from "node:test";
import assert from "node:assert/strict";
import {inspectA9Bluetooth,parseA9BluetoothIdentity} from "./inspect.mjs";
const identity=()=>new DataView(Uint8Array.of(2,0xc2,0x32,0x26,0,2,0xeb).buffer);
function mock({pnp=identity(),battery=73,name="inphicMouse",readFailure=false}={}){
 const calls=[];
 const server={async getPrimaryService(uuid){
  calls.push(["service",uuid]);
  assert.ok([0x180a,0x180f].includes(uuid));
  return {async getCharacteristic(char){
   calls.push(["characteristic",char]);
   assert.equal(char,uuid===0x180a?0x2a50:0x2a19);
   return {properties:{read:true},async readValue(){
    calls.push(["read",char]);
    if(uuid===0x180f&&readFailure)throw Error("unavailable");
    return uuid===0x180a?pnp:new DataView(Uint8Array.of(battery).buffer);
   }};
  }};
 }};
 const gatt={connected:false,async connect(){calls.push(["connect"]);this.connected=true;return server;},disconnect(){calls.push(["disconnect"]);this.connected=false;}};
 return {calls,gatt,bluetooth:{async requestDevice(options){calls.push(["choose",options]);return {name,gatt};}}};
}
test("read only exact A9 identity and standard battery, request only permitted services",async()=>{
 const d=mock(),r=await inspectA9Bluetooth(d.bluetooth);
 assert.deepEqual(r.identity,{source:2,vendorId:0x32c2,productId:0x0026,version:0xeb02});
 assert.equal(r.batteryPercent,73);assert.equal(r.settingsWrites,0);assert.equal(r.settingsWriteSupported,false);
 assert.deepEqual(d.calls[0],["choose",{filters:[{name:"inphicMouse"}],optionalServices:[0x180a,0x180f]}]);
 assert.deepEqual(d.calls.filter(c=>c[0]==="service"),[["service",0x180a],["service",0x180f]]);
 assert.equal(d.gatt.connected,false);
});
test("wrong product identity stops before battery and closes session",async()=>{
 const pnp=identity();pnp.setUint16(3,0x0027,true);
 const d=mock({pnp});await assert.rejects(inspectA9Bluetooth(d.bluetooth),/not the observed A9/);
 assert.deepEqual(d.calls.filter(c=>c[0]==="service"),[["service",0x180a]]);
 assert.equal(d.gatt.connected,false);
});
test("wrong name prevents GATT access",async()=>{
 const d=mock({name:"other"});await assert.rejects(inspectA9Bluetooth(d.bluetooth),/Unexpected Bluetooth device/);
 assert.equal(d.calls.length,1);
});
test("optional battery denial does not imply failed identity or successful editing",async()=>{
 const d=mock({readFailure:true}),r=await inspectA9Bluetooth(d.bluetooth);
 assert.equal(r.batteryPercent,null);assert.equal(r.settingsWriteSupported,false);assert.equal(d.gatt.connected,false);
});
test("reject malformed or wrong-source identity and reject invalid battery value",async()=>{
 assert.throws(()=>parseA9BluetoothIdentity(new DataView(new ArrayBuffer(6))),/length/);
 const pnp=identity();pnp.setUint8(0,1);assert.throws(()=>parseA9BluetoothIdentity(pnp),/not the observed A9/);
 const d=mock({battery:101}),r=await inspectA9Bluetooth(d.bluetooth);
 assert.equal(r.batteryPercent,null);assert.equal(r.batteryStatus,"not available");
});
test("existing GATT session is not disconnected or reused",async()=>{
 const d=mock();d.gatt.connected=true;await assert.rejects(inspectA9Bluetooth(d.bluetooth),/already open/);
 assert.equal(d.calls.length,1);assert.equal(d.gatt.connected,true);
});
test("permission cancellation or unavailable browser does not open a session",async()=>{
 await assert.rejects(inspectA9Bluetooth(undefined),/unavailable/);
 await assert.rejects(inspectA9Bluetooth({async requestDevice(){throw Error("cancelled")}}),/cancelled/);
});


test("Bluetooth QA page exposes only the read-only diagnostic",async()=>{
 const {readFileSync}=await import("node:fs");
 const html=readFileSync(new URL("./index.html",import.meta.url),"utf8");
 assert.match(html,/inspectA9Bluetooth/);
 assert.match(html,/No settings, pairing, or firmware commands/);
 assert.doesNotMatch(html,/writeValue|sendReport|requestPort/);
});
