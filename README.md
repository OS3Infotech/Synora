# <img src="desktop/icon.png" align="top" height="44"> Synora

> **Everything connected in one intelligent space. Premium, modern, brandable.**

A modern intelligence workspace and multi-platform feed browser designed to keep you seamlessly connected to the latest AI breakthroughs, daily updates, discussions, research, and publications. Available on Desktop (**Linux, macOS, Windows**), Web, Android, and iOS.

[<img src="https://img.shields.io/badge/Direct_Installers-Windows_%7C_macOS_%7C_Linux-0D96F6?style=for-the-badge&logo=windows&logoColor=white"
      alt="Download Direct Installers"
      height="45">](https://github.com/OS3Infotech/Synora/releases)
[<img src="https://img.shields.io/badge/GitHub-Releases-100000?style=for-the-badge&logo=github"
      alt="GitHub Releases"
      height="45">](https://github.com/OS3Infotech/Synora/releases)
[<img src="https://img.shields.io/badge/License-AGPL_3.0-blue?style=for-the-badge"
      alt="License: AGPL 3.0"
      height="45">](LICENSE)

---

## Highlights

- **Unified AI & Intelligence Hub:** Direct access to frontier AI updates and tools like **Staying Ahead AI**, ChatGPT, Claude, Perplexity, and Gemini, alongside curated newsfeeds and newsletters.
- **Deck & Multi-Timeline View:** Browse multiple feeds, profiles, and timelines side-by-side on desktop with intuitive multi-tab and split-deck workspaces.
- **Distraction-Free & Privacy-Focused:** Built-in ad guard, tracker protection (EasyList & EasyPrivacy), and anonymous reading modes for platforms like Facebook, Instagram, Threads, and X.
- **Multi-Profile Isolation:** Separate cookie storage, cache, and authentication sessions per profile—switch accounts cleanly with zero interference.
- **Deep Topic & Tag Watching:** Follow topics, tags, and publications directly (e.g. `https://stayingahead.ai/daily-ai-updates`, Medium tags, Substack publications, WordPress categories, and RSS/Atom feeds).
- **Native Cross-Platform Performance:** Lightweight, fluid, and optimized for desktop operating systems (Linux, Windows, macOS) and web browsers.

---

## Supported Platforms

### AI & Intelligence Hubs
- **Staying Ahead AI:** Direct daily AI dispatches, curated breakthroughs, and newsletter updates (`https://stayingahead.ai/daily-ai-updates`).
- **Frontier AI Models & Workspaces:** Quick-access preset workspaces and isolated tabs for:
  - **ChatGPT** (`https://chatgpt.com`)
  - **Claude** (`https://claude.ai`)
  - **Google Gemini** (`https://gemini.google.com`)
  - **Perplexity AI** (`https://www.perplexity.ai`)
  - **xAI Grok** (`https://grok.com`)
  - **Microsoft Copilot** (`https://copilot.microsoft.com`)
  - **Poe** (`https://poe.com`)
  - **Hugging Face** (`https://huggingface.co`)
  - **Character.AI** (`https://character.ai`)

### Social Networks & Communities (SNS)
- **LinkedIn:** Complete professional timeline with streamlined Google OAuth popup integration.
- **X (Twitter):** Timeline deck view, search streams, media downloads, and ad/tracking protection.
- **Bluesky:** AT Protocol feed browsing, user profiles, and post/media rendering.
- **Instagram:** Profile watching, reels/posts viewing, anonymous reading mode, and media downloads.
- **Facebook:** Mobile feeds, video/reel media extractors, and ad filtering.
- **Threads:** Social feeds, profile discussions, and conversations.
- **Reddit:** Subreddit watching, comments, and optional old-Reddit redirection.
- **TikTok:** Video feed navigation, direct audio/video downloading.
- **Mastodon:** Federated timelines across custom instances and `mastodon.social`.
- **Pinterest:** Visual board discovery and pin exploration.
- **Twitch:** Live streaming channels and creator feeds.
- **Tumblr:** Microblogging, multimedia posts, and tag discovery.
- **Quora:** Q&A discussions and space feeds.
- **VK:** Wall posts, media browsing, and communities.

### Messaging & Workspace Collaboration
- **WhatsApp Web:** Direct web messaging with WebRTC protection (`https://web.whatsapp.com`).
- **Telegram:** Secure cloud messaging via Telegram Web (`https://web.telegram.org`).
- **Discord:** Channels, communities, and DMs (`https://discord.com/app`).
- **Slack:** Team workspaces and channels (`https://slack.com/signin`).
- **Facebook Messenger:** Standalone chat interface (`https://www.facebook.com/messages/`).

### Publishing, Blogs, Newsletters & RSS
- **Medium:** User profiles (`@username`), publications, and topics/tags (e.g. `medium.com/tag/artificial-intelligence`).
- **Substack:** Newsletters, author profiles, and custom publication domains (`publication.substack.com`).
- **WordPress:** Self-hosted and WordPress.com blogs, tag/category feeds.
- **RSS & Atom:** Direct native parsing for standard RSS 2.0 and Atom 1.0 feeds with offline SQLite caching.

### Global News & Journalism
Preset access to major world news sources:
- **BBC News** (`https://www.bbc.com/news`)
- **Reuters** (`https://www.reuters.com`)
- **AP News** (`https://apnews.com`)
- **NPR** (`https://www.npr.org`)
- **The New York Times** (`https://www.nytimes.com`)
- **The Guardian** (`https://www.theguardian.com/international`)
- **CNN** (`https://www.cnn.com`)
- **Al Jazeera** (`https://www.aljazeera.com`)

---

## Test the Chrome Extension

Synora for Chrome is not in the Chrome Web Store yet. To try it, download the code, build it once and load it into Chrome. You need Chrome 123 or newer. Opening two sites side by side in one tab needs Chrome 155 or newer.

### 1. Download the code

On [this repository's page](https://github.com/OS3Infotech/Synora), click **Code > Download ZIP** and unzip it. You get a folder named `Synora-main`. Keep it, because Chrome runs the extension from there. On Windows, **Extract All** can put that folder inside another one with the same name. Use the inner one.

### 2. Install Bun

[Bun](https://bun.com/docs/installation) builds the extension. If you already have it, run `bun upgrade` to get the current version and go to step 3.

Windows, in PowerShell:

```powershell
powershell -c "irm bun.sh/install.ps1|iex"
```

macOS or Linux, in a terminal:

```bash
curl -fsSL https://bun.com/install | bash
```

Then close the terminal and open a new one.

### 3. Build the extension

Open a terminal in the `Synora-main` folder, the one that has this README in it, and run:

```bash
cd extension
bun install
bun run build
```

This creates the folder `extension/dist`.

### 4. Load it into Chrome

1. Open `chrome://extensions` and turn on **Developer mode** at the top right.
2. Click **Load unpacked** and choose the `extension/dist` folder. The `extension` folder itself does not load.
3. The Synora tab opens. Click the puzzle icon in Chrome's toolbar and pin Synora.

### 5. Check that it works

- [ ] On **Overview**, sign in to a site under **Your own feeds**, then click **Open feed**. It opens next to Synora.
- [ ] Click **Everyone on AI**. Each card loads the latest posts from X as you scroll to it. Its **Instagram** button shows those posts, and **LinkedIn** and **Reddit** open theirs.
- [ ] Open **Discover**, click a topic and allow access when Chrome asks. Its posts appear under **Feed**.
- [ ] Open **Settings** and pick a colour.
- [ ] Click a post. It opens beside the feed, or in a reading tab on older versions of Chrome.
- [ ] Open **Sites**, add a workspace and open it. Its sites open together.
- [ ] Click the Synora icon in the toolbar. The side panel opens next to the page.
- [ ] Paste a link to a blog in the box at the top and follow it.

### Get a newer version

Download the ZIP again and copy its files over the ones in the same `Synora-main` folder. Repeat step 3, then click the reload arrow on Synora's card in `chrome://extensions`. If you load it from a different folder, Chrome treats it as a new extension and it starts empty.

See [extension/README.md](extension/README.md) for how the extension is put together.

---

## How to Download & Install

You can install Synora using official direct installers from the **[GitHub Releases Page](https://github.com/OS3Infotech/Synora/releases)**.

```
1. Go to: https://github.com/OS3Infotech/Synora/releases
2. Find the Latest Release (e.g. v1.0.1)
3. Expand "Assets" at the bottom of the release notes
4. Download the installer matching your OS below
```

---

### Windows (10 / 11)

#### Option 1: Standard Installer (`.exe`)
1. Click on **`Synora-1.0.0-setup.exe`** under the release assets to download it.
2. Locate the file in your `Downloads` folder and **double-click** it.
3. *If Windows Defender SmartScreen pops up:*
   - Click **"More info"**.
   - Click the **"Run anyway"** button.
4. Follow the setup wizard and launch Synora from your Start Menu or Desktop shortcut.

#### Option 2: Windows Store Package (`.appx`)
1. Download **`Synora-1.0.0.appx`**.
2. Double-click the file and click **Install** in the App Installer prompt.

---

### macOS (Apple Silicon & Intel)

1. Select the file for your Mac hardware:
   - **Apple Silicon (M1, M2, M3, M4):** Download **`Synora-1.0.0-arm64.dmg`**
   - **Intel Processor:** Download **`Synora-1.0.0-x64.dmg`**
2. **Double-click** the downloaded `.dmg` file to mount it.
3. In the window that appears, **drag and drop the Synora icon** into the **Applications** folder shortcut.
4. Eject the `.dmg` installer and open **Finder > Applications > Synora**.
5. *First-time launch security tip:* If macOS displays *"Apple cannot check it for malicious software"*:
   - Right-click (or Control-click) on the **Synora** app in Applications.
   - Click **Open** from the menu.
   - Click **Open** in the dialog box to confirm.

---

### Linux (Ubuntu, Debian, Fedora, Arch, etc.)

#### Option 1: AppImage (Universal - Recommended)
1. Download **`Synora-1.0.0.AppImage`**.
2. Make the file executable:
   - **Via GUI:** Right-click the `.AppImage` file > Select **Properties** > Go to **Permissions** tab > Check **"Allow executing file as program"**.
   - **Via Terminal:**
     ```bash
     chmod +x Synora-*.AppImage
     ./Synora-*.AppImage
     ```
3. Double-click the `.AppImage` to launch Synora immediately without any package manager.

#### Option 2: Snap Package
1. Download **`synora_1.0.0_amd64.snap`**.
2. Open terminal and run:
   ```bash
   sudo snap install --dangerous synora_1.0.0_amd64.snap
   ```

---

### Android (`.apk`)

1. Under the release assets, download the APK file:
   - **Standard (Full Release):** **`app-full-release.apk`**
   - **FOSS (F-Droid pure open-source variant without proprietary libraries):** **`app-foss-arm64-v8a-release-unsigned.apk`**
2. On your phone, tap the download notification or locate the file in your `Files` / `Downloads` folder.
3. Tap the `.apk` file to start installation.
4. If Android displays *"For your security, your phone is not allowed to install unknown apps"*:
   - Tap **Settings**.
   - Enable **"Allow from this source"**.
   - Return and tap **Install**.
5. Tap **Open** once the installation is complete.

---

## Building from Source (Developer Setup)

### Prerequisites

Ensure you have the following installed on your machine:
- **Node.js**: v20 or higher
- **Bun**: v1.1 or higher ([Install Bun](https://bun.sh))
- **Git**

---

### 1. Clone the Repository

```bash
git clone https://github.com/OS3Infotech/Synora.git
cd Synora
```

---

### 2. Install Dependencies

Install root workspace and desktop dependencies:

```bash
# Link local packages and install dependencies
bun link
bun install

# Bundle browser content scripts
bun run bundle
```

---

### 3. Development Mode

#### Running Desktop (Electron)
Launch the desktop application with live reload:

```bash
cd desktop
bun run dev
```

#### Running Web (Expo)
Start the web development server:

```bash
bun run start
# Press 'w' to open in browser
```

---

### 4. How to Package Native Installers Locally

Synora uses `electron-builder` to produce native installers for all major desktop platforms.

#### Linux (`.AppImage` / `.snap`)
```bash
cd desktop
bun run build:linux
```
*Generated installers are in `desktop/dist/` (`Synora-1.0.0.AppImage`, `synora_1.0.0_amd64.snap`).*

#### Windows (`.exe` / `.appx`)
```bash
cd desktop
bun run build:win
```
*Generated installer is in `desktop/dist/` (`Synora-1.0.0-setup.exe`).*

#### macOS (`.dmg` / `.zip`)
```bash
cd desktop
bun run build:mac
```
*Generated installer is in `desktop/dist/` (`Synora-1.0.0-arm64.dmg` or `Synora-1.0.0-x64.dmg`).*

#### Unpacked Directory (Local Smoke Testing)
To generate an unpacked executable folder without building a full installer:

```bash
cd desktop
bun run build:unpack
```

---

### 5. Running Tests

Run the full automated test suite (733+ passing unit and integration tests):

```bash
bun test
```

---

## Contributing

Contributions are welcome! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines, code style, and testing details.

## License

This project is licensed under the terms of the **GNU Affero General Public License v3.0 (AGPL-3.0)**. See the [LICENSE](LICENSE) file for the full license text.
