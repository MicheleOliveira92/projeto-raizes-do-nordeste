import {
  aceitaPagamento,
  devolveEstoqueAoCancelar,
  garantirCancelamento,
  garantirTransicao,
  garantirTransicaoOperacional,
  podeTransitar,
} from './maquina-estados';
import { AcessoNegadoError, RegraNegocioError } from '../comum/erros';

describe('Máquina de estados do pedido', () => {
  it('segue o fluxo feliz até ENTREGUE', () => {
    expect(podeTransitar('AGUARDANDO_PAGAMENTO', 'PAGO')).toBe(true);
    expect(podeTransitar('PAGO', 'EM_PREPARO')).toBe(true);
    expect(podeTransitar('EM_PREPARO', 'PRONTO')).toBe(true);
    expect(podeTransitar('PRONTO', 'ENTREGUE')).toBe(true);
  });

  it('permite nova tentativa após pagamento recusado', () => {
    expect(podeTransitar('PAGAMENTO_RECUSADO', 'PAGO')).toBe(true);
    expect(aceitaPagamento('PAGAMENTO_RECUSADO')).toBe(true);
    expect(aceitaPagamento('PAGO')).toBe(false);
  });

  it('não permite pular etapas nem sair de estados finais', () => {
    expect(() => garantirTransicao('AGUARDANDO_PAGAMENTO', 'EM_PREPARO')).toThrow(RegraNegocioError);
    expect(() => garantirTransicao('ENTREGUE', 'CANCELADO')).toThrow(RegraNegocioError);
    expect(() => garantirTransicao('CANCELADO', 'PAGO')).toThrow(RegraNegocioError);
  });

  it('restringe transições operacionais por perfil', () => {
    expect(() => garantirTransicaoOperacional('COZINHA', 'PAGO', 'EM_PREPARO')).not.toThrow();
    expect(() => garantirTransicaoOperacional('ATENDENTE', 'PAGO', 'EM_PREPARO')).toThrow(AcessoNegadoError);
    expect(() => garantirTransicaoOperacional('COZINHA', 'PRONTO', 'ENTREGUE')).toThrow(AcessoNegadoError);
    expect(() => garantirTransicaoOperacional('GERENTE', 'AGUARDANDO_PAGAMENTO', 'PAGO')).toThrow(RegraNegocioError);
  });

  it('cliente só cancela antes do pagamento; gerente cancela em preparo', () => {
    expect(() => garantirCancelamento('CLIENTE', 'AGUARDANDO_PAGAMENTO')).not.toThrow();
    expect(() => garantirCancelamento('CLIENTE', 'PAGO')).toThrow(AcessoNegadoError);
    expect(() => garantirCancelamento('GERENTE', 'EM_PREPARO')).not.toThrow();
    expect(() => garantirCancelamento('ADMIN', 'ENTREGUE')).toThrow(RegraNegocioError);
  });

  it('não devolve estoque de pedido que já estava em preparo', () => {
    expect(devolveEstoqueAoCancelar('PAGO')).toBe(true);
    expect(devolveEstoqueAoCancelar('EM_PREPARO')).toBe(false);
  });
});
