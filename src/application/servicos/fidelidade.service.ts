import { Injectable } from '@nestjs/common';
import { Db, PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { ConsentimentoService } from './consentimento.service';
import { Ator } from '../../domain/comum/ator';
import { RegraNegocioError } from '../../domain/comum/erros';
import { pontosGanhos, REGRAS_FIDELIDADE } from '../../domain/fidelidade/regras-fidelidade';
import { Paginacao, paginar, skipTake } from '../comum/paginacao';

@Injectable()
export class FidelidadeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consentimentos: ConsentimentoService,
  ) {}

  async saldo(ator: Ator) {
    const [conta, participa] = await Promise.all([
      this.prisma.contaFidelidade.findUnique({ where: { usuarioId: ator.id } }),
      this.consentimentos.ativo(ator.id, 'FIDELIDADE'),
    ]);
    const saldoPontos = conta?.saldoPontos ?? 0;
    return {
      usuarioId: ator.id,
      participa,
      saldoPontos,
      equivalenteEmReais: (saldoPontos * REGRAS_FIDELIDADE.CENTAVOS_POR_PONTO) / 100,
      regras: {
        acumulo: '1 ponto a cada R$ 1,00 pago',
        resgate: `10 pontos = R$ 1,00; mínimo ${REGRAS_FIDELIDADE.RESGATE_MINIMO} pontos; até ${REGRAS_FIDELIDADE.PERCENTUAL_MAXIMO_DESCONTO}% do pedido`,
      },
    };
  }

  async historico(ator: Ator, p: Paginacao) {
    const where = { usuarioId: ator.id };
    const [lista, total] = await Promise.all([
      this.prisma.transacaoFidelidade.findMany({ where, orderBy: { id: 'desc' }, ...skipTake(p) }),
      this.prisma.transacaoFidelidade.count({ where }),
    ]);
    return paginar(lista.map((t) => ({ id: t.id, tipo: t.tipo, pontos: t.pontos, pedidoId: t.pedidoId, descricao: t.descricao, data: t.createdAt })), total, p);
  }

  /** Exige consentimento ativo; usado antes de resgatar pontos. */
  async garantirParticipacao(usuarioId: number, db: Db = this.prisma) {
    if (!(await this.consentimentos.ativo(usuarioId, 'FIDELIDADE', db))) {
      throw new RegraNegocioError('CONSENTIMENTO_NECESSARIO', 'Para usar pontos é preciso consentir com o programa de fidelidade.', [
        { field: 'pontosResgatar', issue: 'Ative em PUT /usuarios/me/consentimentos/FIDELIDADE' },
      ]);
    }
    const conta = await db.contaFidelidade.findUnique({ where: { usuarioId } });
    return conta?.saldoPontos ?? 0;
  }

  /** Debita pontos de forma atômica (só se houver saldo — protege contra resgate duplo simultâneo). */
  async debitar(db: Db, usuarioId: number, pontos: number, pedidoId: number) {
    const r = await db.contaFidelidade.updateMany({ where: { usuarioId, saldoPontos: { gte: pontos } }, data: { saldoPontos: { decrement: pontos } } });
    if (r.count === 0) throw new RegraNegocioError('SALDO_PONTOS_INSUFICIENTE', 'Saldo de pontos insuficiente para o resgate.');
    await db.transacaoFidelidade.create({ data: { usuarioId, pedidoId, tipo: 'RESGATE', pontos: -pontos, descricao: `Resgate no pedido ${pedidoId}` } });
  }

  /** Credita pontos de um pedido pago, se o cliente participa do programa. Retorna os pontos creditados. */
  async acumular(db: Db, usuarioId: number, valorPagoCentavos: number, pedidoId: number): Promise<number> {
    if (!(await this.consentimentos.ativo(usuarioId, 'FIDELIDADE', db))) return 0;
    const pontos = pontosGanhos(valorPagoCentavos);
    if (pontos <= 0) return 0;
    await db.contaFidelidade.upsert({ where: { usuarioId }, create: { usuarioId, saldoPontos: pontos }, update: { saldoPontos: { increment: pontos } } });
    await db.transacaoFidelidade.create({ data: { usuarioId, pedidoId, tipo: 'ACUMULO', pontos, descricao: `Compra no pedido ${pedidoId}` } });
    return pontos;
  }

  /** No cancelamento: devolve pontos resgatados e retira os pontos ganhos com o pedido. */
  async estornarPedido(db: Db, usuarioId: number, pedidoId: number) {
    const transacoes = await db.transacaoFidelidade.findMany({ where: { usuarioId, pedidoId } });
    const efeitoLiquido = transacoes.reduce((s, t) => s + t.pontos, 0); // resgate (−) + acúmulo (+) + estornos anteriores
    if (efeitoLiquido === 0) return;
    const conta = await db.contaFidelidade.findUniqueOrThrow({ where: { usuarioId } });
    // Se o cliente já gastou os pontos ganhos, o saldo vai a zero (nunca negativo).
    const ajuste = Math.max(-efeitoLiquido, -conta.saldoPontos);
    await db.contaFidelidade.update({ where: { usuarioId }, data: { saldoPontos: { increment: ajuste } } });
    await db.transacaoFidelidade.create({ data: { usuarioId, pedidoId, tipo: 'ESTORNO', pontos: ajuste, descricao: `Estorno do pedido ${pedidoId} cancelado` } });
  }
}
