import { Perfil } from './enums';

/** Quem está executando a ação (extraído do JWT). */
export interface Ator {
  id: number;
  perfil: Perfil;
  unidadeId: number | null;
}

/** Metadados da requisição, usados na trilha de auditoria. */
export interface ContextoRequisicao {
  ip?: string;
  requestId?: string;
}
