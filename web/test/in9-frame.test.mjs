import {test} from "node:test";
import assert from "node:assert/strict";
import {buildFrame,checksum,verifyFrame,buildDeviceInfoRequest,parseDeviceInfo,parseDeviceInfoAnyOffset} from "../dist/in9-frame.js";
test("upstream device-info frame",()=>assert.deepEqual([...buildFrame(0x10,[0,1,0])],[0,16,0,1,0,...Array(28).fill(0)]));
test("upstream rate frame",()=>assert.deepEqual([...buildFrame(2,[0,1,1],[3])],[0,2,0,1,1,3,...Array(26).fill(0),3]));
test("sum payload only and wrap",()=>{const f=buildFrame(2,[255,255,255],[255,2]);assert.equal(checksum(f),1);assert.ok(verifyFrame(f));f[6]=3;assert.equal(verifyFrame(f),false);});
test("reject overflow and invalid bytes",()=>{for(const args of [[256], [1,[0,0,0,0]],[1,[],Array(28).fill(0)],[1,[],[-1]]]) assert.throws(()=>buildFrame(...args),RangeError);});
test("strict length",()=>assert.equal(verifyFrame(new Uint8Array(32)),false));
test("IN9 device-info request matches upstream Swift codec",()=>assert.deepEqual(buildDeviceInfoRequest(),buildFrame(0x10,[0,1,0])));
test("IN9 device-info parser matches upstream offsets and rate markers",()=>{
  for(const [marker,max] of [[0x10,5],[0x20,6],[0x40,7],[0,4]]){
    const reply=new Uint8Array(0x0f);reply[8]=0x42;reply[9]=0x01;reply[0x0a]=0x11;reply[0x0b]=marker;reply[0x0c]=1;reply[0x0d]=87;reply[0x0e]=1;
    assert.deepEqual(parseDeviceInfo(reply),{firmwareVersion:0x0142,icType:0x11,reportRateMaxIndex:max,isCharging:true,batteryPercent:87,isOnline:true});
  }
  assert.equal(parseDeviceInfo(new Uint8Array(14)),undefined);
});
test("IN9 device-info parser accepts responses with or without report ID",()=>{
  const stripped=new Uint8Array(0x0f);stripped[8]=0x42;stripped[9]=1;stripped[0x0a]=0x11;
  const withId=Uint8Array.from([0,...stripped]);withId[1]=0x10;
  assert.equal(parseDeviceInfoAnyOffset(stripped).offset,0);
  assert.equal(parseDeviceInfoAnyOffset(withId).offset,1);
  assert.equal(parseDeviceInfoAnyOffset(withId).info.icType,0x11);
});
