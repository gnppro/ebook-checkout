import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Sentry } from '../sentry';

/**
 * Catch-all exception filter. Known HttpExceptions pass their response
 * through unchanged; anything else is logged with its stack trace and
 * returned to the client as a generic 500 so internal details (stack
 * traces, query errors, third-party API messages) never leak.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status >= 500) {
        this.logger.error(
          `${request.method} ${request.url} -> ${status}`,
          exception.stack,
        );
        Sentry.captureException(exception);
      } else {
        this.logger.warn(
          `${request.method} ${request.url} -> ${status}: ${exception.message}`,
        );
      }
      response.status(status).json(exception.getResponse());
      return;
    }

    this.logger.error(
      `${request.method} ${request.url} -> unhandled exception`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    Sentry.captureException(exception);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    });
  }
}
