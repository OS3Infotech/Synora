/**
 * Accounts on AI to start the overview with: companies, the people behind them, and communities.
 * One line is one name; its accounts share a card. Names without an account anywhere are left out.
 */
import { addAccounts } from './accounts'
import type { Account, AccountSite } from './types'

type Accounts = Partial<Record<AccountSite, string>>

export interface AccountPack {
  /** Also the name of its filter on the overview. */
  list: string
  names: [name: string, accounts: Accounts][]
}

export const AI_PACKS: AccountPack[] = [
  {
    list: 'AI companies',
    names: [
      ['OpenAI', { x: 'OpenAI', instagram: 'openai', linkedin: 'company/openai' }],
      ['Anthropic', { x: 'AnthropicAI', instagram: 'claudeai', linkedin: 'company/anthropicresearch' }],
      ['Google DeepMind', { x: 'GoogleDeepMind', instagram: 'googledeepmind', linkedin: 'company/googledeepmind' }],
      ['NVIDIA', { x: 'nvidia', instagram: 'nvidia', linkedin: 'company/nvidia' }],
      ['Meta AI', { x: 'AIatMeta', instagram: 'aiatmeta', linkedin: 'showcase/aiatmeta' }],
      ['Microsoft', { x: 'Microsoft', instagram: 'microsoft', linkedin: 'company/microsoft' }],
      ['Hugging Face', { x: 'huggingface', linkedin: 'company/huggingface' }],
      ['Mistral AI', { x: 'MistralAI', linkedin: 'company/mistralai', reddit: 'r/MistralAI' }],
      ['Perplexity', { x: 'perplexity_ai', instagram: 'perplexity', linkedin: 'company/perplexity-ai' }],
      ['LangChain', { x: 'LangChain', instagram: 'langchain.ai', linkedin: 'company/langchain' }],
      ['LlamaIndex', { x: 'llama_index', linkedin: 'company/91154103' }],
      ['Cohere', { x: 'cohere', instagram: 'cohere_ai', linkedin: 'company/cohere-ai', reddit: 'u/Cohere' }],
      ['Cursor', { x: 'cursor_ai', instagram: 'cursor_ai', linkedin: 'company/cursorai' }],
      ['Together AI', { x: 'togethercompute', linkedin: 'company/togethercomputer' }],
      ['Fireworks AI', { x: 'FireworksAI_HQ', linkedin: 'company/fireworks-ai' }],
      ['Runway', { x: 'runwayml', instagram: 'runwayapp', linkedin: 'company/runwayml' }],
      ['ElevenLabs', { x: 'ElevenLabs', instagram: 'elevenlabs', linkedin: 'company/elevenlabsio' }],
      ['Ai2', { x: 'allen_ai', linkedin: 'company/allen-ai', reddit: 'r/allenai' }],
    ],
  },
  {
    list: 'Chinese AI',
    names: [
      ['DeepSeek', { x: 'deepseek_ai', linkedin: 'company/deepseek-ai' }],
      ['Alibaba Qwen', { x: 'Alibaba_Qwen', linkedin: 'company/alibaba-cloud-computing-company' }],
      ['Moonshot AI', { x: 'Kimi_Moonshot', instagram: 'kimiai.official', reddit: 'r/kimi' }],
      ['Z.ai', { x: 'Zai_org', linkedin: 'company/zdotai' }],
      ['ByteDance', { x: 'ByteDanceOSS', linkedin: 'company/bytedance' }],
      ['Baidu', { x: 'Baidu_Inc' }],
      ['Tencent', { x: 'TencentGlobal', linkedin: 'company/tencentglobal' }],
      ['MiniMax', { x: 'MiniMax_AI', linkedin: 'company/minimax-ai' }],
      ['01.AI', { x: '01AI_Yi', linkedin: 'company/01-ai' }],
      ['StepFun', { x: 'StepFun_ai', linkedin: 'company/stepfun-ai' }],
      ['Huawei', { x: 'Huawei', instagram: 'huawei', linkedin: 'company/huawei' }],
      ['Kling AI', { x: 'Kling_ai', instagram: 'klingai_official' }],
      ['SenseTime', { x: 'SenseTime_AI', linkedin: 'company/sensetime-group-limited' }],
      ['ModelBest', { x: 'OpenBMB' }],
    ],
  },
  {
    list: 'Leaders',
    names: [
      ['Sam Altman', { x: 'sama' }],
      ['Dario Amodei', { x: 'DarioAmodei' }],
      ['Demis Hassabis', { x: 'demishassabis', linkedin: 'in/demishassabis' }],
      ['Jensen Huang', { x: 'JensenHuang' }],
      ['Satya Nadella', { x: 'satyanadella', linkedin: 'in/satyanadella' }],
      ['Sundar Pichai', { x: 'sundarpichai', instagram: 'sundarpichai' }],
      ['Mustafa Suleyman', { x: 'mustafasuleyman', linkedin: 'in/mustafa-suleyman' }],
      ['Clem Delangue', { x: 'ClementDelangue', linkedin: 'in/clementdelangue' }],
      ['Arthur Mensch', { x: 'arthurmensch', linkedin: 'in/arthur-mensch-2534b362' }],
      ['Aravind Srinivas', { x: 'AravSrinivas', linkedin: 'in/aravind-srinivas-16051987' }],
      ['Harrison Chase', { x: 'hwchase17', linkedin: 'in/harrison-chase-961287118' }],
      ['Elon Musk', { x: 'elonmusk' }],
      ['Alexandr Wang', { x: 'alexandr_wang', linkedin: 'in/alexandrwang' }],
      ['Thomas Wolf', { x: 'Thom_Wolf', linkedin: 'in/thomas-wolf-a056857' }],
      ['Aidan Gomez', { x: 'aidangomez', linkedin: 'in/aidangomez' }],
      ['Junyang Lin', { x: 'JustinLin610', linkedin: 'in/junyang-lin-0b2b38151' }],
      ['Kai-Fu Lee', { x: 'kaifulee', linkedin: 'in/kaifulee' }],
    ],
  },
  {
    list: 'Researchers and builders',
    names: [
      ['Andrej Karpathy', { x: 'karpathy', linkedin: 'in/andrej-karpathy-9a650716' }],
      ['Andrew Ng', { x: 'AndrewYNg', linkedin: 'in/andrewyng' }],
      ['Yann LeCun', { x: 'ylecun', linkedin: 'in/yann-lecun' }],
      ['Fei-Fei Li', { x: 'drfeifei', linkedin: 'in/fei-fei-li-4541247' }],
      ['Ilya Sutskever', { x: 'ilyasut', linkedin: 'in/ilya-sutskever' }],
      ['Noam Shazeer', { x: 'NoamShazeer', instagram: 'noamshazeer', linkedin: 'in/noam-shazeer-3b27288' }],
      ['Jeff Dean', { x: 'JeffDean' }],
      ['Oriol Vinyals', { x: 'OriolVinyalsML', linkedin: 'in/oriol-vinyals-00b3366' }],
      ['Percy Liang', { x: 'percyliang' }],
      ['Tri Dao', { x: 'tri_dao' }],
      ['Jim Fan', { x: 'DrJimFan', linkedin: 'in/drjimfan' }],
      ['Chip Huyen', { x: 'chipro', instagram: 'huyenchip19', linkedin: 'in/chiphuyen' }],
      ['Sebastian Raschka', { x: 'rasbt', linkedin: 'in/sebastianraschka' }],
      ['Philipp Schmid', { x: '_philschmid', linkedin: 'in/philipp-schmid-a6a2bb196' }],
      ['Jerry Liu', { x: 'jerryjliu0', linkedin: 'in/jerry-liu-64390071' }],
      ['Jay Alammar', { x: 'JayAlammar', linkedin: 'in/jalammar' }],
      ['Allie K. Miller', { x: 'alliekmiller', instagram: 'alliekmiller', linkedin: 'in/alliekmiller' }],
      ['Lilian Weng', { x: 'lilianweng', linkedin: 'in/lilianweng' }],
      ['Ethan Mollick', { x: 'emollick', linkedin: 'in/emollick' }],
      ['Simon Willison', { x: 'simonw' }],
      ['Jianlin Su', { x: 'Jianlin_S' }],
      ['Shunyu Yao', { x: 'ShunyuYao12' }],
    ],
  },
  {
    list: 'New labs',
    names: [
      ['Thinking Machines Lab', { x: 'thinkymachines', linkedin: 'company/thinkingmachinesai' }],
      ['Safe Superintelligence', { x: 'ssi' }],
      ['World Labs', { x: 'theworldlabs', instagram: 'theworldlabs', linkedin: 'company/world-labs' }],
      ['Reflection AI', { x: 'reflection_ai', linkedin: 'company/reflectionai' }],
    ],
  },
  {
    list: 'AI news',
    names: [['Staying Ahead', { web: 'https://stayingahead.ai/daily-ai-updates', x: 'VaibhavSisinty', instagram: 'vaibhavsisinty', linkedin: 'in/vaibhavsisinty' }]],
  },
  {
    list: 'Communities',
    names: [
      ['r/LocalLLaMA', { reddit: 'r/LocalLLaMA' }],
      ['r/MachineLearning', { reddit: 'r/MachineLearning' }],
      ['r/OpenAI', { reddit: 'r/OpenAI' }],
      ['r/ClaudeAI', { reddit: 'r/ClaudeAI' }],
      ['r/singularity', { reddit: 'r/singularity' }],
    ],
  },
]

export const packAccounts = ({ list, names }: AccountPack): Account[] =>
  names.flatMap(([name, accounts]) => Object.entries(accounts).map(([site, handle]) => ({ site: site as AccountSite, handle, name, group: name, list })))

export const AI_ACCOUNTS: Account[] = AI_PACKS.flatMap(packAccounts)

/** Accounts that were there already stay where they are, and join the card of their name. */
export const addPack = (accounts: Account[], pack: Account[]) => addAccounts(accounts, pack, true)
