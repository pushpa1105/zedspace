import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { WebSocket, WebSocketServer } from 'ws';
import { AppConfig } from '../../../config/index.js';
import { CLOSE, CollabService, type Peer, type Seat } from '../application/collab.service.js';

export const COLLAB_PATH = '/collab';
const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const PING_INTERVAL_MS = 30_000;

/**
 * WebSocket endpoint `GET /collab?ticket=…` on the API's own HTTP server. It only moves
 * bytes: authentication, authorization and persistence are CollabService's job.
 */
@Injectable()
export class CollabGateway implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });
  private readonly alive = new WeakSet<WebSocket>();
  private pinger?: NodeJS.Timeout;

  constructor(
    private readonly host: HttpAdapterHost,
    private readonly collab: CollabService,
    private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    const server = this.host.httpAdapter.getHttpServer() as Server;
    server.on('upgrade', (req, socket, head) => void this.upgrade(req, socket, head));
    // Half-open connections would otherwise keep a ghost cursor on everyone's screen.
    this.pinger = setInterval(() => {
      for (const ws of this.wss.clients) {
        if (!this.alive.has(ws)) ws.terminate();
        this.alive.delete(ws);
        ws.ping();
      }
    }, PING_INTERVAL_MS).unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.pinger);
    for (const ws of this.wss.clients) ws.close(CLOSE.RETRY);
    this.wss.close();
  }

  private async upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const url = new URL(req.url ?? '', 'http://localhost');
    if (url.pathname !== COLLAB_PATH) return void socket.destroy();
    try {
      // Browsers always send Origin; only the configured frontends may open a socket.
      const { corsOrigins } = this.config.http;
      const origin = req.headers.origin;
      if (origin && !corsOrigins.includes('*') && !corsOrigins.includes(origin)) {
        throw new Error('origin not allowed');
      }
      const seat = await this.collab.authorize(url.searchParams.get('ticket') ?? '');
      this.wss.handleUpgrade(req, socket, head, (ws) => this.attach(ws, seat));
    } catch {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    }
  }

  private attach(ws: WebSocket, seat: Seat): void {
    const peer: Peer = {
      userId: seat.userId,
      access: seat.access,
      clientIds: new Set(),
      send: (data) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(data);
      },
      close: (code) => ws.close(code),
    };
    this.alive.add(ws);
    ws.on('pong', () => this.alive.add(ws));
    // One promise chain per connection keeps frames in arrival order.
    let chain = this.collab.join(seat, peer);
    ws.on('message', (data: Buffer) => {
      chain = chain.then(() => this.collab.receive(seat.pageId, peer, data));
    });
    ws.on('close', () => {
      chain = chain.catch(() => {}).then(() => this.collab.leave(seat.pageId, peer));
    });
    ws.on('error', () => ws.terminate());
    chain.catch(() => ws.close(CLOSE.RETRY));
  }
}
