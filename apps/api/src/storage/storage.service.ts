import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { StorageException } from './storage.exception';

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    this.bucket = this.config.get<string>('AWS_S3_BUCKET', 'ebook-assets');

    // AWS_S3_ENDPOINT is only set for S3-compatible providers (e.g. Cloudflare R2)
    const endpoint = this.config.get<string>('AWS_S3_ENDPOINT');

    this.client = new S3Client({
      region: this.config.get<string>('AWS_S3_REGION', 'us-east-1'),
      credentials: {
        accessKeyId: this.config.get<string>('AWS_ACCESS_KEY_ID', ''),
        secretAccessKey: this.config.get<string>('AWS_SECRET_ACCESS_KEY', ''),
      },
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    });
  }

  async upload(
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: buffer,
          ContentType: contentType,
          ACL: 'private',
        }),
      );
    } catch (error) {
      if (error instanceof S3ServiceException) {
        throw new StorageException(`upload of "${key}"`, error);
      }
      throw error;
    }
  }

  async download(key: string): Promise<Buffer> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!response.Body) {
        throw new StorageException(`download of "${key}" returned empty body`);
      }
      return Buffer.from(await response.Body.transformToByteArray());
    } catch (error) {
      if (error instanceof S3ServiceException) {
        throw new StorageException(`download of "${key}"`, error);
      }
      throw error;
    }
  }

  async getSignedUrl(key: string, expirySeconds: number): Promise<string> {
    try {
      return await getSignedUrl(
        this.client,
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
        { expiresIn: expirySeconds },
      );
    } catch (error) {
      if (error instanceof S3ServiceException) {
        throw new StorageException(`signed URL generation for "${key}"`, error);
      }
      throw error;
    }
  }
}
