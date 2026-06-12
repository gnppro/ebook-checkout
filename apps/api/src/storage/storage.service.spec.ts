import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  PutObjectCommand,
  GetObjectCommand,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { StorageService } from './storage.service';
import { StorageException } from './storage.exception';

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(),
}));

const mockedGetSignedUrl = getSignedUrl as jest.MockedFunction<
  typeof getSignedUrl
>;

const env: Record<string, string> = {
  AWS_S3_BUCKET: 'ebook-assets',
  AWS_S3_REGION: 'us-east-1',
  AWS_ACCESS_KEY_ID: 'test-access-key',
  AWS_SECRET_ACCESS_KEY: 'test-secret-key',
};

describe('StorageService', () => {
  let service: StorageService;
  let sendSpy: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StorageService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(
              (key: string, defaultValue?: string) => env[key] ?? defaultValue,
            ),
          },
        },
      ],
    }).compile();

    service = module.get(StorageService);
    sendSpy = jest
      .spyOn(service['client'], 'send')
      .mockResolvedValue({} as never);
    mockedGetSignedUrl.mockReset();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('upload', () => {
    it('sends a PutObjectCommand with correct bucket, key, body, contentType and private ACL', async () => {
      const buffer = Buffer.from('pdf-content');

      await service.upload('ebooks/book.pdf', buffer, 'application/pdf');

      expect(sendSpy).toHaveBeenCalledTimes(1);
      const [[command]] = sendSpy.mock.calls as [[PutObjectCommand]];
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input).toEqual({
        Bucket: 'ebook-assets',
        Key: 'ebooks/book.pdf',
        Body: buffer,
        ContentType: 'application/pdf',
        ACL: 'private',
      });
    });

    it('wraps S3ServiceException in StorageException', async () => {
      sendSpy.mockRejectedValue(
        new S3ServiceException({
          name: 'AccessDenied',
          $fault: 'client',
          $metadata: {},
        }),
      );

      await expect(
        service.upload('ebooks/book.pdf', Buffer.from('x'), 'application/pdf'),
      ).rejects.toBeInstanceOf(StorageException);
    });

    it('rethrows non-S3 errors unchanged', async () => {
      const error = new Error('network down');
      sendSpy.mockRejectedValue(error);

      await expect(
        service.upload('ebooks/book.pdf', Buffer.from('x'), 'application/pdf'),
      ).rejects.toBe(error);
    });
  });

  describe('download', () => {
    it('sends a GetObjectCommand and returns the body as a Buffer', async () => {
      sendSpy.mockResolvedValue({
        Body: {
          transformToByteArray: jest
            .fn()
            .mockResolvedValue(new Uint8Array([1, 2, 3])),
        },
      });

      const result = await service.download('ebooks/template.pdf');

      expect(sendSpy).toHaveBeenCalledTimes(1);
      const [[command]] = sendSpy.mock.calls as [[GetObjectCommand]];
      expect(command).toBeInstanceOf(GetObjectCommand);
      expect(command.input).toEqual({
        Bucket: 'ebook-assets',
        Key: 'ebooks/template.pdf',
      });
      expect(Buffer.isBuffer(result)).toBe(true);
      expect(result).toEqual(Buffer.from([1, 2, 3]));
    });

    it('throws StorageException when the response body is empty', async () => {
      sendSpy.mockResolvedValue({ Body: undefined });

      await expect(
        service.download('ebooks/template.pdf'),
      ).rejects.toBeInstanceOf(StorageException);
    });

    it('wraps S3ServiceException in StorageException', async () => {
      sendSpy.mockRejectedValue(
        new S3ServiceException({
          name: 'NoSuchKey',
          $fault: 'client',
          $metadata: {},
        }),
      );

      await expect(
        service.download('ebooks/template.pdf'),
      ).rejects.toBeInstanceOf(StorageException);
    });
  });

  describe('getSignedUrl', () => {
    it('returns a signed URL for a GetObjectCommand with the given expiry', async () => {
      const signedUrl =
        'https://ebook-assets.s3.us-east-1.amazonaws.com/ebooks/book.pdf?X-Amz-Signature=abc123';
      mockedGetSignedUrl.mockResolvedValue(signedUrl);

      const result = await service.getSignedUrl('ebooks/book.pdf', 3600);

      expect(result).toBe(signedUrl);
      expect(result).toMatch(/X-Amz-Signature=/);
      expect(mockedGetSignedUrl).toHaveBeenCalledTimes(1);
      const [client, command, options] = mockedGetSignedUrl.mock.calls[0];
      expect(client).toBe(service['client']);
      expect(command).toBeInstanceOf(GetObjectCommand);
      expect((command as GetObjectCommand).input).toEqual({
        Bucket: 'ebook-assets',
        Key: 'ebooks/book.pdf',
      });
      expect(options).toEqual({ expiresIn: 3600 });
    });

    it('wraps S3ServiceException in StorageException', async () => {
      mockedGetSignedUrl.mockRejectedValue(
        new S3ServiceException({
          name: 'InvalidRequest',
          $fault: 'client',
          $metadata: {},
        }),
      );

      await expect(
        service.getSignedUrl('ebooks/book.pdf', 3600),
      ).rejects.toBeInstanceOf(StorageException);
    });
  });
});
