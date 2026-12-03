import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import {
  AcessoNegadoError,
  DetalheErro,
  ErroDominio,
  NaoEncontradoError,
  RegraNegocioError,
  ServicoExternoIndisponivelError,
  ValidacaoError,
} from '../../domain/comum/erros';
import { CredenciaisInvalidasError } from '../../application/servicos/auth.service';
import { WebhookNaoAutorizadoError } from '../../application/servicos/pagamentos.service';
import { EntradaInvalidaError, NaoAutenticadoError } from './erros-http';
import { RequisicaoAutenticada } from './decoradores';

/** Formato ÚNICO de erro da API (todas as falhas respondem assim). */
export interface ErroPadrao {
  error: string;
  message: string;
  details: DetalheErro[];
  timestamp: string;
  path: string;
  requestId?: string;
}

const STATUS_POR_ERRO: [new (...args: never[]) => ErroDominio, number][] = [
  [NaoAutenticadoError, 401],
  [CredenciaisInvalidasError, 401],
  [WebhookNaoAutorizadoError, 401],
  [AcessoNegadoError, 403],
  [NaoEncontradoError, 404],
  [RegraNegocioError, 409],
  [EntradaInvalidaError, 422],
  [ValidacaoError, 422],
  [ServicoExternoIndisponivelError, 503],
];

const CODIGO_HTTP: Record<number, string> = {
  400: 'REQUISICAO_INVALIDA',
  401: 'NAO_AUTENTICADO',
  403: 'ACESSO_NEGADO',
  404: 'ROTA_NAO_ENCONTRADA',
  405: 'METODO_NAO_PERMITIDO',
  413: 'PAYLOAD_MUITO_GRANDE',
  415: 'TIPO_DE_CONTEUDO_NAO_SUPORTADO',
  429: 'MUITAS_REQUISICOES',
};

@Catch()
export class FiltroErros implements ExceptionFilter {
  private readonly logger = new Logger('Erros');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<RequisicaoAutenticada>();
    const { status, corpo } = this.traduzir(exception);

    if (status >= 500) {
      this.logger.error(`[${req.requestId}] ${req.method} ${req.originalUrl} → ${status}`, exception instanceof Error ? exception.stack : String(exception));
    }
    const erro: ErroPadrao = {
      ...corpo,
      timestamp: new Date().toISOString(),
      path: req.originalUrl?.split('?')[0] ?? req.url,
      requestId: req.requestId,
    };
    res.status(status).json(erro);
  }

  private traduzir(e: unknown): { status: number; corpo: Pick<ErroPadrao, 'error' | 'message' | 'details'> } {
    if (e instanceof ErroDominio) {
      const status = STATUS_POR_ERRO.find(([tipo]) => e instanceof tipo)?.[1] ?? 400;
      return { status, corpo: { error: e.codigo, message: e.message, details: e.detalhes } };
    }
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const msg = status === 400 ? 'Requisição malformada (verifique se o corpo é um JSON válido).' : status === 429 ? 'Muitas requisições. Aguarde alguns instantes e tente novamente.' : status === 404 ? 'Rota não encontrada.' : e.message;
      return { status, corpo: { error: CODIGO_HTTP[status] ?? 'ERRO_HTTP', message: msg, details: [] } };
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2025') return { status: 404, corpo: { error: 'RECURSO_NAO_ENCONTRADO', message: 'Registro não encontrado.', details: [] } };
      if (e.code === 'P2002') return { status: 409, corpo: { error: 'CONFLITO', message: 'Registro duplicado.', details: [{ field: String((e.meta?.target as string[] | undefined)?.join(',') ?? ''), issue: 'valor já existe' }] } };
      if (e.code === 'P2003') return { status: 409, corpo: { error: 'REFERENCIA_INVALIDA', message: 'Registro relacionado inexistente ou em uso.', details: [] } };
    }
    // Nunca expõe detalhes internos (stack, SQL) ao cliente.
    return { status: HttpStatus.INTERNAL_SERVER_ERROR, corpo: { error: 'ERRO_INTERNO', message: 'Erro inesperado. Informe o requestId ao suporte.', details: [] } };
  }
}
