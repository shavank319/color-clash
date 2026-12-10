import { io } from "socket.io-client";

// The game server. During development it runs on this PC at port 3001.
export const socket = io("http://localhost:3001");
