import {
  createChannelEvents,
  errorMessage,
  type SpotByteChannel,
} from "./spotTransport";

const BAUD_RATE = 115200;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function createSerialChannel(): SpotByteChannel {
  let port: SerialPort | null = null;
  let portOpen = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let readLoopPromise: Promise<void> | null = null;
  let activeConnectionId = 0;
  let closing = false;
  const events = createChannelEvents();

  function handlePortDisconnect(
    connectionId: number,
    disconnectError?: unknown,
  ): void {
    if (activeConnectionId !== connectionId) return;

    if (port) port.ondisconnect = null;
    port = null;
    portOpen = false;
    events.emitDisconnect(disconnectError);
  }

  async function readLoop(
    currentPort: SerialPort,
    connectionId: number,
  ): Promise<void> {
    let currentReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    try {
      currentReader = currentPort.readable.getReader();
      if (activeConnectionId === connectionId) reader = currentReader;

      while (true) {
        const { value, done } = await currentReader.read();
        if (done) break;
        if (value && activeConnectionId === connectionId) {
          events.emitData(value);
        }
      }
    } catch (readError) {
      if (
        !closing &&
        port === currentPort &&
        activeConnectionId === connectionId
      ) {
        handlePortDisconnect(connectionId, readError);
      }
    } finally {
      if (currentReader) currentReader.releaseLock();
      if (activeConnectionId === connectionId) {
        reader = null;
        readLoopPromise = null;
      }
      if (
        !closing &&
        port === currentPort &&
        activeConnectionId === connectionId
      ) {
        handlePortDisconnect(connectionId);
      }
    }
  }

  async function close(): Promise<void> {
    activeConnectionId += 1;
    const currentPort = port;
    if (!currentPort) {
      events.resetDisconnect();
      return;
    }

    const wasOpen = portOpen;
    closing = true;
    let closeError: unknown;
    const currentReader = reader;
    if (currentReader) {
      try {
        await currentReader.cancel();
      } catch (error) {
        closeError = error;
      }
    }
    if (readLoopPromise) await readLoopPromise;

    currentPort.ondisconnect = null;
    if (wasOpen) {
      try {
        await currentPort.close();
      } catch (error) {
        closeError ??= error;
      }
    }

    if (port === currentPort) {
      port = null;
      portOpen = false;
      reader = null;
      readLoopPromise = null;
    }
    closing = false;
    events.resetDisconnect();
    if (closeError !== undefined) throw closeError;
  }

  async function connect(): Promise<void> {
    await close();
    const connectionId = ++activeConnectionId;
    const serial = navigator.serial;
    if (!serial) {
      throw new Error("Web Serial API not supported in this browser.");
    }

    const selectedPort = await serial.requestPort();
    if (activeConnectionId !== connectionId) return;

    port = selectedPort;
    portOpen = false;
    events.resetDisconnect();
    selectedPort.ondisconnect = () => handlePortDisconnect(connectionId);

    try {
      await selectedPort.open({ baudRate: BAUD_RATE });
      if (activeConnectionId !== connectionId) {
        selectedPort.ondisconnect = null;
        await selectedPort.close();
        return;
      }
      portOpen = true;

      const resetSteps: ReadonlyArray<readonly [SerialOutputSignals, number]> = [
        [{ dataTerminalReady: false, requestToSend: false }, 50],
        [{ requestToSend: true }, 100],
        [{ requestToSend: false }, 2500],
      ];
      for (const [signals, delayMs] of resetSteps) {
        await selectedPort.setSignals(signals);
        await wait(delayMs);
        if (activeConnectionId !== connectionId) return;
      }

      readLoopPromise = readLoop(selectedPort, connectionId);
    } catch (connectError) {
      if (activeConnectionId !== connectionId) throw connectError;
      try {
        await close();
      } catch (closeError) {
        throw new Error(
          `Serial connection failed: ${errorMessage(connectError)}; cleanup failed: ${errorMessage(closeError)}`,
        );
      }
      throw connectError;
    }
  }

  async function write(bytes: Uint8Array): Promise<void> {
    const currentPort = port;
    if (!currentPort?.writable) {
      throw new Error("Serial port not writable.");
    }

    const writer = currentPort.writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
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
