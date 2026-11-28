import {test} from "node:test";
import assert from "node:assert/strict";
import {A9,hasA9Configuration,probeA9} from "../dist/devices.js";
const report = {reportId:14,items:[{reportSize:8,reportCount:31}]};
function makeDevice(overrides={}) {
  return {vendorId:A9.vendorId,productId:A9.productId,
    collections:[{usagePage:A9.usagePage,usage:1,inputReports:[report],outputReports:[report]}],
    opened:false,openCount:0,closeCount:0,
    async open(){this.opened=true;this.openCount++},
    async close(){this.opened=false;this.closeCount++},...overrides};
}
test("exact A9 vendor interface",()=>assert.equal(hasA9Configuration(makeDevice()),true));
test("reject IN9 or wrong PID",()=>assert.equal(hasA9Configuration(makeDevice({productId:0x8266})),false));
test("reject consumer or missing interface",()=>assert.equal(hasA9Configuration(makeDevice({collections:[]})),false));
test("reject different report ID and size",()=>{
  for(const wrong of [{...report,reportId:0},{...report,items:[{reportSize:8,reportCount:32}]}]){
    const d=makeDevice(); d.collections[0].outputReports=[wrong]; assert.equal(hasA9Configuration(d),false);
  }
});
test("probe opens and closes without report transmission",async()=>{
  const d=makeDevice(); assert.match(await probeA9(d),/OPEN OK/); assert.equal(d.openCount,1);assert.equal(d.closeCount,1);assert.equal(d.opened,false);
});
test("wrong device never opened",async()=>{
  const d=makeDevice({vendorId:1}); await assert.rejects(probeA9(d));assert.equal(d.openCount,0);
});
test("failed open propagates",async()=>{const d=makeDevice({async open(){throw new Error("denied")}});await assert.rejects(probeA9(d),/denied/);});
test("already open is rejected without closing another session",async()=>{const d=makeDevice({opened:true});await assert.rejects(probeA9(d));assert.equal(d.closeCount,0);});
