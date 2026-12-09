/**
 * 转场预设
 * ------------------------------------------------------------
 * 全部用 CSS 渐变实现，不依赖任何网络图片：
 * 进入房间预加载时几乎零开销，播放时也不用等图片解码。
 *
 * 字段说明：
 *   id        —— 传给 transition.html 的 preset 参数
 *   name      —— 面板里显示的名字
 *   type      —— fade | flash | iris | wipe
 *   duration  —— 默认时长（毫秒）
 *   color     —— 兜底底色
 *   label     —— 文字颜色
 *   background—— 任意合法 CSS background（可以是渐变，也可以是 url(...)）
 *   text      —— 默认文字（可留空，面板里填的文字优先）
 */

/** 全局统一时长（毫秒）。设为 0 则各预设用自己写的 duration。 */
const DURATION_OVERRIDE = 1100;

const RAW_PRESETS = [
  {
    id: "art1",
    name: "「凭座的忧郁」",
    type: "fade",
    duration: 1100,
    color: "#000000",
    label: "#ffffff",
    background:
      '#000 url("https://pic1.imgdb.cn/i/035BsY1fWdbwS31gNjLpZH.gif") center / cover no-repeat',
    text: "",
  },
  {
    id: "art2",
    name: "不幸「欢迎来到极端贫困的世界」",
    type: "fade",
    duration: 1200,
    color: "#000000",
    label: "#ffffff",
    background:
      '#000 url("https://pic1.imgdb.cn/i/035BsY1sao4OowfHEdMDAq.gif") center / cover no-repeat',
    text: "",
  },
  {
    id: "art3",
    name: "财祸「Pluck Pigeon」",
    type: "fade",
    duration: 1100,
    color: "#000000",
    label: "#ffffff",
    background:
      '#000 url("https://pic1.imgdb.cn/i/035BsY1cVU9hz6RcfovMsV.gif") center / cover no-repeat',
    text: "",
  },
  {
    id: "art4",
    name: "贫符「Mischance Scatter」",
    type: "fade",
    duration: 1100,
    color: "#000000",
    label: "#ffffff",
    background:
      '#000 url("https://pic1.imgdb.cn/i/035BsY1XF1BzYsZLFQUIiq.gif") center / cover no-repeat',
    text: "",
  },
  {
    id: "art5",
    name: "「最凶最恶的极贫不幸神」",
    type: "fade",
    duration: 1300,
    color: "#000000",
    label: "#ffffff",
    background:
      '#000 url("https://pic1.imgdb.cn/i/035BsY4JaRNvwscK37uIuw.gif") center / cover no-repeat',
    text: "",
  },
  {
    id: "black",
    name: "黑场",
    type: "fade",
    duration: 1200,
    color: "#000000",
    label: "#ffffff",
    background: "#000000",
    text: "",
  },
  {
    id: "night",
    name: "夜幕",
    type: "fade",
    duration: 1400,
    color: "#0b0f16",
    label: "#e8eef7",
    background: "radial-gradient(120% 95% at 50% 42%, #1d2738 0%, #0a0f18 62%, #04060a 100%)",
    text: "",
  },
  {
    id: "parchment",
    name: "羊皮纸",
    type: "fade",
    duration: 1300,
    color: "#e8d9b5",
    label: "#3a2a16",
    background:
      "radial-gradient(120% 100% at 50% 40%, #f3e8ca 0%, #ddc9a0 55%, #c2a374 100%)",
    text: "",
  },
  {
    id: "blood",
    name: "血色",
    type: "fade",
    duration: 1500,
    color: "#1a0000",
    label: "#ffdede",
    background: "radial-gradient(115% 90% at 50% 46%, #8a1010 0%, #3a0303 55%, #120000 100%)",
    text: "",
  },
  {
    id: "starry",
    name: "星空",
    type: "fade",
    duration: 1600,
    color: "#04060d",
    label: "#eef3ff",
    background:
      "radial-gradient(1.6px 1.6px at 18% 24%, #ffffff 50%, transparent 51%)," +
      "radial-gradient(1.4px 1.4px at 72% 18%, #cfe1ff 50%, transparent 51%)," +
      "radial-gradient(1.8px 1.8px at 42% 68%, #ffffff 50%, transparent 51%)," +
      "radial-gradient(1.2px 1.2px at 84% 62%, #bcd2ff 50%, transparent 51%)," +
      "radial-gradient(1.5px 1.5px at 62% 82%, #ffffff 50%, transparent 51%)," +
      "radial-gradient(120% 100% at 50% 40%, #101a2e 0%, #060a14 70%, #02040a 100%)",
    text: "",
  },
  {
    id: "mist",
    name: "雾白",
    type: "flash",
    duration: 900,
    color: "#e9eef2",
    label: "#1b2430",
    background:
      "radial-gradient(120% 100% at 50% 40%, #ffffff 0%, #e9eef2 60%, #d7dee6 100%)",
    text: "",
  },
];

/** 对外导出的预设：统一套用 DURATION_OVERRIDE */
export const PRESETS = RAW_PRESETS.map((preset) => ({
  ...preset,
  duration: DURATION_OVERRIDE || preset.duration,
}));

export function findPreset(id) {
  if (!id) return null;
  return PRESETS.find((preset) => preset.id === id) || null;
}

/**
 * 音频预设
 * ------------------------------------------------------------
 * url 用「/仓库名/文件名」的绝对路径，这样枭熊和浏览器都能解析。
 * 这些音频会在玩家进入房间时由后台统一预加载。
 *
 * 加新音效：把 wav/mp3 传到仓库根目录（建议改名成英文），
 * 然后在这里加一行即可，面板的「音频」下拉框会自动出现。
 */
export const AUDIO_PRESETS = [
  { id: "spellcard", name: "符卡展开", url: "/obr-transition/spellcard.wav" },
];

export function findAudioPreset(value) {
  return AUDIO_PRESETS.find((preset) => preset.url === value) || null;
}
