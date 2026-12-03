/**
 * Erros de domínio. Cada um carrega um código estável (usado no JSON de erro)
 * e é traduzido para HTTP na camada de API (api/filtros/filtro-erros.ts).
 */
export interface DetalheErro {
  field?: string;
  issue: string;
}

export abstract class ErroDominio extends Error {
  constructor(
    public readonly codigo: string,
    message: string,
    public readonly detalhes: DetalheErro[] = [],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Recurso inexistente → HTTP 404 */
export class NaoEncontradoError extends ErroDominio {}

/** Violação de regra de negócio / conflito de estado → HTTP 409 */
export class RegraNegocioError extends ErroDominio {}

/** Dados semanticamente inválidos → HTTP 422 */
export class ValidacaoError extends ErroDominio {}

/** Ator autenticado sem permissão sobre o recurso → HTTP 403 */
export class AcessoNegadoError extends ErroDominio {
  constructor(message = 'Você não tem permissão para executar esta ação.', detalhes: DetalheErro[] = []) {
    super('ACESSO_NEGADO', message, detalhes);
  }
}

/** Falha em serviço externo (gateway de pagamento) → HTTP 503 */
export class ServicoExternoIndisponivelError extends ErroDominio {}
