import { createBrowserPollingQa } from "./browser-transport.mjs";

export function initializePollingQa(root = document, createQa = createBrowserPollingQa) {
  const choices = [...root.querySelectorAll("[data-prepare]")];
  const execute = root.querySelector("#execute");
  const output = root.querySelector("#output");
  let qa;
  let plan;
  let terminalStop = false;
  const setChoicesDisabled = disabled => { for (const choice of choices) choice.disabled = disabled; };
  for (const prepare of choices) prepare.addEventListener("click", async () => {
    if (terminalStop) return;
    setChoicesDisabled(true); execute.disabled = true; plan = undefined;
    try {
      qa = await createQa();
      const prepared = await qa[prepare.dataset.prepare](); plan = prepared.plan;
      output.textContent = JSON.stringify(prepared.preview, null, 2);
      execute.disabled = false;
    } catch (error) {
      terminalStop = true;
      output.textContent = String(error) + "\n\nTERMINAL STOP: do not reload, retry, or choose the other rate.";
    }
  });
  execute.addEventListener("click", async () => {
    if (terminalStop) return;
    execute.disabled = true;
    try { output.textContent += "\n\nEXECUTING ONE BOUNDED TRANSACTION…\n" + JSON.stringify(await qa.execute(plan), null, 2); }
    catch (error) {
      terminalStop = true;
      output.textContent += "\n\n" + String(error) + "\n\nTERMINAL STOP: do not reload, retry, or choose the other rate.";
    }
    finally { if (!terminalStop) setChoicesDisabled(false); plan = undefined; }
  });
}

if (typeof document !== "undefined") initializePollingQa();
