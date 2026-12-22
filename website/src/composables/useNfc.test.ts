import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChromiumNfc, type TagRecord } from "./test-support-chromium-nfc";
import type { ToyRecordWriteRequest } from "../utils/toyboxRecord1";

const APP_URL = "https://hunt.example/";
const metadata = new Uint8Array([7, 234, 5, 65, 108, 105, 99, 101]);

function huntRecord(mask: number): TagRecord {
  return {
    recordType: "x-hunt:2025",
    data: new Uint8Array([0, 0, 0, 0, 0, 0, 0, mask]),
  };
}

function initialisedWand(): TagRecord[] {
  return [
    { recordType: "url", data: APP_URL },
    { recordType: "x-hunt:meta", data: metadata },
    huntRecord(0b11),
  ];
}

async function openStore(tag: TagRecord[]) {
  const nfc = createChromiumNfc(tag);
  vi.stubGlobal("window", {
    isSecureContext: true,
    performance,
    NDEFReader: nfc.NDEFReader,
  });
  vi.stubGlobal("NDEFReader", nfc.NDEFReader);
  const { createNfcStore } = await import("./useNfc");
  return { nfc, store: createNfcStore() };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => "en", setItem: () => {} });
  vi.stubGlobal("document", { baseURI: APP_URL, createElement: () => ({}) });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("wand scanning with Chromium record behaviour", () => {
  it("reads the owner and progress, then reads the next wand", async () => {
    const { nfc, store } = await openStore(initialisedWand());

    await store.beginScanning();
    await vi.waitFor(() => expect(store.wandMetadata.value?.name).toBe("Alice"));
    expect(store.collectedSpots.value).toEqual({ 2025: [1, 2] });

    nfc.tag = [...initialisedWand().slice(0, 2), huntRecord(0b111)];
    nfc.tap();
    expect(store.collectedSpots.value).toEqual({ 2025: [1, 2, 3] });
    expect(store.isScanning.value).toBe(true);
  });

  it("resumes scanning after a failed write", async () => {
    const { store } = await openStore([{ recordType: "url", data: APP_URL }]);
    await store.beginScanning();

    await store.unlockTestSpot(2025, 1);

    expect(store.status.value).toContain("Unlock failed");
    await vi.waitFor(() => expect(store.isScanning.value).toBe(true));
  });
});

describe("wand writes with Chromium record behaviour", () => {
  it("initialises a wand that can be read back", async () => {
    const { nfc, store } = await openStore([]);

    await store.initializeWand("Alice", 2026);

    expect(nfc.tag).toMatchObject([
      { recordType: "url", data: APP_URL },
      { recordType: "x-hunt:meta", data: metadata },
    ]);
  });

  it.each<ToyRecordWriteRequest>([
    { action: "url", fields: { url: "https://example.org/x" } },
    { action: "text", fields: { text: "Hej" } },
    { action: "contact", fields: { name: "Luna" } },
  ])("replaces only Record 1 for $action", async (request) => {
    const { nfc, store } = await openStore(initialisedWand());

    await store.writeRecord1(request);

    expect(store.status.value).toContain("Record 1 written");
    expect(nfc.tag[0]).not.toMatchObject({ data: APP_URL });
    expect(nfc.tag.slice(1)).toEqual(
      initialisedWand().slice(1).map((r) => ({ ...r, id: undefined })),
    );
  });

  it("adds a spot and preserves a URL in Record 1", async () => {
    const { nfc, store } = await openStore(initialisedWand());

    await store.unlockTestSpot(2025, 5);

    expect(nfc.tag[0]).toMatchObject({ recordType: "url", data: APP_URL });
    expect(nfc.tag[2]).toMatchObject(huntRecord(0b10011));
  });
});
