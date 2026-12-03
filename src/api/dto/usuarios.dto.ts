import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Perfil } from '../../domain/comum/enums';
import { PaginacaoDto } from './comum.dto';

export class CriarFuncionarioDto {
  @ApiProperty({ example: 'José Atendente' }) @IsString() @IsNotEmpty() @MaxLength(120) nome: string;
  @ApiProperty({ example: 'jose@raizes.com' }) @IsEmail() email: string;
  @ApiProperty({ example: 'Senha@123' })
  @IsString() @MinLength(8) @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, { message: 'senha deve conter letras e números' })
  senha: string;
  @ApiProperty({ enum: Perfil, example: 'ATENDENTE' }) @IsEnum(Perfil) perfil: Perfil;
  @ApiPropertyOptional({ example: 1, description: 'Obrigatório para ATENDENTE, COZINHA e GERENTE' })
  @IsOptional() @IsInt() unidadeId?: number;
}

export class FiltroUsuariosDto extends PaginacaoDto {
  @ApiPropertyOptional({ enum: Perfil }) @IsOptional() @IsEnum(Perfil) perfil?: Perfil;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() unidadeId?: number;
}

export class AlterarConsentimentoDto {
  @ApiProperty({ example: true }) @IsBoolean() aceito: boolean;
}
