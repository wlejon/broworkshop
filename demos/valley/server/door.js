// door.js — where pages come in: one address for all the rooms of the server,
// each a world with a hub of its own (hub.js). The first thing a page says is
// which of them it has come for, and from then on it is that hub's.
import { PORT } from "/app/net/wire.js";

/** Listen at `port` of `address`: { port, room(name, fn(socket, hello)), close() }. A room that is not there closes on who asks for it. */
export function openDoor({ port = PORT, address = '127.0.0.1' } = {}) {
    const server = new WebSocketServer({ port, host: address }), rooms = new Map();
    server.on('connection', (socket) => {
        socket.binaryType = 'arraybuffer';
        socket.onmessage = ({ data }) => {
            let m = null;
            try { m = typeof data === 'string' ? JSON.parse(data) : null; } catch { /* (Not one of ours.) */ }
            const enter = m?.hello && rooms.get(m.room ?? 'valley');
            if (enter) enter(socket, m); else socket.close();
        };
    });
    return {
        port: server.address().port,
        room(name, fn) { rooms.set(name, fn); },
        close: () => server.close(),
    };
}
