import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'stream';
import { IStorageProvider } from '../interfaces/storage-provider.interface';

export interface S3Settings {
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucket?: string;
}

export class S3StorageProvider implements IStorageProvider {
  private readonly bucket: string;
  private readonly client: S3Client;

  constructor(settings: S3Settings) {
    const { region, accessKeyId, secretAccessKey, bucket } = settings;
    if (!region || !accessKeyId || !secretAccessKey || !bucket) {
      throw new Error(
        'STORAGE_PROVIDER is s3, so AWS_REGION, AWS_S3_KEY_ID, AWS_SECRET_S3_KEY and AWS_S3_BUCKET are required',
      );
    }
    this.bucket = bucket;
    this.client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  async save(key: string, data: Buffer, mimetype: string) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
        ContentType: mimetype,
      }),
    );
  }

  async read(key: string) {
    const answer = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    return answer.Body as Readable;
  }

  async remove(key: string) {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}
