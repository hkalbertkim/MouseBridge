export const A9 = Object.freeze({
  vendorId: 0x32c2, productId: 0x0024, usagePage: 0xff0f, usage: 1,
  reportId: 0x0e, payloadBytes: 31
});
export function matchesA9(device: Pick<HIDDevice, "vendorId" | "productId">): boolean {
  return device.vendorId === A9.vendorId && device.productId === A9.productId;
}
function matchesReport(report: HIDReportInfo): boolean {
  return report.reportId === A9.reportId &&
    (report.items ?? []).reduce((bits, item) => bits + (item.reportSize ?? 0) * (item.reportCount ?? 0), 0) === A9.payloadBytes * 8;
}
export function hasA9Configuration(device: Pick<HIDDevice, "vendorId" | "productId" | "collections">): boolean {
  return matchesA9(device) && device.collections.some(collection =>
    collection.usagePage === A9.usagePage && collection.usage === A9.usage &&
    (collection.inputReports ?? []).some(matchesReport) && (collection.outputReports ?? []).some(matchesReport)
  );
}
export async function probeA9(device: HIDDevice): Promise<string> {
  if (!hasA9Configuration(device)) throw new Error("Unsupported device or report descriptor.");
  if (device.opened) throw new Error("Device is already open.");
  await device.open();
  try {
    if (!device.opened) throw new Error("Device did not open.");
    return "OPEN OK — configuration interface detected. Settings protocol not yet verified.";
  } finally {
    await device.close();
  }
}

export const A9_RECEIVER = Object.freeze({
  vendorId:0x32c2, productId:0x0027, usagePage:0xff0f, usage:1,
  reportId:0x0e, inputBytes:31, outputBytes:15
});
export function hasA9ReceiverConfiguration(device:Pick<HIDDevice,"vendorId"|"productId"|"collections">):boolean {
  if(device.vendorId!==A9_RECEIVER.vendorId||device.productId!==A9_RECEIVER.productId)return false;
  const vendor=device.collections.filter(c=>c.usagePage===A9_RECEIVER.usagePage&&c.usage===A9_RECEIVER.usage);
  if(vendor.length!==1)return false;
  const check=(reports:readonly HIDReportInfo[]|undefined,bytes:number)=>{
    const matches=(reports??[]).filter(r=>r.reportId===A9_RECEIVER.reportId);
    return matches.length===1&&(matches[0]!.items??[]).reduce((n,i)=>n+(i.reportSize??0)*(i.reportCount??0),0)===bytes*8;
  };
  return check(vendor[0]!.inputReports,A9_RECEIVER.inputBytes)&&check(vendor[0]!.outputReports,A9_RECEIVER.outputBytes);
}
export function hasSupportedA9Configuration(device:Pick<HIDDevice,"vendorId"|"productId"|"collections">) {
  return hasA9Configuration(device)||hasA9ReceiverConfiguration(device);
}
export const A9_DEVICE_FILTERS=[A9,A9_RECEIVER].map(({vendorId,productId,usagePage,usage})=>({vendorId,productId,usagePage,usage}));
