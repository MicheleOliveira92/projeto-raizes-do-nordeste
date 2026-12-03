import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CatalogoService } from '../../application/servicos/catalogo.service';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { AtorAtual, Contexto, Perfis, Publico } from '../comum/decoradores';
import { ApiErros } from '../comum/swagger';
import { AtualizarProdutoDto, CriarProdutoDto, CriarUnidadeDto, FiltroCardapioDto, FiltroProdutosDto, FiltroUnidadesDto, ItemCardapioDto } from '../dto/catalogo.dto';

@ApiTags('Unidades e Cardápio')
@Controller('unidades')
export class UnidadesController {
  constructor(private readonly catalogo: CatalogoService) {}

  @Get()
  @Publico()
  @ApiOperation({ summary: 'Listar unidades da rede' })
  @ApiErros(422)
  listar(@Query() f: FiltroUnidadesDto) {
    return this.catalogo.listarUnidades({ uf: f.uf, regiao: f.regiao }, f);
  }

  @Get(':id')
  @Publico()
  @ApiOperation({ summary: 'Consultar unidade' })
  @ApiErros(404)
  obter(@Param('id', ParseIntPipe) id: number) {
    return this.catalogo.obterUnidade(id);
  }

  @Post()
  @ApiBearerAuth()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastrar unidade (matriz)' })
  @ApiErros(401, 403, 422)
  criar(@AtorAtual() ator: Ator, @Body() dto: CriarUnidadeDto, @Contexto() ctx: ContextoRequisicao) {
    return this.catalogo.criarUnidade(ator, dto, ctx);
  }

  @Get(':id/cardapio')
  @Publico()
  @ApiOperation({
    summary: 'Cardápio da unidade',
    description: 'Lista os produtos da unidade com preço regional e disponibilidade (temporada, tipo de cozinha e saldo). Mesmo contrato para App, Totem, Web e Balcão.',
  })
  @ApiErros(404, 422)
  cardapio(@Param('id', ParseIntPipe) id: number, @Query() f: FiltroCardapioDto) {
    return this.catalogo.cardapio(id, f);
  }

  @Put(':id/cardapio/:produtoId')
  @ApiBearerAuth()
  @Perfis('ADMIN', 'GERENTE')
  @ApiOperation({ summary: 'Incluir/alterar produto no cardápio da unidade (preço regional, ativo)' })
  @ApiErros(401, 403, 404, 422)
  definirItem(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIntPipe) id: number,
    @Param('produtoId', ParseIntPipe) produtoId: number,
    @Body() dto: ItemCardapioDto,
    @Contexto() ctx: ContextoRequisicao,
  ) {
    return this.catalogo.definirItemCardapio(ator, id, produtoId, dto, ctx);
  }
}

@ApiTags('Produtos')
@Controller('produtos')
export class ProdutosController {
  constructor(private readonly catalogo: CatalogoService) {}

  @Get()
  @Publico()
  @ApiOperation({ summary: 'Listar produtos (catálogo da rede)' })
  @ApiErros(422)
  listar(@Query() f: FiltroProdutosDto) {
    return this.catalogo.listarProdutos({ categoria: f.categoria, ativo: f.ativo, busca: f.busca }, f);
  }

  @Get(':id')
  @Publico()
  @ApiOperation({ summary: 'Consultar produto' })
  @ApiErros(404)
  obter(@Param('id', ParseIntPipe) id: number) {
    return this.catalogo.obterProduto(id);
  }

  @Post()
  @ApiBearerAuth()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Cadastrar produto' })
  @ApiErros(401, 403, 422)
  criar(@AtorAtual() ator: Ator, @Body() dto: CriarProdutoDto, @Contexto() ctx: ContextoRequisicao) {
    return this.catalogo.criarProduto(ator, dto, ctx);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Alterar produto (preço, sazonalidade, ativo)' })
  @ApiErros(401, 403, 404, 422)
  atualizar(@AtorAtual() ator: Ator, @Param('id', ParseIntPipe) id: number, @Body() dto: AtualizarProdutoDto, @Contexto() ctx: ContextoRequisicao) {
    return this.catalogo.atualizarProduto(ator, id, dto, ctx);
  }
}
