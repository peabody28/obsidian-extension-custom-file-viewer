# 'Custom File Viewer' Plugin

A plugin for [Obsidian](https://obsidian.md) that allows you to open non-markdown files using custom external applications, based on file extensions.

## Features

- Opens files (e.g., `.py`, `.sh`, `.yaml`) with the application you specify when blocking is disabled.
- Configurable mapping of file extensions to application paths.
- Separate default app for all unmapped extensions.
- Configurable ignored extensions for file types handled by Obsidian, including `.base` by default.
- An optional **Block opening non-ignored files** setting, enabled by default, prevents file-explorer clicks from opening non-ignored files. Turn it off to use application mappings and the default application. Existing settings gain `base` once and retain their custom ignored extensions. Older settings also enable blocking once during migration.

## Installation

1. Clone or download this repository.
2. Build the plugin (see below) or use the pre-built version if available.
3. Copy `main.js` to your Obsidian plugins directory:
4. Enable the plugin in Obsidian → Settings → Community Plugins → Installed plugins.

## Build Instructions

If you're modifying the source:

```bash
npm install
npm run build
npm test
```
