/* Salt Lake Air on Cloudflare.

   Cloudflare serves the page and data.json as plain files, without running this script.
   The script is only a timer: it starts the hourly data update on GitHub, because GitHub's own
   timer skips most hours. It needs one secret, GITHUB_TOKEN (a fine-grained token for this repo
   with Actions: Read and write).

   It runs twice an hour. The :15 run starts the update. The :45 run does nothing unless the :15 one
   was missed, so one failure costs half an hour instead of leaving the page on old data. */

const DISPATCH = "https://api.github.com/repos/frew425/salt-lake-air/actions/workflows/update-data.yml/dispatches";
const FRESH_MIN = 40; // data newer than this doesn't need an update yet

export default {
  // Only addresses that don't match a file reach this.
  fetch() { return new Response("Not found", { status: 404 }); },
  async scheduled(event, env) { await keepFresh(env); },
};

async function dataAge(env) {
  try {
    const r = await env.ASSETS.fetch("https://assets.local/data.json");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const min = (Date.now() - Date.parse((await r.json()).generated_at)) / 6e4;
    return Number.isFinite(min) ? min : Infinity;
  } catch (e) { console.warn("Couldn't read data.json:", e.message); return Infinity; }
}

async function keepFresh(env) {
  const age = await dataAge(env), old = Number.isFinite(age) ? `${Math.round(age)} min old` : "of unknown age";
  if (age < FRESH_MIN) { console.log(`Data is ${old}; nothing to do.`); return; }
  if (!env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN is missing. Add it under this Worker's Settings, Variables and Secrets.");
  const r = await fetch(DISPATCH, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN.trim()}`, Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "salt-lake-air", "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: "main" }),
  });
  if (!r.ok) {
    const why = r.status === 401 ? "The token has expired or was pasted wrong."
      : r.status === 403 || r.status === 404 ? "The token needs Actions: Read and write on this repo."
      : (await r.text()).slice(0, 200);
    throw new Error(`GitHub didn't start the update (HTTP ${r.status}). ${why}`);
  }
  console.log(`Data was ${old}; started an update.`);
}
