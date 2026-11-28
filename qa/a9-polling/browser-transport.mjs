import { A9, hasA9Configuration } from "../../web/dist/devices.js";
import { createPollingQa } from "./core.mjs";

export async function createBrowserPollingQa(hid = navigator.hid) {
  const devices = await hid.getDevices();
  const exact = devices.filter(hasA9Configuration);
  if (exact.length !== 1) throw new Error("Exactly one already-authorized A9 configuration interface is required. No new device permission is requested.");
  const device = exact[0];
  const transport = Object.freeze({
    async withSession(work) {
      if (device.opened) throw new Error("Device is already open.");
      await device.open();
      try {
        const exchange = frame => new Promise(async (resolve, reject) => {
          let timer;
          const handler = event => {
            if (event.reportId !== A9.reportId || event.data.byteLength !== A9.payloadBytes || event.data.getUint8(0) !== frame[0]) return;
            cleanup(); resolve(new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength).slice());
          };
          const cleanup = () => { clearTimeout(timer); device.removeEventListener("inputreport", handler); };
          device.addEventListener("inputreport", handler);
          timer = setTimeout(() => { cleanup(); reject(new Error("HID response timeout.")); }, 1500);
          try { await device.sendReport(A9.reportId, Uint8Array.from(frame)); }
          catch (error) { cleanup(); reject(error); }
        });
        return await work(exchange);
      } finally { await device.close(); }
    }
  });
  return createPollingQa(transport);
}
