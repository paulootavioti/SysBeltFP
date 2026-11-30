import { prismaDaRequisicao } from "../../../shared/database/prismaDaRequisicao";
import { AppError } from "../../../shared/errors/AppError";
import { garantirAcessoUnidade } from "../../../shared/utils/escopoUnidade";

export class MarcarPedidoEntregueService {
  async execute(id: number, unidadeId: number | null) {
    const prisma = prismaDaRequisicao();

    // Validação inicial de acesso
    const pedidoInicial = await prisma.pedido.findUnique({
      where: { id },
      select: { unidadeId: true, status: true },
    });

    if (!pedidoInicial) {
      throw new AppError("Pedido não encontrado.");
    }

    garantirAcessoUnidade(unidadeId, pedidoInicial.unidadeId, "Pedido não encontrado.");

    // Marcar entregue atomicamente dentro de transação
    return prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findUnique({ where: { id } });

      if (!pedido || pedido.status !== "AGUARDANDO_RETIRADA") {
        throw new AppError("Só é possível marcar como entregue um pedido aguardando retirada.");
      }

      return tx.pedido.update({
        where: { id },
        data: { status: "ENTREGUE", entregueEm: new Date() },
      });
    });
  }
}
