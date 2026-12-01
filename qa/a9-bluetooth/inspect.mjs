// Experimental read-only Web Bluetooth diagnostic. This is not a configuration
// path. The user must choose the device in the normal browser permission UI.
const DEVICE_NAME="inphicMouse";
const DEVICE_INFO=0x180a;
const BATTERY=0x180f;
const PNP_ID=0x2a50;
const BATTERY_LEVEL=0x2a19;
export function parseA9BluetoothIdentity(data){
  if(data.byteLength!==7)throw Error("Unexpected Bluetooth PnP identity length.");
  const identity={source:data.getUint8(0),vendorId:data.getUint16(1,true),productId:data.getUint16(3,true),version:data.getUint16(5,true)};
  if(identity.source!==2||identity.vendorId!==0x32c2||identity.productId!==0x0026)throw Error("Bluetooth identity is not the observed A9.");
  return identity;
}
export async function inspectA9Bluetooth(bluetooth,progress=()=>{}){
  if(!bluetooth?.requestDevice)throw Error("Web Bluetooth is unavailable in this browser.");
  const device=await bluetooth.requestDevice({
    filters:[{name:DEVICE_NAME}],optionalServices:[DEVICE_INFO,BATTERY]
  });
  if(device.name!==DEVICE_NAME||!device.gatt)throw Error("Unexpected Bluetooth device.");
  if(device.gatt.connected)throw Error("Bluetooth diagnostic session already open. Close the other diagnostic first.");
  let opened=false;
  try{
    progress("Connecting to the selected Bluetooth mouse…");
    const server=await device.gatt.connect();opened=true;
    const info=await server.getPrimaryService(DEVICE_INFO);
    const pnp=await info.getCharacteristic(PNP_ID);
    if(!pnp.properties.read)throw Error("Bluetooth PnP identity is not readable.");
    const identity=parseA9BluetoothIdentity(await pnp.readValue());
    let batteryPercent=null,batteryStatus="not available";
    try{
      const service=await server.getPrimaryService(BATTERY);
      const characteristic=await service.getCharacteristic(BATTERY_LEVEL);
      if(!characteristic.properties.read)throw Error("Battery level is not readable.");
      const value=await characteristic.readValue();
      if(value.byteLength!==1||value.getUint8(0)>100)throw Error("Unexpected battery value.");
      batteryPercent=value.getUint8(0);batteryStatus="verified";
    }catch{
      // Identity can be verified independently of optional battery access.
    }
    return {identity,batteryPercent,batteryStatus,settingsWriteSupported:false,settingsWrites:0};
  }finally{
    if(opened&&device.gatt.connected)device.gatt.disconnect();
  }
}
