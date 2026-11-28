import { A9_DEVICE_FILTERS, hasSupportedA9Configuration, hasA9ReceiverConfiguration } from "./devices.js";
import { readReceiverA9, readReceiverDpiCapabilities, receiverDisplayCapabilities, canEditReceiverDpi, setReceiverInactiveDpi, setReceiverInactivePolling, setExperimentalReceiverActivePreset } from "./a9-receiver.js";
import {
  parsePollingRates, readA9, readA9DpiCapabilities, resolveConfiguredDpis,
  resolveModeDpi, setInactiveDpi, setProvenInactiveWiredPolling,
  TESTED_FIRMWARE, type DpiCapabilities, type ProvenPollingIndex, type Snapshot
} from "./a9-protocol.js";

export function initializeMouseBridge(doc: Document = document, nav: Navigator = navigator, secure = isSecureContext, localPresetQA = false) {
  const connect = doc.querySelector<HTMLButtonElement>("#connect")!;
  const refresh = doc.querySelector<HTMLButtonElement>("#reconnect")!;
  const badge = doc.getElementById("connection-state")!;
  const status = doc.getElementById("status")!;
  const diagnostics = doc.getElementById("diagnostics")!;
  const controls = doc.getElementById("controls")!;
  const mode = doc.querySelector<HTMLSelectElement>("#mode")!;
  const level = doc.querySelector<HTMLSelectElement>("#level")!;
  const apply = doc.querySelector<HTMLButtonElement>("#apply")!;
  const friendly = doc.getElementById("friendly-controls")!;
  const friendlyMode = doc.querySelector<HTMLSelectElement>("#friendly-mode")!;
  const friendlyLevel = doc.querySelector<HTMLSelectElement>("#friendly-level")!;
  const friendlyApply = doc.querySelector<HTMLButtonElement>("#friendly-apply")!;
  const finishPanel = doc.getElementById("finish-panel")!;
  const draftSummary = doc.getElementById("draft-summary")!;
  const draftStatus = doc.getElementById("draft-status")!;
  const discardDraft = doc.querySelector<HTMLButtonElement>("#discard-draft")!;
  const settingsCard = doc.getElementById("settings-card")!;
  const developerMode = doc.getElementById("developer-mode")!;
  const finishResult = doc.getElementById("finish-result")!;
  const finishHeading = doc.getElementById("finish-heading")!;
  const finishDetail = doc.getElementById("finish-detail")!;
  const finishSummary = doc.getElementById("finish-summary")!;
  const finishEdit = doc.querySelector<HTMLButtonElement>("#finish-edit")!;
  const presetInstruction = doc.getElementById("preset-instruction")!;
  const pollingCaption = doc.getElementById("polling-caption")!;
  const connectionKind = doc.getElementById("connection-kind")!;
  const activationPanel = doc.getElementById("activation-panel")!;
  const activePreset = doc.querySelector<HTMLSelectElement>("#active-preset")!;
  const activatePreset = doc.querySelector<HTMLButtonElement>("#activate-preset")!;
  const activationStatus = doc.getElementById("activation-status")!;
  const physicalPresetTip = doc.getElementById("physical-preset-tip")!;
  const savedPresets = doc.getElementById("saved-presets")!;
  const reviewHeading = doc.getElementById("review-heading")!;
  const presetOverview = doc.getElementById("preset-overview")!;
  const dpiSummary = doc.getElementById("dpi-summary")!;
  const dpiLevels = doc.getElementById("dpi-levels")!;
  const dpiChoices = doc.getElementById("dpi-choices")!;
  const dpiSelection = doc.getElementById("dpi-selection")!;
  const pollingSummary = doc.getElementById("polling-summary")!;
  const pollingPresetSummary = doc.getElementById("polling-preset-summary")!;
  const pollingControls = doc.getElementById("polling-controls")!;
  const pollingButtons = [125, 250, 500, 1000].map((hz, index) => ({
    hz, index: index as ProvenPollingIndex,
    button: doc.querySelector<HTMLButtonElement>("#polling-" + hz)!
  }));
  const tabs = Array.from(doc.querySelectorAll<HTMLButtonElement>("[data-panel]"));
  const available = secure && "hid" in nav;
  let device: HIDDevice | undefined;
  let current: Snapshot | undefined;
  let busy = false;
  let dpiButtons: HTMLButtonElement[] = [];
  const pendingDpi = new Map<number, number>();
  let pendingPolling: ProvenPollingIndex | undefined;
  let dpiLabels: string[] = [];
  let completed = false;
  function isReceiver(d=device) { return !!d && hasA9ReceiverConfiguration(d); }
  function bankLabel() { return isReceiver() ? "2.4GHz" : "wired"; }
  function pollingIndices(snapshot: Snapshot) { const p=parsePollingRates(snapshot.raw); return isReceiver() ? p.radioIndices : p.wiredIndices; }
  function pollingHz(snapshot: Snapshot) { const p=parsePollingRates(snapshot.raw); return isReceiver() ? p.radioHz : p.wiredHz; }
  function canEditDpi(snapshot: Snapshot,preset:number,slot?:number) { return isReceiver() ? canEditReceiverDpi(snapshot,preset,slot) : preset!==snapshot.activeMode; }
  function readSettings(selected:HIDDevice,expected?:Snapshot) {
    return isReceiver(selected)?readReceiverA9(selected,expected,(attempt,total)=>{
      if(selected===device)show("busy","Reconnecting","Wake the mouse. Retrying the read-only connection ("+attempt+" of "+total+")…");
    }):readA9(selected);
  }
  function readCapabilities(selected:HIDDevice,snapshot:Snapshot) { return isReceiver(selected)?readReceiverDpiCapabilities(selected,snapshot):readA9DpiCapabilities(selected); }
  function hasDraft() { return pendingDpi.size > 0 || pendingPolling !== undefined; }
  function resetDraft() { pendingDpi.clear(); pendingPolling = undefined; }
  function describeDpi(preset: number, slot: number) { return "Sensitivity · Preset " + (preset + 1) + " — " + dpiLabels[slot - 1]; }
  function describePolling(index: ProvenPollingIndex) { return (isReceiver() ? "2.4GHz polling" : "Wired polling") + " · Preset 3 — " + pollingButtons[index]!.hz.toLocaleString("en-US") + " Hz"; }
  function draftLines() {
    return [...pendingDpi.entries()].sort(([a], [b]) => a - b).map(([preset, slot]) =>
      describeDpi(preset, slot) + (current ? " (was " + dpiLabels[current.indices[preset]! - 1] + ")" : ""))
      .concat(pendingPolling === undefined ? [] : [describePolling(pendingPolling) +
        (current ? " (was " + pollingHz(current)[2]!.toLocaleString("en-US") + " Hz)" : "")]);
  }
  function renderPresetOverview() {
    savedPresets.hidden = presetOverview.hidden = !current || completed;
    if (!current) { presetOverview.replaceChildren(); return; }
    const snapshot = current;
    const rates = pollingHz(snapshot);
    presetOverview.replaceChildren(...snapshot.indices.map((slot, index) => {
      const item = doc.createElement("div");
      item.className = "preset-item";
      item.setAttribute("role", "listitem");
      item.dataset.active = String(index === snapshot.activeMode);
      const title = doc.createElement("strong");
      title.textContent = "Preset " + (index + 1);
      const dpi = doc.createElement("span");
      dpi.textContent = dpiLabels[slot - 1]!;
      const hz = doc.createElement("span");
      hz.textContent = rates[index]!.toLocaleString("en-US") + " Hz · " + bankLabel();
      const state = doc.createElement("small");
      state.textContent = index === snapshot.activeMode ? "Active" : "Saved";
      item.replaceChildren(title, dpi, hz, state);
      return item;
    }));
  }
  let activationSnapshot: Snapshot | undefined;
  function renderActivation(){
    const enabled=localPresetQA&&isReceiver()&&!!current&&!completed;
    activationPanel.hidden=!enabled;
    physicalPresetTip.hidden=enabled;
    if(!enabled){
      activePreset.disabled=activatePreset.disabled=true;
      activationSnapshot=undefined;activePreset.replaceChildren();
      return;
    }
    const snapshot=current!;
    if(activationSnapshot!==snapshot){
      activationSnapshot=snapshot;
      activePreset.replaceChildren(...snapshot.indices.map((slot,i)=>new Option("Preset "+(i+1)+" — "+dpiLabels[slot-1],String(i))));
      activePreset.value=String(snapshot.activeMode);
    }
    activePreset.disabled=busy||hasDraft();
    activatePreset.disabled=activePreset.disabled||activePreset.value===String(snapshot.activeMode);
    activationStatus.textContent=hasDraft()?"Save or discard pending edits before changing the active preset.":busy?"Checking the connected mouse…":"Currently active: Preset "+(snapshot.activeMode+1)+".";
  }
  activePreset.addEventListener("change",renderActivation);
  activatePreset.addEventListener("click",()=>void switchActivePreset());
  async function switchActivePreset(){
    if(!localPresetQA||busy||completed||hasDraft()||!current||!device||!isReceiver())return;
    const selected=device,expected=current,target=Number(activePreset.value),labels=[...dpiLabels];
    if(!Number.isInteger(target)||target<0||target>3||target===expected.activeMode)return;
    lock(true);
    show("busy","Activating","Checking saved settings and activating Preset "+(target+1)+"…");
    try{
      const after=await setExperimentalReceiverActivePreset(selected,expected,target);
      if(selected!==device)throw Error("Mouse disconnected.");
      if(!await readAndRender(selected,"",after,labels))throw Error("Fresh active preset verification unavailable.");
      show("connected","Connected","Preset "+(target+1)+" is active. Saved DPI and polling values verified.");
    }catch(error){
      if(selected===device)reportFailure(error,true);
      else clearSettings();
    }finally{lock(false);}
  }
  function renderDraft() {
    renderPresetOverview();
    renderActivation();
    finishPanel.hidden = !current || completed;
    const lines = draftLines();
    reviewHeading.textContent = lines.length ? "Review changes" : "Review settings";
    draftSummary.textContent = lines.length ? lines.join("\n") : "No changes selected.";
    draftStatus.textContent = busy ? "Checking your mouse. Keep it connected." : lines.length ? "Changes aren’t saved yet." : "No changes to save. Select Done to verify your current settings.";
    friendlyApply.textContent = lines.length ? "Save & Finish" : "Done";
    friendlyApply.dataset.pending = String(lines.length > 0);
    discardDraft.hidden = !lines.length;
    discardDraft.disabled = busy;
    friendlyApply.disabled = busy || !current || completed;
    refresh.disabled = busy || !available || hasDraft() || completed;
  }
  function showResult(success: boolean, heading: string, detail: string, lines: string[]) {
    completed = true;
    finishResult.dataset.outcome = success ? "success" : "error";
    finishHeading.textContent = heading;
    finishDetail.textContent = detail;
    finishSummary.textContent = lines.join("\n");
    finishEdit.textContent = success ? "Edit settings again" : "Refresh & review";
    settingsCard.hidden = developerMode.hidden = savedPresets.hidden = finishPanel.hidden = activationPanel.hidden = true;
    finishResult.hidden = false;
    connect.hidden = refresh.hidden = true;
    finishHeading.focus();
  }
  function resetResult() {
    completed = false;
    finishResult.hidden = true;
    settingsCard.hidden = developerMode.hidden = false;
    refresh.hidden = false;
  }

  function selectTab(tab: HTMLButtonElement) {
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute("aria-selected", String(selected));
      other.setAttribute("aria-pressed", String(selected));
      other.tabIndex = selected ? 0 : -1;
      doc.getElementById(other.dataset.panel!)!.hidden = !selected;
    }
  }
  for (const tab of tabs) {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", event => {
      const position = tabs.indexOf(tab);
      let next: number;
      switch (event.key) {
        case "ArrowRight": next = (position + 1) % tabs.length; break;
        case "ArrowLeft": next = (position + tabs.length - 1) % tabs.length; break;
        case "Home": next = 0; break;
        case "End": next = tabs.length - 1; break;
        default: return;
      }
      event.preventDefault();
      selectTab(tabs[next]!);
      tabs[next]!.focus();
    });
  }

  function show(state: string, label: string, message: string) {
    connect.hidden = completed || state === "connected" || (state === "busy" && Boolean(current));
    badge.dataset.state = state;
    badge.textContent = label;
    status.textContent = message;
  }

  function clearSettings() {
    current = undefined;
    resetDraft();
    dpiLabels = [];
    controls.hidden = friendly.hidden = pollingControls.hidden = true;
    dpiButtons = [];
    dpiChoices.replaceChildren();
    dpiSelection.textContent = "";
    dpiSummary.textContent = "Connect your mouse to see its sensitivity.";
    dpiLevels.textContent = "";
    pollingSummary.textContent = "Connect your mouse to see its polling rate.";
    presetInstruction.textContent = "Only inactive presets can be edited. Polling: inactive preset 3 only.";
    pollingCaption.textContent = "Edit polling for Preset 3.";
    connectionKind.textContent = "";
    pollingPresetSummary.textContent = "";
    for (const {button} of pollingButtons) button.setAttribute("aria-pressed", "false");
    diagnostics.textContent = "No current device settings.";
    renderDraft();
  }

  function lock(value: boolean) {
    busy = value;
    connect.disabled = busy || !available || completed;
    apply.disabled = mode.disabled = level.disabled = busy || !current || controls.hidden || completed;
    friendlyMode.disabled = friendlyLevel.disabled = busy || !current || friendly.hidden || completed;
    for (const button of dpiButtons) button.disabled = friendlyMode.disabled;
    for (const {button} of pollingButtons) button.disabled = busy || !current || pollingControls.hidden || completed;
    finishEdit.disabled = busy || !available;
    renderDraft();
  }

  function syncDpiSelection() {
    if (!current || friendly.hidden) return;
    const preset = Number(friendlyMode.value);
    const saved = current.indices[preset]!;
    const selected = pendingDpi.get(preset) ?? saved;
    friendlyLevel.value = String(selected);
    for (const button of dpiButtons) {
      button.setAttribute("aria-pressed", String(button.value === friendlyLevel.value));
    }
    dpiSelection.textContent = "Preset " + (preset + 1) + " has " + dpiLabels[saved - 1] + " saved." +
      (selected !== saved ? " Selected: " + dpiLabels[selected - 1] + "." : "");
    renderDraft();
  }
  function stageDpi(preset: number, slot: number) {
    if (busy || completed || !current || friendly.hidden || !Number.isInteger(preset) ||
      preset < 0 || preset > 3 || !canEditDpi(current,preset,slot) ||
      !Number.isInteger(slot) || slot < 1 || slot > dpiLabels.length) return;
    if (current.indices[preset] === slot) pendingDpi.delete(preset);
    else pendingDpi.set(preset, slot);
    friendlyMode.value = String(preset);
    syncDpiSelection();
  }

  function syncPollingSelection() {
    if (!current) return;
    const saved = pollingIndices(current)[2];
    const selected = pendingPolling ?? saved;
    pollingPresetSummary.textContent = "Preset 3 is set to " + pollingButtons[saved]!.hz + " Hz." +
      (selected !== saved ? " Selected: " + pollingButtons[selected]!.hz + " Hz." : "") +
      (current.activeMode === 2 ? " Switch to another preset on your mouse to edit this one." : "");
    for (const {button, index} of pollingButtons) button.setAttribute("aria-pressed", String(index === selected));
    renderDraft();
  }
  friendlyMode.addEventListener("change", syncDpiSelection);
  friendlyLevel.addEventListener("change", () => stageDpi(Number(friendlyMode.value), Number(friendlyLevel.value)));
  discardDraft.addEventListener("click", () => {
    if (busy || !current || completed) return;
    resetDraft();
    syncDpiSelection();
    syncPollingSelection();
  });

  function render(snapshot: Snapshot) {
    const hex = Array.from(snapshot.raw, value => value.toString(16).padStart(2, "0")).join(" ");
    diagnostics.textContent = "Model 0x" + snapshot.modelId.toString(16).padStart(8, "0") +
      " · Firmware 0x" + snapshot.firmware.toString(16) + " · Active mode " + (snapshot.activeMode + 1) +
      " · DPI indices " + snapshot.indices.join(", ") + " · Exact settings " + hex;
    const polling = parsePollingRates(snapshot.raw);
    diagnostics.textContent += " · Wired polling indices " + polling.wiredIndices.join(", ") +
      " · Radio polling indices " + polling.radioIndices.join(", ");
    connectionKind.textContent = isReceiver() ? "2.4GHz receiver" : "USB cable";
    presetInstruction.textContent = isReceiver() ? "Wireless DPI: inactive preset 3, 1,600 or 2,400 DPI. Use USB for other DPI settings." : "Only inactive presets can be edited. Wired polling: inactive preset 3 only.";
    pollingCaption.textContent = "Edit " + (isReceiver() ? "2.4GHz" : "wired") + " polling for Preset 3.";
    pollingSummary.textContent = "In use · Preset " + (snapshot.activeMode + 1) + " — " + pollingHz(snapshot)[snapshot.activeMode] + " Hz · " + bankLabel();
    pollingPresetSummary.textContent = "Preset 3 is set to " + pollingHz(snapshot)[2] + " Hz." +
      (snapshot.activeMode === 2 ? " Switch to another preset on your mouse to edit this one." : "");
    for (const {button, hz} of pollingButtons) button.setAttribute("aria-pressed", String(hz === pollingHz(snapshot)[2]));
  }

  function renderCapabilities(snapshot: Snapshot, capabilities: DpiCapabilities, preferredPreset: string) {
    if (capabilities.modelId !== snapshot.modelId || capabilities.firmware !== snapshot.firmware) {
      throw new Error("Device identity changed.");
    }
    if (snapshot.firmware !== TESTED_FIRMWARE) throw new Error("Firmware not hardware-verified.");
    const slots = resolveConfiguredDpis(capabilities.info, capabilities.entries);
    const labels = slots.map(slot => slot.cpi.toLocaleString("en-US") + " DPI");
    dpiLabels = labels;
    const savedLabels = snapshot.indices.map(index => resolveModeDpi(slots, index).cpi.toLocaleString("en-US") + " DPI");
    dpiSummary.textContent = "In use · Preset " + (snapshot.activeMode + 1) + " — " + savedLabels[snapshot.activeMode];
    dpiLevels.textContent = "";
    diagnostics.textContent += " · DPI encoding " + capabilities.info.encoding +
      " · Configured sensor codes " + capabilities.info.configuredCodes.join(", ") +
      " · Supported CPI records " + capabilities.entries.length;
    const inactive = snapshot.indices.map((_, index) => index).filter(index => canEditDpi(snapshot,index));
    const editableSlots = labels.map((label,i)=>({label,i:i+1})).filter(({i})=>!isReceiver()||i===2||i===3);
    friendlyMode.replaceChildren(...inactive.map(index => new Option("Preset " + (index + 1) + " — " + savedLabels[index], String(index))));
    if (inactive.some(index => String(index) === preferredPreset)) friendlyMode.value = preferredPreset;
    friendlyLevel.replaceChildren(...editableSlots.map(({label,i}) => new Option(label, String(i))));
    dpiButtons = editableSlots.map(({label,i}) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.value = String(i);
      button.addEventListener("click", () => {
        if (busy || !current || friendly.hidden) return;
        stageDpi(Number(friendlyMode.value), Number(button.value));
      });
      return button;
    });
    dpiChoices.replaceChildren(...dpiButtons);
    mode.replaceChildren(...inactive.map(index => new Option("Mode " + (index + 1) + " — index " + snapshot.indices[index], String(index))));
    level.replaceChildren(...editableSlots.map(({label,i}) => new Option("Index " + i + " — " + label, String(i))));
    current = snapshot;
    controls.hidden = friendly.hidden = inactive.length === 0;
    if(!inactive.length && isReceiver()) dpiSummary.textContent += " · Read only. Use USB for other DPI settings.";
    pollingControls.hidden = snapshot.activeMode === 2;
    syncDpiSelection();
    syncPollingSelection();
  }

  async function readAndRender(selected: HIDDevice, preferredPreset = "", expected?: Snapshot, expectedLabels?: string[]) {
    const snapshot = await readSettings(selected,expected);
    if (selected !== device) return false;
    if (expected && (snapshot.modelId !== expected.modelId || snapshot.firmware !== expected.firmware ||
      !snapshot.raw.every((value, index) => value === expected.raw[index]))) {
      throw new Error("Settings changed. Read again.");
    }
    render(snapshot);
    try {
      const capabilities = isReceiver(selected) ? receiverDisplayCapabilities(selected,snapshot) : await readCapabilities(selected,snapshot);
      if (selected !== device) return false;
      if (expectedLabels && resolveConfiguredDpis(capabilities.info, capabilities.entries)
        .map(slot => slot.cpi.toLocaleString("en-US") + " DPI").join("|") !== expectedLabels.join("|")) {
        throw new Error("DPI table changed.");
      }
      renderCapabilities(snapshot, capabilities, preferredPreset);
    } catch (error) {
      if (selected !== device) return false;
      const detail = diagnostics.textContent;
      clearSettings();
      diagnostics.textContent = detail + " · " + String(error);
      dpiSummary.textContent = "Sensitivity settings could not be verified.";
      show("error", "Settings unavailable", "Refresh settings to read your mouse again. Editing is unavailable until the read succeeds.");
      return false;
    }
    show("connected", "Connected", "Your mouse settings are ready.");
    return true;
  }

  function reportFailure(error: unknown, editing: boolean) {
    const detail = error instanceof Error ? error.message : String(error);
    clearSettings();
    diagnostics.textContent = detail;
    if (/^UNCERTAIN:|^Change failed; restoration could not be verified|Restoration was not attempted/.test(detail)) {
      show("error", "Check settings", "The change could not be confirmed. Stop changing settings. Reconnect and refresh to inspect the saved value.");
    } else if (detail.includes("original indices restored")) {
      show("error", "Change reverted", "The change failed. Your original settings were restored. Refresh to continue.");
    } else if (/not hardware-verified|Unsupported device or descriptor/.test(detail)) {
      show("unavailable", "Unsupported mouse", "This version supports the verified A9 Explorer V2 and 2.4GHz receiver.");
    } else if (detail.includes("Settings changed")) {
      show("error", "Refresh needed", "Settings changed on the mouse. Refresh to see its current values.");
    } else if (detail.includes("Wireless receiver did not reply")) {
      show("error","Mouse not responding","Move the mouse to wake it, select 2.4G on the mouse, and refresh settings. Check that the USB receiver is connected.");
    } else if (detail.includes("Device busy")) {
      show("error", "Mouse busy", "Close any other mouse utility or MouseBridge tab, then refresh.");
    } else {
      show("error", "Check connection", editing
        ? "MouseBridge could not confirm the current setting. Check the cable or wake the wireless mouse and refresh."
        : "Check the cable or receiver, wake your mouse, close other mouse utilities, and connect again.");
    }
  }

  resetResult();
  clearSettings();
  lock(false);
  if (available) {
    show("ready", "Not connected", "Connect by USB cable or 2.4GHz receiver, then choose Connect mouse.");
  } else {
    show("unavailable", "Browser unavailable", "Open this page in Chrome on macOS using HTTPS or a local preview.");
  }

  async function connectMouse(choose: boolean) {
    if (busy || !available || hasDraft()) return;
    resetResult();
    const preferredPreset = choose ? "" : friendlyMode.value;
    let selected: HIDDevice | undefined;
    const previous = device;
    device = undefined;
    clearSettings();
    lock(true);
    show("busy", choose ? "Choose your mouse" : "Reading", choose
      ? "Choose your USB mouse or 2.4GHz receiver in the browser window."
      : "Reading settings from your mouse…");
    try {
      const devices = choose
        ? await nav.hid.requestDevice({filters: A9_DEVICE_FILTERS})
        : await nav.hid.getDevices();
      if (devices.length === 0) {
        show("ready", "Not connected", choose
          ? "No mouse selected. Choose Connect mouse when you’re ready."
          : "Connect your mouse by USB cable or receiver, then choose Connect mouse.");
        return;
      }
      const matches = devices.filter(hasSupportedA9Configuration);
      const matched = !choose && previous && matches.includes(previous) ? [previous] : matches;
      if (matched.length !== 1) {
        show("error", "Check selection", "Choose one supported A9 or 2.4GHz receiver. Disconnect the other connection and try again.");
        return;
      }
      device = selected = matched[0]!;
      show("busy", "Reading", "Reading settings from your mouse…");
      await readAndRender(selected, preferredPreset);
    } catch (error) {
      if (selected && selected !== device) return;
      if (choose && !selected && error instanceof Error && error.name === "NotFoundError") {
        show("ready", "Not connected", "No mouse selected. Choose Connect mouse when you’re ready.");
      } else reportFailure(error, false);
    } finally {
      lock(false);
    }
  }
  connect.addEventListener("click", () => void connectMouse(true));
  refresh.addEventListener("click", () => void connectMouse(false));

  apply.addEventListener("click", () => {
    stageDpi(Number(mode.value), Number(level.value));
    if (hasDraft()) selectTab(tabs[0]!);
  });
  for (const {index, button} of pollingButtons) {
    button.addEventListener("click", () => {
      if (busy || completed || !current || pollingControls.hidden) return;
      pendingPolling = index === pollingIndices(current)[2] ? undefined : index;
      syncPollingSelection();
    });
  }

  async function saveAndFinish() {
    if (busy || !device || !current || completed) return;
    const selected = device;
    let baseline = current;
    const preferredPreset = friendlyMode.value;
    const labels = [...dpiLabels];
    const operations = [...pendingDpi.entries()].sort(([a], [b]) => a - b)
      .map(([preset, slot]) => ({
        label: describeDpi(preset, slot),
        save: (expected: Snapshot) => isReceiver(selected) ? setReceiverInactiveDpi(selected, expected, preset, slot) : setInactiveDpi(selected, expected, preset, slot)
      }));
    if (pendingPolling !== undefined) {
      const target = pendingPolling;
      operations.push({label: describePolling(target), save: expected => isReceiver(selected) ? setReceiverInactivePolling(selected, expected, target) : setProvenInactiveWiredPolling(selected, expected, target)});
    }
    const verified: string[] = [];
    let attempted = false;
    lock(true);
    show("busy", "Saving", "Checking and saving your settings…");
    draftStatus.textContent = "Checking and saving your settings. Keep the mouse connected.";
    try {
      // Check the displayed DPI table before any write. Each existing setter
      // independently checks identity and the full baseline immediately before writing.
      const capabilities = await readCapabilities(selected,baseline);
      if (selected !== device || capabilities.modelId !== baseline.modelId || capabilities.firmware !== baseline.firmware ||
        resolveConfiguredDpis(capabilities.info, capabilities.entries).map(slot => slot.cpi.toLocaleString("en-US") + " DPI").join("|") !== labels.join("|")) {
        throw new Error("Settings changed. Read again.");
      }
      for (const operation of operations) {
        if (selected !== device) throw new Error("Mouse disconnected.");
        attempted = true;
        baseline = await operation.save(baseline);
        verified.push(operation.label);
        attempted = false;
      }
      if (selected !== device) throw new Error("Mouse disconnected.");
      resetDraft();
      if (!await readAndRender(selected, preferredPreset, baseline, labels)) {
        throw new Error("Final settings verification unavailable.");
      }
      const saved = operations.length ? verified : [
        "Active sensitivity — " + labels[baseline.indices[baseline.activeMode]! - 1],
        "Active " + bankLabel() + " polling — " + pollingHz(baseline)[baseline.activeMode] + " Hz"
      ];
      show("connected", "Connected", operations.length ? "Your settings have been saved and verified." : "Your settings have been verified.");
      showResult(true, "You're all set!", (operations.length ? "Your settings have been saved and verified. " : "No changes were needed. Your current settings are verified. ") +
        "You can close this browser tab. MouseBridge does not need to keep running.", saved);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const lines = verified.map(label => "Verified at write: " + label);
      for (let i = verified.length; i < operations.length; i++) {
        const outcome = i === verified.length && attempted
          ? (/^Change failed; original indices restored/.test(detail) ? "Restored" :
             /^Settings changed|^Select an inactive mode|^Preset 3 is active/.test(detail) ? "Not written" : "Not confirmed")
          : "Not attempted";
        lines.push(outcome + ": " + operations[i]!.label);
      }
      if (selected === device) reportFailure(error, true);
      else clearSettings();
      showResult(false, "Settings not fully confirmed",
        "Do not retry blindly. Refresh and review the actual saved settings before making another change." +
        (verified.length ? " Some changes were verified when written, but the full save did not complete." : ""),
        lines.length ? lines : ["Final settings check did not complete."]);
    } finally {
      lock(false);
    }
  }
  friendlyApply.addEventListener("click", () => void saveAndFinish());
  finishEdit.addEventListener("click", async () => {
    if (busy || !available) return;
    resetResult();
    selectTab(tabs[0]!);
    await connectMouse(false);
    if (current && !friendly.hidden) friendlyMode.focus();
    else if (current) friendlyApply.focus();
    else if (!connect.hidden) connect.focus();
  });
  if (available) nav.hid.addEventListener("disconnect", event => {
    if (event.device !== device) return;
    device = undefined;
    clearSettings();
    lock(busy);
    show("ready", "Disconnected", "Mouse disconnected. Reconnect the cable or receiver and refresh settings.");
  });
  return {clearSettings};
}

if (typeof document !== "undefined") {
  const qa=location.hostname==="127.0.0.1"&&document.querySelector('meta[name="mousebridge-local-qa"]')?.getAttribute("content")==="active-preset";
  initializeMouseBridge(document,navigator,isSecureContext,qa);
}
