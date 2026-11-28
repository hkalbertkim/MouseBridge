import {test} from "node:test";
import assert from "node:assert/strict";
import {toIn9DpiRegister as to,fromIn9DpiRegister as from,buildIn9DpiStages as stages} from "../dist/in9-dpi.js";
import {verifyFrame} from "../dist/in9-frame.js";

test("IN9 DPI register conversion matches upstream Swift fixtures",()=>{
  for(const [ic,dpi,reg] of [[0x11,5000,100],[0x11,12000,220],[0x11,14000,222],[0x05,6400,128],[0x05,8000,144],[0x25,800,8],[0x25,6000,52],[0x26,100,0],[0x26,6000,52],[0x31,12000,120],[0x31,14000,122],[0x04,800,8],[0x35,1600,16],[0x99,800,15]])assert.equal(to(ic,dpi),reg);
  for(const [ic,dpi] of [[0x11,800],[0x11,1600],[0x11,6400],[0x11,12000],[0x25,800],[0x25,6000],[0x05,6400],[0x05,8000],[0x31,12000],[0x04,4800]])assert.equal(from(ic,to(ic,dpi)),dpi);
  for(const [reg,dpi] of [[15,750],[31,1550],[239,12000]])assert.equal(from(0x11,reg),dpi);
  assert.equal(to(0x11,10),to(0x11,50));assert.equal(to(0x11,999999),to(0x11,26000));
});
test("IN9 DPI stage frame matches upstream Swift fixture",()=>{
  const frame=stages(0x25,[800,1600],0);
  assert.deepEqual([...frame.slice(0,14)],[0,3,0,1,0x25,2,8,0,8,0,16,0,16,0]);
  assert.equal(frame[32],50);assert.ok(verifyFrame(frame));
  assert.equal(stages(0x25,[800,1600,2400],2)[5],0x23);
  const six=stages(0x99,[26000,800,1600,2400,3200,4800],5);
  assert.deepEqual([...six.slice(5,10)],[0x56,7,2,7,2]);assert.ok(verifyFrame(six));
});
test("IN9 DPI codec rejects invalid stage counts, active indices and malformed integers",()=>{
  for(const args of [[0x25,[],0],[0x25,Array(7).fill(800),0],[0x25,[800],1],[0x25,[800],-1],[0x25,[NaN],0],[256,[800],0],[0x25,[800],0.5]])assert.throws(()=>stages(...args),RangeError);
  assert.throws(()=>from(0x25,-1),RangeError);assert.throws(()=>to(0x25,800.5),RangeError);
});
