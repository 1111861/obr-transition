import { loadSDK } from "./sdk.js";

// 多 CDN 兜底；全都加载不到就不启动后台（不影响其它功能）
const OBR = await loadSDK();
if (!OBR) {
  console.warn("[transition] SDK 不可用，后台未启动");
  throw new Error("SDK unavailable");
}

/**
 * 转场 · 后台
 * ------------------------------------------------------------
 * GM 往房间元数据写一条触发，所有客户端收到后各自打开 fullScreen modal，
 * 用本地 CSS 动画播放，不走场景物件的同步通道。
 *
 * 支持：
 *  - audience: "all" | "players"（"players" 时 GM 自己不播）
 *  - hold: true 保持画面，直到收到 type:"clear" 的触发
 *  - image: 自定义全屏图片
 */

const TRIGGER_KEY = "com.transition/trigger";
const AUDIO_KEY = "com.transition/audio";
const MODAL_ID = "com.transition/modal";
/** 当前这轮转场的令牌，转场页用它判断自己是不是"已经被顶替的旧页面" */
const TOKEN_KEY = "com.transition/token";
// 枭熊把 URL 接在"域名根"后面解析，必须带仓库前缀（部署在域名根目录时改成 "/"）
const BASE = "/obr-transition/";
const STALE_MS = 15000;

let lastTriggerId = null;
let role = null;

/** 预加载过的音频（url -> HTMLAudioElement），避免重复创建 */
const audioCache = new Map();

/**
 * 预加载自定义音频：Audio 元素 + HTTP 缓存双管齐下。
 * 这样播放那一刻是直接从缓存解码，不会现下载。
 */
function preloadAudio(url) {
  if (!url || audioCache.has(url)) return;
  // 接受 http(s) 绝对地址，也接受 /仓库名/xxx.wav 这种站内路径
  if (!/^(?:https?:\/\/|\/)/i.test(url)) return;
  try {
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.volume = 0;
    audio.load();
    audioCache.set(url, audio);
  } catch (error) {
    /* 创建失败不影响功能 */
  }
  try {
    void fetch(url, { cache: "force-cache" });
  } catch (error) {
    /* fetch 失败（比如跨域）也不影响 <audio> 自己加载 */
  }
}

OBR.onReady(async () => {
  try {
    role = await OBR.player.getRole();
  } catch (error) {
    role = null;
  }

  OBR.room.onMetadataChange(handle);
  try {
    handle(await OBR.room.getMetadata());
  } catch (error) {
    /* 读不到就只靠 onChange */
  }

  void warmUp();
});

/**
 * 预加载：玩家一进房间（扩展加载时）就把转场页和预设模块拉进浏览器缓存，
 * 这样 GM 点播放时是"秒开"，不是临时下载。
 */
async function warmUp() {
  try {
    await fetch(`${BASE}transition.html`, { cache: "force-cache" });
  } catch (error) {
    /* 预热失败不影响功能 */
  }
  try {
    const mod = await import(`${BASE}presets.js?v=${Date.now()}`);
    for (const preset of mod.PRESETS || []) {
      // 如果以后预设里用了 url(...) 背景图，这里提前解码好
      const source = String(preset.background || "");
      const match = source.match(/url\(\s*["']?([^"')]+)["']?\s*\)/);
      if (match) {
        const img = new Image();
        img.src = match[1];
        // 不只是下载，顺便把首帧解码好，播放时就不会卡一下
        if (typeof img.decode === "function") {
          img.decode().catch(() => {});
        }
      }
    }
    // 音频预设也一起预热（目前只有「符卡展开」）
    for (const audioPreset of mod.AUDIO_PRESETS || []) {
      preloadAudio(audioPreset.url);
    }
  } catch (error) {
    /* 预热失败不影响功能 */
  }
}

function handle(metadata) {
  // 先把自定义音频预热（GM 选过一次之后，所有客户端进房间就会加载它）
  const audio = metadata?.[AUDIO_KEY];
  if (typeof audio === "string") preloadAudio(audio);

  const trigger = metadata?.[TRIGGER_KEY];
  if (!trigger || typeof trigger !== "object" || !trigger.id) return;
  if (trigger.id === lastTriggerId) return;

  lastTriggerId = trigger.id;

  if (trigger.type === "clear") {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch (error) {
      /* ignore */
    }
    void closeModal();
    return;
  }

  // 拒绝重播很久以前的触发（比如刚进房间）
  if (Date.now() - Number(trigger.at || 0) > STALE_MS) return;

  // 「仅玩家」：GM 端不播
  if (trigger.audience === "players" && role === "GM") return;

  void play(trigger);
}

function buildUrl(trigger) {
  const params = new URLSearchParams({
    type: String(trigger.type || "fade"),
    color: String(trigger.color || "#000000"),
    id: MODAL_ID,
  });
  // trigger 没带 duration 时，交给 transition 页回落到预设自带的时长
  if (typeof trigger.duration === "number") {
    params.set("duration", String(trigger.duration));
  }
  if (trigger.text) params.set("text", String(trigger.text));
  if (trigger.image) params.set("image", String(trigger.image));
  if (trigger.preset) params.set("preset", String(trigger.preset));
  if (trigger.bg) params.set("bg", String(trigger.bg));
  if (trigger.lc) params.set("lc", String(trigger.lc));
  if (trigger.id) params.set("token", String(trigger.id));
  if (trigger.sound && trigger.sound !== "none") params.set("sound", String(trigger.sound));
  if (typeof trigger.volume === "number") params.set("volume", String(trigger.volume));
  if (trigger.hold) params.set("hold", "1");
  return `${BASE}transition.html?${params.toString()}`;
}

async function closeModal() {
  try {
    await OBR.modal.close(MODAL_ID);
  } catch (error) {
    /* 没有打开中的 modal 会报错，忽略 */
  }
}

/** open/close 串行化，避免连续点击时两个操作互相打架 */
let modalQueue = Promise.resolve();

function queueModal(task) {
  modalQueue = modalQueue.then(task).catch(() => {});
  return modalQueue;
}

async function play(trigger) {
  const token = String(trigger.id || Date.now());

  await queueModal(async () => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch (error) {
      /* 隐私模式可能禁用 localStorage，忽略 */
    }

    await closeModal();
    await new Promise((resolve) => {
      setTimeout(resolve, 60);
    });

    const modal = {
      id: MODAL_ID,
      url: buildUrl(trigger),
      fullScreen: true,
      hideBackdrop: true,
      hidePaper: true,
      disablePointerEvents: true,
    };

    try {
      await OBR.modal.open(modal);
    } catch (error) {
      // 偶发的"上一个还没关干净"，等一下重试一次
      await new Promise((resolve) => {
        setTimeout(resolve, 250);
      });
      try {
        await OBR.modal.open(modal);
      } catch (retryError) {
        /* 真打不开就算了 */
      }
    }
  });
}
