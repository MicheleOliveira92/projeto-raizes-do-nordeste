import { execSync } from 'child_process';
import { carregarAmbienteDeTeste } from './load-env';

export default async function () {
  carregarAmbienteDeTeste();
  console.log(`\n[e2e] Preparando banco de testes: ${process.env.DATABASE_URL?.replace(/\/\/.*@/, '//***@')}`);
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: process.env });
  execSync('npx prisma db seed', { stdio: 'inherit', env: process.env });
}
