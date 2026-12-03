import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { AuditoriaService } from './auditoria.service';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { NaoEncontradoError, ValidacaoError } from '../../domain/comum/erros';
import { TipoUnidade } from '../../domain/comum/enums';
import { motivoIndisponibilidade } from '../../domain/cardapio/disponibilidade';
import { garantirAcessoUnidade } from '../comum/escopo';
import { Paginacao, paginar, skipTake } from '../comum/paginacao';

export interface UnidadeInput {
  nome: string;
  cidade: string;
  uf: string;
  regiao: string;
  tipo: TipoUnidade;
}

export interface ProdutoInput {
  nome: string;
  descricao?: string;
  categoria: string;
  precoBase: number;
  exigeCozinhaCompleta?: boolean;
  sazonal?: boolean;
  disponivelDe?: string;
  disponivelAte?: string;
  ativo?: boolean;
}

const dinheiro = (v: Prisma.Decimal | null | undefined) => (v == null ? null : Number(v));
const data = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

/** Unidades, produtos e cardápio por unidade. */
@Injectable()
export class CatalogoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // ------------------------------------------------------------------ Unidades
  async listarUnidades(filtros: { uf?: string; regiao?: string }, p: Paginacao) {
    const where: Prisma.UnidadeWhereInput = { ativa: true, uf: filtros.uf?.toUpperCase(), regiao: filtros.regiao };
    const [lista, total] = await Promise.all([
      this.prisma.unidade.findMany({ where, orderBy: { id: 'asc' }, ...skipTake(p) }),
      this.prisma.unidade.count({ where }),
    ]);
    return paginar(lista, total, p);
  }

  async obterUnidade(id: number) {
    const u = await this.prisma.unidade.findUnique({ where: { id } });
    if (!u || !u.ativa) throw new NaoEncontradoError('UNIDADE_NAO_ENCONTRADA', 'Unidade não encontrada.', [{ field: 'id', issue: `id ${id}` }]);
    return u;
  }

  async criarUnidade(ator: Ator, input: UnidadeInput, ctx: ContextoRequisicao) {
    const u = await this.prisma.unidade.create({ data: { ...input, uf: input.uf.toUpperCase() } });
    await this.auditoria.registrar({ ator, acao: 'UNIDADE_CRIADA', entidade: 'Unidade', entidadeId: u.id, detalhes: { ...input }, ctx });
    return u;
  }

  /**
   * Cardápio da unidade: preço regional (ou base), disponibilidade e motivo.
   * Não expõe a quantidade exata em estoque ao público — só se há saldo.
   */
  async cardapio(unidadeId: number, filtros: { categoria?: string; apenasDisponiveis?: boolean }, agora = new Date()) {
    const unidade = await this.obterUnidade(unidadeId);
    const itens = await this.prisma.itemCardapio.findMany({
      where: { unidadeId, ativo: true, produto: { ativo: true, categoria: filtros.categoria } },
      include: { produto: { include: { estoques: { where: { unidadeId } } } } },
      orderBy: [{ produto: { categoria: 'asc' } }, { produto: { nome: 'asc' } }],
    });
    const produtos = itens.map((i) => {
      const saldo = i.produto.estoques[0]?.quantidade ?? 0;
      const motivo = motivoIndisponibilidade(i.produto, i.ativo, unidade.tipo, agora) ?? (saldo <= 0 ? 'SEM_ESTOQUE' : null);
      return {
        produtoId: i.produtoId,
        nome: i.produto.nome,
        descricao: i.produto.descricao,
        categoria: i.produto.categoria,
        preco: dinheiro(i.precoRegional ?? i.produto.precoBase),
        sazonal: i.produto.sazonal,
        disponivel: motivo === null,
        motivoIndisponibilidade: motivo,
      };
    });
    return {
      unidade: { id: unidade.id, nome: unidade.nome, cidade: unidade.cidade, uf: unidade.uf, tipo: unidade.tipo },
      consultadoEm: agora.toISOString(),
      itens: filtros.apenasDisponiveis ? produtos.filter((p) => p.disponivel) : produtos,
    };
  }

  async definirItemCardapio(ator: Ator, unidadeId: number, produtoId: number, input: { precoRegional?: number | null; ativo: boolean }, ctx: ContextoRequisicao) {
    garantirAcessoUnidade(ator, unidadeId);
    await this.obterUnidade(unidadeId);
    await this.obterProduto(produtoId);
    const item = await this.prisma.$transaction(async (tx) => {
      const it = await tx.itemCardapio.upsert({
        where: { unidadeId_produtoId: { unidadeId, produtoId } },
        create: { unidadeId, produtoId, precoRegional: input.precoRegional ?? null, ativo: input.ativo },
        update: { precoRegional: input.precoRegional ?? null, ativo: input.ativo },
      });
      // Todo item de cardápio tem um registro de estoque (inicia zerado).
      await tx.estoque.upsert({ where: { unidadeId_produtoId: { unidadeId, produtoId } }, create: { unidadeId, produtoId, quantidade: 0 }, update: {} });
      await this.auditoria.registrar({ ator, acao: 'CARDAPIO_ALTERADO', entidade: 'ItemCardapio', entidadeId: `${unidadeId}:${produtoId}`, detalhes: { ...input }, ctx }, tx);
      return it;
    });
    return { unidadeId: item.unidadeId, produtoId: item.produtoId, precoRegional: dinheiro(item.precoRegional), ativo: item.ativo };
  }

  // ------------------------------------------------------------------ Produtos
  private formatarProduto(p: Prisma.ProdutoGetPayload<object>) {
    return {
      id: p.id,
      nome: p.nome,
      descricao: p.descricao,
      categoria: p.categoria,
      precoBase: dinheiro(p.precoBase),
      exigeCozinhaCompleta: p.exigeCozinhaCompleta,
      sazonal: p.sazonal,
      disponivelDe: data(p.disponivelDe),
      disponivelAte: data(p.disponivelAte),
      ativo: p.ativo,
    };
  }

  async listarProdutos(filtros: { categoria?: string; ativo?: boolean; busca?: string }, p: Paginacao) {
    const where: Prisma.ProdutoWhereInput = {
      categoria: filtros.categoria,
      ativo: filtros.ativo,
      nome: filtros.busca ? { contains: filtros.busca, mode: 'insensitive' } : undefined,
    };
    const [lista, total] = await Promise.all([
      this.prisma.produto.findMany({ where, orderBy: { id: 'asc' }, ...skipTake(p) }),
      this.prisma.produto.count({ where }),
    ]);
    return paginar(lista.map((x) => this.formatarProduto(x)), total, p);
  }

  async obterProduto(id: number) {
    const p = await this.prisma.produto.findUnique({ where: { id } });
    if (!p) throw new NaoEncontradoError('PRODUTO_NAO_ENCONTRADO', 'Produto não encontrado.', [{ field: 'id', issue: `id ${id}` }]);
    return this.formatarProduto(p);
  }

  async criarProduto(ator: Ator, input: ProdutoInput, ctx: ContextoRequisicao) {
    this.validarSazonalidade(input);
    const p = await this.prisma.produto.create({ data: this.dadosProduto(input) as Prisma.ProdutoCreateInput });
    await this.auditoria.registrar({ ator, acao: 'PRODUTO_CRIADO', entidade: 'Produto', entidadeId: p.id, detalhes: { nome: p.nome, precoBase: input.precoBase }, ctx });
    return this.formatarProduto(p);
  }

  async atualizarProduto(ator: Ator, id: number, input: Partial<ProdutoInput>, ctx: ContextoRequisicao) {
    const antes = await this.obterProduto(id);
    this.validarSazonalidade({ ...antes, ...input } as ProdutoInput);
    const p = await this.prisma.produto.update({ where: { id }, data: this.dadosProduto(input) });
    await this.auditoria.registrar({ ator, acao: 'PRODUTO_ALTERADO', entidade: 'Produto', entidadeId: id, detalhes: { antes, alteracoes: input }, ctx });
    return this.formatarProduto(p);
  }

  private dadosProduto(input: Partial<ProdutoInput>): Prisma.ProdutoUpdateInput {
    return {
      ...input,
      disponivelDe: input.disponivelDe === undefined ? undefined : input.disponivelDe ? new Date(input.disponivelDe) : null,
      disponivelAte: input.disponivelAte === undefined ? undefined : input.disponivelAte ? new Date(input.disponivelAte) : null,
    };
  }

  private validarSazonalidade(p: Pick<ProdutoInput, 'sazonal' | 'disponivelDe' | 'disponivelAte'>) {
    if (p.sazonal && (!p.disponivelDe || !p.disponivelAte)) {
      throw new ValidacaoError('PERIODO_SAZONAL_OBRIGATORIO', 'Produtos sazonais precisam de disponivelDe e disponivelAte.', [{ field: 'disponivelDe', issue: 'obrigatório quando sazonal = true' }]);
    }
    if (p.disponivelDe && p.disponivelAte && p.disponivelDe > p.disponivelAte) {
      throw new ValidacaoError('PERIODO_INVALIDO', 'disponivelDe deve ser anterior a disponivelAte.', [{ field: 'disponivelAte', issue: 'anterior ao início' }]);
    }
  }
}
