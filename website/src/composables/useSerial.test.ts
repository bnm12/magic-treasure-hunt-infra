import { afterEach, describe, expect, it, vi } from "vitest";
import { createSerialChannel } from "./useSerial";

class FakeReader {
  releaseCount = 0;
  private resolveRead:
    | ((result: { done: boolean; value?: Uint8Array }) => void)
    | undefined;

  read(): Promise<{ done: boolean; value?: Uint8Array }> {
    return new Promise((resolve) => {
      this.resolveRead = resolve;
    });
  }

  async cancel(): Promise<void> {
    this.resolveRead?.({ done: true });
  }

  finish(): void {
    this.resolveRead?.({ done: true });
  }

  releaseLock(): void {
    this.releaseCount += 1;
  }
}

class FakeSerialPort {
  ondisconnect: SerialPort["ondisconnect"] = null;
  readonly reader = new FakeReader();
  readonly readable = {
    getReader: () => this.reader,
  } as unknown as ReadableStream<Uint8Array>;
  readonly writable = {} as WritableStream<Uint8Array>;
  isOpen = false;
  openError: unknown;
  closeCount = 0;
  setSignalsCount = 0;

  getInfo(): SerialPortInfo {
    return {};
  }

  async open(): Promise<void> {
    if (this.openError !== undefined) throw this.openError;
    this.isOpen = true;
  }

  async setSignals(): Promise<void> {
    if (!this.isOpen) throw new Error("Port is closed.");
    this.setSignalsCount += 1;
  }

  async close(): Promise<void> {
    if (!this.isOpen) {
      throw new DOMException("The port is already closed.", "InvalidStateError");
    }
    this.isOpen = false;
    this.closeCount += 1;
  }

  triggerDisconnect(): void {
    this.ondisconnect?.call(this as unknown as SerialPort, new Event("disconnect"));
  }
}

async function connectPort(
  channel: ReturnType<typeof createSerialChannel>,
): Promise<void> {
  const connection = channel.connect();
  await vi.runAllTimersAsync();
  await connection;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createSerialChannel", () => {
  it("does not let a stale reader release a replacement reader", async () => {
    vi.useFakeTimers();
    const firstPort = new FakeSerialPort();
    const secondPort = new FakeSerialPort();
    const ports = [firstPort, secondPort];
    vi.stubGlobal("navigator", {
      serial: {
        requestPort: vi.fn(async () => ports.shift() as FakeSerialPort),
      },
    });

    const channel = createSerialChannel();
    const onDisconnect = vi.fn();
    channel.onDisconnect(onDisconnect);

    await connectPort(channel);
    firstPort.triggerDisconnect();
    await connectPort(channel);

    firstPort.reader.finish();
    await Promise.resolve();

    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(firstPort.reader.releaseCount).toBe(1);
    expect(secondPort.reader.releaseCount).toBe(0);

    secondPort.reader.finish();
    await Promise.resolve();
  });

  it("does not call close on an unopened port when open() fails", async () => {
    const badPort = new FakeSerialPort();
    badPort.openError = new Error("Port is busy");
    vi.stubGlobal("navigator", {
      serial: {
        requestPort: vi.fn(async () => badPort),
      },
    });

    const channel = createSerialChannel();
    await expect(channel.connect()).rejects.toThrow(/^Port is busy$/);
    expect(badPort.closeCount).toBe(0);
    expect(badPort.ondisconnect).toBeNull();
    await expect(channel.write(new Uint8Array([1]))).rejects.toThrow("not writable");
  });

  it("aborts RTS reset cleanly if close() is called during connect()", async () => {
    vi.useFakeTimers();
    const port = new FakeSerialPort();
    vi.stubGlobal("navigator", {
      serial: {
        requestPort: vi.fn(async () => port),
      },
    });

    const channel = createSerialChannel();
    const connecting = channel.connect();
    await vi.advanceTimersByTimeAsync(10);

    await channel.close();
    await vi.runAllTimersAsync();
    await connecting;

    expect(port.closeCount).toBe(1);
    expect(port.setSignalsCount).toBe(1);
    await expect(channel.write(new Uint8Array([1]))).rejects.toThrow("not writable");
  });

  it("leaves state clean when requestPort() is refused after a previous connection", async () => {
    vi.useFakeTimers();
    const firstPort = new FakeSerialPort();
    const thirdPort = new FakeSerialPort();
    const requestPort = vi
      .fn()
      .mockResolvedValueOnce(firstPort)
      .mockRejectedValueOnce(new DOMException("No port selected", "NotFoundError"))
      .mockResolvedValueOnce(thirdPort);
    vi.stubGlobal("navigator", { serial: { requestPort } });

    const channel = createSerialChannel();
    const onDisconnect = vi.fn();
    channel.onDisconnect(onDisconnect);

    await connectPort(channel);
    await expect(channel.connect()).rejects.toThrow("No port selected");

    expect(firstPort.closeCount).toBe(1);
    expect(onDisconnect).not.toHaveBeenCalled();
    await expect(channel.write(new Uint8Array([1]))).rejects.toThrow("not writable");

    await connectPort(channel);
    await channel.close();
    expect(thirdPort.closeCount).toBe(1);
  });
});
