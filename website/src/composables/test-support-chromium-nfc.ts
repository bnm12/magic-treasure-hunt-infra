/**
 * Test double for Chromium's Web NFC API on Android.
 *
 * It enforces the rules the real implementation enforces, because a permissive
 * fake let every wand read and write break while the tests stayed green.
 * Source: third_party/blink/renderer/modules/nfc/ndef_record.cc
 */
export interface TagRecord {
  recordType: string;
  mediaType?: string;
  id?: string;
  data: string | Uint8Array<ArrayBuffer>;
}

class ChromiumRecord {
  readonly recordType: string;
  readonly mediaType: string | null;
  readonly id: string | null;
  readonly encoding: string | null;
  readonly lang: string | null;
  readonly data: DataView;

  constructor(record: TagRecord) {
    const bytes =
      typeof record.data === "string"
        ? new TextEncoder().encode(record.data)
        : record.data.slice();
    this.recordType = record.recordType;
    this.mediaType = record.mediaType ?? null;
    this.id = record.id ?? "";
    this.encoding = record.recordType === "text" ? "utf-8" : null;
    this.lang = record.recordType === "text" ? "en" : null;
    this.data = new DataView(bytes.buffer);
  }

  toRecords(): never {
    throw new DOMException(
      "Only {smart-poster, external, local} type records could have a ndef message as payload.",
      "NotSupportedError",
    );
  }
}

// Simplified from Chromium's IsValidExternalType: "domain:type".
const EXTERNAL_TYPE = /^[a-z0-9.-]+:[a-zA-Z0-9:!()+,\-=@;$_*'.]+$/;
const STANDARD_TYPES = ["mime", "text", "unknown"];

function acceptWrite(init: NDEFRecordInit): TagRecord {
  // WebIDL ignores undefined members but converts null to the string "null".
  const text = (value: unknown) =>
    value === undefined ? undefined : String(value);
  const mediaType = text(init.mediaType);
  const { recordType, data } = init;

  if (recordType === "empty") {
    if (init.id !== undefined) throw new TypeError("id is not applicable.");
    return { recordType, data: new Uint8Array() };
  }

  if (mediaType !== undefined && recordType !== "mime") {
    throw new TypeError(
      "NDEFRecordInit#mediaType is only applicable for 'mime' records.",
    );
  }
  if (recordType === "url") {
    if (typeof data !== "string") {
      throw new TypeError("The data for url NDEFRecord must be a String.");
    }
    new URL(data);
    return { recordType, id: text(init.id), data };
  }
  if (recordType === "text" && typeof data === "string") {
    return { recordType, id: text(init.id), data };
  }
  if (!(data instanceof ArrayBuffer)) {
    throw new TypeError("Record data must be a BufferSource.");
  }
  // Since 2026-06-04 Chromium blanks MIME types without a slash, and Android
  // then refuses to build the record.
  if (recordType === "mime" && !mediaType?.includes("/")) {
    throw new DOMException("mimeType is empty", "NetworkError");
  }
  if (!STANDARD_TYPES.includes(recordType) && !EXTERNAL_TYPE.test(recordType)) {
    throw new TypeError(`Invalid NDEFRecord type: '${recordType}'`);
  }
  return { recordType, mediaType, id: text(init.id), data: new Uint8Array(data) };
}

export function createChromiumNfc(tag: TagRecord[]) {
  const nfc = {
    tag,
    tap: () => {},
    /** Runs before each write, for example to swap the tag. */
    beforeWrite: () => {},
    NDEFReader: class {
      onreading: ((event: unknown) => void) | null = null;
      onreadingerror: (() => void) | null = null;

      async scan({ signal }: { signal: AbortSignal }): Promise<void> {
        const read = () => {
          if (signal.aborted) return;
          this.onreading?.({
            message: { records: nfc.tag.map((r) => new ChromiumRecord(r)) },
          });
        };
        nfc.tap = read;
        queueMicrotask(read);
      }

      async write(
        message: NDEFMessageInit,
        { overwrite = true }: { overwrite?: boolean } = {},
      ): Promise<void> {
        nfc.beforeWrite();
        if (!overwrite && nfc.tag.length > 0) {
          throw new DOMException("Cannot overwrite.", "NotAllowedError");
        }
        nfc.tag = message.records.map(acceptWrite);
      }
    },
  };
  return nfc;
}
