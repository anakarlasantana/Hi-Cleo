# Guias de Estilo — Hi Cleo

> Anexado automaticamente ao System Prompt de todas as etapas. Derivado de `.kiro/steering/coding-standards.md`.

## Nomenclatura
- Nomes descritivos e autoexplicativos; evite abreviações genéricas (fn, cb, val, res).
- Funções de transformação com verbos claros: apply, format, parse, calculate, validate.
- Constantes descrevem o que representam (ex.: `MONTHLY_INTEREST_RATE`, não `RATE`).

## Backend (`backend/src/modules/`)
- Cada módulo: `port.ts`, `repository.ts`, `service.ts`, `controller.ts`.
- Controller usa `Router()` do Express + importa o container direto.
- Service recebe dependências no constructor.
- Cron exporta `startXxxCron()` que se auto-configura.
- **Ports** usam `snake_case`; Drizzle retorna `camelCase`; o **repository** mapeia explicitamente (método privado `toXxx()`). NUNCA use `as unknown as Type`.
- **Dinheiro**: banco em reais (inteiros); interfaces em centavos — repository multiplica por 100.

## Frontend (`frontend/`)
- Utilitários em `lib/` (masks, formatters, SDK wrappers).
- HTTP apenas em `services/` — componentes NUNCA fazem fetch direto.
- Componentes de página na pasta da page; genéricos em `components/ui/`.
- `page.tsx` MÍNIMO: só `export default` instanciando componentes via imports.
- Lógica de estado/fetch em componente container (ex.: `checkout-content.tsx`).
- Hooks reutilizáveis em `hooks/`.

## Regras gerais
- Código e banco em inglês; comentários/documentação e UI em português; rotas do frontend em português.
- Variáveis de ambiente para URLs/config que mudam entre ambientes.
- Valores monetários internos em centavos (inteiros).

## Ciclo de mudança — LOCAL PRIMEIRO (obrigatório)

Esta é a regra mais importante do repositório. Ela nasceu de erros reais cometidos
no próprio projeto (ver "Por que existe" abaixo).

1. **Toda mudança roda local antes de qualquer commit.** Subir o compose de dev,
   executar o fluxo de verdade e ver o resultado. `tsc` e teste unitário **não**
   substituem execução local.
2. **Produção recebe só o que já funcionou local.** A ordem é sempre:
   `local → validar → commit → deploy`.
3. **Nunca deployar para "testar".** Produção não é ambiente de validação.
   Se não dá para validar local, o caminho é criar a condição (credencial de
   teste, dado semeado), não improvisar em produção.
4. **Configuração local ≠ configuração de produção.** São dois `.env` distintos,
   com credenciais distintas. Nunca inferir o estado de produção a partir do
   local — **medir** (`/health`, `curl`, log do container).
5. **Credencial de teste não é credencial de produção.** Cartão de teste contra
   conta real dá `bin_not_found` (BUG-001). Para exercitar pagamento é preciso
   sandbox (`scripts/trocar-mp.sh`).
6. **Nada de efeito colateral externo em produção:** não criar pagamento real, não
   enviar WhatsApp real e não apagar/alterar dado de cliente para "ver se
   funciona". Use webhook simulado (`tests/e2e-quality`) ou ambiente local.
7. **Segredos ficam no `.env` de cada ambiente**, nunca no repositório.

> **Escopo:** o requisito de execução local vale para **código, configuração e
> infraestrutura**. Mudança puramente de documentação não tem o que executar —
> mas continua valendo a parte de "não deployar para testar".

### Por que existe

| Erro que aconteceu | O que a regra impõe |
| :--- | :--- |
| Pagamento **real** criado na produção para validar o checkout | validar local |
| Mensagem de WhatsApp real enviada para testar resposta | webhook simulado |
| "Produção está degradada" afirmado lendo o `.env` **local** | medir produção |
| Cartão de teste rodado contra credencial de produção → `bin_not_found` | sandbox |
| Feature deployada e só depois descoberto que quebrava | validar local primeiro |

## Commits
Formato: `tipo(escopo): descrição curta` — `feat`, `fix`, `refactor`, `test`, `docs`, `chore`.
Exemplo: `feat(checkout): adiciona pagamento via PIX`

## QA local
`lint` e `test` rodam no `backend/` (ver `.harness/context.json`).
