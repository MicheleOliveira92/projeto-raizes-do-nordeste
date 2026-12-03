import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsPositive, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { CanalPedido, FormaPagamento, StatusPedido } from '../../domain/comum/enums';
import { PaginacaoDto } from './comum.dto';

const msgCanal = { message: `canalPedido deve ser um dos valores: ${Object.values(CanalPedido).join(', ')}` };

export class ItemPedidoDto {
  @ApiProperty({ example: 1 }) @IsInt() @IsPositive() produtoId: number;
  @ApiProperty({ example: 2, minimum: 1, maximum: 50 })
  @IsInt({ message: 'quantidade deve ser um número inteiro' }) @Min(1, { message: 'quantidade deve ser no mínimo 1' }) @Max(50)
  quantidade: number;
}

export class CriarPedidoDto {
  @ApiProperty({ example: 1 }) @IsInt() @IsPositive() unidadeId: number;

  @ApiProperty({ enum: CanalPedido, example: 'APP', description: 'Canal de origem (obrigatório) — rastreabilidade multicanal' })
  @IsNotEmpty({ message: 'canalPedido é obrigatório' }) @IsEnum(CanalPedido, msgCanal)
  canalPedido: CanalPedido;

  @ApiPropertyOptional({ example: 3, description: 'Somente para pedidos registrados por funcionário (balcão). Cliente usa o próprio id.' })
  @IsOptional() @IsInt() @IsPositive()
  clienteId?: number;

  @ApiProperty({ type: [ItemPedidoDto] })
  @IsArray() @ArrayMinSize(1, { message: 'itens deve conter ao menos 1 produto' }) @ArrayMaxSize(30)
  @ValidateNested({ each: true }) @Type(() => ItemPedidoDto)
  itens: ItemPedidoDto[];

  @ApiProperty({ enum: FormaPagamento, example: 'PIX' }) @IsEnum(FormaPagamento) formaPagamento: FormaPagamento;

  @ApiPropertyOptional({ example: 100, description: 'Pontos de fidelidade a resgatar (10 pontos = R$ 1,00; mínimo 100)' })
  @IsOptional() @IsInt() @Min(0)
  pontosResgatar?: number;

  @ApiPropertyOptional({ example: 'Sem cebola' }) @IsOptional() @IsString() @MaxLength(300) observacao?: string;
}

export class FiltroPedidosDto extends PaginacaoDto {
  @ApiPropertyOptional({ enum: CanalPedido }) @IsOptional() @IsEnum(CanalPedido, msgCanal) canalPedido?: CanalPedido;
  @ApiPropertyOptional({ enum: StatusPedido }) @IsOptional() @IsEnum(StatusPedido) status?: StatusPedido;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() unidadeId?: number;
  @ApiPropertyOptional({ example: '2026-11-01' }) @IsOptional() @IsDateString({ strict: true }) dataInicio?: string;
  @ApiPropertyOptional({ example: '2026-11-30' }) @IsOptional() @IsDateString({ strict: true }) dataFim?: string;
}

export class AtualizarStatusDto {
  @ApiProperty({ enum: ['EM_PREPARO', 'PRONTO', 'ENTREGUE'], example: 'EM_PREPARO' })
  @IsEnum(StatusPedido)
  status: StatusPedido;
  @ApiPropertyOptional({ example: 'Iniciado preparo' }) @IsOptional() @IsString() @MaxLength(200) motivo?: string;
}

export class CancelarPedidoDto {
  @ApiPropertyOptional({ example: 'Cliente desistiu', description: 'Obrigatório quando o cancelamento é feito por funcionário' })
  @IsOptional() @IsString() @MaxLength(200)
  motivo?: string;
}

export class SolicitarPagamentoDto {
  @ApiProperty({ example: 1 }) @IsInt() @IsPositive() pedidoId: number;
  @ApiPropertyOptional({ enum: FormaPagamento, description: 'Se omitido, usa a forma escolhida no pedido' })
  @IsOptional() @IsEnum(FormaPagamento) formaPagamento?: FormaPagamento;
  @ApiPropertyOptional({
    enum: ['APROVAR', 'RECUSAR', 'PENDENTE', 'INDISPONIVEL'],
    description: 'SOMENTE MOCK: força o resultado do gateway simulado para testes. Padrão: APROVAR.',
  })
  @IsOptional() @IsIn(['APROVAR', 'RECUSAR', 'PENDENTE', 'INDISPONIVEL'])
  simulacao?: 'APROVAR' | 'RECUSAR' | 'PENDENTE' | 'INDISPONIVEL';
}

export class WebhookPagamentoDto {
  @ApiProperty({ example: 'mock_tx_2f1c...' }) @IsString() @IsNotEmpty() @MaxLength(80) transacaoId: string;
  @ApiProperty({ enum: ['APROVADO', 'RECUSADO'] }) @IsIn(['APROVADO', 'RECUSADO']) status: 'APROVADO' | 'RECUSADO';
  @ApiPropertyOptional({ example: 'PIX expirado' }) @IsOptional() @IsString() @MaxLength(200) motivo?: string;
}

export class FiltroVendasDto {
  @ApiProperty({ example: '2026-11-01' }) @IsDateString({ strict: true }) dataInicio: string;
  @ApiProperty({ example: '2026-11-30' }) @IsDateString({ strict: true }) dataFim: string;
  @ApiPropertyOptional({ enum: ['unidade', 'regiao', 'canal', 'produto'], default: 'unidade' })
  @IsOptional() @IsIn(['unidade', 'regiao', 'canal', 'produto'])
  agruparPor: 'unidade' | 'regiao' | 'canal' | 'produto' = 'unidade';
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() unidadeId?: number;
}

export class FiltroAuditoriaDto extends PaginacaoDto {
  @ApiPropertyOptional({ example: 'PEDIDO_CRIADO' }) @IsOptional() @IsString() acao?: string;
  @ApiPropertyOptional({ example: 'Pedido' }) @IsOptional() @IsString() entidade?: string;
  @ApiPropertyOptional({ example: '1' }) @IsOptional() @IsString() entidadeId?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() usuarioId?: number;
}
