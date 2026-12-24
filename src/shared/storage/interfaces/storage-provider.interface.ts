import { Readable } from 'stream';

export const STORAGE_PROVIDER = Symbol('IStorageProvider');

/** Keeps the bytes. Who may see them is decided in StorageService. */
export interface IStorageProvider {
  save(key: string, data: Buffer, mimetype: string): Promise<void>;
  read(key: string): Promise<Readable>;
  /** Removing a file that is already gone is fine. */
  remove(key: string): Promise<void>;
}
