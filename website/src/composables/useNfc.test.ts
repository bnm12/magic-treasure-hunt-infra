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
  vi.stubGlobal("document", {
    baseURI: `${APP_URL}management/?repairWand`,
    createElement: () => ({}),
  });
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
    const { nfc, store } = await openStore(initialisedWand());
    await store.beginScanning();

    nfc.beforeWrite = () => {
      throw new DOMException("Tag lost.", "NetworkError");
    };
    await store.writeRecord1({ action: "text", fields: { text: "Hej" } });

    expect(store.status.value).toContain("Write failed");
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

  it("renames a used wand and keeps its creation year and progress", async () => {
    const { nfc, store } = await openStore(initialisedWand());

    const result = await store.initializeWand("Bo", 2030);

    expect(result.keptProgress).toBe(true);
    expect(nfc.tag).toMatchObject([
      { recordType: "url", data: APP_URL },
      { recordType: "x-hunt:meta", data: new Uint8Array([7, 234, 2, 66, 111]) },
      huntRecord(0b11),
    ]);
  });

  it("does not overwrite a used wand swapped in for a blank one", async () => {
    const { nfc, store } = await openStore([]);
    nfc.beforeWrite = () => {
      nfc.tag = initialisedWand();
    };

    await expect(store.initializeWand("Bo", 2026)).rejects.toMatchObject({
      reason: "not-blank",
    });
    expect(nfc.tag).toEqual(initialisedWand());
  });

  it("refuses a second operation while one is running", async () => {
    const { store } = await openStore(initialisedWand());

    const first = store.readWand();
    expect(store.isWriting.value).toBe(true);
    await expect(store.readWand()).rejects.toMatchObject({ reason: "busy" });
    await expect(first).resolves.toMatchObject({ metadataStatus: "valid" });
  });
});

describe("wand repair", () => {
  const contents = {
    ownerName: "Alice",
    creationYear: 2026,
    hunts: { 2025: [2, 5] },
  };

  it("adds and removes spots and keeps other records", async () => {
    const note: TagRecord = { recordType: "text", data: "Hej" };
    const { nfc, store } = await openStore([...initialisedWand(), note]);

    await store.repairWand(await store.readWand(), contents);

    expect(nfc.tag).toHaveLength(4);
    expect(nfc.tag[0]).toMatchObject({ recordType: "url", data: APP_URL });
    expect(nfc.tag).toContainEqual(
      expect.objectContaining(huntRecord(0b10010)),
    );
    expect(store.collectedSpots.value).toEqual({ 2025: [2, 5] });
  });

  it("removes a year when its last spot is removed", async () => {
    const { nfc, store } = await openStore(initialisedWand());

    await store.repairWand(await store.readWand(), {
      ...contents,
      hunts: { 2025: [] },
    });

    expect(nfc.tag.map((r) => r.recordType)).toEqual(["url", "x-hunt:meta"]);
  });

  it("rebuilds a lost wand on a blank one", async () => {
    const { nfc, store } = await openStore([]);

    await store.repairWand(await store.readWand(), contents);

    expect(nfc.tag).toMatchObject([
      { recordType: "url", data: APP_URL },
      { recordType: "x-hunt:meta", data: metadata },
      huntRecord(0b10010),
    ]);
  });

  it("replaces damaged and duplicate hunt data", async () => {
    const { nfc, store } = await openStore([
      { recordType: "url", data: APP_URL },
      { recordType: "x-hunt:meta", data: new Uint8Array([1]) },
      { recordType: "x-hunt:meta", data: metadata },
      { recordType: "x-hunt:2025", data: new Uint8Array([1, 2]) },
      huntRecord(1),
      huntRecord(2),
    ]);

    await store.repairWand(await store.readWand(), contents);

    expect(nfc.tag).toMatchObject([
      { recordType: "url" },
      { recordType: "x-hunt:meta", data: metadata },
      huntRecord(0b10010),
    ]);
  });

  it.each(["repairWand", "eraseWand"] as const)(
    "%s refuses a different wand",
    async (operation) => {
      const { nfc, store } = await openStore(initialisedWand());
      const read = await store.readWand();
      const other = [...initialisedWand().slice(0, 2), huntRecord(0b111)];
      nfc.tag = other;

      await expect(store[operation](read, contents)).rejects.toThrow(
        "not the wand you read",
      );
      expect(nfc.tag).toEqual(other);
    },
  );

  it("erases a wand so it can be initialised as new", async () => {
    const { nfc, store } = await openStore(initialisedWand());

    await store.eraseWand(await store.readWand());
    expect(nfc.tag).toMatchObject([{ recordType: "empty" }]);

    const result = await store.initializeWand("Alice", 2026);
    expect(result.keptProgress).toBe(false);
    expect(nfc.tag.map((r) => r.recordType)).toEqual(["url", "x-hunt:meta"]);
  });
});
