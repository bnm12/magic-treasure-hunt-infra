interface NDEFMessage {
  records: NDEFRecord[];
}

interface NDEFRecord {
  recordType: string;
  mediaType?: string | null;
  id?: string | null;
  encoding?: string | null;
  lang?: string | null;
  data?: DataView | null;
  toRecords?: () => NDEFRecord[] | null;
}

interface NDEFReadingEvent extends Event {
  serialNumber: string;
  message: NDEFMessage;
}

interface NDEFScanOptions {
  signal?: AbortSignal;
}

interface NDEFRecordInit {
  recordType: string;
  mediaType?: string;
  id?: string;
  encoding?: string;
  lang?: string;
  data?: string | BufferSource | NDEFMessageInit;
}

interface NDEFMessageInit {
  records: NDEFRecordInit[];
}

interface NDEFReader extends EventTarget {
  onreading: ((this: NDEFReader, ev: NDEFReadingEvent) => unknown) | null;
  onreadingerror: ((this: NDEFReader, ev: Event) => unknown) | null;
  scan(options?: NDEFScanOptions): Promise<void>;
  write(
    message: string | NDEFMessageInit,
    options?: { overwrite?: boolean; signal?: AbortSignal },
  ): Promise<void>;
}

declare const NDEFReader: {
  prototype: NDEFReader;
  new (): NDEFReader;
};
