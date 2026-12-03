import { ValidationError, ValidationPipe } from '@nestjs/common';
import { DetalheErro } from '../../domain/comum/erros';
import { EntradaInvalidaError } from './erros-http';

/** Converte os erros do class-validator em details[] com o caminho do campo (ex.: itens[0].quantidade). */
function achatar(erros: ValidationError[], prefixo = ''): DetalheErro[] {
  return erros.flatMap((e) => {
    const nome = /^\d+$/.test(e.property) ? `${prefixo}[${e.property}]` : prefixo ? `${prefixo}.${e.property}` : e.property;
    const proprios = Object.values(e.constraints ?? {}).map((issue) => ({ field: nome, issue }));
    return [...proprios, ...achatar(e.children ?? [], nome)];
  });
}

export function criarValidationPipe() {
  return new ValidationPipe({
    whitelist: true, // descarta campos não declarados no DTO
    forbidNonWhitelisted: true, // ...e rejeita se vierem (evita mass assignment, ex.: "perfil": "ADMIN")
    transform: true,
    exceptionFactory: (erros) => new EntradaInvalidaError(achatar(erros)),
  });
}
