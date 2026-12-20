import type { Dataset } from "../src/engine/dataset";
import { REJOIN_GRACE_MS } from "../src/shared/protocol";
import { Room, type RoomIO } from "./room";
import type { UsageStore } from "./usage";

// No I or O: too easy to confuse with 1 and 0 when read aloud or typed on a phone.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const ABANDONED_MS = REJOIN_GRACE_MS * 5;

export class RoomManager {
  readonly rooms = new Map<string, Room>();

  constructor(
    private ds: Dataset,
    private makeIO: (code: string) => RoomIO,
    private usage?: UsageStore,
  ) {}

  create(): Room {
    let code = "";
    do {
      code = Array.from({ length: 4 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join("");
    } while (this.rooms.has(code));
    const room = new Room(code, { ds: this.ds, io: this.makeIO(code), usage: this.usage });
    this.rooms.set(code, room);
    return room;
  }

  get(code: string) {
    return this.rooms.get(code);
  }

  delete(code: string) {
    this.rooms.get(code)?.dispose();
    this.rooms.delete(code);
  }

  /** Drop rooms nobody is connected to anymore. */
  sweep(now = Date.now()) {
    for (const [code, room] of this.rooms) {
      if (room.isEmpty() || (room.humansConnected() === 0 && now - room.lastActivity > ABANDONED_MS)) this.delete(code);
    }
  }
}
