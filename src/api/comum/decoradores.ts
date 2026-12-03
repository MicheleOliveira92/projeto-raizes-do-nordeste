import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Request } from 'express';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { Perfil } from '../../domain/comum/enums';

export const CHAVE_PUBLICO = 'rota-publica';
export const CHAVE_PERFIS = 'perfis-permitidos';

/** Rota acessível sem token. */
export const Publico = () => SetMetadata(CHAVE_PUBLICO, true);

/** Restringe a rota aos perfis informados (RBAC). */
export const Perfis = (...perfis: Perfil[]) => SetMetadata(CHAVE_PERFIS, perfis);

export interface RequisicaoAutenticada extends Request {
  ator?: Ator;
  requestId?: string;
}

/** Injeta o usuário autenticado (extraído do JWT). */
export const AtorAtual = createParamDecorator((_: unknown, ctx: ExecutionContext): Ator => {
  return ctx.switchToHttp().getRequest<RequisicaoAutenticada>().ator!;
});

/** Injeta IP e requestId para a trilha de auditoria. */
export const Contexto = createParamDecorator((_: unknown, ctx: ExecutionContext): ContextoRequisicao => {
  const req = ctx.switchToHttp().getRequest<RequisicaoAutenticada>();
  return { ip: req.ip, requestId: req.requestId };
});
