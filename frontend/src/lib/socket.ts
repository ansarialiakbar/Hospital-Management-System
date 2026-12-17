import { io, type Socket } from 'socket.io-client';

function resolveSocketBaseUrl(): string {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
  try {
    const parsed = new URL(apiUrl);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return 'http://localhost:4000';
  }
}

export function createRealtimeSocket(): Socket {
  return io(resolveSocketBaseUrl(), {
    withCredentials: true,
    transports: ['websocket', 'polling'],
  });
}
