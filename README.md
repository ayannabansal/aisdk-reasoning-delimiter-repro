# AI SDK: `extractReasoningMiddleware` misses a delimiter in `streamText` when it starts with a repeated character

With custom delimiters such as `{ opening: '[[think]]', closing: '[[/think]]' }`,
`streamText` returns a different result from `generateText` when the stream
splits a delimiter right after its repeated first characters (`[[`):

- split inside the opening delimiter: the reasoning is not extracted and the
  raw delimiters appear in the text;
- split inside the closing delimiter: the answer text is empty and the answer
  ends up inside the reasoning.

No network access or API key is needed. The model is a stand-in that replays
fixed chunks.

## Run

```
npm install
node repro.mjs
```

## Output (ai 7.0.188, Node v26.8.2)

```
OK     CONTROL  <think>, split inside the opening tag
         chunks       ["<th","ink>plan</think>answer"]
         generateText text="answer" reasoning="plan"
         streamText   text="answer" reasoning="plan"
OK     CONTROL  [[think]], not split
         chunks       ["[[think]]plan[[/think]]answer"]
         generateText text="answer" reasoning="plan"
         streamText   text="answer" reasoning="plan"
OK     CONTROL  [[think]], split after one "["
         chunks       ["[","[think]]plan[[/think]]answer"]
         generateText text="answer" reasoning="plan"
         streamText   text="answer" reasoning="plan"
WRONG  BUG      [[think]], opening split after "[["
         chunks       ["[[","think]]plan[[/think]]answer"]
         generateText text="answer" reasoning="plan"
         streamText   text="[[think]]plan[[/think]]answer" reasoning=undefined
WRONG  BUG      [[think]], closing split after "[["
         chunks       ["[[think]]plan[[","/think]]answer"]
         generateText text="answer" reasoning="plan"
         streamText   text="" reasoning="plan[[/think]]answer"

Two-chunk splits of "[[think]]plan[[/think]]answer" that give a wrong result: [2,15] of 28
```

## Cause

`packages/ai/src/util/get-potential-start-index.ts` is meant to return the
largest suffix of the buffered text that is a prefix of the delimiter, but its
loop starts at the last character and returns the first hit, which is the
smallest such suffix. For the buffer `[[` and the delimiter `[[think]]` it
returns index 1 instead of 0, so the first `[` is published as text and the
remaining `[think]]` no longer matches.

## Possible fix

Scan from the longest candidate suffix to the shortest:

```ts
for (let i = Math.max(0, text.length - searchedText.length + 1); i < text.length; i++) {
  const suffix = text.substring(i);
  if (searchedText.startsWith(suffix)) {
    return i;
  }
}
```

With this change applied to the built package, every row above prints `OK`
and no two-chunk split gives a wrong result.
