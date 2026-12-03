-- Restrições de integridade que o Prisma não expressa no schema.
-- Garantem as regras no banco mesmo se outra aplicação gravar dados.

-- Estoque nunca fica negativo (proteção contra venda sem saldo / concorrência)
ALTER TABLE "estoques" ADD CONSTRAINT "ck_estoque_quantidade_nao_negativa" CHECK ("quantidade" >= 0);

-- Movimentações e itens sempre com quantidade positiva
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "ck_movimentacao_quantidade_positiva" CHECK ("quantidade" > 0);
ALTER TABLE "itens_pedido" ADD CONSTRAINT "ck_item_quantidade_positiva" CHECK ("quantidade" > 0);

-- Valores monetários coerentes
ALTER TABLE "produtos" ADD CONSTRAINT "ck_produto_preco_positivo" CHECK ("preco_base" > 0);
ALTER TABLE "pedidos" ADD CONSTRAINT "ck_pedido_total_nao_negativo" CHECK ("total" >= 0);
ALTER TABLE "pagamentos" ADD CONSTRAINT "ck_pagamento_valor_nao_negativo" CHECK ("valor" >= 0);

-- Saldo de pontos nunca negativo
ALTER TABLE "contas_fidelidade" ADD CONSTRAINT "ck_saldo_pontos_nao_negativo" CHECK ("saldo_pontos" >= 0);

-- Percentual de promoção entre 0 e 100
ALTER TABLE "promocoes" ADD CONSTRAINT "ck_promocao_percentual" CHECK ("percentual" > 0 AND "percentual" <= 100);

-- No máximo um pagamento APROVADO por pedido (evita cobrança duplicada)
CREATE UNIQUE INDEX "ux_pagamento_aprovado_por_pedido" ON "pagamentos" ("pedido_id") WHERE "status" = 'APROVADO';
