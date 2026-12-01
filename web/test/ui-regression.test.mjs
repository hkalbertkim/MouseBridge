import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initializeMouseBridge} from "../dist/main.js";

const model=Uint8Array.from([33,0,0,0,0,0,0,0,0,0,0,0,0,0,113,1,7,235,2,0,4,66,89,75,67,45,86,49,48,0,0]);
const settings=Uint8Array.from([32,0,131,243,242,242,242,67,0,19,7,18,18,1,0,108,100,0,0,0,0,0,2,3,62,235,7,241,228,4,235]);
const dpiInfo=Uint8Array.from([34,16,14,30,46,62,94,254,255,255,2,32,3,64,6,96,9,128,12,0,0,0,0,0,0,0,0,0,0,0,0]);
const dpis=Uint8Array.from([35,50,0,255,0,100,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]);

class Element extends EventTarget{
  constructor(id=""){super();this.id=id;this.textContent="";this.hidden=false;this.disabled=false;this.value="";this.dataset={};this.attributes=new Map;this.children=[];this.tabIndex=0;}
  setAttribute(name,value){this.attributes.set(name,String(value));}
  getAttribute(name){return this.attributes.get(name)??null;}
  replaceChildren(...children){this.children=children;this.value=children[0]?.value??"";}
  focus(){this.focused=true;}
}
class OptionElement{constructor(text,value){this.text=text;this.value=value;}}
class FakeDocument{
  constructor(){
    this.ids=new Map;
    for(const id of ["backup-panel","backup-summary","backup-notice","saved-presets","review-heading","preset-instruction","polling-caption","connection-kind","preset-overview","finish-panel","draft-summary","draft-status","discard-draft","settings-card","developer-mode","finish-result","finish-heading","finish-detail","finish-summary","finish-edit","connection-state","dpi-choices","dpi-selection","connect","status","reconnect","controls","mode","level","apply","friendly-controls","friendly-mode","friendly-level","friendly-apply","diagnostics","dpi-summary","dpi-levels","polling-summary","polling-preset-summary","polling-controls","polling-125","polling-250","polling-500","polling-1000","performance","buttons","lighting"])this.ids.set(id,new Element(id));
    this.tabs=["performance","buttons","lighting"].map((panel,index)=>{const e=new Element("tab-"+panel);e.dataset.panel=panel;e.setAttribute("aria-selected",String(index===0));e.tabIndex=index===0?0:-1;return e;});
    this.ids.get("buttons").hidden=true;this.ids.get("lighting").hidden=true;
  }
  createElement(){return new Element;}
  querySelector(selector){return this.ids.get(selector.slice(1));}
  querySelectorAll(selector){return selector==="[data-panel]"?this.tabs:[];}
  getElementById(id){return this.ids.get(id);}
}
class Device extends EventTarget{
  vendorId=0x32c2;productId=0x24;opened=false;frames=[];model=model.slice();settings=settings.slice();dpiInfo=dpiInfo.slice();dpis=dpis.slice();failCommand=undefined;ignoreWrite=false;pollingMismatch=false;
  collections=[{usagePage:0xff0f,usage:1,inputReports:[{reportId:14,items:[{reportSize:8,reportCount:31}]}],outputReports:[{reportId:14,items:[{reportSize:8,reportCount:31}]}]}];
  async open(){this.opened=true;}async close(){this.opened=false;}
  async sendReport(id,frame){
    assert.equal(id,14);this.frames.push([...frame]);
    if(frame[0]===this.failCommand)throw new Error("mock read failed");
    if(frame[0]===32&&frame[2]===15&&!this.ignoreWrite)for(let i=0;i<4;i++)this.settings[i+3]=(this.settings[i+3]&248)|frame[i+3];
    if(frame[0]===32&&frame[2]===240&&!this.ignoreWrite){for(let i=0;i<4;i++)this.settings[i+3]=(this.settings[i+3]&15)|frame[i+3];if(this.pollingMismatch)this.settings[10]^=1;}
    const bytes=frame[0]===33?this.model:frame[0]===34?this.dpiInfo:frame[0]===35?this.dpis:this.settings;
    const event=new Event("inputreport");Object.assign(event,{reportId:14,data:new DataView(bytes.slice().buffer)});this.dispatchEvent(event);
  }
}
class HID extends EventTarget{constructor(devices=[]){super();this.devices=devices;}async requestDevice(){return this.devices;}async getDevices(){return this.devices;}}
function setup(device=new Device(),storage){
  const values=new Map;
  if(storage===undefined)storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  const document=new FakeDocument;const hid=new HID([device]);
  globalThis.Option=OptionElement;
  initializeMouseBridge(document,{hid},true,storage);
  return {document,hid,device,storage,el:id=>document.getElementById(id)};
}
async function click(element){element.dispatchEvent(new Event("click"));await new Promise(resolve=>setTimeout(resolve,0));}
async function receiverClick(ui,id){
  await click(ui.el(id));
  const deadline=Date.now()+15000;
  while(ui.el("connection-state").dataset.state==="busy"||ui.el("finish-edit").disabled){
    if(Date.now()>deadline)throw Error("Mock receiver UI did not finish");
    await new Promise(resolve=>setTimeout(resolve,20));
  }
}

test("browser onboarding names the tested boundary and unsupported settings before connection",()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const copy=html.replace(/<[^>]+>/g," ").replace(/\s+/g," ");
  assert.match(copy,/No installation\. No account\. No telemetry\./i);
  assert.match(copy,/Chrome on macOS/);
  assert.match(copy,/00710107/);
  assert.match(copy,/eb02/i);
  assert.match(copy,/inactive presets/i);
  assert.match(copy,/Buttons\s+Unsupported/);
  assert.match(copy,/Lighting\s+Unsupported/);
});

test("unknown firmware leaves browser controls disabled after identity-only failure",async()=>{
  const device=new Device;device.model[18]=3;const ui=setup(device);await click(ui.el("connect"));
  assert.equal(ui.el("connection-state").textContent,"Unsupported mouse");
  assert.match(ui.el("diagnostics").textContent,/Firmware not hardware-verified/);
  assert.equal(ui.el("friendly-controls").hidden,true);assert.equal(ui.el("apply").disabled,true);
  assert.deepEqual(device.frames.map(frame=>frame[0]),[0x21]);
});

test("capability read failure clears editors while preserving truthful settings failure state",async()=>{
  const device=new Device;device.failCommand=0x22;const ui=setup(device);await click(ui.el("connect"));
  assert.match(ui.el("dpi-summary").textContent,/could not be verified/);
  assert.equal(ui.el("connection-state").textContent,"Settings unavailable");
  assert.equal(ui.el("friendly-controls").hidden,true);assert.equal(ui.el("controls").hidden,true);
  assert.equal(ui.el("friendly-apply").disabled,true);assert.equal(ui.el("polling-controls").hidden,true);assert.match(ui.el("diagnostics").textContent,/mock read failed/);
});

test("disconnect disables stale controls and reconnect creates a fresh usable snapshot",async()=>{
  const ui=setup();await click(ui.el("connect"));assert.equal(ui.el("friendly-controls").hidden,false);
  const event=new Event("disconnect");Object.assign(event,{device:ui.device});ui.hid.dispatchEvent(event);
  assert.equal(ui.el("connect").hidden,false);assert.match(ui.el("status").textContent,/disconnected/);assert.equal(ui.el("friendly-controls").hidden,true);assert.equal(ui.el("apply").disabled,true);
  await click(ui.el("reconnect"));assert.equal(ui.el("connection-state").textContent,"Connected");assert.equal(ui.el("friendly-apply").disabled,false);
});

test("tabs expose roving keyboard focus and unsupported panels contain no enabled controls",()=>{
  const ui=setup();const [performance,buttons,lighting]=ui.document.tabs;
  const key=new Event("keydown");Object.defineProperty(key,"key",{value:"ArrowRight"});performance.dispatchEvent(key);
  assert.equal(buttons.getAttribute("aria-selected"),"true");assert.equal(buttons.tabIndex,0);assert.equal(buttons.focused,true);
  assert.equal(ui.el("performance").hidden,true);assert.equal(ui.el("buttons").hidden,false);assert.equal(ui.el("lighting").hidden,true);
  assert.equal(ui.el("buttons").children.filter(child=>child.disabled===false).length,0);
  const end=new Event("keydown");Object.defineProperty(end,"key",{value:"End"});buttons.dispatchEvent(end);
  assert.equal(lighting.getAttribute("aria-selected"),"true");assert.equal(lighting.focused,true);
  const home=new Event("keydown");Object.defineProperty(home,"key",{value:"Home"});lighting.dispatchEvent(home);
  assert.equal(performance.getAttribute("aria-selected"),"true");assert.equal(performance.focused,true);
});

test("UI blocks a stale DPI snapshot without sending a setter",async()=>{
  const ui=setup();await click(ui.el("connect"));ui.device.settings[10]^=1;ui.el("friendly-mode").value="1";await click(ui.el("dpi-choices").children[2]);
  await click(ui.el("friendly-apply"));assert.match(ui.el("status").textContent,/changed/);assert.equal(ui.device.frames.filter(frame=>frame[2]===15).length,0);assert.equal(ui.el("friendly-controls").hidden,true);
});

test("UI surfaces verified DPI write and fails closed after an ignored write",async()=>{
  const ok=setup();await click(ok.el("connect"));ok.el("friendly-mode").value="1";await click(ok.el("dpi-choices").children[2]);await click(ok.el("friendly-apply"));
  assert.equal(ok.el("finish-result").dataset.outcome,"success");assert.match(ok.el("finish-summary").textContent,/Sensitivity · Preset 2 — 2,400 DPI/);assert.equal(ok.device.frames.filter(frame=>frame[2]===15).length,1);
  const rollbackDevice=new Device;rollbackDevice.ignoreWrite=true;const rollback=setup(rollbackDevice);await click(rollback.el("connect"));rollback.el("friendly-mode").value="1";await click(rollback.el("dpi-choices").children[2]);await click(rollback.el("friendly-apply"));
  assert.match(rollback.el("status").textContent,/could not be confirmed/);assert.equal(rollbackDevice.frames.filter(frame=>frame[2]===15).length,1);assert.equal(rollback.el("friendly-controls").hidden,true);
});

test("Performance UI exposes and transports all four proven inactive wired preset rates",async()=>{
  for(const [hz,index,packed] of [[125,0,48],[250,1,112],[500,2,176],[1000,3,240]]){
    const device=new Device;if(hz===1000)device.settings[5]=(device.settings[5]&63)|(2<<6);const ui=setup(device);await click(ui.el("connect"));
    assert.equal(ui.el("polling-controls").hidden,false);assert.equal(ui.el("polling-"+hz).disabled,false);
    await click(ui.el("polling-"+hz));
    assert.equal(ui.device.frames.filter(frame=>frame[2]===240).length,0);
    assert.match(ui.el("draft-summary").textContent,new RegExp(hz.toLocaleString("en-US")+" Hz"));
    await click(ui.el("friendly-apply"));
    assert.equal(ui.el("finish-result").dataset.outcome,"success");
    assert.match(ui.el("polling-preset-summary").textContent,new RegExp("preset 3.*"+hz+" Hz","i"));
    for(const candidate of [125,250,500,1000])assert.equal(ui.el("polling-"+candidate).getAttribute("aria-pressed"),String(candidate===hz));
    const writes=ui.device.frames.filter(frame=>frame[2]===240);assert.equal(writes.length,1);
    assert.deepEqual(writes[0].slice(3,7),[240,240,packed,240]);
    assert.equal(index,[125,250,500,1000].indexOf(hz));
  }
});

test("Performance UI hides polling for active preset and unknown identity",async()=>{
  const active=new Device;active.settings[1]=2;const activeUi=setup(active);await click(activeUi.el("connect"));
  assert.equal(activeUi.el("polling-controls").hidden,true);assert.equal(activeUi.el("polling-125").disabled,true);
  const firmware=new Device;firmware.model[18]=3;const firmwareUi=setup(firmware);await click(firmwareUi.el("connect"));
  assert.equal(firmwareUi.el("polling-controls").hidden,true);assert.equal(firmwareUi.el("polling-125").disabled,true);
  const modelMismatch=new Device;modelMismatch.model[16]=8;const modelUi=setup(modelMismatch);await click(modelUi.el("connect"));
  assert.equal(modelUi.el("polling-controls").hidden,true);assert.equal(modelUi.el("polling-125").disabled,true);
});

test("Performance UI blocks a stale polling baseline before transport and clears controls",async()=>{
  const ui=setup();await click(ui.el("connect"));ui.device.settings[10]^=1;
  await click(ui.el("polling-250"));await click(ui.el("friendly-apply"));
  assert.match(ui.el("status").textContent,/Settings changed/);
  assert.equal(ui.device.frames.filter(frame=>frame[2]===240).length,0);
  assert.equal(ui.el("polling-controls").hidden,true);
  for(const hz of [125,250,500,1000])assert.equal(ui.el("polling-"+hz).getAttribute("aria-pressed"),"false");
});

test("Performance UI clears selected polling state after an uncertain readback",async()=>{
  const device=new Device;device.pollingMismatch=true;const ui=setup(device);await click(ui.el("connect"));
  await click(ui.el("polling-500"));await click(ui.el("friendly-apply"));
  assert.match(ui.el("status").textContent,/change could not be confirmed/);assert.match(ui.el("diagnostics").textContent,/UNCERTAIN/);assert.equal(ui.el("polling-controls").hidden,true);
  for(const hz of [125,250,500,1000])assert.equal(ui.el("polling-"+hz).getAttribute("aria-pressed"),"false");
  assert.equal(device.frames.filter(frame=>frame[2]===240).length,1);
});

test("DPI pills stage verified slots, track the selected preset, and save only on Apply",async()=>{
  const device=new Device;
  device.settings[5]=0xf5;
  const ui=setup(device);
  assert.equal(ui.el("dpi-choices").children.length,0);
  await click(ui.el("connect"));
  assert.equal(ui.el("connect").hidden,true);
  assert.equal(ui.el("reconnect").hidden,false);
  const pills=ui.el("dpi-choices").children;
  assert.deepEqual(pills.map(button=>button.textContent),
    ["800 DPI","1,600 DPI","2,400 DPI","3,200 DPI","4,800 DPI","12,800 DPI"]);
  assert.equal(ui.el("friendly-apply").disabled,false);
  assert.equal(ui.el("friendly-apply").textContent,"Done");
  assert.equal(pills[1].getAttribute("aria-pressed"),"true");
  ui.el("friendly-mode").value="2";
  ui.el("friendly-mode").dispatchEvent(new Event("change"));
  assert.equal(pills[4].getAttribute("aria-pressed"),"true");
  assert.match(ui.el("dpi-selection").textContent,/Preset 3 has 4,800 DPI saved/);
  await click(pills[5]);
  assert.match(ui.el("dpi-selection").textContent,/4,800 DPI saved\. Selected: 12,800 DPI/);
  assert.equal(pills[4].getAttribute("aria-pressed"),"false");
  assert.equal(pills[5].getAttribute("aria-pressed"),"true");
  assert.equal(ui.el("friendly-apply").disabled,false);
  assert.equal(device.frames.filter(frame=>frame[2]===15).length,0);
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("finish-result").dataset.outcome,"success");
  assert.match(ui.el("finish-summary").textContent,/Preset 3 — 12,800 DPI/);
  assert.equal(ui.el("friendly-mode").value,"2");
  assert.equal(ui.el("friendly-level").value,"6");
  assert.match(ui.el("dpi-selection").textContent,/Preset 3 has 12,800 DPI saved\.$/);
  assert.equal(ui.el("friendly-apply").disabled,true);
  assert.equal(device.frames.filter(frame=>frame[2]===15).length,1);
});

test("chooser cancellation and missing grants provide a recovery action without device traffic",async()=>{
  const ui=setup();
  ui.hid.devices=[];
  await click(ui.el("connect"));
  assert.match(ui.el("status").textContent,/No mouse selected/);
  await click(ui.el("reconnect"));
  assert.match(ui.el("status").textContent,/choose Connect mouse/);
  ui.hid.requestDevice=async()=>{throw new DOMException("Cancelled","NotFoundError");};
  await click(ui.el("connect"));
  assert.equal(ui.el("connection-state").textContent,"Not connected");
  assert.deepEqual(ui.device.frames,[]);
  assert.equal(ui.el("polling-controls").hidden,true);
  assert.equal(ui.el("friendly-controls").hidden,true);
});

test("a late read cannot revive disconnected controls",async()=>{
  const ui=setup();
  let release, started;
  const pause=new Promise(resolve=>{release=resolve;});
  const reading=new Promise(resolve=>{started=resolve;});
  const original=ui.device.sendReport.bind(ui.device);
  ui.device.sendReport=async(id,frame)=>{
    if(frame[0]===0x22){started();await pause;}
    return original(id,frame);
  };
  ui.el("connect").dispatchEvent(new Event("click"));
  await reading;
  const event=new Event("disconnect");
  Object.assign(event,{device:ui.device});
  ui.hid.dispatchEvent(event);
  release();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(ui.el("connection-state").textContent,"Disconnected");
  assert.equal(ui.el("friendly-controls").hidden,true);
  assert.equal(ui.el("friendly-apply").disabled,true);
  assert.equal(ui.el("polling-controls").hidden,true);
});

test("a firmware mismatch after a polling write reports the uncertain change before the identity error", async () => {
  const device = new Device;
  const original = device.sendReport.bind(device);
  device.sendReport = async (id, frame) => {
    await original(id, frame);
    if (frame[0] === 0x20 && frame[2] === 0xf0) device.model[18] = 3;
  };
  const ui = setup(device);
  await click(ui.el("connect"));
  await click(ui.el("polling-500"));await click(ui.el("friendly-apply"));
  assert.equal(ui.el("connection-state").textContent, "Check settings");
  assert.match(ui.el("status").textContent, /Stop changing settings/);
  assert.match(ui.el("diagnostics").textContent, /UNCERTAIN:.*not hardware-verified/);
  assert.equal(ui.el("polling-controls").hidden, true);
  assert.equal(ui.el("friendly-controls").hidden, true);
  assert.equal(device.frames.filter(frame => frame[0] === 0x20 && frame[2] === 0xf0).length, 1);
});

test("one Save & Finish stages several presets and polling, verifies each and finishes with an exact final read", async () => {
  const ui = setup();
  await click(ui.el("connect"));
  await click(ui.el("dpi-choices").children[4]);
  ui.el("friendly-mode").value="2";
  ui.el("friendly-mode").dispatchEvent(new Event("change"));
  await click(ui.el("dpi-choices").children[5]);
  await click(ui.el("polling-500"));
  assert.match(ui.el("draft-summary").textContent,/Preset 2 — 4,800 DPI/);
  assert.match(ui.el("draft-summary").textContent,/Preset 3 — 12,800 DPI/);
  assert.match(ui.el("draft-summary").textContent,/Preset 3 — 500 Hz/);
  assert.equal(ui.el("friendly-apply").textContent,"Save & Finish");
  assert.equal(ui.el("reconnect").disabled,true);
  assert.equal(ui.device.frames.filter(f=>f[2]===15||f[2]===240).length,0);
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("finish-result").dataset.outcome,"success");
  assert.equal(ui.el("finish-result").hidden,false);
  assert.equal(ui.el("settings-card").hidden,true);
  assert.equal(ui.el("reconnect").hidden,true);
  assert.equal(ui.el("finish-heading").focused,true);
  assert.match(ui.el("finish-summary").textContent,/Preset 3 — 500 Hz/);
  assert.deepEqual(ui.device.frames.filter(f=>f[2]===15||f[2]===240).map(f=>f[2]),[15,15,240]);
  assert.equal(ui.device.settings[3],settings[3]); // active preset unchanged
  assert.equal(ui.device.settings[4]&7,5);
  assert.equal(ui.device.settings[5]&7,6);
  assert.equal(ui.device.settings[5]>>>6,2);
  await click(ui.el("finish-edit"));
  assert.equal(ui.el("finish-result").hidden,true);
  assert.equal(ui.el("settings-card").hidden,false);
  assert.equal(ui.el("reconnect").hidden,false);
  assert.equal(ui.el("friendly-apply").textContent,"Done");
});

test("discard and no-change Finish never send a setter",async()=>{
  const ui=setup();await click(ui.el("connect"));
  await click(ui.el("dpi-choices").children[4]);await click(ui.el("polling-500"));
  await click(ui.el("discard-draft"));
  assert.equal(ui.el("friendly-apply").textContent,"Done");
  assert.equal(ui.el("reconnect").disabled,false);
  assert.equal(ui.el("polling-1000").getAttribute("aria-pressed"),"true");
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("finish-result").dataset.outcome,"success");
  assert.match(ui.el("finish-detail").textContent,/No changes were needed/);
  assert.equal(ui.device.frames.filter(f=>f[2]===15||f[2]===240).length,0);
});

test("partial save never presents all set or retries an uncertain polling write",async()=>{
  const device=new Device;device.pollingMismatch=true;
  const ui=setup(device);await click(ui.el("connect"));
  await click(ui.el("dpi-choices").children[4]);await click(ui.el("polling-500"));
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("finish-result").dataset.outcome,"error");
  assert.match(ui.el("finish-summary").textContent,/Verified at write: Sensitivity/);
  assert.match(ui.el("finish-summary").textContent,/Not confirmed: Wired polling/);
  assert.match(ui.el("finish-heading").textContent,/not fully confirmed/);
  assert.deepEqual(device.frames.filter(f=>f[2]===15||f[2]===240).map(f=>f[2]),[15,240]);
});

test("failed first write stops subsequent staged operations",async()=>{
  const device=new Device;device.ignoreWrite=true;
  const ui=setup(device);await click(ui.el("connect"));
  await click(ui.el("dpi-choices").children[4]);await click(ui.el("polling-500"));
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("finish-result").dataset.outcome,"error");
  assert.match(ui.el("finish-summary").textContent,/Not confirmed: Sensitivity/);
  assert.equal(device.frames.filter(f=>f[2]===15).length,1);
  assert.match(ui.el("finish-summary").textContent,/Not attempted: Wired polling/);
  assert.equal(device.frames.filter(f=>f[2]===240).length,0);
});

test("a changed DPI table before Finish blocks every setter",async()=>{
  const ui=setup();await click(ui.el("connect"));
  await click(ui.el("dpi-choices").children[4]);await click(ui.el("polling-500"));
  ui.device.dpiInfo[2]=15;
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("finish-result").dataset.outcome,"error");
  assert.equal(ui.device.frames.filter(f=>f[2]===15||f[2]===240).length,0);
  assert.match(ui.el("finish-summary").textContent,/Not attempted/);
});

test("developer mode stages a value instead of bypassing Save & Finish",async()=>{
  const ui=setup();await click(ui.el("connect"));
  ui.el("mode").value="1";ui.el("level").value="5";
  await click(ui.el("apply"));
  assert.equal(ui.el("friendly-apply").textContent,"Save & Finish");
  assert.match(ui.el("draft-summary").textContent,/Preset 2 — 4,800 DPI/);
  assert.equal(ui.device.frames.filter(f=>f[2]===15||f[2]===240).length,0);
});

test("a failed final read does not show completion even if the write was verified",async()=>{
  const ui=setup();
  await click(ui.el("connect"));
  const original=ui.device.sendReport.bind(ui.device);
  let written=false, reads=0;
  ui.device.sendReport=async(id,frame)=>{
    if(written && frame[0]===0x21 && ++reads===2) throw new Error("final read failed");
    await original(id,frame);
    if(frame[0]===0x20 && frame[2]===15) written=true;
  };
  await click(ui.el("dpi-choices").children[4]);
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("finish-result").dataset.outcome,"error");
  assert.match(ui.el("finish-summary").textContent,/Verified at write: Sensitivity/);
  assert.equal(ui.device.frames.filter(f=>f[2]===15).length,1);
});

test("disconnect during a save prevents the next write and never shows completion",async()=>{
  const ui=setup();
  await click(ui.el("connect"));
  const original=ui.device.sendReport.bind(ui.device);
  ui.device.sendReport=async(id,frame)=>{
    await original(id,frame);
    if(frame[0]===0x20 && frame[2]===15) {
      const event=new Event("disconnect");
      Object.assign(event,{device:ui.device});
      ui.hid.dispatchEvent(event);
    }
  };
  await click(ui.el("dpi-choices").children[4]);
  await click(ui.el("polling-500"));
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("finish-result").dataset.outcome,"error");
  assert.match(ui.el("finish-summary").textContent,/Not attempted: Wired polling/);
  assert.equal(ui.device.frames.filter(f=>f[2]===240).length,0);
});

test("returning staged choices to saved values cancels the draft without writing",async()=>{
  const ui=setup();
  await click(ui.el("connect"));
  await click(ui.el("dpi-choices").children[4]);
  await click(ui.el("polling-500"));
  await click(ui.el("dpi-choices").children[1]);
  await click(ui.el("polling-1000"));
  assert.equal(ui.el("friendly-apply").textContent,"Done");
  assert.equal(ui.el("discard-draft").hidden,true);
  assert.equal(ui.device.frames.filter(f=>f[2]===15||f[2]===240).length,0);
});

test("friendly guidance explains presets, trade-offs, suggested values and nominal intervals",()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  for(const text of ["Presets on your mouse","saved profiles on your mouse","Lower DPI","Higher DPI","1,600 DPI","Lower Hz","Higher Hz","500 Hz","8–1 ms","nominal, not measured latency","inactive preset 3 only"]) assert.ok(html.includes(text),text);
});

test("preset overview stays read only while drafts appear only in review",async()=>{
  const ui=setup();await click(ui.el("connect"));
  const cards=ui.el("preset-overview").children;
  assert.equal(cards.length,4);
  assert.equal(cards[0].dataset.active,"true");
  assert.equal(cards[0].children[1].textContent,"2,400 DPI");
  assert.equal(cards[0].children[3].textContent,"Active");
  assert.equal(ui.el("saved-presets").hidden,false);
  assert.equal(cards[1].children[1].textContent,"1,600 DPI");
  assert.match(ui.el("friendly-mode").children[0].text,/Preset 2 — 1,600 DPI/);
  await click(ui.el("dpi-choices").children[4]);await click(ui.el("polling-500"));
  const pending=ui.el("preset-overview").children;
  assert.equal(pending[1].children[1].textContent,"1,600 DPI");
  assert.equal(pending[1].children.length,4);
  assert.match(ui.el("draft-summary").textContent,/4,800 DPI \(was 1,600 DPI\)/);
  assert.equal(pending[2].children[2].textContent,"1,000 Hz · wired");
  assert.equal(pending[2].children.length,4);
  assert.match(ui.el("draft-summary").textContent,/500 Hz \(was 1,000 Hz\)/);
  assert.equal(ui.device.frames.filter(f=>f[2]===15||f[2]===240).length,0);
  await click(ui.el("discard-draft"));
  assert.equal(ui.el("preset-overview").children[1].children.length,4);
  const event=new Event("disconnect");Object.assign(event,{device:ui.device});ui.hid.dispatchEvent(event);
  assert.equal(ui.el("preset-overview").hidden,true);
  assert.equal(ui.el("preset-overview").children.length,0);
});

test("public page identifies the supported model and offers a voluntary contact for additional models",()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/INPHIC A9 Explorer V2 · USB cable or 2.4GHz receiver · Chrome on macOS/);
  assert.match(html,/id="request-support"/);
  assert.match(html,/mailto:hkalbert71@gmail\.com/);
  assert.match(html,/look into adding support/);
});

class WirelessDevice extends Device {
  productId=0x27;
  receiverModel=Uint8Array.from(model);
  paired=Uint8Array.from(model);
  constructor(){
    super();this.settings[3]=0xf4;this.settings[4]=0xf6;this.settings[5]=0xf2;
    this.collections[0].outputReports[0].items[0].reportCount=15;
    this.receiverModel.set([0x01,0x66,0,4,9,2],13);
    this.paired.fill(0);this.paired[0]=0x2d;this.paired.set([0x71,0x00,0x07,0x01,4,2],7);
  }
  async sendReport(id,frame){
    assert.equal(id,14);assert.equal(frame.length,15);this.frames.push([...frame]);
    const cmd=frame[0];let data;
    if(cmd===0x21)data=this.receiverModel.slice();
    else if(cmd===0x20)data=new Uint8Array(31);
    else if(cmd===0x2d)data=this.paired.slice();
    else if(cmd===0x61)data=this.model.slice();
    else if(cmd===0x62)data=this.dpiInfo.slice();
    else if(cmd===0x63)data=this.dpis.slice();
    else if(cmd===0x60){
      assert.equal(frame[1],0,"Active-preset selector retired");
      if(frame[2]===15&&!this.ignoreWrite)for(let i=0;i<4;i++)this.settings[i+3]=(this.settings[i+3]&248)|frame[i+3];
      if(frame[2]===240&&!this.ignoreWrite){for(let i=0;i<4;i++)this.settings[i+3]=(this.settings[i+3]&15)|frame[i+3];if(this.pollingMismatch)this.settings[10]^=1;}
      data=this.settings.slice();
    }else throw Error("Unexpected RF command");
    data[0]=cmd;
    const event=new Event("inputreport");Object.assign(event,{reportId:14,data:new DataView(data.buffer)});this.dispatchEvent(event);
  }
}

test("receiver UI identifies connection, limits DPI choices, and stages combined settings",async()=>{
  const ui=setup(new WirelessDevice);await receiverClick(ui,"connect");
  assert.equal(ui.el("connection-state").textContent,"Connected");
  assert.equal(ui.el("connection-kind").textContent,"2.4GHz receiver");
  assert.deepEqual(ui.el("friendly-mode").children.map(x=>x.value),["2"]);
  assert.deepEqual(ui.el("dpi-choices").children.map(x=>x.textContent),["1,600 DPI","2,400 DPI"]);
  const cards=ui.el("preset-overview").children;
  assert.equal(cards[1].children[3].textContent,"Saved");
  assert.match(cards[2].children[2].textContent,/2.4GHz/);
  await click(ui.el("dpi-choices").children[1]);await click(ui.el("polling-500"));
  assert.match(ui.el("draft-summary").textContent,/2.4GHz polling · Preset 3 — 500 Hz/);
  assert.equal(ui.device.frames.filter(f=>f[0]===0x60&&f[2]!==0).length,0);
  await receiverClick(ui,"friendly-apply");
  assert.equal(ui.el("finish-result").dataset.outcome,"success");
  assert.deepEqual(ui.device.frames.filter(f=>f[0]===0x60&&f[2]!==0).map(f=>f.slice(2,7)),[[15,4,6,3,2],[240,240,240,224,240]]);
  assert.equal(ui.device.settings[5],0xe3);
  assert.equal(ui.device.opened,false);
});
test("receiver preset 3 active locks both editors; no-change Finish remains read-only",async()=>{
 const d=new WirelessDevice;d.settings[1]=2;const ui=setup(d);await receiverClick(ui,"connect");
 assert.equal(ui.el("friendly-controls").hidden,true);assert.equal(ui.el("controls").hidden,true);assert.equal(ui.el("polling-controls").hidden,true);
 await receiverClick(ui,"friendly-apply");assert.equal(ui.el("finish-result").dataset.outcome,"success");
 assert.equal(d.frames.filter(f=>f[0]===0x60&&f[2]!==0).length,0);
});
test("receiver preset 3 unverified saved DPI cannot be edited; polling still available",async()=>{
 const d=new WirelessDevice;d.settings[5]=0xf6;const ui=setup(d);await receiverClick(ui,"connect");
 assert.equal(ui.el("friendly-controls").hidden,true);assert.equal(ui.el("polling-controls").hidden,false);
});
test("receiver failure preserves verified-at-write reporting and stops",async()=>{
 const d=new WirelessDevice;d.pollingMismatch=true;const ui=setup(d);await receiverClick(ui,"connect");
 await click(ui.el("dpi-choices").children[1]);await click(ui.el("polling-250"));await receiverClick(ui,"friendly-apply");
 assert.equal(ui.el("finish-result").dataset.outcome,"error");assert.match(ui.el("finish-summary").textContent,/Verified at write: Sensitivity/);assert.match(ui.el("finish-summary").textContent,/Not confirmed: 2.4GHz polling/);
 assert.equal(d.frames.filter(f=>f[0]===0x60&&f[2]!==0).length,2);
});
test("Bluetooth device ID is rejected and multiple valid devices require explicit selection",async()=>{
 const d=new WirelessDevice;d.productId=0x26;const ui=setup(d);await receiverClick(ui,"connect");assert.equal(ui.el("friendly-controls").hidden,true);assert.equal(d.frames.length,0);
 const both=setup();both.hid.devices.push(new WirelessDevice);await click(both.el("connect"));assert.equal(both.el("connection-state").textContent,"Check selection");assert.equal(both.device.frames.length,0);
});


test("final action labels distinguish pending changes and reset on discard and completion",async()=>{
  const ui=setup();await click(ui.el("connect"));
  assert.equal(ui.el("friendly-apply").dataset.pending,"false");
  assert.equal(ui.el("review-heading").textContent,"Review settings");
  await click(ui.el("dpi-choices").children[4]);
  assert.equal(ui.el("friendly-apply").dataset.pending,"true");
  assert.equal(ui.el("review-heading").textContent,"Review changes");
  assert.match(ui.el("draft-status").textContent,/aren’t saved yet/);
  assert.equal(ui.device.frames.filter(f=>f[2]===15||f[2]===240).length,0);
  await click(ui.el("discard-draft"));
  assert.equal(ui.el("friendly-apply").dataset.pending,"false");
  assert.equal(ui.el("friendly-apply").textContent,"Done");
  await click(ui.el("friendly-apply"));
  assert.equal(ui.el("saved-presets").hidden,true);
  assert.equal(ui.el("finish-panel").hidden,true);
  assert.equal(ui.el("finish-result").dataset.outcome,"success");
  assert.equal(ui.device.frames.filter(f=>f[2]===15||f[2]===240).length,0);
});

test("the orange final-action color applies to both Done and Save & Finish",()=>{
  const css=readFileSync(new URL("../style.css",import.meta.url),"utf8");
  assert.match(css,/--commit: #f59e0b;/);
  assert.match(css,/#friendly-apply\s*\{[^}]*background: var\(--commit\)/);
  assert.match(css,/#friendly-apply:hover:enabled\s*\{[^}]*background: var\(--commit-hover\)/);
});

test("retired preset switching is absent in HTML and application code",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const main=readFileSync(new URL("../dist/main.js",import.meta.url),"utf8");
 assert.doesNotMatch(html,/id="activate-preset"|id="active-preset"|mousebridge-local-qa/);
 assert.doesNotMatch(main,/setExperimentalReceiverActivePreset|mousebridge-local-qa/);
});
test("corrupt preset index blocks both editors and all setting writes",async()=>{
 for(const device of [new Device(),new WirelessDevice()]){
  device.settings[3]&=0xf8;
  const ui=setup(device);
  if(device.productId===0x27)await receiverClick(ui,"connect");else await click(ui.el("connect"));
  assert.equal(ui.el("connection-state").textContent,"Recovery needed");
  assert.match(ui.el("status").textContent,/Invalid saved DPI: Preset 1/);
  assert.equal(ui.el("friendly-controls").hidden,true);
  assert.equal(ui.el("polling-controls").hidden,true);
  assert.equal(ui.el("friendly-apply").disabled,true);
  await click(ui.el("polling-500"));await click(ui.el("friendly-apply"));
  assert.equal(device.frames.filter(f=>f[2]!==0).length,0);
 }
});
test("backup is saved before first hardware write, persists after completion and is not applied on refresh",async()=>{
 const ui=setup();await click(ui.el("connect"));const orig=ui.device.sendReport.bind(ui.device);
 ui.device.sendReport=async(id,f)=>{
  if(f[2]===15){
   const b=JSON.parse(ui.storage.getItem("mousebridge.pre-change-backup.v1"));
   assert.equal(b.presets[1].dpi,1600);
   assert.equal(b.activePreset,1);assert.equal(b.transport,"wired");
  }
  return orig(id,f);
 };
 await click(ui.el("dpi-choices").children[2]);await click(ui.el("friendly-apply"));
 assert.equal(ui.el("finish-result").dataset.outcome,"success");
 assert.equal(ui.el("backup-panel").hidden,false);
 assert.match(ui.el("backup-summary").textContent,/"dpi": 1600/);
 const next=setup(ui.device,ui.storage);await click(next.el("connect"));
 assert.equal(next.el("backup-panel").hidden,false);
 assert.equal(next.device.frames.filter(f=>f[2]===15).length,1);
});
test("missing, blocked or non-persisting backup storage blocks every setting change",async()=>{
 for(const storage of [null,{getItem:()=>null,setItem:()=>{throw Error("quota")}}, {getItem:()=>null,setItem:()=>{}}]){
  const ui=setup(new Device(),storage);await click(ui.el("connect"));await click(ui.el("polling-500"));await click(ui.el("friendly-apply"));
  assert.equal(ui.el("connection-state").textContent,"Backup unavailable");
  assert.equal(ui.el("finish-result").dataset.outcome,"error");
  assert.equal(ui.device.frames.filter(f=>f[2]!==0).length,0);
 }
});
test("uncertain write keeps pre-change backup and never restores automatically",async()=>{
 const d=new Device(),ui=setup(d);d.ignoreWrite=true;
 await click(ui.el("connect"));await click(ui.el("dpi-choices").children[2]);await click(ui.el("friendly-apply"));
 assert.equal(ui.el("finish-result").dataset.outcome,"error");
 assert.equal(d.frames.filter(f=>f[2]===15).length,1);
 assert.equal(ui.el("backup-panel").hidden,false);
 assert.match(ui.el("backup-summary").textContent,/"dpi": 1600/);
});

test("stale wired snapshot cannot replace a prior backup or send a setter",async()=>{
 const ui=setup();await click(ui.el("connect"));await click(ui.el("dpi-choices").children[2]);await click(ui.el("friendly-apply"));
 const key="mousebridge.pre-change-backup.v1",prior=ui.storage.getItem(key);
 assert.ok(prior);
 const next=setup(ui.device,ui.storage);await click(next.el("connect"));
 await click(next.el("polling-500"));next.device.settings[10]^=1;
 await click(next.el("friendly-apply"));
 assert.equal(next.storage.getItem(key),prior);
 assert.equal(next.device.frames.filter(f=>f[2]===240).length,0);
 assert.equal(next.el("finish-result").dataset.outcome,"error");
});
