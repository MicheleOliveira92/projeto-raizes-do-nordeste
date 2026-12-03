import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../../application/servicos/auth.service';
import { AcessoNegadoError } from '../../domain/comum/erros';
import { Perfil } from '../../domain/comum/enums';
import { CHAVE_PERFIS, CHAVE_PUBLICO, RequisicaoAutenticada } from './decoradores';
import { NaoAutenticadoError } from './erros-http';

/** Autenticação: toda rota exige Bearer token, exceto as marcadas com @Publico(). */
@Injectable()
export class AutenticacaoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const publico = this.reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, [ctx.getHandler(), ctx.getClass()]);
    if (publico) return true;
    const req = ctx.switchToHttp().getRequest<RequisicaoAutenticada>();
    const [tipo, token] = (req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) throw new NaoAutenticadoError();
    const ator = await this.auth.validarToken(token);
    if (!ator) throw new NaoAutenticadoError();
    req.ator = ator;
    return true;
  }
}

/** Autorização por perfil (RBAC), aplicada depois da autenticação. */
@Injectable()
export class PerfisGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const perfis = this.reflector.getAllAndOverride<Perfil[]>(CHAVE_PERFIS, [ctx.getHandler(), ctx.getClass()]);
    if (!perfis?.length) return true;
    const ator = ctx.switchToHttp().getRequest<RequisicaoAutenticada>().ator;
    if (!ator || !perfis.includes(ator.perfil)) {
      throw new AcessoNegadoError('Seu perfil não tem permissão para acessar este recurso.', [
        { field: 'perfil', issue: `Perfis permitidos: ${perfis.join(', ')}` },
      ]);
    }
    return true;
  }
}
