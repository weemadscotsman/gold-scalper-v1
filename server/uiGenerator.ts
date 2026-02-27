
import fetch from "node-fetch";

const OLLAMA_URL = "http://localhost:11434/api/generate";

export async function generateUI(prompt: string) {
  const systemPrompt = `
You are a UI generator.
Output ONLY valid HTML.
Inline all CSS in <style>.
Dark CRT / glass / neon aesthetic.
No explanations.
`;

  const res = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "qwen2.5-coder:7b",
      stream: false,
      prompt: systemPrompt + "\nUSER PROMPT:\n" + prompt
    })
  });

  const data = await res.json();
  return data.response;
}
