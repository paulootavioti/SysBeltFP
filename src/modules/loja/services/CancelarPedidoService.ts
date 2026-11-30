import { prismaDaRequisicao } from "../../../shared/database/prismaDaRequisicao";
import { AppError } from "../../../shared/errors/AppError";
import { garantirAcessoUnidade } from "../../../shared/utils/escopoUnidade";

export class CancelarPedidoService {
  async execute(id: number, unidadeId: number | null) {
    const prisma = prismaDaRequisicao();

    // Validação inicial de acesso - pode sair do escopo da transação
    const pedidoInicial = await prisma.pedido.findUnique({
      where: { id },
      select: { unidadeId: true, status: true },
    });

    if (!pedidoInicial) {
      throw new AppError("Pedido não encontrado.");
    }

    garantirAcessoUnidade(unidadeId, pedidoInicial.unidadeId, "Pedido não encontrado.");

    // Transação garantindo cancelamento atomicamente
    return prisma.$transaction(async (tx) => {
      // Buscar pedido COM itens dentro da transação para garantir consistência
      const pedido = await tx.pedido.findUnique({
        where: { id },
        include: { itens: true },
      });

      if (!pedido) {
        throw new AppError("Pedido não encontrado.");
      }

      // Validar status DENTRO da transação - previne race condition
      if (!["AGUARDANDO_PAGAMENTO", "AGUARDANDO_RETIRADA"].includes(pedido.status)) {
        throw new AppError("Só é possível cancelar um pedido ainda não entregue.");
      }

      // Atualizar pedido ANTES de refeito de estoque para garantir idempotência
      const pedidoAtualizado = await tx.pedido.update({
        where: { id },
        data: { status: "CANCELADO", canceladoEm: new Date() },
      });

      // Apenas se a atualização foi bem-sucedida, refazer estoque
      for (const item of pedido.itens) {
        await tx.produtoVariante.update({
          where: { id: item.varianteId },
          data: { estoque: { increment: item.quantidade } },
        });

        await tx.movimentacaoEstoque.create({
          data: {
            varianteId: item.varianteId,
            tipo: "ENTRADA",
            quantidade: item.quantidade,
            motivo: `Cancelamento - Pedido #${pedido.id}`,
          },
        });
      }

      return pedidoAtualizado;
    });
  }
}
