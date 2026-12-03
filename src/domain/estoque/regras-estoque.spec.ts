import { aplicarMovimentacao } from './regras-estoque';

describe('Regras de estoque', () => {
  it('entrada soma, saída/venda subtrai, ajuste define o saldo', () => {
    expect(aplicarMovimentacao(10, 'ENTRADA', 5)).toBe(15);
    expect(aplicarMovimentacao(10, 'VENDA', 4)).toBe(6);
    expect(aplicarMovimentacao(10, 'AJUSTE', 3)).toBe(3);
  });
  it('não permite saldo negativo', () => {
    expect(() => aplicarMovimentacao(2, 'SAIDA', 3)).toThrow(/negativo/);
  });
});
