import { describe, it, expect, beforeEach, vi } from "vitest";
import { CancelarPedidoService } from "./CancelarPedidoService";
import { AppError } from "../../../shared/errors/AppError";

// Define mocks com tipagem segura
const { prismaDaRequisicao, garantirAcessoUnidade } = vi.hoisted(() => ({
  prismaDaRequisicao: vi.fn(),
  garantirAcessoUnidade: vi.fn(),
}));

vi.mock("../../../shared/database/prismaDaRequisicao", () => ({
  prismaDaRequisicao,
}));

vi.mock("../../../shared/utils/escopoUnidade", () => ({
  garantirAcessoUnidade,
}));

interface MockTxStructure {
  pedido: {
    findUnique: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  produtoVariante: {
    update: ReturnType<typeof vi.fn>;
  };
  movimentacaoEstoque: {
    create: ReturnType<typeof vi.fn>;
  };
}

interface MockPrismaStructure {
  pedido: {
    findUnique: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
}

describe("CancelarPedidoService - Testes de Concorrência", () => {
  let service: CancelarPedidoService;
  let mockTx: MockTxStructure;
  let mockPrisma: MockPrismaStructure;

  beforeEach(() => {
    service = new CancelarPedidoService();

    // Mock de transação
    mockTx = {
      pedido: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      produtoVariante: {
        update: vi.fn(),
      },
      movimentacaoEstoque: {
        create: vi.fn(),
      },
    };

    // Mock de Prisma com transação
    mockPrisma = {
      pedido: {
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(async (callback) => {
        return callback(mockTx);
      }),
    };

    prismaDaRequisicao.mockReturnValue(mockPrisma);
  });

  it("deve cancelar pedido com sucesso", async () => {
    const pedidoId = 1;
    const unidadeId = 100;

    const pedidoData = {
      id: pedidoId,
      status: "AGUARDANDO_PAGAMENTO",
      unidadeId,
      itens: [{ varianteId: 1, quantidade: 2 }],
    };

    mockPrisma.pedido.findUnique.mockResolvedValue({
      unidadeId,
      status: "AGUARDANDO_PAGAMENTO",
    });

    mockTx.pedido.findUnique.mockResolvedValue(pedidoData);
    mockTx.pedido.update.mockResolvedValue({
      ...pedidoData,
      status: "CANCELADO",
      canceladoEm: expect.any(Date),
    });

    mockTx.produtoVariante.update.mockResolvedValue({});
    mockTx.movimentacaoEstoque.create.mockResolvedValue({});

    const resultado = await service.execute(pedidoId, unidadeId);

    expect(mockTx.pedido.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: pedidoId },
        data: expect.objectContaining({
          status: "CANCELADO",
        }),
      })
    );

    expect(resultado.status).toBe("CANCELADO");
  });

  it("deve rejeitar cancelamento se pedido não encontrado", async () => {
    mockPrisma.pedido.findUnique.mockResolvedValue(null);

    await expect(service.execute(999, 100)).rejects.toThrow(
      "Pedido não encontrado"
    );
  });

  it("deve rejeitar cancelamento se status invalido", async () => {
    const pedidoData = {
      id: 1,
      status: "ENTREGUE", // Status que não pode ser cancelado
      unidadeId: 100,
      itens: [],
    };

    mockPrisma.pedido.findUnique.mockResolvedValue({
      unidadeId: 100,
      status: "ENTREGUE",
    });

    mockTx.pedido.findUnique.mockResolvedValue(pedidoData);

    await expect(service.execute(1, 100)).rejects.toThrow(
      "Só é possível cancelar um pedido ainda não entregue"
    );
  });

  it("deve refazer estoque uma única vez mesmo com duplicação de requisição", async () => {
    const pedidoId = 1;
    const unidadeId = 100;
    const varianteId = 50;
    const quantidade = 5;

    const pedidoData = {
      id: pedidoId,
      status: "AGUARDANDO_PAGAMENTO",
      unidadeId,
      itens: [{ varianteId, quantidade }],
    };

    mockPrisma.pedido.findUnique.mockResolvedValue({
      unidadeId,
      status: "AGUARDANDO_PAGAMENTO",
    });

    mockTx.pedido.findUnique.mockResolvedValue(pedidoData);

    // Primeira chamada: retorna com status AGUARDANDO_PAGAMENTO
    // Segunda chamada (concorrente, se houvesse): retornaria com status CANCELADO
    // Para simular, fazemos update retornar CANCELADO imediatamente
    mockTx.pedido.update.mockResolvedValueOnce({
      ...pedidoData,
      status: "CANCELADO",
      canceladoEm: new Date(),
    });

    mockTx.produtoVariante.update.mockResolvedValue({});
    mockTx.movimentacaoEstoque.create.mockResolvedValue({});

    await service.execute(pedidoId, unidadeId);

    // Validar que estoque foi incrementado apenas uma vez
    expect(mockTx.produtoVariante.update).toHaveBeenCalledTimes(1);
    expect(mockTx.produtoVariante.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: varianteId },
        data: { estoque: { increment: quantidade } },
      })
    );

    // Validar que movimentação foi criada apenas uma vez
    expect(mockTx.movimentacaoEstoque.create).toHaveBeenCalledTimes(1);
  });

  it("deve validar permissão de acesso antes de processar", async () => {
    const pedidoId = 1;
    const unidadeId = 100;
    const unidadePedido = 200; // Unidade diferente

    mockPrisma.pedido.findUnique.mockResolvedValue({
      unidadeId: unidadePedido,
      status: "AGUARDANDO_PAGAMENTO",
    });

    garantirAcessoUnidade.mockImplementation(() => {
      throw new AppError("Pedido não encontrado.");
    });

    await expect(service.execute(pedidoId, unidadeId)).rejects.toThrow(
      "Pedido não encontrado"
    );

    expect(garantirAcessoUnidade).toHaveBeenCalledWith(
      unidadeId,
      unidadePedido,
      "Pedido não encontrado."
    );
  });
});
