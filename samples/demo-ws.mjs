// Учебный источник WebSocket. Запуск из корня проекта через node samples/demo-ws.mjs
import { WebSocketServer } from "ws";
const server = new WebSocketServer({ host: "127.0.0.1", port: 8765 });
const start = Date.now();
server.on("listening", () => console.log("Стенд P01 · ws://localhost:8765 · Ctrl+C для остановки"));
server.on("connection", (socket) => {
  const tick = () => {
    const step = Math.floor((Date.now() - start) / 1000) % 40;
    const readings = {
      camera: Number(step >= 20 && step < 30),
      lidar: Number(step >= 10 && step < 30),
      wind: Math.round((6 + 4 * Math.sin(step * 0.22)) * 10) / 10,
    };
    for (const [id, value] of Object.entries(readings))
      socket.send(JSON.stringify({ site: "R1", id, value }));
  };
  tick();
  const timer = setInterval(tick, 1000);
  socket.on("close", () => clearInterval(timer));
  socket.on("error", () => clearInterval(timer));
});
