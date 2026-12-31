import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { ZodError } from 'zod';
import { randomUUID } from 'node:crypto';
export function fail(status: number, code: string, message: string, details?: unknown): never {
  throw new HttpException({ code, message, details }, status);
}
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse(),
      req = host.switchToHttp().getRequest();
    let status = 500,
      code = 'INTERNAL_ERROR',
      message = 'Não foi possível concluir a operação.',
      details: unknown;
    if (error instanceof ZodError) {
      status = 400;
      code = 'VALIDATION_ERROR';
      message = 'Dados inválidos.';
      details = error.issues.map((x) => ({ path: x.path, message: x.message }));
    } else if (error instanceof HttpException) {
      status = error.getStatus();
      const body = error.getResponse() as any;
      code =
        body.code ||
        (
          {
            400: 'VALIDATION_ERROR',
            401: 'UNAUTHENTICATED',
            403: 'FORBIDDEN',
            404: 'NOT_FOUND',
            409: 'REVISION_CONFLICT',
            413: 'PAYLOAD_TOO_LARGE',
          } as any
        )[status] ||
        'HTTP_ERROR';
      message = body.message || error.message;
      details = body.details;
    } else {
      const c = (error as any)?.code;
      if (c === 'P2025') {
        status = 409;
        code = 'REVISION_CONFLICT';
        message = 'O recurso mudou. Recarregue antes de salvar.';
      } else if (c === 'P2002') {
        status = 409;
        code = 'CONFLICT';
        message = 'Registro duplicado.';
      } else
        console.error('request_failed', {
          requestId: req.requestId,
          error: error instanceof Error ? error.message : String(error),
        });
    }
    res.status(status).json({
      statusCode: status,
      code,
      message,
      requestId: req.requestId || randomUUID(),
      ...(details ? { details } : {}),
    });
  }
}
