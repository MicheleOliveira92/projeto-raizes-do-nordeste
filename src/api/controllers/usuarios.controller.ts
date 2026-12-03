import { Body, Controller, Delete, Get, HttpCode, Param, ParseEnumPipe, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { UsuariosService } from '../../application/servicos/usuarios.service';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { FinalidadeConsentimento } from '../../domain/comum/enums';
import { AtorAtual, Contexto, Perfis } from '../comum/decoradores';
import { ApiErros } from '../comum/swagger';
import { AlterarConsentimentoDto, CriarFuncionarioDto, FiltroUsuariosDto } from '../dto/usuarios.dto';

@ApiTags('Usuários e LGPD')
@ApiBearerAuth()
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  // --- Rotas do titular (LGPD) — declaradas antes de /:id
  @Get('me/dados')
  @ApiOperation({ summary: 'Exportar todos os meus dados (LGPD art. 18 — acesso e portabilidade)' })
  @ApiErros(401)
  exportar(@AtorAtual() ator: Ator, @Contexto() ctx: ContextoRequisicao) {
    return this.usuarios.exportarMeusDados(ator, ctx);
  }

  @Get('me/consentimentos')
  @ApiOperation({ summary: 'Consultar meus consentimentos vigentes' })
  consentimentos(@AtorAtual() ator: Ator) {
    return this.usuarios.listarConsentimentos(ator);
  }

  @Put('me/consentimentos/:finalidade')
  @ApiOperation({ summary: 'Conceder ou revogar consentimento', description: 'Revogar MARKETING apaga a data de nascimento. O histórico de consentimentos é preservado.' })
  @ApiParam({ name: 'finalidade', enum: FinalidadeConsentimento })
  @ApiErros(401, 422)
  alterarConsentimento(
    @AtorAtual() ator: Ator,
    @Param('finalidade', new ParseEnumPipe(FinalidadeConsentimento)) finalidade: FinalidadeConsentimento,
    @Body() dto: AlterarConsentimentoDto,
    @Contexto() ctx: ContextoRequisicao,
  ) {
    return this.usuarios.alterarConsentimento(ator, finalidade, dto.aceito, ctx);
  }

  @Delete('me')
  @HttpCode(204)
  @Perfis('CLIENTE')
  @ApiOperation({ summary: 'Excluir minha conta (anonimização irreversível — LGPD art. 18, VI)' })
  @ApiErros(401, 403, 409)
  async anonimizarMe(@AtorAtual() ator: Ator, @Contexto() ctx: ContextoRequisicao) {
    await this.usuarios.anonimizar(ator, ator.id, ctx);
  }

  // --- Administração
  @Get()
  @Perfis('ADMIN', 'GERENTE')
  @ApiOperation({ summary: 'Listar usuários (e-mail e telefone mascarados)', description: 'GERENTE vê apenas a equipe da sua unidade.' })
  @ApiErros(401, 403)
  listar(@AtorAtual() ator: Ator, @Query() f: FiltroUsuariosDto) {
    return this.usuarios.listar(ator, { perfil: f.perfil, unidadeId: f.unidadeId }, f);
  }

  @Post()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastrar funcionário (ATENDENTE, COZINHA, GERENTE, ADMIN)' })
  @ApiErros(401, 403, 404, 409, 422)
  criar(@AtorAtual() ator: Ator, @Body() dto: CriarFuncionarioDto, @Contexto() ctx: ContextoRequisicao) {
    return this.usuarios.cadastrarFuncionario(ator, dto, ctx);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consultar usuário', description: 'Acesso a dados de terceiros (ADMIN/GERENTE) gera registro ACESSO_DADOS_PESSOAIS na auditoria.' })
  @ApiErros(401, 403, 404)
  obter(@AtorAtual() ator: Ator, @Param('id', ParseIntPipe) id: number, @Contexto() ctx: ContextoRequisicao) {
    return this.usuarios.obter(ator, id, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Anonimizar cliente a pedido do titular (atendimento ao encarregado/DPO)' })
  @ApiErros(401, 403, 404, 409)
  async anonimizar(@AtorAtual() ator: Ator, @Param('id', ParseIntPipe) id: number, @Contexto() ctx: ContextoRequisicao) {
    await this.usuarios.anonimizar(ator, id, ctx);
  }
}
