// NDEF bytes to and from the normalized records used by the website's wand
// codec, plus the Type 2 tag wrapping around them.

const TNF_EMPTY = 0x00;
const TNF_WELL_KNOWN = 0x01;
const TNF_MIME = 0x02;
const TNF_EXTERNAL = 0x04;
const WELL_KNOWN_TYPES = { url: "U", text: "T" };

function typeOf(record) {
  if (record.recordType === "empty") return { tnf: TNF_EMPTY, type: "" };
  if (record.recordType === "mime") {
    return { tnf: TNF_MIME, type: record.mediaType ?? "" };
  }
  const wellKnown = WELL_KNOWN_TYPES[record.recordType];
  if (wellKnown) return { tnf: TNF_WELL_KNOWN, type: wellKnown };
  return { tnf: TNF_EXTERNAL, type: record.recordType };
}

export function encodeMessage(records) {
  const encoded = [];
  records.forEach((record, index) => {
    const { tnf, type } = typeOf(record);
    const typeBytes = Buffer.from(type);
    const payload = Buffer.from(record.data ?? []);
    const short = payload.length <= 0xff;
    const flags =
      tnf |
      (index === 0 ? 0x80 : 0) |
      (index + 1 === records.length ? 0x40 : 0) |
      (short ? 0x10 : 0);
    encoded.push(flags, typeBytes.length);
    if (short) {
      encoded.push(payload.length);
    } else {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(payload.length);
      encoded.push(...length);
    }
    encoded.push(...typeBytes, ...payload);
  });
  return encoded;
}

/** The start of a tag's user memory: the message, its length, and an end mark. */
export function encodeTag(records) {
  const message = encodeMessage(records);
  const length =
    message.length < 0xff
      ? [message.length]
      : [0xff, message.length >> 8, message.length & 0xff];
  return Uint8Array.from([0x03, ...length, ...message, 0xfe]);
}

/** Returns the records on a tag, or null when there is no readable message. */
export function decodeTag(userMemory) {
  let offset = 0;
  while (offset < userMemory.length) {
    const kind = userMemory[offset];
    if (kind === 0x00) {
      offset += 1;
      continue;
    }
    if (kind === 0xfe) return null;
    let start = offset + 2;
    let length = userMemory[offset + 1];
    if (length === 0xff) {
      start = offset + 4;
      length = (userMemory[offset + 2] << 8) | userMemory[offset + 3];
    }
    if (start + length > userMemory.length) return null;
    if (kind === 0x03) {
      return decodeMessage(userMemory.subarray(start, start + length));
    }
    offset = start + length;
  }
  return null;
}

function decodeMessage(bytes) {
  const view = Buffer.from(bytes);
  const records = [];
  let offset = 0;
  try {
    while (offset < view.length) {
      const flags = view.readUInt8(offset);
      const typeLength = view.readUInt8(offset + 1);
      offset += 2;
      const short = (flags & 0x10) !== 0;
      const payloadLength = short
        ? view.readUInt8(offset)
        : view.readUInt32BE(offset);
      offset += short ? 1 : 4;
      // The rig never writes record IDs or chunks, so finding one is damage.
      if ((flags & 0x28) !== 0) return null;
      if (((flags & 0x80) !== 0) !== (records.length === 0)) return null;
      const end = offset + typeLength + payloadLength;
      if (end > view.length) return null;
      const type = view.toString("latin1", offset, offset + typeLength);
      const data = new Uint8Array(view.subarray(offset + typeLength, end));
      records.push(toRecord(flags & 0x07, type, data));
      offset = end;
      if ((flags & 0x40) !== 0) return offset === view.length ? records : null;
    }
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  return null;
}

function toRecord(tnf, type, data) {
  if (tnf === TNF_EMPTY) return { recordType: "empty", data };
  if (tnf === TNF_MIME) return { recordType: "mime", mediaType: type, data };
  if (tnf === TNF_WELL_KNOWN) {
    const name = Object.keys(WELL_KNOWN_TYPES).find(
      (key) => WELL_KNOWN_TYPES[key] === type,
    );
    return { recordType: name ?? `well-known:${type}`, data };
  }
  if (tnf === TNF_EXTERNAL) return { recordType: type, data };
  return { recordType: `tnf-${tnf}:${type}`, data };
}
