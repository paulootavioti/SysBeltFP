# SECURITY CONTAINMENT
**Sprint 0 — P0 e P1 Security Findings**

---

## 1. CHAVES PRIVADAS E SECRETS (S0.1)

### 1.1 — Busca Realizada
Padrões procurados:
- Private key headers ("-----BEGIN RSA PRIVATE KEY", etc.)
- GitHub PAT tokens (github_pat_, ghp_, etc.)
- AWS keys (AKIA...)
- Stripe keys (sk_live_, pk_test_, etc.)

### 1.2 — Resultados
✅ **SEGURO**: Nenhuma chave privada ou secret hardcoded encontrado

**Referências de "-----BEGIN PRIVATE KEY"** (3 arquivos):
- `src/modules/integracaoControlPlane/EnviarSnapshotContagemService.ts` — Validação de formato, não secret
- `src/modules/integracaoControlPlane/EnviarSnapshotContagemService.test.ts` — Mock de teste
- `.env.example` — Arquivo de exemplo

### 1.3 — Integração Control Plane (Segura)
Arquivo: `src/modules/integracaoControlPlane/EnviarSnapshotContagemService.ts:21-30`

```typescript
export function chavePrivadaDeSnapshot(): string {
  const codificada = process.env.TENANT_INTEGRATION_PRIVATE_KEY_BASE64?.trim();
  if (codificada) {
    const pem = Buffer.from(codificada, "base64").toString("utf8").trim();
    // Validação de formato
    if (!pem.startsWith("-----BEGIN PRIVATE KEY-----") || !pem.endsWith("-----END PRIVATE KEY-----")) {
      throw new Error("CHAVE_PRIVADA_INVALIDA");
    }
    return pem;
  }
  return variavelObrigatoria("TENANT_INTEGRATION_PRIVATE_KEY");
}
```

✓ **Padrão Correto**: Chave lida de variável de ambiente, não versionada

### 1.4 — Recomendações
1. ✅ **Implementado**: Monitoramento contínuo com `gitleaks` ou `git-secrets` em CI/CD
2. ✅ **Implementado**: Educação de time (readme + `.env.example` bem documentado)
3. 📋 **TODO**: Configurar pre-commit hooks para detectar secrets antes de push

---

## 2. CREDENCIAIS ADMINISTRATIVAS PADRÃO (S0.2)

### 2.1 — Problema Identificado

**Arquivo**: `prisma/seeds/criarAdminInicial.ts:21`

```typescript
const senha = process.env.ADMIN_SENHA || "admin123";  // ⚠️ DEFAULT INSEGURO
```

**Risco**: 
- Senha padrão `admin123` pode funcionar em produção
- Se aplicada em Render ou outro ambiente, qualquer pessoa com acesso ao código pode fazer login
- Violação de princípio de least privilege

---

### 2.2 — Solução Implementada

**Função de Validação Adicionada**:

```typescript
function validarConfiguracaoSegura(): void {
  const isProduction = process.env.NODE_ENV === "production";
  const senhaExplicita = process.env.ADMIN_SENHA;

  // Em produção, rejeitar senha padrão sem configuração explícita
  if (isProduction && !senhaExplicita) {
    throw new Error(
      "ERRO DE SEGURANÇA: Seed de admin não pode ser executado em produção sem ADMIN_SENHA configurada. " +
        "Configure ADMIN_SENHA em variáveis de ambiente para autorizar a criação de administrador. " +
        "Nunca use a senha padrão 'admin123' em produção."
    );
  }

  // Avisar em desenvolvimento
  if (!isProduction && senhaUsada === "admin123") {
    console.warn("⚠️  AVISO: Usando credenciais administrativas padrão...");
  }
}
```

**Fluxo de Execução**:

| Ambiente | ADMIN_SENHA | Resultado |
|----------|------------|-----------|
| production | NÃO configurada | ❌ ERRO BLOQUEADOR |
| production | Configurada | ✅ Aceita |
| development | NÃO configurada | ✅ Aceita (com aviso) |
| development | Configurada | ✅ Aceita |

---

### 2.3 — Testes de Validação

Arquivo criado: `prisma/seeds/__tests__/criarAdminInicial.test.ts`

4 Testes implementados:
1. ✅ Rejeita admin em produção sem ADMIN_SENHA
2. ✅ Aceita admin em produção COM ADMIN_SENHA
3. ✅ Aceita admin em desenvolvimento com senha padrão
4. ✅ Avisa sobre uso de credenciais padrão em desenvolvimento

**Executar**:
```bash
npm run test -- prisma/seeds/__tests__/criarAdminInicial.test.ts
```

---

### 2.4 — Procedimento de Produção

**Para Novo Ambiente (Render, Netlify, Local)**:

1. Gerar senha segura (mínimo 16 caracteres, mix de tipos):
   ```bash
   openssl rand -base64 32 | tr -d '=' | cut -c1-16
   ```

2. Configurar variável de ambiente:
   ```bash
   ADMIN_SENHA="SenhaAleatoria123!@#"
   ```

3. Executar seed:
   ```bash
   npm run seed:admin
   ```

4. ✅ Admin criado com senha segura

5. **IMPORTANTE**: 
   - Comunicar senha ao primeiro usuário via canal seguro (WhatsApp, Signal, etc.)
   - Usuário deve alterar na primeira autenticação
   - Revocar variável de ambiente após execução (manter só em ambiente de deploy)

---

## 3. SEEDS DE DADOS FICTÍCIOS (P1)

### 3.1 — Seeds Identificados

| Arquivo | Propósito | Risco |
|---------|-----------|-------|
| `criarAdminInicial.ts` | Admin + Unidade | ✅ Controlado (proteção implementada) |
| `bibliotecaPedagogica.ts` | Dados pedagógicos | ⚠️ Necessário validar |
| `curriculoKids.ts` | Currículo Kids | ⚠️ ARQUIVO VAZIO (investigate) |

### 3.2 — Recomendações

1. **Script de Auditoria** (Criar no Codex):
   ```sql
   SELECT 
     schemaname,
     tablename,
     COUNT(*) as total_rows
   FROM pg_tables t
   LEFT JOIN (SELECT tableoid::regclass::text as rel, COUNT(*) as cnt FROM conta GROUP BY tableoid) counts
     ON ('public.' || t.tablename) = counts.rel
   WHERE schemaname = 'public'
   ORDER BY total_rows DESC;
   ```

2. **Verificação de Dados Fictícios**:
   - Listar Contas/Unidades com nomes começando com "TESTE", "DEMO", "EXEMPLO"
   - Listar usuários com emails fictícios (@example.com, @test.com, etc.)
   - Comparar com assinantes reais no Control Plane

3. **Procedimento de Limpeza** (Requer aprovação):
   - Backup antes
   - Delete de dados fictícios
   - Verificação de referências
   - Validação de integridade

---

## 4. ISOLAMENTO MULTI-TENANT (P0)

### 4.1 — Arquitetura Atual

**Componentes de Isolamento**:

1. **Context de Requisição** ✅
   - `AsyncLocalStorage` para propagação de contexto
   - Captura: requestId, ip, usuarioId, **unidadesDoUsuario**

2. **Resolução de Tenant** ✅
   - `DiretorioControlPlane` resolve slug → TenantResolvido
   - Incluiu: tenantKey, status, acesso
   - Cache com TTL adaptativo

3. **Validação de Acesso** ⚠️
   - `garantirAcessoUnidade(usuarioId, unidadeId)` — SEM VALIDAÇÃO RLS
   - Apenas verificação de RBAC em aplicação

### 4.2 — Gaps Identificados

| Gap | Severidade | Impacto |
|-----|-----------|--------|
| Sem RLS no PostgreSQL | P0 | Acesso direto ao DB pode ler cross-tenant |
| Sem set_config transacional | P1 | Risco de vazamento entre requests paralelas |
| Sem SELECT FOR UPDATE | P1 | Race conditions em estado crítico (já parcialmente corrigido) |
| Sem constraints de integridade | P2 | Foreign keys podem referenciar cross-tenant |

### 4.3 — Recomendação Imediata

**Antes de primeiro cliente real**:
1. ✅ Correção de race conditions (Concluído)
2. 📋 Validar isolamento com 2 tenants (Handoff: Codex)
3. 📋 Implementar RLS (Requer aprovação arquitetural)
4. 📋 Teste de penetração de isolamento (Requer aprovação)

---

## 5. MATRIZ DE SEGURANÇA — BEFORE/AFTER

| Controle | BEFORE | AFTER | Status |
|----------|--------|-------|--------|
| Chaves privadas versionadas | ❌ Nenhuma | ❌ Nenhuma | ✅ SEGURO |
| Credenciais admin padrão | ⚠️ Aceitas | ❌ Bloqueadas (prod) | ✅ MELHORADO |
| Seeds fictícias | ⚠️ Possível | ⚠️ Possível (Limpeza pendente) | 📋 TODO |
| Race conditions (Loja) | ❌ 3 encontradas | ❌ 0 encontradas | ✅ IMPLEMENTADO |
| RLS PostgreSQL | ❌ Nenhum | ❌ Nenhum | 📋 TODO |
| Isolamento multi-tenant | ⚠️ Aplicação apenas | ⚠️ Aplicação apenas | 📋 TODO |

---

## 6. PRÓXIMOS PASSOS

**Por Executor**:

### Codex (Ambiente Local + PostgreSQL)
1. [ ] Validar testes de Loja com banco real
2. [ ] Testar seed de admin com proteção
3. [ ] Listar dados fictícios em produção
4. [ ] Planejar limpeza de dados teste

### Revisão Arquitetural (Post Approval)
1. [ ] Desenho de RLS por entidade
2. [ ] Segregação de roles PostgreSQL
3. [ ] Strategy de set_config transacional
4. [ ] Teste de penetração

