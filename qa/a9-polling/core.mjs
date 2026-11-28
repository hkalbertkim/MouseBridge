import { parseModel, parseSettings, TESTED_FIRMWARE, TESTED_MODEL } from "../../web/dist/a9-protocol.js";
import { buildInactivePollingChange, pollingReadbackMatches } from "../../web/dist/a9-polling-offline.js";

const MODE = 2;
const ORIGINAL = 3;
const FIXED_TARGETS = Object.freeze({ prepare250: 1, prepare125: 0 });
const HZ = Object.freeze([125, 250, 500, 1000]);
const plans = new WeakMap();
const equal = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
const query = command => { const frame = new Uint8Array(31); frame[0] = command; return frame; };
const hex = bytes => Array.from(bytes, value => value.toString(16).padStart(2, "0")).join(" ");
const byteDifference = (baseline, target) => {
  const changed = [];
  for (let index = 0; index < baseline.length; index++) if (baseline[index] !== target[index]) {
    changed.push(Object.freeze({ payloadOffset: index, before: baseline[index], after: target[index], xor: baseline[index] ^ target[index] }));
  }
  return Object.freeze(changed);
};

class StopError extends Error {
  constructor(message, uncertain = false) { super(message); this.name = uncertain ? "UNCERTAIN_STOP" : "STOP"; this.uncertain = uncertain; }
}

function identity(reply) {
  const value = parseModel(reply);
  if (value.modelId !== TESTED_MODEL || value.firmware !== TESTED_FIRMWARE) {
    throw new StopError("Identity is not exact A9 00710107 firmware eb02. No settings write was sent.");
  }
  return value;
}

async function readSnapshot(exchange) {
  const id = identity(await exchange(query(0x21)));
  return { ...id, ...parseSettings(await exchange(query(0x20))) };
}

function requireBoundedBaseline(snapshot, targetIndex) {
  if (snapshot.activeMode === MODE) throw new StopError("Preset 3 is active. No settings write was sent.");
  const target = buildInactivePollingChange(snapshot.raw, "wired", MODE, targetIndex);
  if (target.wired[MODE] !== targetIndex || ((snapshot.raw[3 + MODE] >>> 6) & 3) !== ORIGINAL) {
    throw new StopError("Fresh baseline is not the required inactive wired preset 3 at 1000 Hz. No settings write was sent.");
  }
  const restore = buildInactivePollingChange(snapshot.raw, "wired", MODE, ORIGINAL);
  const expectedTargetRaw = snapshot.raw.slice();
  expectedTargetRaw[3 + MODE] = (expectedTargetRaw[3 + MODE] & 0x3f) | (targetIndex << 6);
  const difference = byteDifference(snapshot.raw, expectedTargetRaw);
  if (difference.length !== 1 || difference[0].payloadOffset !== 3 + MODE || difference[0].xor !== ((ORIGINAL ^ targetIndex) << 6)) {
    throw new StopError("Fixed target did not produce the exact expected byte difference. No settings write was sent.");
  }
  return { target, restore, expectedTargetRaw, difference };
}

export function createPollingQa(transport) {
  const prepareFixed = async targetIndex => {
      const snapshot = await transport.withSession(readSnapshot);
      const { target, expectedTargetRaw, difference } = requireBoundedBaseline(snapshot, targetIndex);
      const plan = Object.freeze({ kind: "mousebridge-a9-polling-qa-plan" });
      plans.set(plan, { baseline: snapshot.raw.slice(), identity: { modelId: snapshot.modelId, firmware: snapshot.firmware }, targetIndex, used: false });
      return Object.freeze({
        plan,
        preview: Object.freeze({
          identity: "model 00710107 · firmware eb02",
          operation: `wired inactive preset 3 (zero-based 2): 1000 Hz → ${HZ[targetIndex]} Hz → 1000 Hz`,
          baseline: hex(snapshot.raw),
          expectedTargetReadback: hex(expectedTargetRaw),
          exactByteDifference: difference,
          targetFrame: hex(target.frame),
          restoreFrame: hex(buildInactivePollingChange(snapshot.raw, "wired", MODE, ORIGINAL).frame)
        })
      });
  };

  return Object.freeze({
    prepare250: () => prepareFixed(FIXED_TARGETS.prepare250),
    prepare125: () => prepareFixed(FIXED_TARGETS.prepare125),

    async execute(plan) {
      const state = plans.get(plan);
      if (!state || state.used) throw new StopError("A fresh read-only preparation is required.");
      state.used = true;
      let targetWasSent = false;
      let result;
      try { result = await transport.withSession(async exchange => {
        const before = await readSnapshot(exchange);
        if (before.modelId !== state.identity.modelId || before.firmware !== state.identity.firmware || !equal(before.raw, state.baseline)) {
          throw new StopError("Prepared baseline is stale. No settings write was sent.");
        }
        const { target, restore, expectedTargetRaw, difference } = requireBoundedBaseline(before, state.targetIndex);
        try { await exchange(target.frame); targetWasSent = true; }
        catch (error) { throw new StopError("UNCERTAIN: target command did not produce a verified reply. Stop; do not retry or restore. " + String(error), true); }

        let afterIdentity;
        try { afterIdentity = identity(await exchange(query(0x21))); }
        catch (error) { throw new StopError("UNCERTAIN: identity could not be freshly verified after target write. Restoration was not attempted. " + String(error), true); }
        if (afterIdentity.modelId !== before.modelId || afterIdentity.firmware !== before.firmware) {
          throw new StopError("UNCERTAIN: identity changed after target write. Restoration was not attempted.", true);
        }
        let targetRaw;
        try { targetRaw = (await readSnapshot(exchange)).raw; }
        catch (error) { throw new StopError("UNCERTAIN: target readback was unavailable. Stop; no further hardware operation. " + String(error), true); }
        if (!pollingReadbackMatches(targetRaw, before.raw, "wired", MODE, state.targetIndex) || !equal(targetRaw, expectedTargetRaw)) {
          throw new StopError("UNCERTAIN: target readback contained unexpected bytes. Stop; no further hardware operation.", true);
        }

        let restoreIdentity;
        try { restoreIdentity = identity(await exchange(query(0x21))); }
        catch (error) { throw new StopError("UNCERTAIN: identity could not be reverified before restoration. Restoration was not attempted. " + String(error), true); }
        if (restoreIdentity.modelId !== before.modelId || restoreIdentity.firmware !== before.firmware) {
          throw new StopError("UNCERTAIN: identity changed before restoration. Restoration was not attempted.", true);
        }
        try { await exchange(restore.frame); }
        catch (error) { throw new StopError("UNCERTAIN: restoration command did not produce a verified reply. Stop; do not retry. " + String(error), true); }
        let restored;
        try { restored = await readSnapshot(exchange); }
        catch (error) { throw new StopError("UNCERTAIN: restoration readback was unavailable. Stop; do not retry. " + String(error), true); }
        if (restored.modelId !== before.modelId || restored.firmware !== before.firmware || !equal(restored.raw, before.raw)) {
          throw new StopError("UNCERTAIN: restoration did not equal the complete raw baseline. Stop; do not retry.", true);
        }
        return { baseline: before.raw.slice(), target: targetRaw.slice(), restored: restored.raw.slice(), difference };
      }); } catch (error) {
        if (targetWasSent && !(error instanceof StopError && error.uncertain)) {
          throw new StopError("UNCERTAIN: the target transaction session failed after the write. Stop; do not retry. " + String(error), true);
        }
        throw error;
      }

      let final;
      try { final = await transport.withSession(readSnapshot); }
      catch (error) { throw new StopError("UNCERTAIN: final fresh reconnect identity/settings verification failed. Stop; do not retry. " + String(error), true); }
      if (final.modelId !== state.identity.modelId || final.firmware !== state.identity.firmware || !equal(final.raw, result.baseline)) {
        throw new StopError("UNCERTAIN: final fresh reconnect did not equal the exact identity and complete raw baseline. Stop; do not retry.", true);
      }
      return Object.freeze({ baseline: hex(result.baseline), target: hex(result.target), exactByteDifference: result.difference, restored: hex(result.restored), finalReconnect: hex(final.raw) });
    }
  });
}

export { StopError };
