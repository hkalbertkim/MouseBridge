import test from "node:test";import assert from "node:assert/strict";
import {buildIN9LightingFrame,buildIN9LightingResetStep1,buildIN9LightingResetStep2} from "../dist/in9-light.js";
import {verifyFrame} from "../dist/in9-frame.js";
test("IN9 solid-light fixture matches vendored MIT Swift codec",()=>{const f=buildIN9LightingFrame(3,5,3,[0x0000ff]);assert.deepEqual([...f.slice(1,10)],[5,0,1,5,3,0x53,0xff,0,0]);assert.equal(verifyFrame(f),true)});
test("IN9 seven-color fixture matches vendored MIT Swift codec",()=>{const f=buildIN9LightingFrame(2,15,0,[1,2,3,4,5,6,7]);assert.equal(f[4],0x18);assert.deepEqual([...f.slice(5,11)],[2,0xf0,7,1,0,0]);assert.equal(verifyFrame(f),true)});
test("IN9 lighting validation and reset commands stay model-local",()=>{assert.throws(()=>buildIN9LightingFrame(2,0,0,[1]),/seven/);assert.throws(()=>buildIN9LightingFrame(3,0,0,[]),/one color/);assert.equal(buildIN9LightingResetStep1()[1],0x0e);assert.equal(buildIN9LightingResetStep2()[1],0x15)});
