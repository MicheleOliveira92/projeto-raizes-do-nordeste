import { ValidacaoError } from '../../domain/comum/erros';

/** Valida o header Idempotency-Key (opcional): 8–80 caracteres [A-Za-z0-9_-]. */
export function validarChaveIdempotencia(chave: string | undefined): string | undefined {
  if (chave === undefined || chave === '') return undefined;
  if (!/^[\w-]{8,80}$/.test(chave)) {
    throw new ValidacaoError('IDEMPOTENCY_KEY_INVALIDA', 'O header Idempotency-Key deve ter de 8 a 80 caracteres (letras, números, _ ou -).', [
      { field: 'Idempotency-Key', issue: 'formato inválido' },
    ]);
  }
  return chave;
}
