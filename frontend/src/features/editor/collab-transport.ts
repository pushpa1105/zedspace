import type { Transport } from "@buffmomo/zeditor/collab";

import { api, ApiError, WS_URL } from "@/lib/api";

/** Server close codes (backend: modules/collab/application/collab.service.ts). */
const ACCESS_REVOKED = 4403;
const ACCESS_CHANGED = 4401;
/** Frame types: the package's document update, and the server's "that update is stored". */
const [UPDATE, SAVED] = [1, 4];

function emitter<T = void>() {
  const listeners = new Set<(value: T) => void>();
  return {
    on: (fn: (value: T) => void) => (listeners.add(fn), () => void listeners.delete(fn)),
    emit: (value: T) => listeners.forEach((fn) => fn(value)),
  };
}

/**
 * The editor's `Transport` over the API's WebSocket. Unlike a fixed-URL socket it asks
 * the API for a fresh one-minute ticket before every (re)connect, so each connection is
 * authorized against the user's current access. Reconnects with exponential backoff.
 *
 * It also counts the updates the server has not yet confirmed as stored and reports
 * `saving(true | false)`; the confirmation frames never reach the editor package.
 */
export function pageTransport(
  pageId: string,
  on: { revoked: () => void; accessChanged: () => void; saving: (busy: boolean) => void },
): Transport {
  const message = emitter<Uint8Array>();
  const open = emitter();
  const close = emitter();
  let socket: WebSocket | null = null;
  let wanted = false;
  let connecting = false;
  let attempts = 0;
  let unsaved = 0;
  const count = (next: number) => {
    if (!unsaved !== !next) on.saving(next > 0);
    unsaved = next;
  };
  let timer: ReturnType<typeof setTimeout>;

  const retry = () => {
    if (wanted)
      timer = setTimeout(() => void start(), Math.min(15_000, 500 * 2 ** attempts++));
  };

  async function start() {
    if (!wanted || socket || connecting) return;
    connecting = true;
    try {
      const { ticket } = await api<{ ticket: string }>(`/pages/${pageId}/collab-ticket`, {
        method: "POST",
      });
      if (!wanted) return;
      const ws = new WebSocket(`${WS_URL}/collab?ticket=${encodeURIComponent(ticket)}`);
      ws.binaryType = "arraybuffer";
      socket = ws;
      let opened = false;
      ws.onopen = () => {
        opened = true;
        attempts = 0;
        open.emit();
      };
      ws.onmessage = (event) => {
        const data = new Uint8Array(event.data as ArrayBuffer);
        if (data[0] === SAVED) count(unsaved - 1);
        else message.emit(data);
      };
      ws.onclose = (event) => {
        socket = null;
        count(0); // whatever was unconfirmed is sent again after reconnecting
        if (opened) close.emit();
        if (event.code === ACCESS_REVOKED) {
          wanted = false;
          return on.revoked();
        }
        if (event.code === ACCESS_CHANGED) on.accessChanged();
        retry();
      };
    } catch (failure) {
      // 403/404: the page is gone or no longer ours. Anything else is worth retrying.
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
        wanted = false;
        on.revoked();
      } else retry();
    } finally {
      connecting = false;
    }
  }

  return {
    get connected() {
      return socket?.readyState === WebSocket.OPEN;
    },
    send: (data) => {
      if (socket?.readyState !== WebSocket.OPEN) return;
      socket.send(data as Uint8Array<ArrayBuffer>);
      if (data[0] === UPDATE) count(unsaved + 1);
    },
    onMessage: message.on,
    onOpen: open.on,
    onClose: close.on,
    connect() {
      wanted = true;
      void start();
    },
    disconnect() {
      wanted = false;
      clearTimeout(timer);
      socket?.close();
    },
  };
}
