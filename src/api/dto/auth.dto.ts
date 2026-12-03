import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';

export class ConsentimentosDto {
  @ApiProperty({ example: true, description: 'Aceita participar do programa de fidelidade (acúmulo/resgate de pontos)' })
  @IsBoolean()
  fidelidade: boolean;

  @ApiProperty({ example: false, description: 'Aceita receber campanhas segmentadas' })
  @IsBoolean()
  marketing: boolean;
}

export class RegistrarClienteDto {
  @ApiProperty({ example: 'Maria das Dores' })
  @IsString() @IsNotEmpty() @MaxLength(120)
  nome: string;

  @ApiProperty({ example: 'maria@exemplo.com' })
  @IsEmail({}, { message: 'email deve ser um e-mail válido' }) @MaxLength(160)
  email: string;

  @ApiProperty({ example: 'Senha@123', description: 'Mínimo 8 caracteres, com letras e números' })
  @IsString() @MinLength(8) @MaxLength(72)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, { message: 'senha deve conter letras e números' })
  senha: string;

  @ApiPropertyOptional({ example: '81999998888' })
  @IsOptional() @Matches(/^\d{10,11}$/, { message: 'telefone deve ter 10 ou 11 dígitos (DDD + número)' })
  telefone?: string;

  @ApiPropertyOptional({ example: '1995-06-24', description: 'Só aceito com consentimento de marketing (minimização)' })
  @IsOptional() @IsDateString({ strict: true }, { message: 'dataNascimento deve estar no formato AAAA-MM-DD' })
  dataNascimento?: string;

  @ApiProperty({ type: ConsentimentosDto })
  @ValidateNested() @Type(() => ConsentimentosDto)
  consentimentos: ConsentimentosDto;
}

export class LoginDto {
  @ApiProperty({ example: 'cliente@raizes.com' })
  @IsEmail({}, { message: 'email deve ser um e-mail válido' })
  email: string;

  @ApiProperty({ example: 'Cliente@123' })
  @IsString() @IsNotEmpty()
  senha: string;
}
