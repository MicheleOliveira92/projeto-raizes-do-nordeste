import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString, Length, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { TipoUnidade } from '../../domain/comum/enums';
import { PaginacaoDto, ParaBooleano } from './comum.dto';

const REGIOES = ['NORDESTE', 'NORTE', 'CENTRO-OESTE', 'SUDESTE', 'SUL'];

export class CriarUnidadeDto {
  @ApiProperty({ example: 'Raízes Boa Viagem' }) @IsString() @IsNotEmpty() @MaxLength(120) nome: string;
  @ApiProperty({ example: 'Recife' }) @IsString() @IsNotEmpty() @MaxLength(80) cidade: string;
  @ApiProperty({ example: 'PE' }) @IsString() @Length(2, 2) uf: string;
  @ApiProperty({ example: 'NORDESTE', enum: REGIOES }) @IsIn(REGIOES) regiao: string;
  @ApiProperty({ enum: TipoUnidade, example: 'COMPLETA' }) @IsEnum(TipoUnidade) tipo: TipoUnidade;
}

export class FiltroUnidadesDto extends PaginacaoDto {
  @ApiPropertyOptional({ example: 'PE' }) @IsOptional() @IsString() @Length(2, 2) uf?: string;
  @ApiPropertyOptional({ enum: REGIOES }) @IsOptional() @IsIn(REGIOES) regiao?: string;
}

export class FiltroCardapioDto {
  @ApiPropertyOptional({ example: 'TAPIOCA' }) @IsOptional() @IsString() categoria?: string;
  @ApiPropertyOptional({ example: true }) @IsOptional() @ParaBooleano() @IsBoolean() apenasDisponiveis?: boolean;
}

export class ItemCardapioDto {
  @ApiPropertyOptional({ example: 14.9, nullable: true, description: 'Preço praticado na unidade; null = usa o preço base' })
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive()
  precoRegional?: number | null;

  @ApiProperty({ example: true }) @IsBoolean() ativo: boolean;
}

export class CriarProdutoDto {
  @ApiProperty({ example: 'Tapioca de Carne de Sol com Queijo Coalho' }) @IsString() @IsNotEmpty() @MaxLength(120) nome: string;
  @ApiPropertyOptional({ example: 'Tapioca recheada com carne de sol desfiada e queijo coalho' }) @IsOptional() @IsString() @MaxLength(500) descricao?: string;
  @ApiProperty({ example: 'TAPIOCA' }) @IsString() @IsNotEmpty() @MaxLength(40) categoria: string;
  @ApiProperty({ example: 18.9 }) @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() @Max(9999) precoBase: number;
  @ApiPropertyOptional({ example: false }) @IsOptional() @IsBoolean() exigeCozinhaCompleta?: boolean;
  @ApiPropertyOptional({ example: false }) @IsOptional() @IsBoolean() sazonal?: boolean;
  @ApiPropertyOptional({ example: '2026-06-01' }) @IsOptional() @IsDateString({ strict: true }) disponivelDe?: string;
  @ApiPropertyOptional({ example: '2026-07-31' }) @IsOptional() @IsDateString({ strict: true }) disponivelAte?: string;
  @ApiPropertyOptional({ example: true }) @IsOptional() @IsBoolean() ativo?: boolean;
}

export class AtualizarProdutoDto extends PartialType(CriarProdutoDto) {}

export class FiltroProdutosDto extends PaginacaoDto {
  @ApiPropertyOptional({ example: 'CUSCUZ' }) @IsOptional() @IsString() categoria?: string;
  @ApiPropertyOptional() @IsOptional() @ParaBooleano() @IsBoolean() ativo?: boolean;
  @ApiPropertyOptional({ example: 'tapioca' }) @IsOptional() @IsString() @MaxLength(60) busca?: string;
}

export class FiltroEstoqueDto extends PaginacaoDto {
  @ApiProperty({ example: 1 }) @Type(() => Number) @IsPositive() unidadeId: number;
  @ApiPropertyOptional({ description: 'Somente itens abaixo do estoque mínimo (5)' }) @IsOptional() @ParaBooleano() @IsBoolean() apenasBaixo?: boolean;
}

export class FiltroMovimentacoesDto extends PaginacaoDto {
  @ApiProperty({ example: 1 }) @Type(() => Number) @IsPositive() unidadeId: number;
  @ApiPropertyOptional({ example: 1 }) @IsOptional() @Type(() => Number) @IsPositive() produtoId?: number;
}

export class MovimentacaoEstoqueDto {
  @ApiProperty({ example: 1 }) @IsPositive() unidadeId: number;
  @ApiProperty({ example: 1 }) @IsPositive() produtoId: number;
  @ApiProperty({ enum: ['ENTRADA', 'SAIDA', 'AJUSTE'], example: 'ENTRADA', description: 'AJUSTE define o saldo (inventário)' })
  @IsIn(['ENTRADA', 'SAIDA', 'AJUSTE'])
  tipo: 'ENTRADA' | 'SAIDA' | 'AJUSTE';
  @ApiProperty({ example: 20, minimum: 0 }) @IsInt({ message: 'quantidade deve ser um número inteiro' }) @Min(0, { message: 'quantidade não pode ser negativa' }) @Max(10000) quantidade: number;
  @ApiPropertyOptional({ example: 'Recebimento do fornecedor NF 1234' }) @IsOptional() @IsString() @MaxLength(200) motivo?: string;
}
