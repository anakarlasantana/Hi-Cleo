# Desenho — FIX-012

## O problema, medido em produção (05/12/2026)

```
phone          | name                      | status
558597914065   | Cleo - Secretária virtual | new      ← a própria plataforma
```

## Como a Cleo vira "cliente" dela mesma

```
1. Cleo (instância secretary) envia "cliente novo: Jéssica" para o dono
2. WhatsApp entrega a mensagem em TODOS os dispositivos do dono
3. A instância conectada do dono (user-6c88...) recebe um inbound
   com remoteJid = 558597914065 (o número da Cleo)
4. handleUserWhatsAppMessage cria lead para esse remetente
```

Com o FIX-011 corrigido, esse lead apareceria em `no_reply` como "cliente esperando retorno". Pior: a
Cleo responderia à própria notificação — loop entre as duas instâncias, do mesmo tipo do FIX-014.

## Por que o filtro anterior não bastava

```ts
function withoutOwnerLead(leads, user) {
  const ownerPhone = normalizePhone(user.phone);
  return leads.filter((l) => normalizePhone(l.phone) !== ownerPhone);  // só o dono
}
```

Filtrava **na leitura**. O lead da Cleo continuava sendo criado no banco a cada notificação.

## Decisão

Duas camadas, na ordem certa:

| Camada | Onde | Efeito |
| :--- | :--- | :--- |
| **Origem** | `handleUserWhatsAppMessage`, antes de `findOrCreate` | o lead nem nasce |
| **Leitura** | `semContatosDaPlataforma()` | nenhuma listagem mostra dono nem Cleo |

```ts
if (normalizePhone(phone) === normalizePhone(env.SECRETARY_PHONE)) {
  container.logger.warn({ module: 'processor', instance, motivo: 'remetente-e-a-cleo' }, ...);
  return;
}
```

Renomear `withoutOwnerLead` → `semContatosDaPlataforma` deixa explícito que são **dois** números.

## Alternativas descartadas

- **Só filtrar na leitura.** O banco acumula lixo e a Cleo responde a própria notificação.
- **Ignorar todo `fromMe`.** Não serve: a notificação chega como inbound na instância do dono.
- **Checar por nome ("Cleo").** Frágil — depende do texto que o usuário vê.

## Risco aceito

Se o dono mandar mensagem **do** número da Cleo para a instância dele, ela será ignorada. Esse número
pertence à plataforma; não há caso de uso legítimo.
