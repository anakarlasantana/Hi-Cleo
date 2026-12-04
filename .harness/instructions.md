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

## Commits
Formato: `tipo(escopo): descrição curta` — `feat`, `fix`, `refactor`, `test`, `docs`, `chore`.
Exemplo: `feat(checkout): adiciona pagamento via PIX`

## QA local
`lint` e `test` rodam no `backend/` (ver `.harness/context.json`).
