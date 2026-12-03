/** Configuração tipada lida das variáveis de ambiente (.env). */
export interface Configuracao {
  port: number;
  jwtSecret: string;
  jwtExpiresIn: number;
  bcryptRounds: number;
  paymentWebhookSecret: string;
  paymentTimeoutMs: number;
  paymentMaxRetries: number;
}

export function carregarConfiguracao(): Configuracao {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 16) {
    throw new Error('JWT_SECRET ausente ou muito curto (mínimo 16 caracteres). Verifique o arquivo .env');
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL não definida. Copie .env.example para .env');
  }
  return {
    port: Number(process.env.PORT ?? 3000),
    jwtSecret,
    jwtExpiresIn: Number(process.env.JWT_EXPIRES_IN ?? 3600),
    bcryptRounds: Number(process.env.BCRYPT_ROUNDS ?? 10),
    paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET ?? 'segredo-webhook-mock',
    paymentTimeoutMs: Number(process.env.PAYMENT_TIMEOUT_MS ?? 2000),
    paymentMaxRetries: Number(process.env.PAYMENT_MAX_RETRIES ?? 2),
  };
}

export const CONFIGURACAO = Symbol('CONFIGURACAO');
