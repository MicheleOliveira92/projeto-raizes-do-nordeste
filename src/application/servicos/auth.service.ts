import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { CONFIGURACAO, Configuracao } from '../../infrastructure/config/configuracao';
import { AuditoriaService } from './auditoria.service';
import { ContextoRequisicao, Ator } from '../../domain/comum/ator';
import { ErroDominio, RegraNegocioError, ValidacaoError } from '../../domain/comum/erros';
import { VERSAO_TERMO_ATUAL } from '../../domain/lgpd/politica-dados';
import { Perfil } from '../../domain/comum/enums';

export interface CadastroClienteInput {
  nome: string;
  email: string;
  senha: string;
  telefone?: string;
  dataNascimento?: string;
  consentimentos: { fidelidade: boolean; marketing: boolean };
}

/** Credenciais inválidas → HTTP 401 (mesma mensagem para e-mail ou senha errados). */
export class CredenciaisInvalidasError extends ErroDominio {
  constructor() {
    super('CREDENCIAIS_INVALIDAS', 'E-mail ou senha inválidos.');
  }
}

export interface PayloadToken {
  sub: number;
  perfil: Perfil;
  unidadeId: number | null;
}

@Injectable()
export class AuthService {
  // Hash "falso" usado quando o e-mail não existe, para o tempo de resposta não revelar quais e-mails estão cadastrados.
  private readonly hashFalso = bcrypt.hashSync('senha-inexistente', 10);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly auditoria: AuditoriaService,
    @Inject(CONFIGURACAO) private readonly config: Configuracao,
  ) {}

  async cadastrarCliente(input: CadastroClienteInput, ctx: ContextoRequisicao) {
    const email = input.email.trim().toLowerCase();
    if (input.dataNascimento && !input.consentimentos.marketing) {
      // Minimização (LGPD art. 6º, III): data de nascimento só serve à segmentação de campanhas.
      throw new ValidacaoError('CONSENTIMENTO_NECESSARIO', 'A data de nascimento só é coletada com consentimento de MARKETING.', [
        { field: 'dataNascimento', issue: 'Remova o campo ou aceite consentimentos.marketing' },
      ]);
    }
    const existente = await this.prisma.usuario.findUnique({ where: { email } });
    if (existente) {
      throw new RegraNegocioError('EMAIL_JA_CADASTRADO', 'Já existe uma conta com este e-mail.', [{ field: 'email', issue: 'duplicado' }]);
    }
    const senhaHash = await bcrypt.hash(input.senha, this.config.bcryptRounds);

    const usuario = await this.prisma.$transaction(async (tx) => {
      const u = await tx.usuario.create({
        data: {
          nome: input.nome.trim(),
          email,
          senhaHash,
          perfil: 'CLIENTE',
          telefone: input.telefone ?? null,
          dataNascimento: input.dataNascimento ? new Date(input.dataNascimento) : null,
        },
      });
      // Registra a decisão do titular para cada finalidade (prova do consentimento — art. 8º, §2º).
      await tx.consentimento.createMany({
        data: [
          { usuarioId: u.id, finalidade: 'FIDELIDADE', aceito: input.consentimentos.fidelidade, versaoTermo: VERSAO_TERMO_ATUAL },
          { usuarioId: u.id, finalidade: 'MARKETING', aceito: input.consentimentos.marketing, versaoTermo: VERSAO_TERMO_ATUAL },
        ],
      });
      if (input.consentimentos.fidelidade) {
        await tx.contaFidelidade.create({ data: { usuarioId: u.id } });
      }
      await this.auditoria.registrar(
        {
          ator: { id: u.id, perfil: 'CLIENTE', unidadeId: null },
          acao: 'USUARIO_CADASTRADO',
          entidade: 'Usuario',
          entidadeId: u.id,
          detalhes: { consentimentos: input.consentimentos, versaoTermo: VERSAO_TERMO_ATUAL },
          ctx,
        },
        tx,
      );
      return u;
    });

    return {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      perfil: usuario.perfil,
      consentimentos: input.consentimentos,
      createdAt: usuario.createdAt,
    };
  }

  async login(emailInformado: string, senha: string, ctx: ContextoRequisicao) {
    const email = emailInformado.trim().toLowerCase();
    const usuario = await this.prisma.usuario.findUnique({ where: { email } });
    const senhaOk = await bcrypt.compare(senha, usuario?.senhaHash ?? this.hashFalso);

    if (!usuario || !senhaOk || !usuario.ativo) {
      await this.auditoria.registrar({
        ator: usuario ? { id: usuario.id, perfil: usuario.perfil, unidadeId: usuario.unidadeId } : null,
        acao: 'LOGIN_FALHA',
        entidade: 'Usuario',
        entidadeId: usuario?.id ?? null,
        detalhes: { motivo: !usuario ? 'email_inexistente' : !usuario.ativo ? 'conta_inativa' : 'senha_incorreta' },
        ctx,
      });
      throw new CredenciaisInvalidasError();
    }

    const payload: PayloadToken = { sub: usuario.id, perfil: usuario.perfil, unidadeId: usuario.unidadeId };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.jwtSecret,
      expiresIn: this.config.jwtExpiresIn,
    });
    await this.auditoria.registrar({
      ator: { id: usuario.id, perfil: usuario.perfil, unidadeId: usuario.unidadeId },
      acao: 'LOGIN_SUCESSO',
      entidade: 'Usuario',
      entidadeId: usuario.id,
      ctx,
    });
    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: this.config.jwtExpiresIn,
      user: { id: usuario.id, nome: usuario.nome, perfil: usuario.perfil, unidadeId: usuario.unidadeId },
    };
  }

  /** Valida o token e confirma que o usuário continua ativo (conta anonimizada perde o acesso na hora). */
  async validarToken(token: string): Promise<Ator | null> {
    try {
      const payload = await this.jwt.verifyAsync<PayloadToken>(token, { secret: this.config.jwtSecret });
      const usuario = await this.prisma.usuario.findUnique({
        where: { id: payload.sub },
        select: { id: true, perfil: true, unidadeId: true, ativo: true },
      });
      if (!usuario || !usuario.ativo) return null;
      return { id: usuario.id, perfil: usuario.perfil, unidadeId: usuario.unidadeId };
    } catch {
      return null;
    }
  }
}
