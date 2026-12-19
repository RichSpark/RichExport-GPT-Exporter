# RichExport GPT Exporter

Export your ChatGPT conversations as searchable Markdown files for [Obsidian](https://obsidian.md/).
Save one chat, everything or only new and updated conversations.

[Install in Chrome](#installation) · [Changelog](CHANGELOG.md) · Part of the [RichOS suite](https://github.com/RichSpark/RichOS).

## Installation

1. On the [GitHub repository](https://github.com/RichSpark/RichExport-GPT-Exporter), select **Code → Download ZIP** and extract it somewhere you can keep it.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `richexport/extension/` folder inside the extracted download.
4. Reload your ChatGPT tab. You can pin RichExport from Chrome’s **Extensions** menu.

### Update an existing unpacked installation

To keep settings, export history and saved jobs, keep the existing Chrome extension entry
and its folder path. Download and extract the update separately, then copy the **contents**
of `richexport/extension/` into the folder Chrome already loads. The updated `manifest.json`
should replace the old one in that folder. Click **Reload** on the existing extension card
in `chrome://extensions/`, then reload ChatGPT. Loading from a different folder gives the
unpacked extension a new ID and separate storage.

## Features

### Obsidian-friendly

Each file contains frontmatter designed to make it more useful (especially in Obsidian) and also contains a direct link to that conversation in ChatGPT. And if a conversation is part of one of your ChatGPT projects, a corresponding tag in the frontmatter will automatically "link" all conversations of a project together.

### Lean but context-rich files

Despite the added frontmatter, the combined size of all `.md` files RichExport GPT Exporter downloads is **3-4 times smaller** than the one giant (almost unusable) file the ChatGPT website gives you with their export. Because the RichExport GPT Exporter ignores all the useless crap.

You can also use the exported Markdown files to give ChatGPT or other assistants context when you start a new project. (Leaner is better because context-window bloat tends to degrade LLM performance.)

### Request pacing

Requests start at least 6.1 seconds apart, with additional scheduling
breaks during long jobs. Throttling increases the spacing and pauses the queue.
The extension cannot predict ChatGPT's server limits, so total export time varies.
Avoid other ChatGPT activity during a large export because it may contribute to
server limits outside this extension's control.

### Only enable for downloading, then disable

I recommend that you ONLY enable this browser extension for downloading new or updated ChatGPT threads/conversations (or downloading all initially) and then **disable the RichExport GPT Exporter extension afterwards**. Because otherwise it will make the loading of ChatGPT pages slower. It will remember all the settings when you re-enable it later. RichExport GPT Exporter will also remember which of your ChatGPT conversations were downloaded when. So, if you update any of those chats later (by continuing the conversation there), the updated conversations will be downloaded next time you click the "Export new and updated" button.

During the download process you can open a new browser window and do any non-ChatGPT tasks there.

If you use **Projects** in ChatGPT (like I do) to organize things, RichExport GPT Exporter will automatically create folders with those project names and put all the corresponding `.md` files inside.

Up to three conversations can be saved as separate files. Larger exports produce one ZIP containing all requested formats and any exceptions report.

### Manual changes will be overwritten on update

If you make any changes in one of the downloaded files, all those changes will be overwritten later **IF** you later continue that conversation in ChatGPT and then download that updated chat. Essentially, RichExport GPT Exporter creates an extremely usable **backup** of your ChatGPT conversations. Especially when combined with Obsidian.

The ChatGPT website also gives you an option to download all your conversations. But they bunch it together into one single file and format it in a way that makes the whole thing almost useless. RichExport GPT Exporter makes this "backup" super useful. Just the great search functionality of Obsidian makes these downloaded conversations a thousand times more useful than the crappy search you get on the ChatGPT website.

## Development

See the [test guide](../richexport/test/README.md) for setup and test commands.

## License

The software is under the [MIT License](../LICENSE). The RichExport and RichOS names, the RichExport mark and the RichExport icons are not: all rights in them are reserved, as set out file by file in [`docs/legal/BRAND-ASSETS.md`](legal/BRAND-ASSETS.md). Bundled work by other authors and its licenses: [`docs/legal/LICENSING.md`](legal/LICENSING.md).
