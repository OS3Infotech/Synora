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
  site('stayingahead', 'Staying Ahead AI', 'https://stayingahead.ai/daily-ai-updates'),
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
  about: string
  links: { name: string; url: string }[]
}

/** Feeds to start with. Every address was seen to answer with a feed in December 2026. */
export const STARTER_PACKS: StarterPack[] = [
  {
    topic: 'AI',
    about: 'OpenAI, DeepMind, Hugging Face, Latent Space, Import AI',
    links: [
      { name: 'OpenAI News', url: 'https://openai.com/news/rss.xml' },
      { name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml' },
      { name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml' },
      { name: 'Latent Space', url: 'https://www.latent.space/feed' },
      { name: 'Import AI', url: 'https://importai.substack.com/' },
    ],
  },
  {
    topic: 'Tech',
    about: 'TechCrunch, MIT Technology Review, GitHub, Smashing Magazine',
    links: [
      { name: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
      { name: 'MIT Technology Review', url: 'https://www.technologyreview.com/feed/' },
      { name: 'The GitHub Blog', url: 'https://github.blog/feed/' },
      { name: 'Smashing Magazine', url: 'https://www.smashingmagazine.com/feed/' },
    ],
  },
  {
    topic: 'News',
    about: 'Al Jazeera, NPR',
    links: [
      { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
      { name: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml' },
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
