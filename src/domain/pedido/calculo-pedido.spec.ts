import { calcularPedido, consolidarItens, PromocaoVigente } from './calculo-pedido';

const agora = new Date('2026-06-20T12:00:00Z');
const promo = (p: Partial<PromocaoVigente>): PromocaoVigente => ({
  id: 1, percentual: 10, produtoId: null, unidadeId: null, canal: null,
  inicio: new Date('2026-06-01'), fim: new Date('2026-06-30'), ...p,
});

describe('Cálculo do pedido', () => {
  it('soma itens em centavos sem erro de arredondamento', () => {
    const r = calcularPedido(
      [{ produtoId: 1, quantidade: 3, precoUnitario: 1090 }, { produtoId: 2, quantidade: 1, precoUnitario: 10 }],
      [], 1, 'APP', agora,
    );
    expect(r.subtotal).toBe(3280);
    expect(r.totalAposPromocao).toBe(3280);
  });

  it('aplica apenas a melhor promoção do item (não cumulativa)', () => {
    const r = calcularPedido(
      [{ produtoId: 1, quantidade: 2, precoUnitario: 1000 }],
      [promo({ id: 1, percentual: 10 }), promo({ id: 2, percentual: 20, produtoId: 1 })],
      1, 'APP', agora,
    );
    expect(r.descontoPromocao).toBe(400);
    expect(r.itens[0].promocaoId).toBe(2);
  });

  it('ignora promoção de outro canal, unidade ou fora do período', () => {
    const r = calcularPedido(
      [{ produtoId: 1, quantidade: 1, precoUnitario: 1000 }],
      [promo({ canal: 'TOTEM' }), promo({ unidadeId: 99 }), promo({ fim: new Date('2026-06-10') })],
      1, 'APP', agora,
    );
    expect(r.descontoPromocao).toBe(0);
  });

  it('consolida produtos repetidos', () => {
    expect(consolidarItens([{ produtoId: 1, quantidade: 1 }, { produtoId: 1, quantidade: 2 }])).toEqual([
      { produtoId: 1, quantidade: 3 },
    ]);
  });
});
