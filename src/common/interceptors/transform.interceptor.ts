import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  ApiResponse,
  CursorPaginationResult,
  PaginationResult,
  ResponseMeta,
} from '../interfaces/response.interface';
import { resolveRequestId } from '../utils/request-id.util';

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponse<T>> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      map((data) =>
        // A download is sent as it is
        data instanceof StreamableFile
          ? (data as unknown as ApiResponse<T>)
          : this.buildResponse(data, request, response),
      ),
    );
  }

  private buildResponse<T>(
    data: T,
    request: Request,
    response: Response,
  ): ApiResponse<T> {
    const meta: ResponseMeta = {
      statusCode: response.statusCode,
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId: resolveRequestId(
        request.headers['x-request-id'] as string | undefined,
      ),
    };

    // Cursor-based pagination
    if (this.isCursorPaginate(data)) {
      const { items, limit, nextCursor, prevCursor } = data;

      return {
        success: true,
        data: items as T,
        meta: {
          ...meta,
          cursorPagination: {
            limit,
            nextCursor,
            prevCursor,
            hasNext: nextCursor !== null,
            hasPrev: prevCursor !== null,
          },
        },
      };
    }

    // Offset-based pagination
    if (this.isPaginate(data)) {
      const { items, page, limit, total } = data;
      const totalPages = Math.ceil(total / limit);

      return {
        success: true,
        data: items as T,
        meta: {
          ...meta,
          pagination: {
            page,
            limit,
            total,
            totalPages,
            hasNext: page < totalPages,
            hasPrev: page > 1,
          },
        },
      };
    }

    return { success: true, data, meta };
  }

  private isPaginate(data: unknown): data is PaginationResult<unknown> {
    return (
      typeof data === 'object' &&
      data !== null &&
      'items' in data &&
      'page' in data &&
      'limit' in data &&
      'total' in data
    );
  }

  private isCursorPaginate(
    data: unknown,
  ): data is CursorPaginationResult<unknown> {
    return (
      typeof data === 'object' &&
      data !== null &&
      'items' in data &&
      'nextCursor' in data &&
      'prevCursor' in data &&
      !('page' in data) &&
      !('total' in data)
    );
  }
}
