/**
 * Inventário de dados pessoais (LGPD art. 37 — registro das operações de tratamento).
 * Usado na documentação e exposto em GET /privacidade/politica.
 */
export const INVENTARIO_DADOS_PESSOAIS = [
  { dado: 'nome', finalidade: 'Identificar o cliente no pedido e na retirada', baseLegal: 'Execução de contrato (art. 7º, V)', obrigatorio: true },
  { dado: 'email', finalidade: 'Login e comunicação sobre o pedido', baseLegal: 'Execução de contrato (art. 7º, V)', obrigatorio: true },
  { dado: 'senha (hash bcrypt)', finalidade: 'Autenticação', baseLegal: 'Execução de contrato (art. 7º, V)', obrigatorio: true },
  { dado: 'telefone', finalidade: 'Aviso de pedido pronto (pick-up)', baseLegal: 'Consentimento (art. 7º, I)', obrigatorio: false },
  { dado: 'dataNascimento', finalidade: 'Segmentação de campanhas por faixa etária', baseLegal: 'Consentimento — finalidade MARKETING (art. 7º, I)', obrigatorio: false },
  { dado: 'histórico de pedidos', finalidade: 'Fidelidade (pontos) e obrigações fiscais', baseLegal: 'Consentimento (fidelidade) / obrigação legal (art. 7º, II)', obrigatorio: true },
] as const;

export const VERSAO_TERMO_ATUAL = '2026.1';

/** Prazo de retenção de pedidos para fins fiscais (dados do cliente são anonimizados antes disso). */
export const RETENCAO_PEDIDOS_ANOS = 5;

/** Valores que substituem os dados pessoais na anonimização (direito de eliminação — art. 18, VI). */
export function dadosAnonimizados(usuarioId: number) {
  return {
    nome: 'Titular anonimizado',
    email: `anonimizado-${usuarioId}@removido.invalid`,
    telefone: null,
    dataNascimento: null,
    ativo: false,
  };
}

/** Mascara e-mail para exibição em listagens administrativas (minimização). Ex.: ma***@exemplo.com */
export function mascararEmail(email: string): string {
  const [usuario, dominio] = email.split('@');
  if (!dominio) return '***';
  return `${usuario.slice(0, 2)}***@${dominio}`;
}

export function mascararTelefone(telefone: string | null): string | null {
  if (!telefone) return null;
  const digitos = telefone.replace(/\D/g, '');
  return `(**) *****-${digitos.slice(-4)}`;
}
