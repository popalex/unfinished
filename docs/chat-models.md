# Chat models

Start with **`qwen3.5:4b`** in Ollama. Keep **`qwen3.5:2b`** as the smaller
option if replies take too long on the Intel Core i7-6700. The chat model
interprets requests and can inspect a reference image. Runpod draws the image.

## Why try 4B first?

"Make the third one darker" and "Why is the third one darker?" refer to the
same image. Only the first should spend GPU time. Choosing when to call an
editing tool matters as much as writing a good prompt.

[Ollama's Qwen3.5 tags](https://ollama.com/library/qwen3.5/tags) include 2B
and 4B. There is no 3B size in this family. The `qwen2.5:3b` used in Phonies
belongs to an older family.

| Published score                | [Qwen3.5 4B](https://huggingface.co/Qwen/Qwen3.5-4B#benchmark-results) | [Qwen3.5 2B](https://huggingface.co/Qwen/Qwen3.5-2B#benchmark-results) |
| ------------------------------ | ---------------------------------------------------------------------: | ---------------------------------------------------------------------: |
| IFBench, instruction following |                                                                   59.2 |                                                                   41.3 |
| BFCL-V4, function calling      |                                                                   50.3 |                                                                   43.6 |

These are Qwen's results. The 2B card reports these scores with thinking
enabled. We plan to start with thinking off for latency, and Ollama may use
different quantization. The scores justify trying 4B first. We still need to
check tool choices and response times on the target machine.

## Try an edit request

Run this standalone check with the Ollama CLI and `curl` in a shell that can
reach Ollama. On the project's Docker network, the service name is `ollama`.
For a separate Ollama installation, set `OLLAMA_HOST` to its reachable URL.
Leave host ports unpublished. The first Ollama command downloads the model
if needed. The request describes an editing tool without executing it, so it
requires no Runpod account.

```bash
export OLLAMA_HOST="${OLLAMA_HOST:-http://ollama:11434}"
ollama pull qwen3.5:4b
curl -fsS "${OLLAMA_HOST%/}/api/chat" \
  -H 'Content-Type: application/json' \
  --data-binary @- <<'JSON'
{
  "model": "qwen3.5:4b",
  "stream": false,
  "think": false,
  "options": {"num_ctx": 4096, "num_thread": 4},
  "messages": [
    {"role": "system", "content": "Call edit_image only when the user requests an edit. Answer questions in text."},
    {"role": "assistant", "content": "Here are four cabin images, numbered 1 through 4."},
    {"role": "user", "content": "Make the third one darker. Keep the red door."}
  ],
  "tools": [{
    "type": "function",
    "function": {
      "name": "edit_image",
      "description": "Edit one image in the latest group.",
      "parameters": {
        "type": "object",
        "properties": {
          "image_number": {"type": "integer", "minimum": 1, "maximum": 4},
          "instruction": {"type": "string"}
        },
        "required": ["image_number", "instruction"]
      }
    }
  }]
}
JSON
```

Look for one `edit_image` call in `message.tool_calls`, with `image_number` set
to 3 and the red door preserved in the instruction. Change the user message
to "Why is the third one darker?" and check that it makes no tool call. With
no pixels attached, the model should avoid claiming it can see the scene.

Repeat the requests with the model already loaded. Compare `total_duration`
and `load_duration` in the [Ollama chat response](https://docs.ollama.com/api/chat).
Divide nanoseconds by one billion for seconds. To try the smaller model, use
`qwen3.5:2b` in both the pull command and request. Test an actual photo
separately before judging vision latency.

## Provider settings

The planned Next.js server will expose one chat interface with two adapters.
These are proposed app settings. The app will translate them into provider
requests.

```dotenv
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://ollama:11434
OLLAMA_MODEL=qwen3.5:4b
OLLAMA_CONTEXT_LENGTH=4096
OLLAMA_NUM_THREAD=4
OLLAMA_THINKING=false
```

The example assumes an Ollama service on the same Compose network. If the
i7 struggles with 4B and 2B misses edits, use a private Ollama VM. Set up
an outbound tailnet route or proxy for the app before changing
`OLLAMA_BASE_URL`. The [Tailscale container](architecture.md#private-access)
handles incoming web traffic only. The browser never needs access to Ollama.

For a compatible Chat Completions endpoint, set `LLM_PROVIDER=openai-compatible`
and supply `OPENAI_BASE_URL`, `OPENAI_MODEL` and, when required, `OPENAI_API_KEY`
on the server. Keep keys out of browser settings and Git.

The provider and chat model can change between turns. Show which provider
will receive conversation context and check its support for images and tools
before sending the request. If the selected provider fails, offer a retry or
an explicit switch. Never forward a conversation to a different provider
automatically. Changing chat providers leaves the image model unchanged.
