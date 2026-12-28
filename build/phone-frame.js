/* global AbortController, addEventListener, clearInterval, ControllerPlus, document, location, parent, self, setInterval */

/**
 * The script of phone.html. It opens a room for one phone on the pairing service, with the arcade's own
 * pinned copy of the Controller+ SDK (the script before this one), and passes messages between that room and the game (shared/phone-link.ts, which checks
 * everything it is told). Plain JavaScript, because it goes into the page exactly as written and the
 * page's policy pins it by its hash (build/phone-page.ts).
 *
 * Nothing is sent to the service until the game asks for a room, which it does when a player chooses CONNECT.
 */
(() => {
  const { host } = document.currentScript.dataset;

  const open = async (port, game) => {
    let room;
    let players;
    let view;
    let timer;
    let opening = true;
    let closed = false;
    const cancel = new AbortController();
    // The room has one seat, and the service keeps it for a phone that drops out.
    const phone = () => players?.values().next().value;
    const bits = (buttons) => buttons.reduce((sum, value, i) => (value >= 0.5 ? sum | (1 << i) : sum), 0);
    const report = (all = players) => {
      const p = all.values().next().value;
      port.postMessage({
        online: all.online,
        phone: p ? { name: p.name, connected: p.connected, x: p.input.axes[0], y: p.input.axes[1], buttons: bits(p.input.buttons) } : null,
      });
    };
    const close = () => {
      closed = true;
      // A room that is still being made is given up. The code below then finishes closing.
      if (opening) return cancel.abort();
      clearInterval(timer);
      players?.close();
      room?.close();
      port.postMessage({ closed: true });
    };

    port.onmessage = ({ data }) => {
      const p = phone();
      if (data.close) close();
      else if (data.view) {
        view = data.view;
        if (p?.connected) room.view(p.id, view);
      } else if (data.rumble && p?.connected) room.rumble(p.id, data.rumble);
    };
    addEventListener('pagehide', close);

    try {
      const { createRoom, trackPlayers } = ControllerPlus;
      room = await createRoom({ game, maxPlayers: 1, relay: host, localControllers: false, signal: cancel.signal });
      opening = false;
      if (closed) return close();
      // The phone's own Disconnect frees the seat at once. The service says whose event it is; the rest is not read.
      room.on('event', ({ playerId, event }) => {
        if (event === 'controller-leave') room.remove(playerId);
      });
      // A connection that only dropped is 'reconnecting' and comes back by itself; these two do not.
      room.on('connection', ({ state }) => {
        if (state !== 'disconnected' && state !== 'moved') return;
        port.postMessage({ error: 'ended' });
        close();
      });
      port.postMessage({ room: { qr: room.qrSVG, code: room.joinCode } });
      // A phone that comes back has lost its controls, so it is sent them again.
      players = trackPlayers(room, { joined: (p) => view && room.view(p.id, view), changed: report });
      room.on('input', () => report());
      // Also at a steady beat, so the game can tell a held stick from a frame that has stopped working.
      timer = setInterval(report, 250);
    } catch (error) {
      opening = false;
      if (!closed) port.postMessage({ error: error?.code ?? 'unreachable' });
      close();
    }
  };

  addEventListener('message', ({ source, origin, data, ports }) => {
    // Only for the arcade's own page, and only while sandboxed: a frame with an origin could read what the arcade saves.
    if (self.origin === 'null' && source === parent && origin === location.origin && ports[0]) open(ports[0], data.game);
  });
})();
