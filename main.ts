import { App, Plugin, PluginSettingTab, Setting, Notice, TextComponent, ButtonComponent } from "obsidian";
import { execFile } from "child_process";
import * as path from "path";

interface CustomFileViewerSettings {
  appMap: Record<string, string>;
  defaultApp: string;
  blockNonIgnoredFiles: boolean;
  settingsVersion: number;
  ignoredExtensions: string[];
}

const DEFAULT_SETTINGS: CustomFileViewerSettings = {
  appMap: {},
  defaultApp: "",
  blockNonIgnoredFiles: true,
  settingsVersion: 2,
  ignoredExtensions: [
    "md", "canvas", "pdf", "base",
    "png", "jpg", "jpeg", "gif", "bmp", "svg", "webp",
    "mp4", "mov", "avi", "mkv", "webm"
  ]
};

export default class CustomFileViewerPlugin extends Plugin {
  settings: CustomFileViewerSettings;

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new CustomFileViewerSettingTab(this.app, this));

    this.registerDomEvent(document, "click", async (evt: MouseEvent) => {
      const target = evt.target as Element | null;
      const fileItem = target?.closest?.(".nav-file");
      const filePath = fileItem?.querySelector(".nav-file-title")?.getAttr("data-path");
      if (!filePath) return;

      const extension = path.extname(filePath).substring(1);
      const isIgnored = this.settings.ignoredExtensions.some(
        ignored => ignored.toLowerCase() === extension.toLowerCase()
      );
      if (isIgnored) return;

      if (this.settings.blockNonIgnoredFiles) {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        return;
      }

      // Preserve the previous behavior for files without an extension or app.
      if (!extension) return;
      const appPath = this.settings.appMap[extension] || this.settings.defaultApp;
      if (!appPath) return;

      evt.preventDefault();
      evt.stopImmediatePropagation();

      const vaultPath = (this.app.vault.adapter as any).getBasePath?.() || (this.app.vault.adapter as any).basePath;
      const fullPath = path.join(vaultPath, filePath);

      execFile(appPath, [fullPath], (err) => {
        if (err) {
          new Notice(`Failed to open ${filePath}: ${err.message}`);
        }
      });
    }, true);
  }

  onunload() {
    // Cleanup if necessary
  }

  async loadSettings() {
    const saved = await this.loadData() as Partial<CustomFileViewerSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...saved,
      appMap: { ...saved?.appMap },
      ignoredExtensions: [...(saved?.ignoredExtensions ?? DEFAULT_SETTINGS.ignoredExtensions)]
    };

    const savedVersion = saved?.settingsVersion ?? 0;
    if (saved && savedVersion < DEFAULT_SETTINGS.settingsVersion) {
      // Version 1 added Bases support without discarding custom ignored extensions.
      if (savedVersion < 1 && !this.settings.ignoredExtensions.some(ext => ext.toLowerCase() === "base")) {
        this.settings.ignoredExtensions.push("base");
      }

      // Version 2 changes the requested default to enabled. Existing version 1
      // installations are migrated to the new default once; users may then
      // disable it explicitly and the choice will be preserved.
      if (savedVersion < 2) {
        this.settings.blockNonIgnoredFiles = true;
      }

      this.settings.settingsVersion = DEFAULT_SETTINGS.settingsVersion;
      await this.saveSettings();
    }
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

class CustomFileViewerSettingTab extends PluginSettingTab {
  plugin: CustomFileViewerPlugin;

  constructor(app: App, plugin: CustomFileViewerPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Default application path")
      .setDesc("Path to the default app for opening files (used if no mapping found).")
      .addText(text =>
        text
          .setPlaceholder("C:\\Program Files\\...\\App.exe")
          .setValue(this.plugin.settings.defaultApp)
          .onChange(async (value) => {
            this.plugin.settings.defaultApp = value;
            await this.plugin.saveSettings();
          }));

    new Setting(containerEl)
      .setName("Block opening non-ignored files")
      .setDesc("Prevent files outside Ignored extensions from opening in Obsidian or an external application.")
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.blockNonIgnoredFiles)
        .onChange(async value => {
          this.plugin.settings.blockNonIgnoredFiles = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl).setName('Extension to application mapping').setHeading();

    const listContainer = containerEl.createDiv();

    const refreshList = () => {
      listContainer.empty();
      const map = this.plugin.settings.appMap;

      Object.entries(map).forEach(([ext, appPath]) => {
        const row = listContainer.createDiv({ cls: "setting-item" });
        row.addClass("setting-item-row");

        const extInput = new TextComponent(row);
        extInput.setPlaceholder("Extension (e.g. py)");
        extInput.setValue(ext);
        extInput.inputEl.addClass("setting-item-row-ext-input");

        const appInput = new TextComponent(row);
        appInput.setPlaceholder("Path to app");
        appInput.setValue(appPath);
        appInput.inputEl.addClass("setting-item-row-app-input");

        const removeBtn = new ButtonComponent(row);
        removeBtn.setButtonText("Remove");
        removeBtn.onClick(async () => {
          delete map[extInput.getValue().toLowerCase()];
          await this.plugin.saveSettings();
          refreshList();
        });

        extInput.onChange(async (newExt) => {
          const oldExt = ext;
          const value = appInput.getValue();
          if (oldExt !== newExt.toLowerCase()) {
            delete map[oldExt];
          }
          if (newExt) {
            map[newExt.toLowerCase()] = value;
            await this.plugin.saveSettings();
          }
        });

        appInput.onChange(async (newAppPath) => {
          const extKey = extInput.getValue().toLowerCase();
          if (extKey) {
            map[extKey] = newAppPath;
            await this.plugin.saveSettings();
          }
        });
      });

      const addBtn = listContainer.createEl("button", { text: "Add mapping" });
      addBtn.addClass("add-mapping-button");
      addBtn.onclick = () => {
        map[""] = "";
        this.plugin.saveSettings().then(() => refreshList());
      };
    };

    refreshList();

    new Setting(containerEl).setName("Ignored extensions").setHeading();

    new Setting(containerEl)
      .setDesc("Comma-separated list of extensions that Obsidian will handle itself.")
      .addTextArea(text => {
        text.setValue(this.plugin.settings.ignoredExtensions.join(", "));
        text.inputEl.addClass("ignored-ext-textarea");
        text.onChange(async (value) => {
          this.plugin.settings.ignoredExtensions = value
            .split(",")
            .map(e => e.trim().toLowerCase())
            .filter(e => e.length > 0);
          await this.plugin.saveSettings();
        });
      });
  }
}
