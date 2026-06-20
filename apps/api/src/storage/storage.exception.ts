import { InternalServerErrorException } from '@nestjs/common';

export class StorageException extends InternalServerErrorException {
  constructor(operation: string, cause?: Error) {
    super(`Storage operation failed: ${operation}`, { cause });
    this.name = 'StorageException';
  }
}
