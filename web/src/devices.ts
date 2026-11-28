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
