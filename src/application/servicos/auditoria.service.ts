import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Db, PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { Pagina, Paginacao, paginar, skipTake } from '../comum/paginacao';

/** Ações sensíveis registradas na trilha de auditoria. */
export type AcaoAuditoria =
  | 'USUARIO_CADASTRADO'
  | 'FUNCIONARIO_CADASTRADO'
  | 'LOGIN_SUCESSO'
  | 'LOGIN_FALHA'
  | 'ACESSO_DADOS_PESSOAIS'
  | 'EXPORTACAO_DADOS_PESSOAIS'
  | 'CONSENTIMENTO_ALTERADO'
  | 'TITULAR_ANONIMIZADO'
  | 'PRODUTO_CRIADO'
  | 'PRODUTO_ALTERADO'
  | 'UNIDADE_CRIADA'
  | 'CARDAPIO_ALTERADO'
  | 'ESTOQUE_MOVIMENTADO'
  | 'PEDIDO_CRIADO'
  | 'PEDIDO_STATUS_ALTERADO'
  | 'PEDIDO_CANCELADO'
  | 'PAGAMENTO_SOLICITADO'
  | 'PAGAMENTO_APROVADO'
  | 'PAGAMENTO_RECUSADO'
  | 'PAGAMENTO_FALHA_GATEWAY'
  | 'PAGAMENTO_ESTORNADO'
  | 'PONTOS_RESGATADOS';

export interface RegistroAuditoria {
  ator?: Ator | null;
  acao: AcaoAuditoria;
  entidade: string;
  entidadeId?: number | string | null;
  detalhes?: Record<string, unknown>;
  ctx?: ContextoRequisicao;
}

@Injectable()
export class AuditoriaService {
  constructor(private readonly prisma: PrismaService) {}

  /** Grava o log. Quando recebe `db` de uma transação, o log é gravado (ou desfeito) junto com a operação. */
  async registrar(r: RegistroAuditoria, db: Db = this.prisma): Promise<void> {
    await db.logAuditoria.create({
      data: {
        usuarioId: r.ator?.id ?? null,
        perfil: r.ator?.perfil ?? null,
        acao: r.acao,
        entidade: r.entidade,
        entidadeId: r.entidadeId != null ? String(r.entidadeId) : null,
        detalhes: (r.detalhes ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: r.ctx?.ip ?? null,
        requestId: r.ctx?.requestId ?? null,
      },
    });
  }

  async listar(
    filtros: { acao?: string; entidade?: string; entidadeId?: string; usuarioId?: number },
    p: Paginacao,
  ): Promise<Pagina<unknown>> {
    const where: Prisma.LogAuditoriaWhereInput = {
      acao: filtros.acao,
      entidade: filtros.entidade,
      entidadeId: filtros.entidadeId,
      usuarioId: filtros.usuarioId,
    };
    const [data, total] = await Promise.all([
      this.prisma.logAuditoria.findMany({ where, orderBy: { id: 'desc' }, ...skipTake(p) }),
      this.prisma.logAuditoria.count({ where }),
    ]);
    return paginar(data, total, p);
  }
}
