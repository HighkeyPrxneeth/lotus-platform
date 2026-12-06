// Reads a Server-Sent Events stream in tests: each event is a block of "field: value" lines
// ending in a blank line, and a line starting with ":" is a comment.

interface ServerSentEvent {
  event: string;
  id?: string;
  data?: string;
  comment?: string;
}

/** Minimal EventSource for tests: yields parsed events until the caller aborts. */
export async function openStream(url: string, headers: Record<string, string> = {}) {
  const controller = new AbortController();
  const response = await fetch(url, { headers, signal: controller.signal });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  const queue: ServerSentEvent[] = [];

  /**
   * One event block. A "retry" line counts as its own kind of event, and so does a bare comment.
   */
  function parse(block: string): ServerSentEvent {
    const event: ServerSentEvent = { event: "message" };
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) event.comment = line.slice(1).trim();
      else {
        const [field, ...rest] = line.split(":");
        const value = rest.join(":").replace(/^ /, "");
        if (field === "event") event.event = value;
        if (field === "id") event.id = value;
        if (field === "data") event.data = value;
        if (field === "retry") event.event = "retry";
      }
    }
    if (event.comment !== undefined && event.event === "message") event.event = "comment";
    return event;
  }

  /** Waits for the next event matching `predicate`, skipping others. */
  async function next(
    predicate: (event: ServerSentEvent) => boolean = () => true,
    timeoutMs = 5000,
  ) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const index = queue.findIndex(predicate);
      if (index >= 0) return queue.splice(index, 1)[0]!;
      if (Date.now() > deadline) throw new Error("Timed out waiting for a server-sent event.");
      const chunk = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Timed out reading stream.")), timeoutMs).unref(),
        ),
      ]);
      if (chunk.done) throw new Error("Stream ended.");
      buffer += chunk.value;
      // Move every complete event (text up to a blank line) into the queue.
      let blockEnd = buffer.indexOf("\n\n");
      while (blockEnd >= 0) {
        queue.push(parse(buffer.slice(0, blockEnd)));
        buffer = buffer.slice(blockEnd + 2);
        blockEnd = buffer.indexOf("\n\n");
      }
    }
  }

  return {
    response,
    next,
    close() {
      controller.abort();
      reader.cancel().catch(() => {});
    },
  };
}
