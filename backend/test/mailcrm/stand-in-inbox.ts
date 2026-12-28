import net from "node:net";
import { onTestFinished } from "vitest";

/** An IMAP inbox on this computer. It can go quiet or hang up at one command, or be slow with every answer. */
export async function standInInbox({
  quietAt = "",
  hangUpAt = "",
  slowMs = 0,
}) {
  const answers: Record<string, string> = {
    CAPABILITY: "* CAPABILITY IMAP4rev1\r\n",
    LIST: '* LIST () "/" INBOX\r\n',
    EXAMINE: "* 1 EXISTS\r\n* OK [UIDVALIDITY 1] ok\r\n* OK [UIDNEXT 2] ok\r\n",
  };
  const server = net.createServer((socket) => {
    let buffer = "";
    let quiet = false;
    socket.on("error", () => undefined);
    socket.write("* OK IMAP4rev1 ready\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      let end: number;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const [tag, command = ""] = buffer.slice(0, end).split(" ");
        buffer = buffer.slice(end + 2);
        if (command === hangUpAt) {
          socket.destroy();
          return;
        }
        quiet ||= command === quietAt;
        if (quiet) continue;
        setTimeout(() => {
          if (!socket.destroyed)
            socket.write(`${answers[command] ?? ""}${tag} OK done\r\n`);
        }, slowMs);
      }
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  onTestFinished(() => {
    server.close();
  });
  return {
    host: "127.0.0.1",
    port: (server.address() as net.AddressInfo).port,
    ssl: false,
    username: "office@example.com",
    password: "sample app password",
  };
}
