// Legacy browser libs loaded via <script> tags in views/partials/head.html
declare const $: any;
declare const Chess: any;
declare const Chessboard: any;
declare const socket: {
  emit(event: string, ...args: unknown[]): void;
  on(event: string, cb: (...args: any[]) => void): void;
};
