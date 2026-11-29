import { io } from 'socket.io-client';
export const socket = io({ autoConnect: false, transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
export const call = (ev: string, data?: unknown) => new Promise<any>((res) => socket.emit(ev, data, res));
