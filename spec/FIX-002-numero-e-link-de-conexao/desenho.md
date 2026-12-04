# Desenho — FIX-002

## O bug, medido em produção (04/12/2026)

Na tela `/ativacao`, **dois valores diferentes na mesma tela**:

```tsx
const SECRETARY_WHATSAPP_NUMBER = process.env.NEXT_PUBLIC_SECRETARY_PHONE || "5548999999999"
const FORMATTED_PHONE_NUMBER = "(48) 99999-9999"     // ← o que a tela mostrava
```

| Onde | O que fazia | Valor |
| :--- | :--- | :--- |
| `wa.me/...` do botão | usava o env | `558597914065` ✅ |
| **texto exibido** | constante fixa | `(48) 99999-9999` ❌ |

O mesmo número falso aparecia em mais 4 lugares:

| Arquivo | Linha | Contexto |
| :--- | :--- | :--- |
| `app/ativacao/activation-content.tsx` | 20 | texto principal da ativação |
| `app/ativacao/info-badges.tsx` | 3 | badge "Ajuda" |
| `components/layout/page-shell.tsx` | 4 | rodapé de todas as páginas |
| `components/landing/trial-section.tsx` | 12 | CTA do trial (`5511999999999`) |
| **`app/termos/terms-content.tsx`** | 118 | **contato do DPO — documento legal** |

> O caso dos Termos é o mais grave: a página de LGPD informa um canal de exercício de direitos que
> **não existe**.

## Segundo bug: link sem o código

```ts
// backend/src/modules/onboarding/onboarding.service.ts:226 (antes)
const connectUrl = `${env.SITE_URL}/conectar`;      // ← sem ?code=
```

O `/conectar` sem `code` responde a tela "Código de ativação não encontrado". O usuário conclui o
onboarding, clica no link e **não consegue escanear o QR** — o passo mais importante do produto.

Mesmo problema em `connection-monitor.cron.ts:151` (mensagem de "conexão caiu"):

```ts
text: `... 🔗 ${process.env.SITE_URL || ''}/conectar ...`
```

## A solução

### Frontend: um módulo, três funções

```ts
// frontend/lib/secretary-phone.ts (novo)
secretaryPhone()          // dígitos crus, ou null se < 10 dígitos
secretaryPhoneDisplay()   // "(85) 9791-4065" — ou null
secretaryWhatsAppLink(t)  // "https://wa.me/5585...?text=..." — ou null
```

A decisão central: **`null` em vez de string vazia**. Assim o JSX decide omitir o bloco
(`{HELP_LINK && <a .../>}`) em vez de renderizar um `href` sem destino.

### Backend: o código viaja junto

```ts
// onboarding.service.ts (depois)
const activationCode = await this.onboardingRepo.findActivationCodeByUser(userId);
const connectUrl = activationCode
  ? `${env.SITE_URL}/conectar?code=${encodeURIComponent(activationCode)}`
  : `${env.SITE_URL}/conectar`;    // fallback: não quebra o fluxo
```

Novo método no port `OnboardingRepository`:

```ts
findActivationCodeByUser(userId: string): Promise<string | null>;
```

`connection-monitor` recebe `activationCodeRepo` como dependência **opcional** e usa o mesmo padrão
de link.

## Decisões e por quês

- **`null` em vez de fallback silencioso:** um número inventado é pior que nenhum. Se o cliente vê
  "(48) 99999-9999" ele tenta, descobre que não existe e perde confiança no suporte.
- **Módulo único em vez de corrigir 5 lugares:** cada cópia era uma chance de divergir. Uma função
  com teste cobre todos.
- **`encodeURIComponent` no código:** o código tem `-` (seguro), mas se o formato mudar o link não
  quebra.
- **Fallback sem `code` no backend:** se o repo devolver `null` (caso raro), é melhor mandar para
  `/conectar` e o usuário ver a tela de erro do que mandar para uma URL inválida.
- **`activationCodeRepo` opcional no cron:** mantém o cron testável sem esse repo e não quebra quem
  já instancia com `deps` parcial.

## Riscos

| Risco | Mitigação |
| :--- | :--- |
| Env vazia em produção → nenhum telefone na UI | é o comportamento desejado; `.env.example` documenta a obrigatoriedade |
| Link com código escapado errado | `encodeURIComponent` + teste do formato |
| Usuário sem código (repo devolve null) | fallback para `/conectar` sem quebrar |
| Cache do navegador com bundle antigo | rebuild do frontend; orientar hard reload |
| Cron sem `activationCodeRepo` (instanciação antiga) | uso de `?.` + fallback |

## Dívida conhecida

`frontend/services/*.ts` ainda podem montar links para `/conectar` sem código no futuro. A regra
("todo link para /conectar leva o code") está no `requisito.md` e nos testes do onboarding, mas não há
lint que force isso.
