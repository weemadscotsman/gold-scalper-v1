
export async function generateLocalUI(prompt: string) {
  const res = await fetch("http://localhost:3333/generate-ui", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt })
  });
  const { html } = await res.json();
  return URL.createObjectURL(new Blob([html], { type: "text/html" }));
}
