import type { Indices } from "./a9-protocol.js";
export type PollingBank = "wired"|"radio";

function requireBaseline(raw:Uint8Array) {
  if(raw.length!==31||raw[0]!==0x20)throw new Error("Unexpected settings baseline.");
}

function banks(raw:Uint8Array):{wired:Indices;radio:Indices} {
  requireBaseline(raw);
  const encoded=Array.from(raw.slice(3,7));
  return {
    wired:encoded.map(value=>(value>>>6)&3) as Indices,
    radio:encoded.map(value=>(value>>>4)&3) as Indices
  };
}

export function pollingFrame(wired:Indices,radio:Indices) {
  for(const bank of [wired,radio])if(bank.length!==4||bank.some(v=>!Number.isInteger(v)||v<0||v>3))throw new Error("Invalid polling indices.");
  const frame=new Uint8Array(31);frame[0]=0x20;frame[2]=0xf0;
  for(let mode=0;mode<4;mode++)frame[3+mode]=(wired[mode]!<<6)|(radio[mode]!<<4);
  return frame;
}

export function buildInactivePollingChange(baseline:Uint8Array,bank:PollingBank,mode:number,target:number) {
  const original=banks(baseline);
  if(bank!=="wired"&&bank!=="radio")throw new Error("Invalid polling bank.");
  if(!Number.isInteger(mode)||mode<0||mode>3||mode===(baseline[1]!&3))throw new Error("Select an inactive mode.");
  if(!Number.isInteger(target)||target<0||target>3)throw new Error("Invalid polling index.");
  const wired=[...original.wired] as Indices;const radio=[...original.radio] as Indices;
  (bank==="wired"?wired:radio)[mode]=target;
  return {frame:pollingFrame(wired,radio),wired,radio};
}

export function pollingReadbackMatches(raw:Uint8Array,baseline:Uint8Array,bank:PollingBank,mode:number,target:number) {
  try{requireBaseline(raw);requireBaseline(baseline);}catch{return false;}
  if((bank!=="wired"&&bank!=="radio")||!Number.isInteger(mode)||mode<0||mode>3||mode===(baseline[1]!&3)||!Number.isInteger(target)||target<0||target>3)return false;
  const shift=bank==="wired"?6:4;
  for(let index=0;index<31;index++){
    const mask=index===3+mode?3<<shift:0;
    const expected=mask?(baseline[index]!&~mask)|(target<<shift):baseline[index]!;
    if(raw[index]!==expected)return false;
  }
  return true;
}
