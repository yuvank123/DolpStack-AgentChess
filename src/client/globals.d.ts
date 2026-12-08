// Legacy browser libs loaded via <script> tags in views/partials/head.html
declare const $: any;
declare const Chess: any;
declare const Chessboard: any;
// Global Socket.IO client instance initialized by `let socket = io();` in views/partials/head.html
declare const socket: {
  readonly id?: string;
  readonly connected: boolean;
  readonly disconnected: boolean;
  emit(event: string, ...args: unknown[]): void;
  on(event: string, cb: (...args: any[]) => void): void;
  once(event: string, cb: (...args: any[]) => void): void;
  off(event: string, cb?: (...args: any[]) => void): void;
};
