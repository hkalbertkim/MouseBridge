import test from "node:test";import assert from "node:assert/strict";
import {buildDefaultIN9ButtonMapFrame,buildIN9ButtonMapFrame,in9MacroButton,in9MouseButton} from "../dist/in9-buttons.js";
import {verifyFrame} from "../dist/in9-frame.js";
test("IN9 default five-button fixture matches vendored MIT Swift codec",()=>{const f=buildDefaultIN9ButtonMapFrame();assert.equal(f[1],9);assert.equal(f[4],15);assert.deepEqual([...f.slice(5,20)],[0x10,1,0,0x10,2,0,0x10,4,0,0x10,8,0,0x10,0x10,0]);assert.equal(verifyFrame(f),true)});
test("IN9 six-button macro fixture matches vendored MIT Swift codec",()=>{const entries=[1,2,4,8,16].map(in9MouseButton);entries.push(in9MacroButton(5,{repeatCount:1}));const f=buildIN9ButtonMapFrame(entries);assert.deepEqual([...f.slice(20,23)],[0x90,0x26,1]);assert.equal(verifyFrame(f),true)});
test("IN9 button codec rejects malformed counts and bytes",()=>{assert.throws(()=>buildIN9ButtonMapFrame([]),/1 to 9/);assert.throws(()=>buildIN9ButtonMapFrame(Array(10).fill(in9MouseButton(1))),/1 to 9/);assert.throws(()=>buildIN9ButtonMapFrame([{type:256,v1:0,v2:0}]),/byte/)});
