# Contrato de dados de personagem (rascunho v0)

Fonte única dos dados que os menus exibem sobre um personagem. **O servidor é dono de todos os campos.** Menus nativos (SWF) e CEF apenas leem.

## Transporte

1. O servidor envia um `customPacket` `aetherius.character.snapshot` (completo) no login, e `aetherius.character.patch` (só os campos alterados, com `rev` crescente) a cada mudança.
2. O client (`skymp5-client`) guarda o último snapshot e o repassa:
   - CEF: via bridge (`AetheriusUI.ToView`);
   - SWF/menus nativos: via `UI.InvokeString/InvokeNumber` no menu aberto, ou variáveis lidas pelo SWF na abertura.
3. Pedidos de alteração nunca mandam o estado novo, só a **intenção** (`{ requestId, action, args, expectedRev }`). O servidor valida e responde com um novo patch ou um erro.

## Esquema (v0)

```jsonc
{
  "rev": 42,                       // revisão monotônica
  "identity": { "characterId": 105890, "name": "string", "race": "string", "sex": "m|f" },
  "class":    { "id": "string|null", "name": "string|null", "level": 0, "icon": "string|null" },     // class-system
  "supernatural": {                // gamemode/supernatural
    "state": "mortal|vampire|werewolf|...", "stage": 0, "label": "string", "icon": "string|null"
  },
  "guild":    { "id": "string|null", "name": "string|null", "rank": "string|null", "icon": "string|null", "available": false }, // RESERVADO: painel de guildas futuro
  "professions": [ { "id": "miner", "name": "Minerador", "level": 0, "xp": 0, "xpNext": 0 } ],    // gameplay/professions
  "party":    { "id": "string|null", "leader": false, "members": 0 },
  "house":    { "ids": ["string"] },
  "survival": { "hunger": 0, "thirst": 0, "fatigue": 0, "cold": 0 },                             // survival-service
  "extensions": { }                // novos sistemas registram aqui: "<sistema>": { ... }
}
```

Regras:
- **Campos de sistemas futuros** entram com `available: false` e valores nulos. Os menus mostram o espaço vazio ou "Em breve", nunca quebram.
- **Textos já chegam em pt-BR** do servidor (`label`, `name`).
- **Ícones** são ids do conjunto de ícones Norden (definido no `DESIGN.md`), não URLs.

## Consumidores previstos

| Campo | Character Menu SE | SkyHUD | Tween (TAB) | Map Menu Ext. | CEF |
|---|---|---|---|---|---|
| class | sim | — | badge no botão | — | Classe |
| supernatural | sim | estágio | — | — | Sobrenatural |
| guild | sim (reservado) | — | botão futuro | sede no mapa | Guildas (futuro) |
| professions | sim | — | — | oficinas | Profissões |
| party | resumo | membros | — | membros no mapa | Grupo |
| house | — | — | — | casas no mapa | Casa |
| survival | — | barras | — | — | — |

A ser validado na Fase 1 com os donos de cada sistema. Verificar quais desses dados já trafegam hoje (`skyinventory`, `supernatural`, `class-system`, `professions/meridian-bridge`) antes de criar pacotes novos.
