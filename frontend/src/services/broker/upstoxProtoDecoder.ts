export interface DecodedUpstoxTick {
  instrumentKey: string;
  ltp: number;
  lttMs: number;
  ltq: number;
  cp: number;
}

class ProtoReader {
  private view: DataView;
  private bytes: Uint8Array;
  public pos = 0;

  constructor(buf: Uint8Array) {
    this.bytes = buf;
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  public eof(): boolean {
    return this.pos >= this.bytes.length;
  }

  public readVarint(): number {
    let result = 0;
    let shift = 0;
    while (this.pos < this.bytes.length && shift < 53) {
      const b = this.bytes[this.pos++];
      result += (b & 0x7f) * Math.pow(2, shift);
      if ((b & 0x80) === 0) return result;
      shift += 7;
    }
    while (this.pos < this.bytes.length && (this.bytes[this.pos++] & 0x80) !== 0) {
      // advance past high bits
    }
    return result;
  }

  public readDouble(): number {
    if (this.pos + 8 > this.bytes.length) {
      this.pos = this.bytes.length;
      return 0;
    }
    const val = this.view.getFloat64(this.pos, true);
    this.pos += 8;
    return val;
  }

  public readFloat(): number {
    if (this.pos + 4 > this.bytes.length) {
      this.pos = this.bytes.length;
      return 0;
    }
    const val = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return val;
  }

  public readBytes(): Uint8Array {
    const len = this.readVarint();
    const end = Math.min(this.bytes.length, this.pos + len);
    const slice = this.bytes.subarray(this.pos, end);
    this.pos = end;
    return slice;
  }

  public readString(): string {
    const raw = this.readBytes();
    return new TextDecoder('utf-8').decode(raw);
  }

  public skip(wireType: number): void {
    switch (wireType) {
      case 0:
        this.readVarint();
        break;
      case 1:
        this.pos = Math.min(this.bytes.length, this.pos + 8);
        break;
      case 2:
        this.readBytes();
        break;
      case 5:
        this.pos = Math.min(this.bytes.length, this.pos + 4);
        break;
      default:
        this.pos = this.bytes.length;
    }
  }
}

function decodeLtpc(bytes: Uint8Array): { ltp: number; lttMs: number; ltq: number; cp: number } | null {
  const r = new ProtoReader(bytes);
  let ltp = 0;
  let lttMs = 0;
  let ltq = 0;
  let cp = 0;

  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 1) ltp = r.readDouble();
    else if (field === 1 && wire === 5) ltp = r.readFloat();
    else if (field === 2 && wire === 0) lttMs = r.readVarint();
    else if (field === 3 && wire === 0) ltq = r.readVarint();
    else if (field === 4 && wire === 1) cp = r.readDouble();
    else if (field === 4 && wire === 5) cp = r.readFloat();
    else r.skip(wire);
  }

  if (!Number.isFinite(ltp) || ltp <= 0) return null;
  return { ltp: Number(ltp.toFixed(2)), lttMs, ltq, cp: Number((cp || ltp).toFixed(2)) };
}

function decodeFeedValue(bytes: Uint8Array): { ltp: number; lttMs: number; ltq: number; cp: number } | null {
  const r = new ProtoReader(bytes);
  while (!r.eof()) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) {
      return decodeLtpc(r.readBytes());
    }
    if (field === 2 && wire === 2) {
      const ffReader = new ProtoReader(r.readBytes());
      while (!ffReader.eof()) {
        const ft = ffReader.readVarint();
        const ff = ft >>> 3;
        const fw = ft & 7;
        if ((ff === 1 || ff === 2) && fw === 2) {
          const inner = new ProtoReader(ffReader.readBytes());
          while (!inner.eof()) {
            const it = inner.readVarint();
            const inf = it >>> 3;
            const inw = it & 7;
            if (inf === 1 && inw === 2) {
              return decodeLtpc(inner.readBytes());
            }
            inner.skip(inw);
          }
        } else {
          ffReader.skip(fw);
        }
      }
    } else if (field === 3 && wire === 2) {
      const gReader = new ProtoReader(r.readBytes());
      while (!gReader.eof()) {
        const gt = gReader.readVarint();
        const gf = gt >>> 3;
        const gw = gt & 7;
        if (gf === 1 && gw === 2) return decodeLtpc(gReader.readBytes());
        gReader.skip(gw);
      }
    } else {
      r.skip(wire);
    }
  }
  return null;
}

export function decodeUpstoxV3FeedFrame(data: ArrayBuffer | string): DecodedUpstoxTick[] {
  const ticks: DecodedUpstoxTick[] = [];

  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data) as {
        feeds?: Record<
          string,
          {
            ltpc?: { ltp?: number; ltt?: string | number; ltq?: string | number; cp?: number };
            ff?: {
              marketFF?: { ltpc?: { ltp?: number; ltt?: string | number; ltq?: string | number; cp?: number } };
              indexFF?: { ltpc?: { ltp?: number; ltt?: string | number; ltq?: string | number; cp?: number } };
            };
            fullFeed?: {
              marketFF?: { ltpc?: { ltp?: number; ltt?: string | number; ltq?: string | number; cp?: number } };
              indexFF?: { ltpc?: { ltp?: number; ltt?: string | number; ltq?: string | number; cp?: number } };
            };
          }
        >;
      };
      for (const [instrumentKey, feed] of Object.entries(parsed?.feeds || {})) {
        const ltpc =
          feed?.ltpc ||
          feed?.fullFeed?.marketFF?.ltpc ||
          feed?.fullFeed?.indexFF?.ltpc ||
          feed?.ff?.marketFF?.ltpc ||
          feed?.ff?.indexFF?.ltpc;
        if (ltpc && typeof ltpc.ltp === 'number' && ltpc.ltp > 0) {
          ticks.push({
            instrumentKey,
            ltp: Number(ltpc.ltp.toFixed(2)),
            lttMs: Number(ltpc.ltt || Date.now()),
            ltq: Number(ltpc.ltq || 0),
            cp: Number((ltpc.cp ?? ltpc.ltp).toFixed(2)),
          });
        }
      }
    } catch {
      // Ignore non-JSON text frames
    }
    return ticks;
  }

  try {
    const r = new ProtoReader(new Uint8Array(data));
    while (!r.eof()) {
      const tag = r.readVarint();
      const field = tag >>> 3;
      const wire = tag & 7;
      if (field === 2 && wire === 2) {
        const entryReader = new ProtoReader(r.readBytes());
        let instrumentKey = '';
        let feedBytes: Uint8Array | null = null;
        while (!entryReader.eof()) {
          const et = entryReader.readVarint();
          const ef = et >>> 3;
          const ew = et & 7;
          if (ef === 1 && ew === 2) instrumentKey = entryReader.readString();
          else if (ef === 2 && ew === 2) feedBytes = entryReader.readBytes();
          else entryReader.skip(ew);
        }
        if (instrumentKey && feedBytes) {
          const ltpc = decodeFeedValue(feedBytes);
          if (ltpc) {
            ticks.push({ instrumentKey, ...ltpc });
          }
        }
      } else {
        r.skip(wire);
      }
    }
  } catch {
    // Ignore malformed binary frames gracefully
  }

  return ticks;
}
