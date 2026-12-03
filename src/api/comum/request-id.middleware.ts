import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { NextFunction, Response } from 'express';
import { RequisicaoAutenticada } from './decoradores';

/**
 * Atribui um X-Request-Id a cada requisição (ou reaproveita o recebido),
 * devolve no header e registra log de acesso com tempo de resposta.
 * Permite rastrear uma requisição entre API, logs e trilha de auditoria.
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: RequisicaoAutenticada, res: Response, next: NextFunction) {
    const recebido = req.header('x-request-id');
    req.requestId = recebido && /^[\w-]{8,64}$/.test(recebido) ? recebido : randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    const inicio = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
      if (process.env.NODE_ENV !== 'test') {
        // Não registra corpo nem headers (podem conter senha/token/dados pessoais).
        this.logger.log(`${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${ms.toFixed(1)}ms rid=${req.requestId}`);
      }
    });
    next();
  }
}
