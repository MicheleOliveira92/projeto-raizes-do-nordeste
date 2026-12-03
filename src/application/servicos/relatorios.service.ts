import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { Ator } from '../../domain/comum/ator';
import { ValidacaoError } from '../../domain/comum/erros';
import { unidadeDoEscopo } from '../comum/escopo';

export type AgrupamentoVendas = 'unidade' | 'canal' | 'produto' | 'regiao';

/** Pedidos que representam venda efetiva (pagos e não cancelados). */
const STATUS_VENDA = ['PAGO', 'EM_PREPARO', 'PRONTO', 'ENTREGUE'] as const;

/** Visão consolidada para a matriz (vendas por unidade, região, canal e produto). */
@Injectable()
export class RelatoriosService {
  constructor(private readonly prisma: PrismaService) {}

  async vendas(ator: Ator, f: { dataInicio: string; dataFim: string; agruparPor: AgrupamentoVendas; unidadeId?: number }) {
    const inicio = new Date(`${f.dataInicio}T00:00:00.000Z`);
    const fim = new Date(`${f.dataFim}T23:59:59.999Z`);
    if (inicio > fim) throw new ValidacaoError('PERIODO_INVALIDO', 'dataInicio deve ser anterior a dataFim.', [{ field: 'dataFim', issue: 'anterior a dataInicio' }]);

    const unidadeId = unidadeDoEscopo(ator, f.unidadeId);
    const where: Prisma.PedidoWhereInput = { status: { in: [...STATUS_VENDA] }, createdAt: { gte: inicio, lte: fim }, unidadeId };
    const totalGeral = await this.prisma.pedido.aggregate({ where, _sum: { total: true }, _count: { _all: true } });

    let linhas: { chave: string; pedidos?: number; quantidade?: number; faturamento: number }[];
    if (f.agruparPor === 'produto') {
      const g = await this.prisma.itemPedido.groupBy({ by: ['produtoId'], where: { pedido: where }, _sum: { quantidade: true, subtotal: true }, orderBy: { _sum: { quantidade: 'desc' } } });
      const nomes = await this.prisma.produto.findMany({ where: { id: { in: g.map((x) => x.produtoId) } }, select: { id: true, nome: true } });
      linhas = g.map((x) => ({ chave: nomes.find((n) => n.id === x.produtoId)?.nome ?? String(x.produtoId), quantidade: x._sum.quantidade ?? 0, faturamento: Number(x._sum.subtotal ?? 0) }));
    } else if (f.agruparPor === 'canal') {
      const g = await this.prisma.pedido.groupBy({ by: ['canalPedido'], where, _sum: { total: true }, _count: { _all: true } });
      linhas = g.map((x) => ({ chave: x.canalPedido, pedidos: x._count._all, faturamento: Number(x._sum.total ?? 0) }));
    } else {
      const g = await this.prisma.pedido.groupBy({ by: ['unidadeId'], where, _sum: { total: true }, _count: { _all: true } });
      const unidades = await this.prisma.unidade.findMany({ where: { id: { in: g.map((x) => x.unidadeId) } } });
      const porUnidade = g.map((x) => {
        const u = unidades.find((un) => un.id === x.unidadeId)!;
        return { unidade: u, pedidos: x._count._all, faturamento: Number(x._sum.total ?? 0) };
      });
      if (f.agruparPor === 'regiao') {
        const mapa = new Map<string, { pedidos: number; faturamento: number }>();
        for (const l of porUnidade) {
          const atual = mapa.get(l.unidade.regiao) ?? { pedidos: 0, faturamento: 0 };
          mapa.set(l.unidade.regiao, { pedidos: atual.pedidos + l.pedidos, faturamento: atual.faturamento + l.faturamento });
        }
        linhas = [...mapa.entries()].map(([chave, v]) => ({ chave, ...v }));
      } else {
        linhas = porUnidade.map((l) => ({ chave: `${l.unidade.id} — ${l.unidade.nome}`, pedidos: l.pedidos, faturamento: l.faturamento }));
      }
    }
    linhas.forEach((l) => (l.faturamento = Math.round(l.faturamento * 100) / 100));
    linhas.sort((a, b) => b.faturamento - a.faturamento);

    return {
      periodo: { dataInicio: f.dataInicio, dataFim: f.dataFim },
      agrupadoPor: f.agruparPor,
      escopo: unidadeId ? `unidade ${unidadeId}` : 'rede',
      totais: { pedidos: totalGeral._count._all, faturamento: Number(totalGeral._sum.total ?? 0) },
      linhas,
    };
  }
}
