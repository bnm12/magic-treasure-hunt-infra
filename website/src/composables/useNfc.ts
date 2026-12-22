import { computed, inject, ref } from "vue";
import type { ComputedRef, InjectionKey, Ref } from "vue";
import { i18n } from "../i18n";
import { resolveAppUrl } from "../utils/appUrl";
import {
  buildContentsWritePlan,
  buildInitializationWritePlan,
  buildWandWritePlan,
  decodeWandRecords,
  isBlankWand,
  isUsedWand,
  normalizeNdefRecordInit,
  normalizeNfcRecords,
  semanticallyEquivalentWandRecords,
  toNdefRecordInit,
  type NormalizedNfcRecord,
  type WandContents,
  type WandLedgerRead,
  type WandMetadata as CodecWandMetadata,
} from "../utils/wandLedgerCodec";
import {
  buildToyRecord,
  type ToyRecordWriteRequest,
} from "../utils/toyboxRecord1";
import {
  createNfcSession,
  NfcSessionError,
  type NfcFailureReason,
  type NfcRecord,
  type NfcSession,
  type NfcWriteOptions,
} from "./nfcSession";

const { t } = i18n.global;

export type ScanResult =
  | "ok"
  | "needs-gesture"
  | "unsupported"
  | "busy";

export interface NfcStore {
  isScanning: ComputedRef<boolean>;
  isWriting: ComputedRef<boolean>;
  status: Ref<string>;
  nfcCompatMessage: Ref<string>;
  collectedSpots: Ref<Record<number, number[]>>;
  wandMetadata: Ref<WandMetadata | null>;
  nfcSupported(): boolean;
  beginScanning(): Promise<ScanResult>;
  writeRecord1(request: ToyRecordWriteRequest): Promise<void>;
  /** Names a wand. A used wand keeps its creation year and progress. */
  initializeWand(
    ownerName: string,
    creationYear: number,
  ): Promise<{ keptProgress: boolean }>;
  /** Reads one wand so its contents can be edited. */
  readWand(): Promise<WandLedgerRead>;
  /** Replaces name and progress, if the wand still matches what was read. */
  repairWand(read: WandLedgerRead, contents: WandContents): Promise<void>;
  /** Removes everything, if the wand still matches what was read. */
  eraseWand(read: WandLedgerRead): Promise<void>;
}

export const NFC_STORE_KEY: InjectionKey<NfcStore> = Symbol("nfc-store");

interface WandMetadata {
  creationYear: number;
  name: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createNfcStore(session: NfcSession = createNfcSession()): NfcStore {
  const isScanning = computed(() => session.state.value === "scanning");
  // Covers the read before a write as well as the write itself.
  const wandOperationActive = ref(false);
  const isWriting = computed(
    () => wandOperationActive.value || session.state.value === "writing",
  );
  const status = ref("");
  const nfcCompatMessage = ref("");
  const collectedSpots = ref<Record<number, number[]>>({});
  const wandMetadata = ref<WandMetadata | null>(null);

  // The wand is usually still at the phone when scanning resumes after a write.
  // Skip one "detected" message so it does not hide the write's outcome.
  let keepWriteOutcome = false;

  function updateReadState(records: NfcRecord[]) {
    applyDecodedState(decodeWandRecords(normalizeNfcRecords(records)));
    nfcCompatMessage.value = "";
    if (!keepWriteOutcome) status.value = t("nfc.detected");
    keepWriteOutcome = false;
  }

  function applyDecodedState(decoded: WandLedgerRead) {
    collectedSpots.value = decoded.hunts;
    wandMetadata.value = decoded.metadata
      ? toUiMetadata(decoded.metadata)
      : null;
  }

  function toUiMetadata(metadata: CodecWandMetadata): WandMetadata {
    return {
      creationYear: metadata.creationYear,
      name: metadata.ownerName,
    };
  }

  function applyFailure(reason: NfcFailureReason, error?: Error) {
    switch (reason) {
      case "unsupported":
        nfcCompatMessage.value = t("nfc.not_supported");
        break;
      case "permission-denied":
        nfcCompatMessage.value = t("nfc.permission_denied");
        break;
      case "read-failed":
      case "timeout":
        status.value = t("nfc.read_failed");
        break;
      case "busy":
        status.value = t("nfc.busy");
        break;
      case "cancelled":
        break;
      default:
        status.value = t("nfc.scan_failed", {
          error: error?.message ?? "Unknown NFC error",
        });
    }
  }

  function nfcSupported(): boolean {
    return session.isSupported();
  }

  async function beginScanning(): Promise<ScanResult> {
    if (isScanning.value) return "ok";

    const result = await session.startScan({
      onReading: updateReadState,
      onError: applyFailure,
    });

    if (!result.ok) {
      applyFailure(result.reason, result.error);
      if (result.reason === "permission-denied") return "needs-gesture";
      if (result.reason === "busy") return "busy";
      if (result.reason === "unsupported") return "unsupported";
    }

    return "ok";
  }

  async function writeRecords(
    records: NormalizedNfcRecord[],
    options?: NfcWriteOptions,
  ): Promise<void> {
    const result = await session.write(
      { records: records.map(toNdefRecordInit) },
      options,
    );
    if (!result.ok) {
      if (result.reason === "not-blank") {
        throw new NfcSessionError("not-blank", t("nfc.wand_changed"));
      }
      applyFailure(result.reason, result.error);
      throw new NfcSessionError(result.reason, result.error?.message);
    }
    applyDecodedState(decodeWandRecords(records));
  }

  async function keepReaderActive(): Promise<void> {
    keepWriteOutcome = true;
    const result = await beginScanning();
    if (result === "needs-gesture") {
      nfcCompatMessage.value = t("nfc.permission_denied");
    }
  }

  /**
   * Reads one wand and hands its records to `use`. Scanning is paused meanwhile
   * and resumes afterwards, so Android does not open the wand's link while the
   * wand is still at the phone.
   */
  async function withWand<T>(
    prompt: string,
    describeFailure: (error: string) => string,
    use: (records: NormalizedNfcRecord[]) => Promise<T>,
  ): Promise<T> {
    if (!nfcSupported()) {
      nfcCompatMessage.value = t("nfc.unavailable");
      throw new NfcSessionError("unsupported", t("nfc.unavailable"));
    }
    if (isWriting.value) throw new NfcSessionError("busy", t("nfc.busy"));

    const wasScanning = isScanning.value;
    wandOperationActive.value = true;
    session.cancel();
    status.value = prompt;
    try {
      const read = await session.readOnce();
      if (!read.ok) {
        applyFailure(read.reason, read.error);
        throw new NfcSessionError(read.reason, read.error?.message);
      }
      const result = await use(normalizeNfcRecords(read.value));
      void keepReaderActive();
      return result;
    } catch (error: unknown) {
      status.value = describeFailure(errorMessage(error));
      if (wasScanning) void keepReaderActive();
      throw error;
    } finally {
      wandOperationActive.value = false;
    }
  }

  function appLinkRecord(): NormalizedNfcRecord {
    return normalizeNdefRecordInit({
      recordType: "url",
      data: resolveAppUrl(""),
    });
  }

  async function writeRecord1(request: ToyRecordWriteRequest): Promise<void> {
    try {
      await withWand(
        t("nfc.write_verify_reading"),
        (error) => t("nfc.write_record1_failed", { error }),
        async (records) => {
          const plan = buildWandWritePlan(records, {
            kind: "record1",
            record: normalizeNdefRecordInit(buildToyRecord(request)),
          });
          await writeRecords(plan.records);
          status.value = t("nfc.write_record1_success");
        },
      );
    } catch {
      // The status already describes the failure.
    }
  }

  function initializeWand(
    ownerName: string,
    creationYear: number,
  ): Promise<{ keptProgress: boolean }> {
    return withWand(
      t("nfc.init_prompt"),
      (error) => t("nfc.init_failed", { error }),
      async (records) => {
        if (isUsedWand(records)) {
          const { metadata } = decodeWandRecords(records);
          const plan = buildContentsWritePlan(records, {
            ownerName,
            creationYear: metadata?.creationYear ?? creationYear,
          });
          await writeRecords(plan.records);
          status.value = t("nfc.init_kept", { name: ownerName });
          return { keptProgress: true };
        }

        const plan = buildInitializationWritePlan(
          appLinkRecord(),
          ownerName,
          creationYear,
        );
        // Guards against a used wand being swapped in after the read.
        await writeRecords(plan.records, { onlyIfBlank: records.length === 0 });
        status.value = t("nfc.init_success", {
          name: ownerName,
          year: creationYear,
        });
        return { keptProgress: false };
      },
    );
  }

  function readWand(): Promise<WandLedgerRead> {
    return withWand(
      t("nfc.read_prompt"),
      (error) => t("nfc.scan_failed", { error }),
      async (records) => {
        const read = decodeWandRecords(records);
        applyDecodedState(read);
        status.value = t("nfc.detected");
        return read;
      },
    );
  }

  function requireSameWand(
    read: WandLedgerRead,
    records: NormalizedNfcRecord[],
  ): void {
    if (!semanticallyEquivalentWandRecords(read.records, records)) {
      throw new Error(t("nfc.wand_changed"));
    }
  }

  function repairWand(
    read: WandLedgerRead,
    contents: WandContents,
  ): Promise<void> {
    return withWand(
      t("nfc.repair_prompt"),
      (error) => t("nfc.repair_failed", { error }),
      async (records) => {
        requireSameWand(read, records);
        const plan = buildContentsWritePlan(
          isBlankWand(records) ? [appLinkRecord()] : records,
          contents,
        );
        await writeRecords(plan.records);
        status.value = t("nfc.repair_success", { name: contents.ownerName });
      },
    );
  }

  function eraseWand(read: WandLedgerRead): Promise<void> {
    return withWand(
      t("nfc.repair_prompt"),
      (error) => t("nfc.erase_failed", { error }),
      async (records) => {
        requireSameWand(read, records);
        await writeRecords([{ recordType: "empty", data: new Uint8Array() }]);
        status.value = t("nfc.erase_success");
      },
    );
  }

  return {
    isScanning,
    isWriting,
    status,
    nfcCompatMessage,
    collectedSpots,
    wandMetadata,
    nfcSupported,
    beginScanning,
    writeRecord1,
    initializeWand,
    readWand,
    repairWand,
    eraseWand,
  };
}

export function useNfc(): NfcStore {
  const store = inject(NFC_STORE_KEY);
  if (!store) {
    throw new Error("NFC store is not provided by the application entry point.");
  }
  return store;
}
