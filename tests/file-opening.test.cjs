const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const bundle = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");

async function setup(saved = null) {
  const launches = [];
  const writes = [];
  class Plugin {
    constructor() {
      this.app = { vault: { adapter: { getBasePath: () => "/vault" } } };
    }
    async loadData() { return saved; }
    async saveData(data) { writes.push(JSON.parse(JSON.stringify(data))); }
    addSettingTab() {}
    registerDomEvent(_doc, name, handler, capture) {
      assert.equal(name, "click");
      assert.equal(capture, true);
      this.click = handler;
    }
  }
  const module = { exports: {} };
  vm.runInNewContext(bundle, {
    module, exports: module.exports, document: {},
    require(name) {
      if (name === "obsidian") return { Plugin, PluginSettingTab: class {} };
      if (name === "child_process") return { execFile: (...args) => launches.push(args) };
      return require(name);
    }
  });
  const plugin = new module.exports.default();
  await plugin.onload();
  async function click(filePath) {
    const event = {
      prevented: false, stopped: false,
      target: { closest: () => filePath === null ? null : {
        querySelector: () => ({ getAttr: () => filePath })
      } },
      preventDefault() { this.prevented = true; },
      stopImmediatePropagation() { this.stopped = true; }
    };
    await plugin.click(event);
    return [event.prevented, event.stopped];
  }
  return { plugin, launches, writes, click };
}

test("new installs ignore Bases and default the block toggle to on", async () => {
  const { plugin, click, launches } = await setup();
  assert.equal(plugin.settings.blockNonIgnoredFiles, true);
  assert.ok(plugin.settings.ignoredExtensions.includes("base"));
  plugin.settings.defaultApp = "viewer";
  assert.deepEqual(await click("folder/test.base"), [false, false]);
  assert.deepEqual(await click("folder/test.BASE"), [false, false]);
  assert.equal(launches.length, 0);
});

test("one-time migration adds base without losing customized settings", async () => {
  const { plugin, writes } = await setup({
    ignoredExtensions: ["md", "custom"], defaultApp: "viewer", appMap: { py: "python" }
  });
  assert.deepEqual(Array.from(plugin.settings.ignoredExtensions), ["md", "custom", "base"]);
  assert.equal(plugin.settings.appMap.py, "python");
  assert.equal(plugin.settings.defaultApp, "viewer");
  assert.equal(plugin.settings.blockNonIgnoredFiles, true);
  assert.equal(writes.length, 1);
  const reopened = await setup({ ...writes[0], ignoredExtensions: ["md", "custom"], blockNonIgnoredFiles: false });
  assert.deepEqual(Array.from(reopened.plugin.settings.ignoredExtensions), ["md", "custom"]);
  assert.equal(reopened.plugin.settings.blockNonIgnoredFiles, false);
  assert.equal(reopened.writes.length, 0);
});

test("when enabled, blocks mapped, default, unmapped and extensionless files but not ignored files", async () => {
  const { plugin, click, launches, writes } = await setup({
    settingsVersion: 2, ignoredExtensions: ["md", "base"],
    blockNonIgnoredFiles: true, defaultApp: "viewer", appMap: { py: "python" }
  });
  assert.deepEqual(await click("test.py"), [true, true]);
  assert.deepEqual(await click("test.zip"), [true, true]);
  assert.deepEqual(await click("README"), [true, true]);
  assert.deepEqual(await click("test.md"), [false, false]);
  assert.deepEqual(await click("test.base"), [false, false]);
  assert.deepEqual(await click(null), [false, false]);
  plugin.settings.defaultApp = "";
  assert.deepEqual(await click("test.txt"), [true, true]);
  assert.equal(launches.length, 0);
  await plugin.saveSettings();
  assert.equal(writes[0].blockNonIgnoredFiles, true);
});

test("when disabled, existing mapped and fallback opening behavior is preserved", async () => {
  const { plugin, click, launches } = await setup({
    settingsVersion: 2, ignoredExtensions: ["base"], blockNonIgnoredFiles: false,
    defaultApp: "viewer", appMap: { py: "python" }
  });
  assert.deepEqual(await click("test.py"), [true, true]);
  assert.equal(launches[0][0], "python");
  assert.equal(launches[0][1][0], path.join("/vault", "test.py"));
  assert.deepEqual(await click("test.txt"), [true, true]);
  assert.equal(launches[1][0], "viewer");
  plugin.settings.defaultApp = "";
  assert.deepEqual(await click("test.zip"), [false, false]);
  assert.deepEqual(await click("README"), [false, false]);
  assert.equal(launches.length, 2);
});

test("version 1 installations migrate the block toggle to the enabled default once", async () => {
  const { plugin, writes } = await setup({
    settingsVersion: 1, ignoredExtensions: ["md", "base"],
    blockNonIgnoredFiles: false, defaultApp: "", appMap: {}
  });
  assert.equal(plugin.settings.blockNonIgnoredFiles, true);
  assert.equal(plugin.settings.settingsVersion, 2);
  assert.equal(writes.length, 1);

  const reopened = await setup({ ...writes[0], blockNonIgnoredFiles: false });
  assert.equal(reopened.plugin.settings.blockNonIgnoredFiles, false);
  assert.equal(reopened.writes.length, 0);
});
