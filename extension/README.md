# Synora for Chrome

One home tab with an overview of the people and companies you follow on X, Instagram, LinkedIn and Reddit, your feed, your sites and your workspaces, and a side panel next to any page. The feed
has blogs and newsletters, words you follow in the news and on Bluesky, Hacker News, GitHub and public Telegram channels. It
replaces the desktop app's window of panes: sites open in Chrome itself, where "Sign in with Google"
works as it does anywhere.

Needs Chrome 123 or newer. Split View needs Chrome 155; older versions get tiled windows instead.

## Load it

1. Unzip `synora-extension-<version>.zip`, or build `dist/` (below).
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder, or `dist/`.

Keep the folder: Chrome reads the extension from it.

For a new version, put its files into **the same folder**, over the old ones, and press the reload arrow
on Synora's card. Chrome tells an unpacked extension by its folder: one loaded from another folder
starts empty. **Settings > Save a backup** moves sources, sites and workspaces between the two.

## Build it

Needs [Bun](https://bun.sh). This folder has its own packages, apart from the app's.

```sh
cd extension
bun install
bun run build      # dist/
bun run zip        # dist/ and synora-extension-<version>.zip
bun run test
bun run typecheck  # uses the TypeScript of the repository's root, or a global one
```

`src/**/*.test.ts` also runs with the repository's own `bun test`. `tests/extension.check.tsx` runs the
worker and both pages against a stand-in for Chrome that follows its documented rules. It is not a
browser.

`tests/chrome/run.ts` runs the built extension in a real Chrome, against made-up sites on the same
machine, and takes pictures. GitHub runs it on every pull request that touches the extension (the
workflow **Extension in Chrome**), and keeps the pictures with the run. Started by hand with **live**
ticked, it also looks at the real embeds of X and Instagram (`tests/chrome/live.ts`), and follows words, Hacker
News, GitHub and Telegram for real (`tests/chrome/sources.ts`). It can't sign in to a real site:
try that by hand before a release.

## How it is put together

| Part | Where |
| --- | --- |
| What a pasted link is | `src/shared/links.ts` |
| Reading feeds, with the parsers of `lib/watch/sites` | `src/feed/fetch.ts` |
| Followed words, Hacker News, GitHub and Telegram | `src/shared/own-sites.ts`, `src/feed/own.ts` |
| What the daily digest picks, and how many from each topic | `src/shared/digest.ts` |
| Which posts are popular enough to show | `src/shared/popularity.ts` |
| The logos of other apps, and where each file is from | `src/shared/logos.ts`, `static/logos/SOURCES.md` |
| Checks, badge, notifications | `src/feed/check.ts` |
| Opening sites, posts and workspaces | `src/workspace/open.ts` |
| Settings, sources and sites (`chrome.storage`) | `src/shared/store.ts` |
| Posts (IndexedDB) | `src/shared/posts-db.ts` |
| Import of a desktop backup or OPML | `src/shared/backup.ts` |
| Home tab and side panel | `src/ui` |

Rules it keeps:

- The overview shows X and Instagram accounts in the pages those sites make for embedding a profile
  (`src/shared/accounts.ts`). Nothing is read from them. LinkedIn and Reddit have no such page, so their
  accounts open the real one. A name has one card for all its accounts, and a card loads only while it
  is in sight, because X limits how often its posts load.
- The lists to start with are in `src/shared/ai-list.ts`: a line for each name. The topics are in
  `src/shared/sites.ts`; `tests/chrome/feeds.ts` asks each of their feeds.
- Someone's own feeds on X, LinkedIn, Instagram and Reddit open next to Synora, on the sites themselves
  (`src/shared/socials.ts`). Synora does not read them: the sites offer no way to that an extension may use.
- The feed reads RSS, Atom, Medium, Substack, WordPress, Bluesky, Mastodon, Hacker News and GitHub's
  releases, each through a feed or an open API. Two public pages have neither and are read as pages:
  GitHub's trending list, and the web preview of a Telegram channel. If one of them changes its make-up,
  its source says that it could not be read. Other sites open as tabs. Nothing is read with the user's
  cookies, and no request pretends to be another browser.
- A project's alpha, beta and nightly versions are left out by their tags. Where the ten latest are all of
  that kind, the newest stands for them.
- Followed words are sent to Google News and Bluesky at each check, and Synora says so where they are added.
  Google makes its news feeds for personal feed readers, not for commercial use. Bluesky posts that are
  marked as adult, or whose author asks not to be shown outside Bluesky, are left out.
- A source can show only the posts with enough points, likes, stars or views. The others are kept unseen, and
  one that gets there shows as new. That is seen only while its site still lists it: Synora asks for the 30
  stories on a page of Hacker News, and does not follow each one after it leaves. A post whose site tells no
  number always shows.
- Installing asks for nothing beyond alarms, storage and the side panel. Each source asks for its own
  site when it is added, and gives the access back when the last source on it goes.
- All code ships in the package.

## Adding Google sign-in to Synora

It is left out on purpose: it needs accounts that belong to OS3 Infotech. Don't point it at the
Supabase project or plan service in `lib/supabase`, which come from the original Nora project.

What has to exist first:

1. A domain with a home page and a privacy policy.
2. A Chrome Web Store developer account. The first upload, which need not be published, gives the
   extension the fixed ID that the sign-in is tied to.
3. A Google Cloud project, with its consent screen and an OAuth client of type **Chrome Extension** for
   that ID.
4. A Supabase project with Google turned on and that client's ID entered, and tables with row-level
   security.

Then add the `identity` permission, sign in with `chrome.identity.launchWebAuthFlow` and Supabase's
`signInWithIdToken`, and sync through `src/shared/store.ts`, the one place state is read and written.

## Licence

GNU AGPL 3.0 or later, as the rest of the repository. The built package carries the licence text, and
that of Preact (MIT), which is bundled in it.
