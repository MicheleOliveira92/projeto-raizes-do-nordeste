import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { AuditoriaService } from './auditoria.service';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { NaoEncontradoError, RegraNegocioError, ValidacaoError } from '../../domain/comum/erros';
import { aplicarMovimentacao } from '../../domain/estoque/regras-estoque';
import { garantirAcessoUnidade } from '../comum/escopo';
import { Paginacao, paginar, skipTake } from '../comum/paginacao';

export const ESTOQUE_MINIMO_ALERTA = 5;

export interface MovimentacaoInput {
  unidadeId: number;
  produtoId: number;
  tipo: 'ENTRADA' | 'SAIDA' | 'AJUSTE';
  quantidade: number;
  motivo?: string;
}

@Injectable()
export class EstoqueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async saldos(ator: Ator, unidadeId: number, filtros: { apenasBaixo?: boolean }, p: Paginacao) {
    garantirAcessoUnidade(ator, unidadeId);
    const where = { unidadeId, quantidade: filtros.apenasBaixo ? { lt: ESTOQUE_MINIMO_ALERTA } : undefined };
    const [lista, total] = await Promise.all([
      this.prisma.estoque.findMany({ where, include: { produto: { select: { nome: true, categoria: true } } }, orderBy: { produtoId: 'asc' }, ...skipTake(p) }),
      this.prisma.estoque.count({ where }),
    ]);
    return paginar(
      lista.map((e) => ({
        unidadeId: e.unidadeId,
        produtoId: e.produtoId,
        produto: e.produto.nome,
        categoria: e.produto.categoria,
        quantidade: e.quantidade,
        estoqueBaixo: e.quantidade < ESTOQUE_MINIMO_ALERTA,
        atualizadoEm: e.updatedAt,
      })),
      total,
      p,
    );
  }

  /**
   * Movimentação manual (recebimento, perda, inventário).
   * A atualização é feita com UPDATE condicional dentro da transação, então duas
   * movimentações simultâneas nunca deixam o saldo negativo (há também CHECK no banco).
   */
  async movimentar(ator: Ator, input: MovimentacaoInput, ctx: ContextoRequisicao) {
    garantirAcessoUnidade(ator, input.unidadeId);
    if (input.tipo !== 'AJUSTE' && input.quantidade <= 0) {
      throw new ValidacaoError('QUANTIDADE_INVALIDA', 'A quantidade deve ser maior que zero.', [{ field: 'quantidade', issue: 'deve ser > 0' }]);
    }
    const estoque = await this.prisma.estoque.findUnique({ where: { unidadeId_produtoId: { unidadeId: input.unidadeId, produtoId: input.produtoId } } });
    if (!estoque) {
      throw new NaoEncontradoError('ITEM_NAO_ESTA_NO_CARDAPIO', 'Este produto não faz parte do cardápio da unidade (cadastre-o no cardápio antes).', [
        { field: 'produtoId', issue: `produto ${input.produtoId} / unidade ${input.unidadeId}` },
      ]);
    }

    return this.prisma.$transaction(async (tx) => {
      const atual = await tx.estoque.findUniqueOrThrow({ where: { id: estoque.id } });
      const novoSaldo = aplicarMovimentacao(atual.quantidade, input.tipo, input.quantidade);
      const delta = novoSaldo - atual.quantidade;
      if (delta === 0) {
        throw new ValidacaoError('AJUSTE_SEM_EFEITO', 'O saldo informado é igual ao atual.', [{ field: 'quantidade', issue: `Saldo atual: ${atual.quantidade}` }]);
      }
      // UPDATE ... WHERE quantidade = <lido>: se outra transação mudou o saldo no meio, nada é alterado.
      const r = await tx.estoque.updateMany({ where: { id: estoque.id, quantidade: atual.quantidade }, data: { quantidade: novoSaldo } });
      if (r.count === 0) {
        throw new RegraNegocioError('CONFLITO_CONCORRENCIA', 'O estoque foi alterado por outra operação. Tente novamente.');
      }
      const mov = await tx.movimentacaoEstoque.create({
        data: { estoqueId: estoque.id, tipo: input.tipo, quantidade: Math.abs(delta), saldoApos: novoSaldo, motivo: input.motivo, usuarioId: ator.id },
      });
      await this.auditoria.registrar(
        { ator, acao: 'ESTOQUE_MOVIMENTADO', entidade: 'Estoque', entidadeId: estoque.id, detalhes: { ...input, saldoAnterior: atual.quantidade, saldoApos: novoSaldo }, ctx },
        tx,
      );
      return {
        movimentacaoId: mov.id,
        unidadeId: input.unidadeId,
        produtoId: input.produtoId,
        tipo: mov.tipo,
        quantidade: mov.quantidade,
        saldoAnterior: atual.quantidade,
        saldoAtual: novoSaldo,
        motivo: mov.motivo,
        createdAt: mov.createdAt,
      };
    });
  }

  async movimentacoes(ator: Ator, unidadeId: number, filtros: { produtoId?: number }, p: Paginacao) {
    garantirAcessoUnidade(ator, unidadeId);
    const where = { estoque: { unidadeId, produtoId: filtros.produtoId } };
    const [lista, total] = await Promise.all([
      this.prisma.movimentacaoEstoque.findMany({ where, include: { estoque: { select: { produtoId: true } } }, orderBy: { id: 'desc' }, ...skipTake(p) }),
      this.prisma.movimentacaoEstoque.count({ where }),
    ]);
    return paginar(
      lista.map((m) => ({ id: m.id, produtoId: m.estoque.produtoId, tipo: m.tipo, quantidade: m.quantidade, saldoApos: m.saldoApos, motivo: m.motivo, pedidoId: m.pedidoId, usuarioId: m.usuarioId, createdAt: m.createdAt })),
      total,
      p,
    );
  }
}
