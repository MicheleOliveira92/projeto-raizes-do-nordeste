import { ErroDominio, DetalheErro } from '../../domain/comum/erros';

/** Token ausente, inválido ou expirado → HTTP 401 */
export class NaoAutenticadoError extends ErroDominio {
  constructor(message = 'Token de acesso ausente, inválido ou expirado.') {
    super('NAO_AUTENTICADO', message);
  }
}

/** Falha de validação de entrada (class-validator) → HTTP 422 */
export class EntradaInvalidaError extends ErroDominio {
  constructor(detalhes: DetalheErro[]) {
    super('VALIDACAO', 'Um ou mais campos são inválidos.', detalhes);
  }
}
