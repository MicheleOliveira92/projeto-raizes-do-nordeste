import { calcularDescontoResgate, pontosGanhos } from './regras-fidelidade';
import { RegraNegocioError } from '../comum/erros';

describe('Regras de fidelidade', () => {
  it('gera 1 ponto por real pago, arredondando para baixo', () => {
    expect(pontosGanhos(4790)).toBe(47);
    expect(pontosGanhos(99)).toBe(0);
  });

  it('converte 10 pontos em R$ 1,00', () => {
    expect(calcularDescontoResgate(100, 500, 10000)).toBe(1000);
  });

  it('rejeita resgate abaixo do mínimo, sem saldo ou acima de 50%', () => {
    expect(() => calcularDescontoResgate(50, 500, 10000)).toThrow(RegraNegocioError);
    expect(() => calcularDescontoResgate(105, 500, 10000)).toThrow(RegraNegocioError);
    expect(() => calcularDescontoResgate(300, 200, 10000)).toThrow(/insuficiente/);
    expect(() => calcularDescontoResgate(600, 1000, 10000)).toThrow(/50%/);
  });
});
