import { mkdir, open, rm, writeFile } from 'fs/promises';
import { dirname, resolve, sep } from 'path';
import { IStorageProvider } from '../interfaces/storage-provider.interface';

export class LocalStorageProvider implements IStorageProvider {
  private readonly basePath: string;

  constructor(path: string) {
    this.basePath = resolve(path);
  }

  async save(key: string, data: Buffer) {
    const path = this.safePath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data, { flag: 'wx' });
  }

  async read(key: string) {
    const file = await open(this.safePath(key));
    return file.createReadStream();
  }

  async remove(key: string) {
    await rm(this.safePath(key), { force: true });
  }

  private safePath(key: string) {
    const path = resolve(this.basePath, key);
    if (!path.startsWith(this.basePath + sep)) throw new Error('Unsafe path');
    return path;
  }
}
