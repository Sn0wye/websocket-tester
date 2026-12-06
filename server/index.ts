// Local test servers for exercising the tester. Run with `bun run server`.
//   socket.io        -> http://localhost:8080
//   native WebSocket -> ws://localhost:8081
import { createServer } from 'node:http';
import { Server } from 'socket.io';

const socketIoPort = Number(process.env.SOCKET_IO_PORT ?? 8080);
const wsPort = Number(process.env.WS_PORT ?? 8081);
const tickIntervalMs = Number(process.env.TICK_MS ?? 15_000);

const time = () => new Date().toLocaleTimeString('en-GB', { hour12: false });
const log = (...args: unknown[]) => console.log(`[${time()}]`, ...args);

// --- socket.io --------------------------------------------------------------

const httpServer = createServer();
const io = new Server(httpServer, {
  cors: { origin: true, credentials: true, allowedHeaders: ['auth_session'] }
});

io.on('connection', socket => {
  const session =
    socket.handshake.headers.auth_session ?? socket.handshake.auth.auth_session;
  const initialRoom = socket.handshake.query.roomCode;
  let room = typeof initialRoom === 'string' && initialRoom ? initialRoom : null;

  log('io connect', socket.id, {
    session: session ?? null,
    room,
    transport: socket.conn.transport.name
  });
  socket.conn.once('upgrade', transport =>
    log('io upgrade', socket.id, transport.name)
  );
  if (room) socket.join(room);

  socket.emit('message', {
    text: 'bem-vindo ao servidor de teste',
    id: socket.id,
    session: session ?? null,
    room
  });

  socket.on('ping', () => {
    log('io ping', socket.id);
    socket.emit('pong', { at: Date.now() });
  });

  socket.on('joinRoom', (roomCode: unknown) => {
    if (typeof roomCode !== 'string' || !roomCode) {
      socket.emit('error:joinRoom', { reason: 'roomCode precisa ser string' });
      return;
    }
    if (room) socket.leave(room);
    room = roomCode;
    socket.join(room);
    log('io joinRoom', socket.id, room);
    io.to(room).emit('message', { text: `${socket.id} entrou na sala`, room });
  });

  socket.on('message', (data: unknown) => {
    log('io message', socket.id, data);
    const payload = { from: socket.id, room, data };
    // Room members (sender included) get it; without a room, echo to sender.
    if (room) io.to(room).emit('message', payload);
    else socket.emit('message', payload);
  });

  // Any other event comes back as `echo` so custom events are testable too.
  socket.onAny((event: string, ...args: unknown[]) => {
    if (['ping', 'joinRoom', 'message'].includes(event)) return;
    log('io echo', socket.id, event, args);
    socket.emit('echo', { event, args });
  });

  socket.on('disconnect', reason => log('io disconnect', socket.id, reason));
});

httpServer.listen(socketIoPort, () => {
  log(`socket.io test server on http://localhost:${socketIoPort}`);
});

// --- native WebSocket ---------------------------------------------------------
// Protocol: JSON text frames. `{"type":"ping"}` -> pong, `{"type":"join","room":"x"}`
// joins a room. Anything else (JSON or plain text) goes to the sender's room,
// or back to the sender when it has no room. `?room=x` joins on connect.

type WsData = { id: string; room: string | null };

const wsServer = Bun.serve<WsData>({
  port: wsPort,
  fetch(req, server) {
    const room = new URL(req.url).searchParams.get('room') || null;
    const id = crypto.randomUUID().slice(0, 8);
    if (server.upgrade(req, { data: { id, room } })) return;
    return new Response('WebSocket only', { status: 426 });
  },
  websocket: {
    open(ws) {
      log('ws open', ws.data.id, { room: ws.data.room });
      ws.subscribe('all');
      if (ws.data.room) ws.subscribe(`room:${ws.data.room}`);
      ws.send(
        JSON.stringify({
          type: 'welcome',
          text: 'bem-vindo ao servidor de teste',
          id: ws.data.id,
          room: ws.data.room
        })
      );
    },
    message(ws, raw) {
      const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
      let msg: unknown = text;
      try {
        msg = JSON.parse(text);
      } catch {
        // plain text is fine
      }
      log('ws message', ws.data.id, msg);

      const type =
        typeof msg === 'object' && msg !== null && 'type' in msg
          ? (msg as { type: unknown }).type
          : null;

      if (type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', at: Date.now() }));
        return;
      }

      if (type === 'join') {
        const room = (msg as { room?: unknown }).room;
        if (typeof room !== 'string' || !room) {
          ws.send(JSON.stringify({ type: 'error', reason: 'room precisa ser string' }));
          return;
        }
        if (ws.data.room) ws.unsubscribe(`room:${ws.data.room}`);
        ws.data.room = room;
        ws.subscribe(`room:${room}`);
        const notice = JSON.stringify({ type: 'joined', id: ws.data.id, room });
        wsServer.publish(`room:${room}`, notice);
        return;
      }

      const payload = JSON.stringify({
        type: 'message',
        from: ws.data.id,
        room: ws.data.room,
        data: msg
      });
      if (ws.data.room) wsServer.publish(`room:${ws.data.room}`, payload);
      else ws.send(payload);
    },
    close(ws, code, reason) {
      log('ws close', ws.data.id, code, reason);
    }
  }
});

log(`native WebSocket test server on ws://localhost:${wsPort}`);

setInterval(() => {
  io.emit('tick', { at: Date.now(), clients: io.engine.clientsCount });
  wsServer.publish(
    'all',
    JSON.stringify({ type: 'tick', at: Date.now(), clients: wsServer.pendingWebSockets })
  );
}, tickIntervalMs);
