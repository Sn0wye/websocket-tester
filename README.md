# Websocket Tester

Cliente para testar servidores WebSocket e Socket.IO. Cada conexão tem seu próprio painel com URL, editor de mensagem e histórico, e os painéis ficam lado a lado (1, 2 ou 3 colunas) para testar vários clientes ao mesmo tempo.

## Rodando

```bash
bun install
bun run server   # servidores de teste: Socket.IO em :8080, WebSocket em :8081
bun run dev      # app em http://localhost:3000
```

## Uso

- **Barra do rodapé** (estilo tmux): cada item é uma conexão; clicar traz o painel para a tela. `+ nova` copia a configuração da última e já conecta. `painéis 1 2 3` escolhe quantos aparecem lado a lado.
- **Protocolo**: WebSocket nativo ou Socket.IO, por conexão.
- **Mensagem**: ⌘/Ctrl+Enter envia, Alt+↑/↓ navega nas mensagens já enviadas. No Socket.IO o campo "evento" define o nome do evento, e o conteúdo vai como JSON quando for válido, senão como texto. No WebSocket o texto vai exatamente como está.
- **Opções** (no fim da linha de status): Auth e Headers (JSON) no Socket.IO, subprotocolos no WebSocket. Query string vai na própria URL.
- **Histórico**: filtros (enviados, recebidos, info, erros), busca, Pretty JSON, exportar em JSON e limpar.
- **resetar** fecha tudo e volta para duas conexões padrão.

## Servidores de teste (`server/index.ts`)

Socket.IO (`http://localhost:8080`):

| Recebe | Responde |
| --- | --- |
| conexão | `message` de boas-vindas com id, sessão (`auth_session`) e sala (`?roomCode=`) |
| `ping` | `pong` `{ at }` |
| `joinRoom(code)` | entra na sala e avisa a sala com `message` |
| `message(data)` | repassa `{ from, room, data }` para a sala (ou só para quem enviou, sem sala) |
| qualquer outro evento | `echo` `{ event, args }` |
| — | `tick` para todos a cada 15s (`TICK_MS`) |

WebSocket (`ws://localhost:8081`, frames JSON):

| Recebe | Responde |
| --- | --- |
| conexão | `{ type: "welcome", id, room }` (`?room=` entra numa sala) |
| `{ "type": "ping" }` | `{ type: "pong", at }` |
| `{ "type": "join", "room": "x" }` | entra na sala e avisa a sala com `{ type: "joined" }` |
| qualquer outra coisa | `{ type: "message", from, room, data }` para a sala (ou de volta, sem sala) |
| — | `{ type: "tick" }` para todos a cada 15s |

## Scripts

`bun run build` (typecheck + build), `bun run preview`, `bun run lint`, `bun run typecheck`.
