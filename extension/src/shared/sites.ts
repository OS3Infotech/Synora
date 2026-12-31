import type { SiteLink, Workspace } from './types'

const site = (id: string, title: string, url: string): SiteLink => ({ id, title, url })

/** What the launcher starts with. Each opens as an ordinary tab, where the site's own sign-in works. */
export const DEFAULT_SITES: SiteLink[] = [
  site('linkedin', 'LinkedIn', 'https://www.linkedin.com/feed/'),
  site('x', 'X', 'https://x.com/home'),
  site('youtube', 'YouTube', 'https://www.youtube.com/'),
  site('instagram', 'Instagram', 'https://www.instagram.com/'),
  site('reddit', 'Reddit', 'https://www.reddit.com/'),
  site('whatsapp', 'WhatsApp', 'https://web.whatsapp.com/'),
  site('stayingahead', 'Staying Ahead AI', 'https://stayingahead.ai/daily-ai-updates'),
  site('chatgpt', 'ChatGPT', 'https://chatgpt.com/'),
  site('claude', 'Claude', 'https://claude.ai/'),
  site('gemini', 'Gemini', 'https://gemini.google.com/'),
  site('perplexity', 'Perplexity', 'https://www.perplexity.ai/'),
]

/** More to add from the launcher. */
export const MORE_SITES: SiteLink[] = [
  site('facebook', 'Facebook', 'https://www.facebook.com/'),
  site('messenger', 'Messenger', 'https://www.facebook.com/messages/'),
  site('threads', 'Threads', 'https://www.threads.com/'),
  site('tiktok', 'TikTok', 'https://www.tiktok.com/'),
  site('bluesky', 'Bluesky', 'https://bsky.app/'),
  site('mastodon', 'Mastodon', 'https://mastodon.social/'),
  site('pinterest', 'Pinterest', 'https://www.pinterest.com/'),
  site('twitch', 'Twitch', 'https://www.twitch.tv/'),
  site('tumblr', 'Tumblr', 'https://www.tumblr.com/'),
  site('quora', 'Quora', 'https://www.quora.com/'),
  site('telegram', 'Telegram', 'https://web.telegram.org/'),
  site('discord', 'Discord', 'https://discord.com/app'),
  site('slack', 'Slack', 'https://app.slack.com/client'),
  site('grok', 'Grok', 'https://grok.com/'),
  site('copilot', 'Copilot', 'https://copilot.microsoft.com/'),
  site('huggingface', 'Hugging Face', 'https://huggingface.co/'),
  site('medium', 'Medium', 'https://medium.com/'),
  site('substack', 'Substack', 'https://substack.com/home'),
]

const pick = (...ids: string[]) =>
  ids.map((id) => {
    const { title, url } = [...DEFAULT_SITES, ...MORE_SITES].find((item) => item.id === id)!
    return { title, url }
  })

export const STARTER_WORKSPACES: Omit<Workspace, 'id'>[] = [
  { name: 'Morning AI', layout: 'split', sites: pick('chatgpt', 'claude', 'gemini', 'perplexity') },
  { name: 'Social', layout: 'split', sites: pick('linkedin', 'x', 'instagram', 'youtube') },
]

export interface StarterPack {
  topic: string
  /** What it is called when that is not its topic, and what is in it. */
  title?: string
  about?: string
  links: { name: string; url: string }[]
}

/** Topics to start with. Every address was seen to answer with a feed in December 2026 (tests/chrome/feeds.ts looks again). */
export const STARTER_PACKS: StarterPack[] = [
  {
    topic: 'AI',
    links: [
      { name: 'OpenAI News', url: 'https://openai.com/news/rss.xml' },
      { name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml' },
      { name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml' },
      { name: 'Latent Space', url: 'https://latent.space/feed' },
      { name: 'Import AI', url: 'https://importai.substack.com/' },
    ],
  },
  {
    topic: 'AI research',
    links: [
      { name: 'Google Research', url: 'https://research.google/blog/rss/' },
      { name: 'Microsoft Research', url: 'https://www.microsoft.com/en-us/research/feed/' },
      { name: 'Berkeley AI Research', url: 'https://bair.berkeley.edu/blog/feed.xml' },
      { name: 'MIT News on AI', url: 'https://news.mit.edu/rss/topic/artificial-intelligence2' },
    ],
  },
  {
    topic: 'AI writers',
    links: [
      { name: 'One Useful Thing', url: 'https://www.oneusefulthing.org/feed' },
      { name: 'Interconnects', url: 'https://www.interconnects.ai/feed' },
      { name: 'Ahead of AI', url: 'https://magazine.sebastianraschka.com/feed' },
      { name: 'Simon Willison', url: 'https://simonwillison.net/atom/everything/' },
    ],
  },
  {
    topic: 'Tech',
    links: [
      { name: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
      { name: 'MIT Technology Review', url: 'https://www.technologyreview.com/feed/' },
      { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' },
      { name: 'WIRED', url: 'https://www.wired.com/feed/rss' },
    ],
  },
  {
    topic: 'Developers',
    links: [
      { name: 'Hacker News', url: 'https://news.ycombinator.com/' },
      { name: 'The GitHub Blog', url: 'https://blog.github.com/feed/' },
      { name: 'Stack Overflow Blog', url: 'https://stackoverflow.blog/feed/' },
      { name: 'DEV Community', url: 'https://dev.to/feed' },
    ],
  },
  {
    topic: 'Cloud',
    links: [
      { name: 'AWS News', url: 'https://aws.amazon.com/blogs/aws/feed/' },
      { name: 'Google Cloud', url: 'https://cloudblog.withgoogle.com/rss/' },
      { name: 'Microsoft Azure', url: 'https://azure.microsoft.com/en-us/blog/feed/' },
      { name: 'Kubernetes', url: 'https://kubernetes.io/feed.xml' },
    ],
  },
  {
    topic: 'Security',
    links: [
      { name: 'BleepingComputer', url: 'https://www.bleepingcomputer.com/feed/' },
      { name: 'Krebs on Security', url: 'https://krebsonsecurity.com/feed/' },
      { name: 'Schneier on Security', url: 'https://www.schneier.com/feed/atom/' },
    ],
  },
  {
    topic: 'Startups',
    links: [
      { name: 'Y Combinator', url: 'https://www.ycombinator.com/blog/rss' },
      { name: 'YourStory', url: 'https://yourstory.com/feed' },
      { name: 'Inc42', url: 'https://inc42.com/feed/' },
    ],
  },
  {
    topic: 'Business',
    links: [
      { name: 'BBC Business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
      { name: 'CNBC', url: 'https://www.cnbc.com/id/10001147/device/rss/rss.html' },
    ],
  },
  {
    topic: 'India',
    links: [
      { name: 'The Hindu', url: 'https://www.thehindu.com/news/national/feeder/default.rss' },
      { name: 'Mint', url: 'https://www.livemint.com/rss/news' },
    ],
  },
  {
    topic: 'News',
    links: [
      { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
      { name: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml' },
      { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
    ],
  },
  {
    topic: 'Science',
    links: [
      { name: 'NASA', url: 'https://www.nasa.gov/feed/' },
      { name: 'Quanta Magazine', url: 'https://www.quantamagazine.org/feed/' },
      { name: 'ScienceDaily', url: 'https://www.sciencedaily.com/rss/all.xml' },
    ],
  },
  {
    topic: 'Design',
    links: [
      { name: 'Smashing Magazine', url: 'https://www.smashingmagazine.com/feed/' },
      { name: 'CSS-Tricks', url: 'https://css-tricks.com/feed/' },
      { name: 'UX Collective', url: 'https://uxdesign.cc/feed' },
    ],
  },
  {
    topic: 'Sport',
    links: [
      { name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/rss.xml' },
      { name: 'ESPNcricinfo', url: 'https://www.cricinfo.com/rss/content/story/feeds/0.xml' },
    ],
  },
]

/** What shows more than a feed can. */
export const MORE_SOURCES: StarterPack[] = [
  { title: 'Hacker News', about: 'The front page, with points and top comments', topic: 'Developers', links: [{ name: 'Hacker News', url: 'https://news.ycombinator.com/' }] },
  { title: 'GitHub trending', about: 'The repositories that got the most stars today', topic: 'Developers', links: [{ name: 'GitHub trending', url: 'https://github.com/trending' }] },
  {
    title: 'AI tool releases',
    about: 'New versions of Claude Code, Codex, Gemini CLI, Ollama and Transformers, without test versions',
    topic: 'AI tools',
    links: [
      { name: 'Claude Code', url: 'https://github.com/anthropics/claude-code' },
      { name: 'Codex', url: 'https://github.com/openai/codex' },
      { name: 'Gemini CLI', url: 'https://github.com/google-gemini/gemini-cli' },
      { name: 'Ollama', url: 'https://github.com/ollama/ollama' },
      { name: 'Transformers', url: 'https://github.com/huggingface/transformers' },
    ],
  },
]

/** Where a search goes on when the words are not in Synora. */
export const SEARCH_ELSEWHERE: { title: string; template: string }[] = [
  { title: 'Google', template: 'https://www.google.com/search?q=%s' },
  { title: 'YouTube', template: 'https://www.youtube.com/results?search_query=%s' },
  { title: 'X', template: 'https://x.com/search?q=%s' },
  { title: 'Reddit', template: 'https://www.reddit.com/search/?q=%s' },
  { title: 'LinkedIn', template: 'https://www.linkedin.com/search/results/all/?keywords=%s' },
]
