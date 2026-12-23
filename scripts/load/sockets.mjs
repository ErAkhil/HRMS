// Live connections for the two-server checks.
import { createRequire } from "node:module";
import { sleep } from "./http.mjs";

const { io } = createRequire(new URL("../../frontend/package.json", import.meta.url))("socket.io-client");

/** A socket on `base` for this token, once the server has had time to put it in its rooms. */
export async function connect(base, token) {
  const socket = io(new URL(base).origin, { auth: { token }, transports: ["websocket"], reconnection: false, forceNew: true });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("socket did not connect")), 10_000);
    socket.once("connect", () => { clearTimeout(timer); resolve(); });
    socket.once("connect_error", (err) => { clearTimeout(timer); reject(err); });
  });
  // The server joins the rooms after looking the account up; give it a moment.
  await sleep(1500);
  return socket;
}

/** The first matching event, or null after `ms`. */
export const waitFor = (socket, event, match, ms) => new Promise((resolve) => {
  const timer = setTimeout(() => { socket.off(event, on); resolve(null); }, ms);
  function on(payload) {
    if (!match(payload)) return;
    clearTimeout(timer);
    socket.off(event, on);
    resolve(payload);
  }
  socket.on(event, on);
});
