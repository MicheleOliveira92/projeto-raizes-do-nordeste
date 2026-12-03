import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiResponse } from '@nestjs/swagger';

export class DetalheErroDto {
  @ApiPropertyOptional({ example: 'itens[0].quantidade' }) field?: string;
  @ApiProperty({ example: 'Disponível: 1' }) issue: string;
}

export class ErroPadraoDto {
  @ApiProperty({ example: 'ESTOQUE_INSUFICIENTE' }) error: string;
  @ApiProperty({ example: 'Não há quantidade suficiente para um ou mais itens.' }) message: string;
  @ApiProperty({ type: [DetalheErroDto] }) details: DetalheErroDto[];
  @ApiProperty({ example: '2026-11-24T12:00:00.000Z' }) timestamp: string;
  @ApiProperty({ example: '/pedidos' }) path: string;
  @ApiPropertyOptional({ example: '1b4e28ba-2fa1-11d2-883f-0016d3cca427' }) requestId?: string;
}

const DESCRICOES: Record<number, string> = {
  400: 'Requisição malformada',
  401: 'Não autenticado (token ausente/inválido)',
  403: 'Perfil sem permissão',
  404: 'Recurso não encontrado',
  409: 'Conflito com regra de negócio',
  422: 'Dados inválidos',
  429: 'Limite de requisições excedido',
  503: 'Serviço externo indisponível',
};

/** Documenta no Swagger as respostas de erro (todas no formato padrão). */
export function ApiErros(...codigos: number[]) {
  return applyDecorators(...codigos.map((status) => ApiResponse({ status, description: DESCRICOES[status], type: ErroPadraoDto })));
}
