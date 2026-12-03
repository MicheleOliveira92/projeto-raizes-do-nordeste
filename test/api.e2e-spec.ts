import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/configurar-app';

describe('API Raízes do Nordeste (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  let pedidoId: number;

  const login = async (email: string, senha: string) => {
    const r = await request(app.getHttpServer()).post('/auth/login').send({ email, senha });
    return r.body.accessToken as string;
  };
  const auth = (perfil: string) => ({ Authorization: `Bearer ${tokens[perfil]}` });
  const esperarErroPadrao = (body: Record<string, unknown>, codigo: string) => {
    expect(body).toEqual(expect.objectContaining({ error: codigo, message: expect.any(String), details: expect.any(Array), timestamp: expect.any(String), path: expect.any(String) }));
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    http = request(app.getHttpServer());
    tokens.cliente = await login('cliente@raizes.com', 'Cliente@123');
    tokens.semFidelidade = await login('cliente.semfidelidade@raizes.com', 'Cliente@123');
    tokens.atendente = await login('atendente.recife@raizes.com', 'Atendente@123');
    tokens.cozinha = await login('cozinha.recife@raizes.com', 'Cozinha@123');
    tokens.gerente = await login('gerente.recife@raizes.com', 'Gerente@123');
    tokens.gerenteSalvador = await login('gerente.salvador@raizes.com', 'Gerente@123');
    tokens.admin = await login('admin@raizes.com', 'Admin@123');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Autenticação e autorização', () => {
    it('T01 — login válido retorna token JWT', async () => {
      const r = await http.post('/auth/login').send({ email: 'cliente@raizes.com', senha: 'Cliente@123' }).expect(200);
      expect(r.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 3600, user: { perfil: 'CLIENTE' } });
      expect(r.body.accessToken.split('.')).toHaveLength(3);
      expect(r.body.user).not.toHaveProperty('senhaHash');
    });

    it('T02 — login com senha errada → 401 CREDENCIAIS_INVALIDAS', async () => {
      const r = await http.post('/auth/login').send({ email: 'cliente@raizes.com', senha: 'errada123' }).expect(401);
      esperarErroPadrao(r.body, 'CREDENCIAIS_INVALIDAS');
    });

    it('T03 — acesso sem token → 401 NAO_AUTENTICADO', async () => {
      const r = await http.get('/pedidos').expect(401);
      esperarErroPadrao(r.body, 'NAO_AUTENTICADO');
    });

    it('T04 — CLIENTE tentando cadastrar produto → 403 ACESSO_NEGADO', async () => {
      const r = await http.post('/produtos').set(auth('cliente')).send({ nome: 'X', categoria: 'X', precoBase: 1 }).expect(403);
      esperarErroPadrao(r.body, 'ACESSO_NEGADO');
    });

    it('T05 — gerente de outra unidade não movimenta estoque de Recife → 403', async () => {
      const r = await http.post('/estoque/movimentacoes').set(auth('gerenteSalvador')).send({ unidadeId: 1, produtoId: 1, tipo: 'ENTRADA', quantidade: 5 }).expect(403);
      esperarErroPadrao(r.body, 'ACESSO_NEGADO');
    });
  });

  describe('Cadastro e LGPD', () => {
    it('T06 — cadastro de cliente registra consentimentos e não devolve a senha', async () => {
      const r = await http.post('/auth/registrar').send({ nome: 'Novo Cliente', email: 'novo@exemplo.com', senha: 'Senha@123', consentimentos: { fidelidade: true, marketing: false } }).expect(201);
      expect(r.body).toMatchObject({ perfil: 'CLIENTE', consentimentos: { fidelidade: true, marketing: false } });
      expect(JSON.stringify(r.body)).not.toMatch(/senha/i);
    });

    it('T07 — e-mail inválido e senha fraca → 422 VALIDACAO com detalhes por campo', async () => {
      const r = await http.post('/auth/registrar').send({ nome: 'X', email: 'nao-e-email', senha: '123', consentimentos: { fidelidade: true, marketing: false } }).expect(422);
      esperarErroPadrao(r.body, 'VALIDACAO');
      const campos = r.body.details.map((d: { field: string }) => d.field);
      expect(campos).toEqual(expect.arrayContaining(['email', 'senha']));
    });

    it('T08 — data de nascimento sem consentimento de marketing → 422 (minimização)', async () => {
      const r = await http.post('/auth/registrar').send({ nome: 'Y', email: 'y@exemplo.com', senha: 'Senha@123', dataNascimento: '2000-01-01', consentimentos: { fidelidade: false, marketing: false } }).expect(422);
      esperarErroPadrao(r.body, 'CONSENTIMENTO_NECESSARIO');
    });

    it('T09 — campo extra "perfil" no cadastro é rejeitado (proteção contra mass assignment)', async () => {
      const r = await http.post('/auth/registrar').send({ nome: 'Z', email: 'z@exemplo.com', senha: 'Senha@123', perfil: 'ADMIN', consentimentos: { fidelidade: false, marketing: false } }).expect(422);
      expect(r.body.details[0].field).toBe('perfil');
    });

    it('T10 — listagem administrativa mascara e-mail', async () => {
      const r = await http.get('/usuarios?perfil=CLIENTE').set(auth('admin')).expect(200);
      expect(r.body.data[0].email).toMatch(/^\w{2}\*\*\*@/);
    });
  });

  describe('Cardápio por unidade', () => {
    it('T11 — cardápio da unidade reduzida indica itens que exigem cozinha completa', async () => {
      const r = await http.get('/unidades/3/cardapio').expect(200);
      const charque = r.body.itens.find((i: { produtoId: number }) => i.produtoId === 4);
      expect(charque).toMatchObject({ disponivel: false, motivoIndisponibilidade: 'EXIGE_COZINHA_COMPLETA' });
      expect(r.body.itens[0]).not.toHaveProperty('quantidade'); // não expõe saldo exato ao público
    });

    it('T12 — unidade inexistente → 404', async () => {
      const r = await http.get('/unidades/999/cardapio').expect(404);
      esperarErroPadrao(r.body, 'UNIDADE_NAO_ENCONTRADA');
    });
  });

  describe('Pedidos (fluxo crítico)', () => {
    it('T13 — pedido válido → 201 AGUARDANDO_PAGAMENTO com canalPedido, promoção e total', async () => {
      const r = await http
        .post('/pedidos')
        .set(auth('cliente'))
        .set('Idempotency-Key', 'e2e-pedido-0001')
        .send({ unidadeId: 1, canalPedido: 'APP', itens: [{ produtoId: 1, quantidade: 2 }, { produtoId: 3, quantidade: 1 }], formaPagamento: 'PIX' })
        .expect(201);
      expect(r.body).toMatchObject({ canalPedido: 'APP', status: 'AGUARDANDO_PAGAMENTO', subtotal: 40.3, descontoPromocao: 1.45, total: 38.85 });
      pedidoId = r.body.id;
    });

    it('T14 — mesma Idempotency-Key devolve o mesmo pedido (200) sem duplicar nem baixar estoque de novo', async () => {
      const antes = await http.get('/estoque?unidadeId=1&limit=20').set(auth('gerente'));
      const r = await http
        .post('/pedidos')
        .set(auth('cliente'))
        .set('Idempotency-Key', 'e2e-pedido-0001')
        .send({ unidadeId: 1, canalPedido: 'APP', itens: [{ produtoId: 1, quantidade: 2 }, { produtoId: 3, quantidade: 1 }], formaPagamento: 'PIX' })
        .expect(200);
      expect(r.headers['idempotent-replayed']).toBe('true');
      expect(r.body.id).toBe(pedidoId);
      const depois = await http.get('/estoque?unidadeId=1&limit=20').set(auth('gerente'));
      expect(depois.body.data).toEqual(antes.body.data);
    });

    it('T15 — pedido sem canalPedido → 422', async () => {
      const r = await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, itens: [{ produtoId: 1, quantidade: 1 }], formaPagamento: 'PIX' }).expect(422);
      expect(r.body.details.some((d: { field: string }) => d.field === 'canalPedido')).toBe(true);
    });

    it('T16 — quantidade negativa → 422', async () => {
      const r = await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, canalPedido: 'APP', itens: [{ produtoId: 1, quantidade: -2 }], formaPagamento: 'PIX' }).expect(422);
      expect(r.body.details[0].field).toBe('itens[0].quantidade');
    });

    it('T17 — produto inexistente → 404 PRODUTO_NAO_ENCONTRADO', async () => {
      const r = await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, canalPedido: 'APP', itens: [{ produtoId: 9999, quantidade: 1 }], formaPagamento: 'PIX' }).expect(404);
      esperarErroPadrao(r.body, 'PRODUTO_NAO_ENCONTRADO');
    });

    it('T18 — estoque insuficiente → 409 ESTOQUE_INSUFICIENTE com saldo disponível', async () => {
      const r = await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, canalPedido: 'APP', itens: [{ produtoId: 5, quantidade: 10 }], formaPagamento: 'PIX' }).expect(409);
      esperarErroPadrao(r.body, 'ESTOQUE_INSUFICIENTE');
      expect(r.body.details[0].issue).toMatch(/disponível: 2/);
    });

    it('T19 — produto fora da temporada (junino) → 409 PRODUTO_INDISPONIVEL', async () => {
      const r = await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, canalPedido: 'APP', itens: [{ produtoId: 9, quantidade: 1 }], formaPagamento: 'PIX' });
      const mes = new Date().getMonth() + 1;
      if (mes === 6 || mes === 7) return; // em junho/julho o produto está na temporada
      expect(r.status).toBe(409);
      expect(r.body.details[0].issue).toMatch(/FORA_DA_TEMPORADA/);
    });

    it('T20 — cliente não pode usar o canal BALCAO → 403', async () => {
      await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, canalPedido: 'BALCAO', itens: [{ produtoId: 1, quantidade: 1 }], formaPagamento: 'PIX' }).expect(403);
    });

    it('T21 — filtro por canal: GET /pedidos?canalPedido=APP retorna só pedidos do APP', async () => {
      const r = await http.get('/pedidos?canalPedido=APP').set(auth('admin')).expect(200);
      expect(r.body.data.length).toBeGreaterThan(0);
      expect(r.body.data.every((p: { canalPedido: string }) => p.canalPedido === 'APP')).toBe(true);
      await http.get('/pedidos?canalPedido=FAX').set(auth('admin')).expect(422);
    });
  });

  describe('Pagamento (mock) e status', () => {
    it('T22 — pagamento recusado → pedido PAGAMENTO_RECUSADO com mensagem', async () => {
      const r = await http.post('/pagamentos').set(auth('cliente')).send({ pedidoId, simulacao: 'RECUSAR' }).expect(201);
      expect(r.body.pagamento).toMatchObject({ status: 'RECUSADO', motivoRecusa: expect.stringMatching(/saldo insuficiente/) });
      expect(r.body.pedido.status).toBe('PAGAMENTO_RECUSADO');
      expect(r.body.mensagem).toMatch(/recusado/i);
    });

    it('T23 — nova tentativa aprovada → pedido PAGO e pontos creditados', async () => {
      const saldoAntes = (await http.get('/fidelidade/saldo').set(auth('cliente'))).body.saldoPontos;
      const r = await http.post('/pagamentos').set(auth('cliente')).send({ pedidoId }).expect(201);
      expect(r.body.pagamento.status).toBe('APROVADO');
      expect(r.body.pedido.status).toBe('PAGO');
      const saldoDepois = (await http.get('/fidelidade/saldo').set(auth('cliente'))).body.saldoPontos;
      expect(saldoDepois - saldoAntes).toBe(38); // R$ 38,85 → 38 pontos
    });

    it('T24 — pagar pedido já pago → 409 PEDIDO_JA_PAGO', async () => {
      const r = await http.post('/pagamentos').set(auth('cliente')).send({ pedidoId }).expect(409);
      esperarErroPadrao(r.body, 'PEDIDO_JA_PAGO');
    });

    it('T25 — cozinha avança EM_PREPARO → PRONTO; atendente entrega', async () => {
      await http.patch(`/pedidos/${pedidoId}/status`).set(auth('cozinha')).send({ status: 'EM_PREPARO' }).expect(200);
      await http.patch(`/pedidos/${pedidoId}/status`).set(auth('cozinha')).send({ status: 'PRONTO' }).expect(200);
      const r = await http.patch(`/pedidos/${pedidoId}/status`).set(auth('atendente')).send({ status: 'ENTREGUE' }).expect(200);
      expect(r.body.status).toBe('ENTREGUE');
      const h = await http.get(`/pedidos/${pedidoId}/historico`).set(auth('cliente')).expect(200);
      expect(h.body.map((x: { para: string }) => x.para)).toEqual(['AGUARDANDO_PAGAMENTO', 'PAGAMENTO_RECUSADO', 'PAGO', 'EM_PREPARO', 'PRONTO', 'ENTREGUE']);
    });

    it('T26 — transição inválida (ENTREGUE → EM_PREPARO) → 409', async () => {
      const r = await http.patch(`/pedidos/${pedidoId}/status`).set(auth('gerente')).send({ status: 'EM_PREPARO' }).expect(409);
      esperarErroPadrao(r.body, 'TRANSICAO_STATUS_INVALIDA');
    });

    it('T27 — gateway indisponível → 503, pagamento ERRO e pedido continua aguardando', async () => {
      const p = await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, canalPedido: 'TOTEM', itens: [{ produtoId: 7, quantidade: 1 }], formaPagamento: 'CARTAO_DEBITO' }).expect(201);
      const r = await http.post('/pagamentos').set(auth('cliente')).send({ pedidoId: p.body.id, simulacao: 'INDISPONIVEL' }).expect(503);
      esperarErroPadrao(r.body, 'GATEWAY_INDISPONIVEL');
      const pag = await http.get(`/pedidos/${p.body.id}/pagamentos`).set(auth('cliente')).expect(200);
      expect(pag.body[0]).toMatchObject({ status: 'ERRO', tentativas: 3 });
      expect((await http.get(`/pedidos/${p.body.id}`).set(auth('cliente'))).body.status).toBe('AGUARDANDO_PAGAMENTO');
    });

    it('T28 — PIX pendente confirmado via webhook (idempotente)', async () => {
      const p = await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, canalPedido: 'PICKUP', itens: [{ produtoId: 6, quantidade: 1 }], formaPagamento: 'PIX' }).expect(201);
      const r = await http.post('/pagamentos').set(auth('cliente')).send({ pedidoId: p.body.id, simulacao: 'PENDENTE' }).expect(201);
      expect(r.body.pagamento.status).toBe('PENDENTE');
      const tx = r.body.pagamento.transacaoExternaId;
      await http.post('/pagamentos/webhook').send({ transacaoId: tx, status: 'APROVADO' }).expect(401);
      await http.post('/pagamentos/webhook').set('X-Webhook-Secret', process.env.PAYMENT_WEBHOOK_SECRET!).send({ transacaoId: tx, status: 'APROVADO' }).expect(200, { recebido: true, processado: true });
      const repetido = await http.post('/pagamentos/webhook').set('X-Webhook-Secret', process.env.PAYMENT_WEBHOOK_SECRET!).send({ transacaoId: tx, status: 'APROVADO' }).expect(200);
      expect(repetido.body.processado).toBe(false);
      expect((await http.get(`/pedidos/${p.body.id}`).set(auth('cliente'))).body.status).toBe('PAGO');
    });
  });

  describe('Cancelamento, fidelidade e estoque', () => {
    it('T29 — resgate de pontos e cancelamento devolvem pontos e estoque', async () => {
      const saldo0 = (await http.get('/fidelidade/saldo').set(auth('cliente'))).body.saldoPontos;
      const p = await http.post('/pedidos').set(auth('cliente')).send({ unidadeId: 1, canalPedido: 'APP', itens: [{ produtoId: 2, quantidade: 2 }], formaPagamento: 'PIX', pontosResgatar: 100 }).expect(201);
      expect(p.body).toMatchObject({ descontoPontos: 10, total: 27.8 });
      expect((await http.get('/fidelidade/saldo').set(auth('cliente'))).body.saldoPontos).toBe(saldo0 - 100);
      const c = await http.post(`/pedidos/${p.body.id}/cancelamento`).set(auth('cliente')).send({}).expect(200);
      expect(c.body.status).toBe('CANCELADO');
      expect((await http.get('/fidelidade/saldo').set(auth('cliente'))).body.saldoPontos).toBe(saldo0);
    });

    it('T30 — cliente sem consentimento não resgata pontos → 409 CONSENTIMENTO_NECESSARIO', async () => {
      const r = await http.post('/pedidos').set(auth('semFidelidade')).send({ unidadeId: 1, canalPedido: 'WEB', itens: [{ produtoId: 2, quantidade: 2 }], formaPagamento: 'PIX', pontosResgatar: 100 }).expect(409);
      esperarErroPadrao(r.body, 'CONSENTIMENTO_NECESSARIO');
    });

    it('T31 — movimentação de estoque (entrada) e saída maior que o saldo → 409', async () => {
      const e = await http.post('/estoque/movimentacoes').set(auth('gerente')).send({ unidadeId: 1, produtoId: 5, tipo: 'ENTRADA', quantidade: 3, motivo: 'Fornada' }).expect(201);
      expect(e.body).toMatchObject({ saldoAnterior: 2, saldoAtual: 5 });
      await http.post('/estoque/movimentacoes').set(auth('gerente')).send({ unidadeId: 1, produtoId: 5, tipo: 'SAIDA', quantidade: 50 }).expect(409);
    });
  });

  describe('Auditoria e relatórios', () => {
    it('T32 — criação e mudança de status do pedido geram registros de auditoria', async () => {
      const r = await http.get(`/auditoria?entidade=Pedido&entidadeId=${pedidoId}`).set(auth('admin')).expect(200);
      const acoes = r.body.data.map((l: { acao: string }) => l.acao);
      expect(acoes).toEqual(expect.arrayContaining(['PEDIDO_CRIADO', 'PEDIDO_STATUS_ALTERADO']));
      expect(r.body.data[0]).toHaveProperty('requestId');
    });

    it('T33 — relatório de vendas por canal (matriz)', async () => {
      const hoje = new Date().toISOString().slice(0, 10);
      const r = await http.get(`/relatorios/vendas?dataInicio=2020-01-01&dataFim=${hoje}&agruparPor=canal`).set(auth('admin')).expect(200);
      expect(r.body.escopo).toBe('rede');
      expect(r.body.linhas.map((l: { chave: string }) => l.chave)).toEqual(expect.arrayContaining(['APP', 'TOTEM', 'BALCAO']));
    });

    it('T34 — gerente vê relatório apenas da própria unidade', async () => {
      const r = await http.get('/relatorios/vendas?dataInicio=2020-01-01&dataFim=2099-12-31').set(auth('gerente')).expect(200);
      expect(r.body.escopo).toBe('unidade 1');
      expect(r.body.linhas).toHaveLength(1);
    });

    it('T35 — titular exporta e depois anonimiza os próprios dados; token deixa de valer', async () => {
      await http.post('/auth/registrar').send({ nome: 'Titular Teste', email: 'titular@exemplo.com', senha: 'Senha@123', consentimentos: { fidelidade: true, marketing: false } }).expect(201);
      const t = await login('titular@exemplo.com', 'Senha@123');
      const dados = await http.get('/usuarios/me/dados').set({ Authorization: `Bearer ${t}` }).expect(200);
      expect(dados.body.titular.email).toBe('titular@exemplo.com');
      await http.delete('/usuarios/me').set({ Authorization: `Bearer ${t}` }).expect(204);
      await http.get('/auth/me').set({ Authorization: `Bearer ${t}` }).expect(401);
    });
  });
});
