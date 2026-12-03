// extractReasoningMiddleware misses a delimiter in streamText when the
// delimiter starts with a repeated character (for example "[[think]]") and
// the stream splits it right after those repeated characters.
// No network or API key: the model below is a stand-in that replays chunks.
import { generateText, streamText, wrapLanguageModel, extractReasoningMiddleware } from 'ai';

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const finishReason = { unified: 'stop', raw: 'stop' };

function standInModel(chunks) {
  return {
    specificationVersion: 'v4',
    provider: 'stand-in',
    modelId: 'stand-in',
    supportedUrls: {},
    async doGenerate() {
      return { content: [{ type: 'text', text: chunks.join('') }], finishReason, usage, warnings: [] };
    },
    async doStream() {
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            controller.enqueue({ type: 'text-start', id: 't' });
            for (const delta of chunks) controller.enqueue({ type: 'text-delta', id: 't', delta });
            controller.enqueue({ type: 'text-end', id: 't' });
            controller.enqueue({ type: 'finish', finishReason, usage });
            controller.close();
          },
        }),
      };
    },
  };
}

async function run(label, tagName, chunks) {
  const model = wrapLanguageModel({
    model: standInModel(chunks),
    middleware: extractReasoningMiddleware({ tagName }),
  });
  const generated = await generateText({ model, prompt: 'x' });
  const stream = streamText({ model, prompt: 'x' });
  const text = await stream.text;
  const reasoning = await stream.reasoningText;
  const ok = text === generated.text && reasoning === generated.reasoningText;
  console.log(`${ok ? 'OK   ' : 'WRONG'}  ${label}`);
  console.log(`         chunks       ${JSON.stringify(chunks)}`);
  console.log(`         generateText text=${JSON.stringify(generated.text)} reasoning=${JSON.stringify(generated.reasoningText)}`);
  console.log(`         streamText   text=${JSON.stringify(text)} reasoning=${JSON.stringify(reasoning)}`);
  return ok;
}

const brackets = { opening: '[[think]]', closing: '[[/think]]' };

await run('CONTROL  <think>, split inside the opening tag', 'think', ['<th', 'ink>plan</think>answer']);
await run('CONTROL  [[think]], not split', brackets, ['[[think]]plan[[/think]]answer']);
await run('CONTROL  [[think]], split after one "["', brackets, ['[', '[think]]plan[[/think]]answer']);
await run('BUG      [[think]], opening split after "[["', brackets, ['[[', 'think]]plan[[/think]]answer']);
await run('BUG      [[think]], closing split after "[["', brackets, ['[[think]]plan[[', '/think]]answer']);

// Every possible two-chunk split of the same response.
const full = '[[think]]plan[[/think]]answer';
const wrongSplits = [];
for (let i = 1; i < full.length; i++) {
  const model = wrapLanguageModel({
    model: standInModel([full.slice(0, i), full.slice(i)]),
    middleware: extractReasoningMiddleware({ tagName: brackets }),
  });
  const stream = streamText({ model, prompt: 'x' });
  if ((await stream.text) !== 'answer' || (await stream.reasoningText) !== 'plan') wrongSplits.push(i);
}
console.log(`\nTwo-chunk splits of ${JSON.stringify(full)} that give a wrong result: ${JSON.stringify(wrongSplits)} of ${full.length - 1}`);
