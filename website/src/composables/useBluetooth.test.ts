import { afterEach, describe, expect, it, vi } from "vitest";
import { createBluetoothChannel } from "./useBluetooth";

class FakeCharacteristic extends EventTarget {
  value: DataView | null = null;
  writes: Uint8Array[] = [];
  onWriteStart?: (chunkIndex: number) => void;
  private pendingWrite?: () => void;
  blockFirstWrite = false;

  async startNotifications(): Promise<void> {}

  async writeValue(data: Uint8Array): Promise<void> {
    const index = this.writes.length;
    this.writes.push(data);
    this.onWriteStart?.(index);
    if (this.blockFirstWrite && index === 0) {
      await new Promise<void>((resolve) => {
        this.pendingWrite = resolve;
      });
    }
  }

  releaseWrite(): void {
    this.pendingWrite?.();
  }

  emitValue(text: string): void {
    const bytes = new TextEncoder().encode(text);
    this.value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.dispatchEvent(new Event("characteristicvaluechanged"));
  }
}

class FakeBluetoothDevice extends EventTarget {
  readonly rx = new FakeCharacteristic();
  readonly tx = new FakeCharacteristic();
  connected = false;
  connectCount = 0;
  disconnectCount = 0;
  blockGattConnect = false;
  private gattDeferred?: () => void;
  private gattStartedResolver?: () => void;
  readonly gattStarted = new Promise<void>((resolve) => {
    this.gattStartedResolver = resolve;
  });

  readonly gatt = {
    get connected(): boolean {
      return this.owner.connected;
    },
    owner: this as FakeBluetoothDevice,
    connect: async () => {
      this.connectCount += 1;
      this.gattStartedResolver?.();
      if (this.blockGattConnect) {
        await new Promise<void>((resolve) => {
          this.gattDeferred = resolve;
        });
      }
      this.connected = true;
      return this.gatt;
    },
    disconnect: () => {
      this.connected = false;
      this.disconnectCount += 1;
    },
    getPrimaryService: async () => ({
      getCharacteristic: async (uuid: string) =>
        uuid.endsWith("0002-b5a3-f393-e0a9-e50e24dcca9e") ? this.rx : this.tx,
    }),
  };

  resolveGattConnect(): void {
    this.gattDeferred?.();
  }

  triggerDisconnect(): void {
    this.connected = false;
    this.dispatchEvent(new Event("gattserverdisconnected"));
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createBluetoothChannel", () => {
  it("does not leak listeners when close() is called while GATT connect is pending", async () => {
    const device = new FakeBluetoothDevice();
    device.blockGattConnect = true;
    vi.stubGlobal("navigator", {
      bluetooth: {
        requestDevice: vi.fn(async () => device),
      },
    });

    const channel = createBluetoothChannel();
    const received: string[] = [];
    channel.onData((bytes) => received.push(new TextDecoder().decode(bytes)));

    const connecting = channel.connect();
    await device.gattStarted;
    await channel.close();

    device.resolveGattConnect();
    await connecting;

    device.tx.emitValue("LEAKED\n");
    expect(received).toEqual([]);
    expect(device.connectCount).toBe(1);
    expect(device.disconnectCount).toBe(1);
    await expect(channel.write(new Uint8Array([1]))).rejects.toThrow(
      "characteristic not available",
    );
  });

  it("fails cleanly if the device disconnects between 20-byte write chunks", async () => {
    const device = new FakeBluetoothDevice();
    device.rx.blockFirstWrite = true;
    vi.stubGlobal("navigator", {
      bluetooth: {
        requestDevice: vi.fn(async () => device),
      },
    });

    const channel = createBluetoothChannel();
    await channel.connect();

    const writePromise = channel.write(new Uint8Array(40));
    await Promise.resolve();
    device.triggerDisconnect();
    device.rx.releaseWrite();

    await expect(writePromise).rejects.toThrow("Bluetooth characteristic not available.");
  });

  it("leaves state clean after a refused device selection and supports chunked writes", async () => {
    const device = new FakeBluetoothDevice();
    const requestDevice = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("User cancelled", "NotFoundError"))
      .mockResolvedValueOnce(device);
    vi.stubGlobal("navigator", { bluetooth: { requestDevice } });

    const channel = createBluetoothChannel();
    const onDisconnect = vi.fn();
    channel.onDisconnect(onDisconnect);

    await expect(channel.connect()).rejects.toThrow("User cancelled");
    expect(onDisconnect).not.toHaveBeenCalled();

    await channel.connect();
    const received: string[] = [];
    channel.onData((bytes) => received.push(new TextDecoder().decode(bytes)));
    device.tx.emitValue("OK\n");
    expect(received).toEqual(["OK\n"]);

    await channel.write(new Uint8Array(45));
    expect(device.rx.writes.map((chunk) => chunk.length)).toEqual([20, 20, 5]);

    await channel.close();
    expect(device.disconnectCount).toBe(1);
  });
});
