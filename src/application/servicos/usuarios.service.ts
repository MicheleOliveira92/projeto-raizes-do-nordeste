import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { CONFIGURACAO, Configuracao } from '../../infrastructure/config/configuracao';
import { AuditoriaService } from './auditoria.service';
import { ConsentimentoService } from './consentimento.service';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { FinalidadeConsentimento, Perfil, PERFIS_DE_UNIDADE } from '../../domain/comum/enums';
import { AcessoNegadoError, NaoEncontradoError, RegraNegocioError, ValidacaoError } from '../../domain/comum/erros';
import { dadosAnonimizados, mascararEmail, mascararTelefone, VERSAO_TERMO_ATUAL } from '../../domain/lgpd/politica-dados';
import { Paginacao, paginar, skipTake } from '../comum/paginacao';

export interface CadastroFuncionarioInput {
  nome: string;
  email: string;
  senha: string;
  perfil: Perfil;
  unidadeId?: number;
}

@Injectable()
export class UsuariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly consentimentos: ConsentimentoService,
    @Inject(CONFIGURACAO) private readonly config: Configuracao,
  ) {}

  async cadastrarFuncionario(ator: Ator, input: CadastroFuncionarioInput, ctx: ContextoRequisicao) {
    if (input.perfil === 'CLIENTE') {
      throw new ValidacaoError('PERFIL_INVALIDO', 'Clientes se cadastram por POST /auth/registrar.', [{ field: 'perfil', issue: 'CLIENTE não permitido aqui' }]);
    }
    const exigeUnidade = PERFIS_DE_UNIDADE.includes(input.perfil);
    if (exigeUnidade && !input.unidadeId) {
      throw new ValidacaoError('UNIDADE_OBRIGATORIA', `O perfil ${input.perfil} precisa estar vinculado a uma unidade.`, [{ field: 'unidadeId', issue: 'obrigatório para este perfil' }]);
    }
    if (input.unidadeId) {
      const unidade = await this.prisma.unidade.findUnique({ where: { id: input.unidadeId } });
      if (!unidade) throw new NaoEncontradoError('UNIDADE_NAO_ENCONTRADA', 'Unidade não encontrada.', [{ field: 'unidadeId', issue: `id ${input.unidadeId}` }]);
    }
    const email = input.email.trim().toLowerCase();
    if (await this.prisma.usuario.findUnique({ where: { email } })) {
      throw new RegraNegocioError('EMAIL_JA_CADASTRADO', 'Já existe uma conta com este e-mail.', [{ field: 'email', issue: 'duplicado' }]);
    }
    const u = await this.prisma.usuario.create({
      data: {
        nome: input.nome.trim(),
        email,
        senhaHash: await bcrypt.hash(input.senha, this.config.bcryptRounds),
        perfil: input.perfil,
        unidadeId: exigeUnidade ? input.unidadeId! : null,
      },
    });
    await this.auditoria.registrar({ ator, acao: 'FUNCIONARIO_CADASTRADO', entidade: 'Usuario', entidadeId: u.id, detalhes: { perfil: u.perfil, unidadeId: u.unidadeId }, ctx });
    return { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil, unidadeId: u.unidadeId, createdAt: u.createdAt };
  }

  /** Listagem administrativa: e-mail e telefone mascarados (minimização). */
  async listar(ator: Ator, filtros: { perfil?: Perfil; unidadeId?: number }, p: Paginacao) {
    const where: Prisma.UsuarioWhereInput = { perfil: filtros.perfil, unidadeId: filtros.unidadeId, anonimizadoEm: null };
    if (ator.perfil === 'GERENTE') {
      // Gerente vê apenas a equipe da própria unidade.
      where.unidadeId = ator.unidadeId;
      where.perfil = filtros.perfil && filtros.perfil !== 'CLIENTE' && filtros.perfil !== 'ADMIN' ? filtros.perfil : { in: ['ATENDENTE', 'COZINHA', 'GERENTE'] };
    }
    const [lista, total] = await Promise.all([
      this.prisma.usuario.findMany({ where, orderBy: { id: 'asc' }, ...skipTake(p) }),
      this.prisma.usuario.count({ where }),
    ]);
    return paginar(
      lista.map((u) => ({ id: u.id, nome: u.nome, email: mascararEmail(u.email), telefone: mascararTelefone(u.telefone), perfil: u.perfil, unidadeId: u.unidadeId, ativo: u.ativo })),
      total,
      p,
    );
  }

  /** Dados completos de um usuário. Acesso por terceiros (ADMIN/GERENTE) gera log ACESSO_DADOS_PESSOAIS. */
  async obter(ator: Ator, id: number, ctx: ContextoRequisicao) {
    const u = await this.prisma.usuario.findUnique({ where: { id } });
    if (!u) throw new NaoEncontradoError('USUARIO_NAO_ENCONTRADO', 'Usuário não encontrado.');
    const proprio = ator.id === id;
    if (!proprio) {
      const gerenteDaUnidade = ator.perfil === 'GERENTE' && u.unidadeId !== null && u.unidadeId === ator.unidadeId;
      if (ator.perfil !== 'ADMIN' && !gerenteDaUnidade) throw new AcessoNegadoError('Você não pode acessar os dados deste usuário.');
      await this.auditoria.registrar({ ator, acao: 'ACESSO_DADOS_PESSOAIS', entidade: 'Usuario', entidadeId: id, detalhes: { campos: ['nome', 'email', 'telefone', 'dataNascimento'] }, ctx });
    }
    return {
      id: u.id,
      nome: u.nome,
      email: u.email,
      telefone: u.telefone,
      dataNascimento: u.dataNascimento?.toISOString().slice(0, 10) ?? null,
      perfil: u.perfil,
      unidadeId: u.unidadeId,
      ativo: u.ativo,
      createdAt: u.createdAt,
    };
  }

  /** Portabilidade / acesso do titular (LGPD art. 18, II e V): todos os dados mantidos sobre ele. */
  async exportarMeusDados(ator: Ator, ctx: ContextoRequisicao) {
    const u = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: ator.id },
      include: {
        consentimentos: { orderBy: { id: 'asc' } },
        contaFidelidade: { include: { transacoes: { orderBy: { id: 'asc' } } } },
        pedidos: { orderBy: { id: 'asc' }, select: { id: true, unidadeId: true, canalPedido: true, status: true, total: true, createdAt: true } },
      },
    });
    await this.auditoria.registrar({ ator, acao: 'EXPORTACAO_DADOS_PESSOAIS', entidade: 'Usuario', entidadeId: ator.id, ctx });
    return {
      geradoEm: new Date().toISOString(),
      titular: { id: u.id, nome: u.nome, email: u.email, telefone: u.telefone, dataNascimento: u.dataNascimento?.toISOString().slice(0, 10) ?? null, createdAt: u.createdAt },
      consentimentos: u.consentimentos.map((c) => ({ finalidade: c.finalidade, aceito: c.aceito, versaoTermo: c.versaoTermo, registradoEm: c.createdAt, revogadoEm: c.revogadoEm })),
      fidelidade: u.contaFidelidade
        ? { saldoPontos: u.contaFidelidade.saldoPontos, transacoes: u.contaFidelidade.transacoes.map((t) => ({ tipo: t.tipo, pontos: t.pontos, pedidoId: t.pedidoId, data: t.createdAt })) }
        : null,
      pedidos: u.pedidos.map((p) => ({ ...p, total: Number(p.total) })),
    };
  }

  async alterarConsentimento(ator: Ator, finalidade: FinalidadeConsentimento, aceito: boolean, ctx: ContextoRequisicao) {
    await this.prisma.$transaction(async (tx) => {
      // O histórico nunca é apagado: o registro vigente é revogado e um novo é criado.
      await tx.consentimento.updateMany({ where: { usuarioId: ator.id, finalidade, revogadoEm: null }, data: { revogadoEm: new Date() } });
      await tx.consentimento.create({ data: { usuarioId: ator.id, finalidade, aceito, versaoTermo: VERSAO_TERMO_ATUAL } });
      if (finalidade === 'FIDELIDADE' && aceito) {
        await tx.contaFidelidade.upsert({ where: { usuarioId: ator.id }, create: { usuarioId: ator.id }, update: {} });
      }
      if (finalidade === 'MARKETING' && !aceito) {
        // Sem a finalidade, o dado deixa de ser necessário (art. 15/16): descartamos a data de nascimento.
        await tx.usuario.update({ where: { id: ator.id }, data: { dataNascimento: null } });
      }
      await this.auditoria.registrar({ ator, acao: 'CONSENTIMENTO_ALTERADO', entidade: 'Usuario', entidadeId: ator.id, detalhes: { finalidade, aceito }, ctx }, tx);
    });
    return this.listarConsentimentos(ator);
  }

  async listarConsentimentos(ator: Ator) {
    const [fidelidade, marketing] = await Promise.all([
      this.consentimentos.ativo(ator.id, 'FIDELIDADE'),
      this.consentimentos.ativo(ator.id, 'MARKETING'),
    ]);
    return { usuarioId: ator.id, versaoTermo: VERSAO_TERMO_ATUAL, fidelidade, marketing };
  }

  /**
   * Eliminação (LGPD art. 18, VI). Pedidos são mantidos por obrigação fiscal, mas
   * desvinculados da identidade: o cadastro é anonimizado de forma irreversível.
   */
  async anonimizar(ator: Ator, id: number, ctx: ContextoRequisicao) {
    if (ator.id !== id && ator.perfil !== 'ADMIN') throw new AcessoNegadoError('Somente o próprio titular ou um ADMIN pode solicitar a anonimização.');
    const u = await this.prisma.usuario.findUnique({ where: { id } });
    if (!u) throw new NaoEncontradoError('USUARIO_NAO_ENCONTRADO', 'Usuário não encontrado.');
    if (u.anonimizadoEm) throw new RegraNegocioError('USUARIO_JA_ANONIMIZADO', 'Este cadastro já foi anonimizado.');
    if (u.perfil !== 'CLIENTE') throw new RegraNegocioError('ANONIMIZACAO_SOMENTE_CLIENTE', 'Contas de funcionários devem ser desativadas pelo RH, não anonimizadas por esta rota.');

    await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id },
        data: { ...dadosAnonimizados(id), senhaHash: await bcrypt.hash(randomUUID(), 4), anonimizadoEm: new Date() },
      });
      await tx.consentimento.updateMany({ where: { usuarioId: id, revogadoEm: null }, data: { revogadoEm: new Date() } });
      await this.auditoria.registrar({ ator, acao: 'TITULAR_ANONIMIZADO', entidade: 'Usuario', entidadeId: id, detalhes: { solicitadoPor: ator.id === id ? 'TITULAR' : 'ADMIN' }, ctx }, tx);
    });
  }
}
