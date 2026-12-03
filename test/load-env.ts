import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

export function carregarAmbienteDeTeste() {
  const arquivo = join(__dirname, '..', '.env');
  if (existsSync(arquivo)) {
    for (const linha of readFileSync(arquivo, 'utf8').split('\n')) {
      const m = linha.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*"?(.*?)"?\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
    }
  }
  if (process.env.TEST_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  } else if (process.env.DATABASE_URL && !/_test(\?|$)/.test(process.env.DATABASE_URL)) {
    process.env.DATABASE_URL = process.env.DATABASE_URL.replace(/\/([^/?]+)(\?|$)/, '/$1_test$2');
  }
  process.env.NODE_ENV = 'test';
  process.env.RATE_LIMIT_POR_MINUTO = '10000';
}

carregarAmbienteDeTeste();
