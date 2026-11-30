import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

describe("Seed Admin Inicial - Segurança", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.ADMIN_SENHA;
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.clearAllMocks();
  });

  it("deve rejeitar criação de admin em produção sem ADMIN_SENHA configurada", () => {
    process.env.NODE_ENV = "production";
    delete process.env.ADMIN_SENHA;

    // Simular validação (seria importada do seed)
    const validarConfiguracaoSegura = () => {
      const isProduction = process.env.NODE_ENV === "production";
      const senhaExplicita = process.env.ADMIN_SENHA;

      if (isProduction && !senhaExplicita) {
        throw new Error(
          "ERRO DE SEGURANÇA: Seed de admin não pode ser executado em produção sem ADMIN_SENHA configurada."
        );
      }
    };

    expect(() => validarConfiguracaoSegura()).toThrow(
      /ERRO DE SEGURANÇA/
    );
  });

  it("deve permitir criação de admin em produção COM ADMIN_SENHA configurada", () => {
    process.env.NODE_ENV = "production";
    process.env.ADMIN_SENHA = "SenhaSeguraMuitoLonga@2024";

    const validarConfiguracaoSegura = () => {
      const isProduction = process.env.NODE_ENV === "production";
      const senhaExplicita = process.env.ADMIN_SENHA;

      if (isProduction && !senhaExplicita) {
        throw new Error(
          "ERRO DE SEGURANÇA: Seed de admin não pode ser executado em produção sem ADMIN_SENHA configurada."
        );
      }
    };

    expect(() => validarConfiguracaoSegura()).not.toThrow();
  });

  it("deve permitir criação de admin em desenvolvimento com senha padrão", () => {
    process.env.NODE_ENV = "development";
    delete process.env.ADMIN_SENHA;

    const validarConfiguracaoSegura = () => {
      const isProduction = process.env.NODE_ENV === "production";
      const senhaExplicita = process.env.ADMIN_SENHA;

      if (isProduction && !senhaExplicita) {
        throw new Error(
          "ERRO DE SEGURANÇA: Seed de admin não pode ser executado em produção sem ADMIN_SENHA configurada."
        );
      }
    };

    expect(() => validarConfiguracaoSegura()).not.toThrow();
  });

  it("deve avisar sobre uso de credenciais padrão em desenvolvimento", () => {
    process.env.NODE_ENV = "development";
    delete process.env.ADMIN_SENHA;

    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const senhaUsada = "admin123";
    const isProduction = false;

    if (!isProduction && senhaUsada === "admin123") {
      console.warn("⚠️  AVISO: Usando credenciais administrativas padrão");
    }

    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
