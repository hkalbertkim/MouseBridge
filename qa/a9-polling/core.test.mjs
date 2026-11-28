import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createPollingQa } from "./core.mjs";
import { initializePollingQa } from "./client.mjs";
import { isLoopbackHost, requestAllowed } from "./server.mjs";

const MODEL = Uint8Array.from([33,0,0,0,0,0,0,0,0,0,0,0,0,0,113,1,7,235,2,0,4,66,89,75,67,45,86,49,48,0,0]);
const BASELINE = Uint8Array.from([32,0,131,243,242,242,242,67,0,19,7,18,18,1,0,108,100,0,0,0,0,0,2,3,62,235,7,241,228,4,235]);

class MockTransport {
  constructor() { this.model = MODEL.slice(); this.settings = BASELINE.slice(); this.frames = []; this.sessions = 0; this.writes = 0; this.identityReadsAfterWrite = 0; }
  async withSession(work) {
    this.sessions++;
    const result = await work(async frame => {
      this.frames.push([...frame]);
      if (frame[0] === 0x21) {
        if (this.writes) this.identityReadsAfterWrite++;
        if (this.timeoutIdentityAfterWrite && this.writes) throw new Error("HID response timeout.");
        if (this.identityChangeBeforeRestore && this.writes === 1 && this.identityReadsAfterWrite === 3) this.model[18] = 3;
        if (this.finalIdentityChange && this.sessions === 3) this.model[18] = 3;
        return this.model.slice();
      }
      if (frame[0] !== 0x20) throw new Error("unexpected mock command");
      if (frame[2] === 0xf0) {
        this.writes++;
        if (this.timeoutWrite === this.writes) throw new Error("HID response timeout.");
        if (this.identityChangeAfterTarget && this.writes === 1) this.model[18] = 3;
        if (this.writes === 1) {
          for (let index = 0; index < 4; index++) this.settings[3 + index] = (this.settings[3 + index] & 15) | frame[3 + index];
          if (this.unexpectedTarget) this.settings[7] ^= 1;
        } else if (!this.restorationMismatch) {
          for (let index = 0; index < 4; index++) this.settings[3 + index] = (this.settings[3 + index] & 15) | frame[3 + index];
          this.settings[7] = BASELINE[7];
        }
      }
      const reply = this.settings.slice();
      if (this.finalRawMismatch && this.sessions === 3) reply[10] ^= 1;
      if (this.finalSettingsTimeout && this.sessions === 3 && frame[0] === 0x20) throw new Error("HID response timeout.");
      return reply;
    });
    if (this.closeFailureAfterRestore && this.sessions === 2) throw new Error("mock close failed");
    return result;
  }
}

async function prepared(transport = new MockTransport(), choice = "prepare250") {
  const qa = createPollingQa(transport);
  return { qa, transport, prepared: await qa[choice]() };
}

for (const [choice, hz, targetByte, frameByte, xor] of [
  ["prepare250", 250, 0x72, 0x70, 0x80],
  ["prepare125", 125, 0x32, 0x30, 0xc0]
]) test(`${hz} success uses one fixed target, exact byte difference, restoration, and fresh reconnect`, async () => {
  const { qa, transport, prepared: value } = await prepared(new MockTransport(), choice);
  assert.equal(transport.writes, 0);
  assert.match(value.preview.operation, new RegExp(`preset 3.*1000 Hz → ${hz} Hz → 1000 Hz`));
  assert.deepEqual(value.preview.exactByteDifference, [{ payloadOffset: 5, before: 0xf2, after: targetByte, xor }]);
  const result = await qa.execute(value.plan);
  assert.deepEqual(result.exactByteDifference, value.preview.exactByteDifference);
  assert.equal(result.restored, result.baseline); assert.equal(result.finalReconnect, result.baseline);
  assert.equal(transport.writes, 2); assert.equal(transport.sessions, 3);
  const writes = transport.frames.filter(frame => frame[0] === 0x20 && frame[2] === 0xf0);
  assert.deepEqual(writes.map(frame => frame.slice(3, 7)), [[240,240,frameByte,240],[240,240,240,240]]);
});

test("stale prepared baseline blocks before a write", async () => {
  const { qa, transport, prepared: value } = await prepared(); transport.settings[10] ^= 1;
  await assert.rejects(qa.execute(value.plan), /baseline is stale/); assert.equal(transport.writes, 0);
});

test("unexpected target bytes report uncertain and stop without restoration", async () => {
  const { qa, transport, prepared: value } = await prepared(); transport.unexpectedTarget = true;
  await assert.rejects(qa.execute(value.plan), error => error.uncertain && /unexpected bytes/.test(error.message)); assert.equal(transport.writes, 1);
});

test("unknown firmware stops after identity and never reads settings or writes", async () => {
  const transport = new MockTransport(); transport.model[18] = 3;
  await assert.rejects(createPollingQa(transport).prepare250(), /exact A9/);
  assert.deepEqual(transport.frames.map(frame => frame[0]), [0x21]); assert.equal(transport.writes, 0);
});

test("target timeout reports uncertain and never restores", async () => {
  const { qa, transport, prepared: value } = await prepared(); transport.timeoutWrite = 1;
  await assert.rejects(qa.execute(value.plan), error => error.uncertain && /target command/.test(error.message)); assert.equal(transport.writes, 1);
});

test("restoration mismatch reports uncertain and does not retry", async () => {
  const { qa, transport, prepared: value } = await prepared(); transport.restorationMismatch = true;
  await assert.rejects(qa.execute(value.plan), error => error.uncertain && /restoration did not equal/.test(error.message)); assert.equal(transport.writes, 2);
});

test("identity change after target blocks restoration", async () => {
  const { qa, transport, prepared: value } = await prepared(); transport.identityChangeAfterTarget = true;
  await assert.rejects(qa.execute(value.plan), error => error.uncertain && /identity/.test(error.message)); assert.equal(transport.writes, 1);
});

test("identity change immediately before restoration sends no restore", async () => {
  const { qa, transport, prepared: value } = await prepared(); transport.identityChangeBeforeRestore = true;
  await assert.rejects(qa.execute(value.plan), error => error.uncertain && /before restoration/.test(error.message)); assert.equal(transport.writes, 1);
});

for (const [name, configure] of [
  ["identity change", transport => { transport.finalIdentityChange = true; }],
  ["settings timeout", transport => { transport.finalSettingsTimeout = true; }],
  ["raw mismatch", transport => { transport.finalRawMismatch = true; }]
]) test(`final reconnect ${name} is an uncertain stop`, async () => {
  const { qa, transport, prepared: value } = await prepared(); configure(transport);
  await assert.rejects(qa.execute(value.plan), error => error.uncertain && /final fresh reconnect/.test(error.message)); assert.equal(transport.writes, 2);
});

test("session close failure after restoration is an uncertain stop", async () => {
  const { qa, transport, prepared: value } = await prepared(); transport.closeFailureAfterRestore = true;
  await assert.rejects(qa.execute(value.plan), error => error.uncertain && /session failed after the write/.test(error.message)); assert.equal(transport.writes, 2);
});

test("entry accepts no bank, mode, target, or arbitrary frame inputs", async () => {
  const { qa, transport, prepared: value } = await prepared();
  assert.deepEqual(Object.keys(qa), ["prepare250", "prepare125", "execute"]);
  await qa.execute(value.plan, { bank: "radio", mode: 0, target: 0, frame: new Uint8Array(31) });
  const writes = transport.frames.filter(frame => frame[2] === 0xf0);
  assert.equal(writes[0][5], 0x70); assert.equal(writes[0][3], 0xf0);
  await assert.rejects(qa.execute(value.plan), /fresh read-only preparation/);
});

test("server guard permits only loopback Host headers", () => {
  for (const host of ["127.0.0.1:18766", "localhost:18766", "LOCALHOST"]) assert.equal(isLoopbackHost(host), true);
  for (const host of ["0.0.0.0:18766", "192.168.1.2:18766", "example.com", "127.0.0.1.evil.test", undefined]) assert.equal(isLoopbackHost(host), false);
  assert.equal(requestAllowed({ headers: { host: "10.0.0.2:18766" } }), false);
});

test("QA entry is click-gated and absent from production and release builders", async () => {
  const [client, main, webBuilder, nativeBuilder] = await Promise.all([
    readFile(new URL("./client.mjs", import.meta.url), "utf8"),
    readFile(new URL("../../web/src/main.ts", import.meta.url), "utf8"),
    readFile(new URL("../../scripts/build-private-web-release.sh", import.meta.url), "utf8"),
    readFile(new URL("../../scripts/package-native-app.sh", import.meta.url), "utf8")
  ]);
  assert.match(client, /prepare of choices.*addEventListener\("click"/);
  assert.match(client, /execute\.addEventListener\("click"/);
  assert.match(client, /terminalStop = true/);
  assert.match(client, /if \(!terminalStop\) setChoicesDisabled\(false\)/);
  assert.match(client, /do not reload, retry, or choose the other rate/);
  for (const releaseSource of [main, webBuilder, nativeBuilder]) assert.doesNotMatch(releaseSource, /qa\/a9-polling|createBrowserPollingQa|createPollingQa/);
});

for (const [choice, hz] of [["prepare250", 250], ["prepare125", 125]]) {
  test(`${hz} unexpected target bytes stop after one write with no restoration`, async () => {
    const transport = new MockTransport();
    const { qa, prepared: value } = await prepared(transport, choice); transport.unexpectedTarget = true;
    await assert.rejects(qa.execute(value.plan), error => error.uncertain && /unexpected bytes/.test(error.message));
    assert.equal(transport.writes, 1);
  });
  test(`${hz} target timeout stops after one write with no retry or restoration`, async () => {
    const transport = new MockTransport();
    const { qa, prepared: value } = await prepared(transport, choice); transport.timeoutWrite = 1;
    await assert.rejects(qa.execute(value.plan), error => error.uncertain && /target command/.test(error.message));
    assert.equal(transport.writes, 1);
  });
}


test("QA browser adapter only enumerates already-approved devices and never requests a new grant", async () => {
  const { createBrowserPollingQa } = await import("./browser-transport.mjs");
  let reads = 0;
  await assert.rejects(createBrowserPollingQa({
    getDevices: async () => { reads++; return []; },
    requestDevice: async () => { assert.fail("Unexpected new permission request"); }
  }), /already-authorized/);
  assert.equal(reads, 1);
});

class MockButton {
  constructor(prepare) { this.dataset = prepare ? { prepare } : {}; this.disabled = prepare ? false : true; }
  addEventListener(_name, handler) { this.handler = handler; }
  async click() { await this.handler(); }
}

function mockClientDocument() {
  const choices = [new MockButton("prepare250"), new MockButton("prepare125")];
  const execute = new MockButton();
  const output = { textContent: "" };
  return { choices, execute, output, root: {
    querySelectorAll: selector => selector === "[data-prepare]" ? choices : [],
    querySelector: selector => selector === "#execute" ? execute : output
  } };
}

test("client preparation failure is a terminal stop with no later QA creation", async () => {
  const dom = mockClientDocument(); let creations = 0;
  initializePollingQa(dom.root, async () => { creations++; throw new Error("identity unavailable"); });
  await dom.choices[0].click(); await dom.choices[1].click(); await dom.execute.click();
  assert.equal(creations, 1);
  assert.equal(dom.execute.disabled, true);
  assert.equal(dom.choices.every(choice => choice.disabled), true);
  assert.match(dom.output.textContent, /TERMINAL STOP/);
});

test("client uncertain execution failure prevents retry or switching fixed choices", async () => {
  const dom = mockClientDocument(); let creations = 0; let executions = 0;
  initializePollingQa(dom.root, async () => {
    creations++;
    return {
      prepare250: async () => ({ plan: {}, preview: { operation: "250" } }),
      prepare125: async () => ({ plan: {}, preview: { operation: "125" } }),
      execute: async () => { executions++; throw new Error("UNCERTAIN_STOP"); }
    };
  });
  await dom.choices[0].click(); await dom.execute.click(); await dom.choices[1].click(); await dom.execute.click();
  assert.equal(creations, 1); assert.equal(executions, 1);
  assert.equal(dom.execute.disabled, true);
  assert.equal(dom.choices.every(choice => choice.disabled), true);
  assert.match(dom.output.textContent, /UNCERTAIN_STOP.*TERMINAL STOP/s);
});
