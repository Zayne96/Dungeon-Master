/** Campaigns on disk: one JSONL event log and one small meta file each. */
import { appendFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Character, GameEvent } from "@dnd/rules-engine";
import type { EventStore } from "@dnd/dm";
import { SubscriberFile } from "./push.js";

export interface CampaignMeta {
  id: string;
  code: string;
  name: string;
  createdAt: string;
  heroes: Character[];
  /** Extra content packs (raw JSON) the table plays with. */
  packs: unknown[];
  /** The adventure book this table plays, if any. */
  bookId?: string;
}

export class JsonlStore implements EventStore {
  constructor(private file: string) {}
  async load(): Promise<GameEvent[]> {
    if (!existsSync(this.file)) return [];
    const text = await readFile(this.file, "utf8");
    return text
      .split("\n")
      .filter((l) => l.trim())
      .flatMap((l) => {
        try {
          return [JSON.parse(l) as GameEvent];
        } catch {
          return []; // a torn last line after a crash is skipped, not fatal
        }
      });
  }
  async append(events: GameEvent[]): Promise<void> {
    await appendFile(this.file, events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  }
}

export class CampaignFiles {
  constructor(private dir: string) {}
  async init() {
    await mkdir(this.dir, { recursive: true });
    return this;
  }
  events(id: string) {
    return new JsonlStore(join(this.dir, `${id}.jsonl`));
  }
  subscribers(id: string) {
    return new SubscriberFile(join(this.dir, `${id}.subs.json`));
  }
  get root() {
    return this.dir;
  }
  async saveMeta(meta: CampaignMeta) {
    await writeFile(join(this.dir, `${meta.id}.meta.json`), JSON.stringify(meta, null, 2));
  }
  async loadMeta(id: string): Promise<CampaignMeta | null> {
    const f = join(this.dir, `${id}.meta.json`);
    if (!/^[a-z0-9-]+$/.test(id) || !existsSync(f)) return null;
    return JSON.parse(await readFile(f, "utf8")) as CampaignMeta;
  }
  async list(): Promise<CampaignMeta[]> {
    const files = (await readdir(this.dir)).filter((f) => f.endsWith(".meta.json"));
    const metas = await Promise.all(files.map((f) => this.loadMeta(f.replace(".meta.json", ""))));
    return metas.filter((m): m is CampaignMeta => Boolean(m));
  }
}
