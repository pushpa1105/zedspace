/**
 * Durable store of a page's collaborative document.
 * Content = the snapshot (if any) with every later update applied; Yjs updates are
 * idempotent and commutative, so replaying one twice or out of order is harmless.
 */
export interface Version {
  id: string;
  createdAt: Date;
  /** Who edited last before the copy was taken; null once that account is gone. */
  author: string | null;
}

export abstract class DocRepository {
  abstract load(pageId: string): Promise<{ snapshot: Uint8Array | null; updates: Uint8Array[] }>;
  abstract append(pageId: string, update: Uint8Array, userId: string): Promise<void>;
  /** Stores `state` as the snapshot and drops the updates it already contains, atomically. */
  abstract compact(pageId: string, state: Uint8Array): Promise<void>;
  /**
   * Keeps `state` as a version unless the page already has one newer than `minGapMs`,
   * and drops the page's versions older than `keepMs`.
   */
  abstract saveVersion(
    pageId: string,
    state: Uint8Array,
    userId: string | null,
    minGapMs: number,
    keepMs: number,
  ): Promise<void>;
  /** Newest first. */
  abstract listVersions(pageId: string): Promise<Version[]>;
  abstract findVersion(pageId: string, id: string): Promise<Uint8Array | null>;
}
