import {
  createChannelEvents,
  errorMessage,
  type SpotByteChannel,
} from "./spotTransport";

const SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const RX_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
const TX_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
const MAX_BLUETOOTH_WRITE = 20;

interface BluetoothCharacteristicLike extends EventTarget {
  value: DataView | null;
  startNotifications(): Promise<void>;
  writeValue(data: Uint8Array): Promise<void>;
}

interface BluetoothServiceLike {
  getCharacteristic(uuid: string): Promise<BluetoothCharacteristicLike>;
}

interface BluetoothGattServerLike {
  connected: boolean;
  connect(): Promise<BluetoothGattServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BluetoothServiceLike>;
}

interface BluetoothDeviceLike extends EventTarget {
  gatt?: BluetoothGattServerLike;
}

interface BluetoothAdapterLike {
  requestDevice(options: {
    filters: Array<{ services: string[] }>;
    optionalServices: string[];
  }): Promise<BluetoothDeviceLike>;
}

function getBluetooth(): BluetoothAdapterLike | undefined {
  return (
    navigator as Navigator & { bluetooth?: BluetoothAdapterLike }
  ).bluetooth;
}

export function createBluetoothChannel(): SpotByteChannel {
  let device: BluetoothDeviceLike | null = null;
  let rxCharacteristic: BluetoothCharacteristicLike | null = null;
  let txCharacteristic: BluetoothCharacteristicLike | null = null;
  let activeDisconnectHandler: (() => void) | null = null;
  let activeConnectionId = 0;
  const events = createChannelEvents();

  function handleNotifications(event: Event): void {
    const target = event.target as BluetoothCharacteristicLike | null;
    if (!target || target !== txCharacteristic || !target.value) return;

    const { buffer, byteOffset, byteLength } = target.value;
    events.emitData(new Uint8Array(buffer, byteOffset, byteLength));
  }

  function resetConnection(): void {
    txCharacteristic?.removeEventListener(
      "characteristicvaluechanged",
      handleNotifications,
    );
    if (device && activeDisconnectHandler) {
      device.removeEventListener(
        "gattserverdisconnected",
        activeDisconnectHandler,
      );
    }
    device = null;
    rxCharacteristic = null;
    txCharacteristic = null;
    activeDisconnectHandler = null;
  }

  function handleDisconnected(connectionId: number): void {
    if (activeConnectionId !== connectionId) return;
    resetConnection();
    events.emitDisconnect();
  }

  async function close(): Promise<void> {
    activeConnectionId += 1;
    const gatt = device?.gatt;
    resetConnection();
    if (gatt?.connected) gatt.disconnect();
    events.resetDisconnect();
  }

  async function connect(): Promise<void> {
    await close();
    const connectionId = ++activeConnectionId;
    const bluetooth = getBluetooth();
    if (!bluetooth) {
      throw new Error("Web Bluetooth API not supported in this browser.");
    }

    const nextDevice = await bluetooth.requestDevice({
      filters: [{ services: [SERVICE_UUID] }],
      optionalServices: [SERVICE_UUID],
    });
    if (activeConnectionId !== connectionId) return;

    const nextGatt = nextDevice.gatt;
    if (!nextGatt) throw new Error("Bluetooth GATT server is unavailable.");

    device = nextDevice;
    events.resetDisconnect();
    const onDisconnected = () => handleDisconnected(connectionId);
    activeDisconnectHandler = onDisconnected;
    nextDevice.addEventListener("gattserverdisconnected", onDisconnected);

    const aborted = () => {
      if (activeConnectionId === connectionId) return false;
      if (nextGatt.connected) nextGatt.disconnect();
      return true;
    };

    try {
      const server = await nextGatt.connect();
      if (aborted()) return;
      const service = await server.getPrimaryService(SERVICE_UUID);
      const rx = await service.getCharacteristic(RX_UUID);
      const tx = await service.getCharacteristic(TX_UUID);
      if (aborted()) return;
      rxCharacteristic = rx;
      txCharacteristic = tx;
      await tx.startNotifications();
      if (aborted()) return;
      tx.addEventListener("characteristicvaluechanged", handleNotifications);
    } catch (connectError) {
      if (activeConnectionId === connectionId) resetConnection();
      if (nextGatt.connected) nextGatt.disconnect();
      throw new Error(
        `Bluetooth connection failed: ${errorMessage(connectError)}`,
      );
    }
  }

  function requireRx(): BluetoothCharacteristicLike {
    if (!rxCharacteristic) {
      throw new Error("Bluetooth characteristic not available.");
    }
    return rxCharacteristic;
  }

  async function write(bytes: Uint8Array): Promise<void> {
    requireRx();
    for (let offset = 0; offset < bytes.length; offset += MAX_BLUETOOTH_WRITE) {
      await requireRx().writeValue(bytes.slice(offset, offset + MAX_BLUETOOTH_WRITE));
    }
  }

  return {
    connect,
    write,
    close,
    onData: events.onData,
    onDisconnect: events.onDisconnect,
  };
}
