import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from '../../application/servicos/auth.service';
import { UsuariosService } from '../../application/servicos/usuarios.service';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { AtorAtual, Contexto, Publico } from '../comum/decoradores';
import { ApiErros } from '../comum/swagger';
import { LoginDto, RegistrarClienteDto } from '../dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly usuarios: UsuariosService,
  ) {}

  @Post('registrar')
  @Publico()
  @ApiOperation({ summary: 'Cadastrar cliente', description: 'Cria conta de CLIENTE registrando os consentimentos LGPD (fidelidade e marketing).' })
  @ApiResponse({ status: 201, description: 'Cliente criado' })
  @ApiErros(409, 422)
  registrar(@Body() dto: RegistrarClienteDto, @Contexto() ctx: ContextoRequisicao) {
    return this.auth.cadastrarCliente(dto, ctx);
  }

  @Post('login')
  @Publico()
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) // proteção contra força bruta
  @ApiOperation({ summary: 'Autenticar e obter token JWT' })
  @ApiResponse({ status: 200, description: 'Token emitido', schema: { example: { accessToken: 'eyJhbGciOi...', tokenType: 'Bearer', expiresIn: 3600, user: { id: 3, nome: 'Maria', perfil: 'CLIENTE', unidadeId: null } } } })
  @ApiErros(401, 422, 429)
  login(@Body() dto: LoginDto, @Contexto() ctx: ContextoRequisicao) {
    return this.auth.login(dto.email, dto.senha, ctx);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Dados do usuário autenticado' })
  @ApiErros(401)
  me(@AtorAtual() ator: Ator, @Contexto() ctx: ContextoRequisicao) {
    return this.usuarios.obter(ator, ator.id, ctx);
  }
}
