import { prismaDaRequisicao } from "../../../shared/database/prismaDaRequisicao";
import { AppError } from "../../../shared/errors/AppError";
import { AuditLogService } from "../../../shared/services/AuditLogService";
import { garantirAcessoUnidade } from "../../../shared/utils/escopoUnidade";

export class ConfirmarPagamentoPedidoService {
  async execute(id: number, origemSistema?: string, unidadeId: number | null = null) {
    const prisma = prismaDaRequisicao();

    // Validação inicial de acesso
    const pedidoInicial = await prisma.pedido.findUnique({
      where: { id },
      select: { unidadeId: true, status: true },
    });

    if (!pedidoInicial) throw new AppError("Pedido não encontrado.");
    garantirAcessoUnidade(unidadeId, pedidoInicial.unidadeId, "Pedido não encontrado.");

    // Se já foi pago, retornar idempotentemente
    if (["AGUARDANDO_RETIRADA", "ENTREGUE"].includes(pedidoInicial.status)) {
      return prisma.pedido.findUnique({ where: { id } });
    }

    // Confirmação atomicamente dentro de transação
    const atualizado = await prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findUnique({ where: { id } });

      // Validar estado DENTRO da transação
      if (!pedido || !["AGUARDANDO_PAGAMENTO"].includes(pedido.status)) {
        throw new AppError("Este pedido não pode receber confirmação de pagamento.");
      }

      return tx.pedido.update({
        where: { id },
        data: { status: "AGUARDANDO_RETIRADA", pagoEm: new Date() },
      });
    });

    await new AuditLogService().registrar({
      unidadeId: pedidoInicial.unidadeId, origemSistema, entidade: "Pedido", entidadeId: id, operacao: "PAGAMENTO",
      valoresAntes: { status: pedidoInicial.status }, valoresDepois: { status: atualizado.status },
    });

    return atualizado;
  }
}
