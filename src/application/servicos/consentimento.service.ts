import { Injectable } from '@nestjs/common';
import { Db, PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { FinalidadeConsentimento } from '../../domain/comum/enums';

/** Consulta o consentimento vigente (último registro não revogado e aceito). */
@Injectable()
export class ConsentimentoService {
  constructor(private readonly prisma: PrismaService) {}

  async ativo(usuarioId: number, finalidade: FinalidadeConsentimento, db: Db = this.prisma): Promise<boolean> {
    const ultimo = await db.consentimento.findFirst({
      where: { usuarioId, finalidade },
      orderBy: { id: 'desc' },
    });
    return !!ultimo && ultimo.aceito && !ultimo.revogadoEm;
  }
}
