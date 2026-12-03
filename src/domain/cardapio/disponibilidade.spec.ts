import { motivoIndisponibilidade, ProdutoDisponibilidade } from './disponibilidade';

const base: ProdutoDisponibilidade = { ativo: true, exigeCozinhaCompleta: false, sazonal: false, disponivelDe: null, disponivelAte: null };

describe('Disponibilidade no cardápio', () => {
  it('disponível quando ativo e no cardápio da unidade', () => {
    expect(motivoIndisponibilidade(base, true, 'REDUZIDA')).toBeNull();
  });
  it('bloqueia produto fora do cardápio da unidade', () => {
    expect(motivoIndisponibilidade(base, null, 'COMPLETA')).toBe('FORA_DO_CARDAPIO_DA_UNIDADE');
  });
  it('bloqueia produto que exige cozinha completa em unidade reduzida', () => {
    expect(motivoIndisponibilidade({ ...base, exigeCozinhaCompleta: true }, true, 'REDUZIDA')).toBe('EXIGE_COZINHA_COMPLETA');
  });
  it('respeita a temporada de produtos sazonais (período junino)', () => {
    const junino = { ...base, sazonal: true, disponivelDe: new Date('2026-06-01'), disponivelAte: new Date('2026-07-31') };
    expect(motivoIndisponibilidade(junino, true, 'COMPLETA', new Date('2026-06-24T10:00:00Z'))).toBeNull();
    expect(motivoIndisponibilidade(junino, true, 'COMPLETA', new Date('2026-11-24T10:00:00Z'))).toBe('FORA_DA_TEMPORADA');
  });
});
