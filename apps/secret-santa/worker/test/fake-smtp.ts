/**
 * A scripted mail server. Answers normally unless `script` says otherwise.
 */
export type Script = (
  command: string
) => string | string[] | 'close' | undefined;

export function fakeSmtp(script: Script = () => undefined) {
  const commands: string[] = [];
  const messages: string[] = [];
  let connections = 0;

  const connect = (): Socket => {
    connections += 1;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let toClient!: ReadableStreamDefaultController<Uint8Array>;
    let closed = false;
    let inData = false;
    let buffer = '';

    const close = () => {
      if (!closed) toClient.close();
      closed = true;
    };
    const answer = (command: string, normal: string) => {
      const reply = script(command) ?? normal;
      if (reply === 'close') return close();
      for (const part of [reply].flat()) {
        if (!closed) toClient.enqueue(encoder.encode(part));
      }
    };
    const normalReply = (line: string) => {
      if (line.startsWith('EHLO'))
        return '250-hello\r\n250-SIZE\r\n250 AUTH\r\n';
      if (line.startsWith('AUTH')) return '235 2.7.0 ok\r\n';
      if (line === 'DATA') return '354 go\r\n';
      if (line === 'QUIT') return '221 bye\r\n';
      return '250 2.0.0 ok\r\n';
    };

    const readable = new ReadableStream<Uint8Array>({
      start(controller) {
        toClient = controller;
        answer('connect', '220 ready\r\n');
      },
    });
    const writable = new WritableStream<Uint8Array>({
      write(chunk) {
        if (closed) throw new Error('closed');
        buffer += decoder.decode(chunk, { stream: true });
        for (;;) {
          const end = buffer.indexOf(inData ? '\r\n.\r\n' : '\r\n');
          if (end < 0) return;
          const text = buffer.slice(0, end);
          buffer = buffer.slice(end + (inData ? 5 : 2));
          if (inData) {
            inData = false;
            messages.push(text);
            answer('message', '250 2.0.0 accepted\r\n');
          } else {
            commands.push(text);
            const reply = script(text) ?? normalReply(text);
            inData = text === 'DATA' && String(reply).startsWith('354');
            answer(text, normalReply(text));
          }
        }
      },
    });
    return {
      readable,
      writable,
      close: async () => close(),
    } as unknown as Socket;
  };

  return {
    connect,
    commands,
    messages,
    get connections() {
      return connections;
    },
  };
}
