import { CanalPedido, PrismaClient, StatusPedido } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const DIA = 24 * 60 * 60 * 1000;

async function limpar() {
  const tabelas = [
    'logs_auditoria', 'transacoes_fidelidade', 'contas_fidelidade', 'pagamentos', 'historico_status_pedido',
    'movimentacoes_estoque', 'itens_pedido', 'pedidos', 'promocoes', 'estoques', 'itens_cardapio',
    'consentimentos', 'usuarios', 'produtos', 'unidades',
  ];
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tabelas.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

async function main() {
  await limpar();
  const hash = (s: string) => bcrypt.hashSync(s, 10);

  // ------------------------------------------------------------------ Unidades (1..3)
  await prisma.unidade.createMany({
    data: [
      { nome: 'Raízes Recife — Boa Viagem', cidade: 'Recife', uf: 'PE', regiao: 'NORDESTE', tipo: 'COMPLETA' },
      { nome: 'Raízes Salvador — Pituba', cidade: 'Salvador', uf: 'BA', regiao: 'NORDESTE', tipo: 'COMPLETA' },
      { nome: 'Raízes São Paulo — Paulista (Express)', cidade: 'São Paulo', uf: 'SP', regiao: 'SUDESTE', tipo: 'REDUZIDA' },
    ],
  });

  // ------------------------------------------------------------------ Produtos (1..10)
  const ano = new Date().getFullYear();
  await prisma.produto.createMany({
    data: [
      { nome: 'Tapioca de Queijo Coalho', categoria: 'TAPIOCA', precoBase: 12.9, descricao: 'Tapioca na chapa com queijo coalho' },
      { nome: 'Tapioca de Carne de Sol com Queijo', categoria: 'TAPIOCA', precoBase: 18.9, descricao: 'Carne de sol desfiada, queijo coalho e manteiga de garrafa' },
      { nome: 'Cuscuz Nordestino com Ovo', categoria: 'CUSCUZ', precoBase: 14.5, descricao: 'Cuscuz de milho com ovo e manteiga' },
      { nome: 'Cuscuz Recheado com Charque', categoria: 'CUSCUZ', precoBase: 22.9, exigeCozinhaCompleta: true, descricao: 'Cuscuz recheado com charque acebolada' },
      { nome: 'Bolo de Macaxeira', categoria: 'BOLO', precoBase: 8.5, descricao: 'Fatia de bolo de macaxeira caseiro' },
      { nome: 'Suco de Cajá 500ml', categoria: 'BEBIDA', precoBase: 9.0 },
      { nome: 'Café Coado na Hora', categoria: 'BEBIDA', precoBase: 5.5 },
      { nome: 'Café da Manhã Sertanejo', categoria: 'COMBO', precoBase: 34.9, exigeCozinhaCompleta: true, descricao: 'Cuscuz, ovo, queijo coalho, macaxeira, café e suco' },
      { nome: 'Canjica Junina', categoria: 'JUNINO', precoBase: 11.0, sazonal: true, disponivelDe: new Date(`${ano}-06-01`), disponivelAte: new Date(`${ano}-07-31`) },
      { nome: 'Pamonha de Milho Verde', categoria: 'JUNINO', precoBase: 9.5, sazonal: true, disponivelDe: new Date(`${ano}-06-01`), disponivelAte: new Date(`${ano}-07-31`) },
    ],
  });

  const cardapio: { unidadeId: number; produtoId: number; precoRegional?: number; estoque: number }[] = [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => ({ unidadeId: 1, produtoId: p, estoque: p === 5 ? 2 : 100 })),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((p) => ({ unidadeId: 2, produtoId: p, estoque: 60, precoRegional: p === 2 ? 19.9 : p === 6 ? 9.5 : undefined })),
    ...[1, 2, 3, 4, 5, 6, 7].map((p) => ({ unidadeId: 3, produtoId: p, estoque: 40, precoRegional: { 1: 15.9, 2: 22.9, 3: 17.9, 5: 10.5, 6: 11.0, 7: 7.0 }[p] })),
  ];
  for (const c of cardapio) {
    await prisma.itemCardapio.create({ data: { unidadeId: c.unidadeId, produtoId: c.produtoId, precoRegional: c.precoRegional ?? null } });
    const est = await prisma.estoque.create({ data: { unidadeId: c.unidadeId, produtoId: c.produtoId, quantidade: c.estoque } });
    await prisma.movimentacaoEstoque.create({ data: { estoqueId: est.id, tipo: 'ENTRADA', quantidade: c.estoque, saldoApos: c.estoque, motivo: 'Carga inicial (seed)' } });
  }

  const usuarios = [
    { nome: 'Administradora da Matriz', email: 'admin@raizes.com', senha: 'Admin@123', perfil: 'ADMIN' as const },
    { nome: 'Gerente Recife', email: 'gerente.recife@raizes.com', senha: 'Gerente@123', perfil: 'GERENTE' as const, unidadeId: 1 },
    { nome: 'Atendente Recife', email: 'atendente.recife@raizes.com', senha: 'Atendente@123', perfil: 'ATENDENTE' as const, unidadeId: 1 },
    { nome: 'Cozinha Recife', email: 'cozinha.recife@raizes.com', senha: 'Cozinha@123', perfil: 'COZINHA' as const, unidadeId: 1 },
    { nome: 'Gerente Salvador', email: 'gerente.salvador@raizes.com', senha: 'Gerente@123', perfil: 'GERENTE' as const, unidadeId: 2 },
    { nome: 'Maria das Dores', email: 'cliente@raizes.com', senha: 'Cliente@123', perfil: 'CLIENTE' as const, telefone: '81999998888', dataNascimento: new Date('1990-06-24') },
    { nome: 'João Sem Fidelidade', email: 'cliente.semfidelidade@raizes.com', senha: 'Cliente@123', perfil: 'CLIENTE' as const },
    { nome: 'Ana Totem', email: 'ana@raizes.com', senha: 'Cliente@123', perfil: 'CLIENTE' as const },
  ];
  for (const u of usuarios) {
    const { senha, ...dados } = u;
    await prisma.usuario.create({ data: { ...dados, senhaHash: hash(senha) } });
  }
  await prisma.consentimento.createMany({
    data: [
      { usuarioId: 6, finalidade: 'FIDELIDADE', aceito: true, versaoTermo: '2026.1', canal: 'APP' },
      { usuarioId: 6, finalidade: 'MARKETING', aceito: true, versaoTermo: '2026.1', canal: 'APP' },
      { usuarioId: 7, finalidade: 'FIDELIDADE', aceito: false, versaoTermo: '2026.1', canal: 'WEB' },
      { usuarioId: 7, finalidade: 'MARKETING', aceito: false, versaoTermo: '2026.1', canal: 'WEB' },
      { usuarioId: 8, finalidade: 'FIDELIDADE', aceito: true, versaoTermo: '2026.1', canal: 'TOTEM' },
      { usuarioId: 8, finalidade: 'MARKETING', aceito: false, versaoTermo: '2026.1', canal: 'TOTEM' },
    ],
  });
  await prisma.contaFidelidade.create({ data: { usuarioId: 6, saldoPontos: 500 } });
  await prisma.transacaoFidelidade.create({ data: { usuarioId: 6, tipo: 'ACUMULO', pontos: 500, descricao: 'Bônus de boas-vindas (seed)' } });
  await prisma.contaFidelidade.create({ data: { usuarioId: 8, saldoPontos: 0 } });

  const agora = Date.now();
  await prisma.promocao.createMany({
    data: [
      { nome: 'Cuscuz da Semana — 10% na rede', percentual: 10, produtoId: 3, inicio: new Date(agora - 30 * DIA), fim: new Date(agora + 365 * DIA) },
      { nome: 'Autoatendimento no Totem — 5%', percentual: 5, canal: 'TOTEM', inicio: new Date(agora - 30 * DIA), fim: new Date(agora + 365 * DIA) },
      { nome: 'São João Raízes — 15% nos juninos', percentual: 15, produtoId: 9, inicio: new Date(`${ano}-06-01`), fim: new Date(`${ano}-07-31`) },
    ],
  });

  const canais: CanalPedido[] = ['APP', 'TOTEM', 'BALCAO', 'PICKUP', 'WEB'];
  const finais: StatusPedido[] = ['ENTREGUE', 'ENTREGUE', 'ENTREGUE', 'PRONTO'];
  const precos: Record<number, number> = { 1: 12.9, 2: 18.9, 3: 14.5, 5: 8.5, 6: 9.0, 7: 5.5 };
  let semente = 42;
  const aleatorio = (n: number) => ((semente = (semente * 9301 + 49297) % 233280) / 233280) * n; // determinístico
  for (let i = 0; i < 36; i++) {
    const unidadeId = (i % 3) + 1;
    const canal = canais[i % canais.length];
    const produtos = [1, 2, 3, 5, 6, 7].filter(() => aleatorio(1) > 0.55).slice(0, 3);
    if (!produtos.length) produtos.push(7);
    const itens = produtos.map((p) => ({ produtoId: p, quantidade: 1 + Math.floor(aleatorio(2)), preco: precos[p] }));
    const total = Math.round(itens.reduce((s, x) => s + x.preco * x.quantidade, 0) * 100) / 100;
    const criadoEm = new Date(agora - (1 + Math.floor(aleatorio(29))) * DIA);
    const clienteId = canal === 'BALCAO' ? null : [6, 8][i % 2];
    await prisma.pedido.create({
      data: {
        unidadeId,
        clienteId,
        operadorId: canal === 'BALCAO' ? 3 : null,
        canalPedido: canal,
        status: finais[i % finais.length],
        formaPagamento: i % 2 ? 'PIX' : 'CARTAO_CREDITO',
        subtotal: total,
        total,
        createdAt: criadoEm,
        itens: { create: itens.map((x) => ({ produtoId: x.produtoId, quantidade: x.quantidade, precoUnitario: x.preco, subtotal: Math.round(x.preco * x.quantidade * 100) / 100 })) },
        pagamentos: { create: { forma: i % 2 ? 'PIX' : 'CARTAO_CREDITO', valor: total, status: 'APROVADO', transacaoExternaId: `seed_tx_${i + 1}`, createdAt: criadoEm } },
        historico: { create: [{ de: null, para: 'AGUARDANDO_PAGAMENTO', createdAt: criadoEm }, { de: 'AGUARDANDO_PAGAMENTO', para: 'PAGO', createdAt: criadoEm }] },
      },
    });
  }

  const contagem = {
    unidades: await prisma.unidade.count(),
    produtos: await prisma.produto.count(),
    usuarios: await prisma.usuario.count(),
    pedidosHistoricos: await prisma.pedido.count(),
  };
  console.log('Seed concluído:', contagem);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
