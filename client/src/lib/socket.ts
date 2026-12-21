import { io } from 'socket.io-client';

/**
 * In dev the Vite proxy forwards /socket.io to the server, so same-origin works.
 * In production either serve the client from the server (same origin), or set VITE_SERVER_URL.
 */
const SERVER_URL: string | undefined = import.meta.env.VITE_SERVER_URL || undefined;

export const createSocket = () =>
  io(SERVER_URL, {
    transports: ['websocket', 'polling'],
    reconnectionDelayMax: 4000,
  });
