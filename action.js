import OBR from "https://esm.sh/@owlbear-rodeo/sdk@3.1.0";
// 带时间戳动态导入：改完 presets.js 立刻生效，不受 GitHub Pages 10 分钟缓存影响
const { PRESETS, AUDIO_PRESETS, findPreset } = await import(
  `./presets.js?v=${Date.now()}`
);
import { listAutomations, switchToPhase } from "./phases.js";

/**
 * 转场 · 控制面板
 * 触发写进房间元数据，所有客户端各自打开全屏 modal 播放。
 */

const TRIGGER_KEY = "com.transition/trigger";
const AUDIO_KEY = "com.transition/audio";
const MODAL_ID = "com.transition/modal";
// 枭熊把 URL 接在"域名根"后面解析，必须带仓库前缀（部署在域名根目录时改成 "/"）
const BASE = "/obr-transition/";

/**
 * 所有预设统一使用的时长（毫秒）。
 * 改这一个数就能调全部预设；设 0 则回落到各预设自己写的 duration。
 * 放在代码里而不是 presets.js，省得每次改文件 + 提交 + 等缓存。
 */
const PRESET_DURATION_OVERRIDE = 0;

const els = {
  types: [...document.querySelectorAll("button.type")],
  preset: document.getElementById("preset"),
  imageRow: document.getElementById("imageRow"),
  image: document.getElementById("image"),
  text: document.getElementById("text"),
  duration: document.getElementById("duration"),
  durationOut: document.getElementById("durationOut"),
  color: document.getElementById("color"),
  sound: document.getElementById("sound"),
  audioRow: document.getElementById("audioRow"),
  audio: document.getElementById("audio"),
  volume: document.getElementById("volume"),
  volumeOut: document.getElementById("volumeOut"),
  audience: [...document.querySelectorAll(".seg-btn")],
  automation: document.getElementById("automation"),
  phase: document.getElementById("phase"),
  phaseHint: document.getElementById("phaseHint"),
  phaseDelay: document.getElementById("phaseDelay"),
  reloadAutomations: document.getElementById("reloadAutomations"),
  hold: document.getElementById("hold"),
  play: document.getElementById("play"),
  preview: document.getElementById("preview"),
  clear: document.getElementById("clear"),
  status: document.getElementById("status"),
};

let type = "fade";
let duration = Number(els.duration.value);
let color = els.color.value;
let audience = "all";
let presetId = "";
let sound = "none";
let volume = Number(els.volume.value) / 100;
let isGm = false;
let lastPlayAt = 0;
/** 延迟切阶段的定时器（新一次播放会取消上一次未执行的切换） */
let pendingPhaseTimer = null;
/** 用户有没有手动拖过时长滑条：没拖过就让预设自己的 duration 生效 */
let durationTouched = false;

function effectiveSound() {
  if (sound !== "custom") return sound;
  const url = els.audio.value.trim();
  return /^https?:\/\//i.test(url) ? url : "none";
}

function notify(message, variant = "DEFAULT") {
  OBR.notification.show(message, variant).catch(() => {});
}

function makeId() {
  try {
    return crypto.randomUUID();
  } catch (error) {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

function buildUrl(trigger) {
  const params = new URLSearchParams({
    type: String(trigger.type || "fade"),
    color: String(trigger.color || "#000000"),
    id: MODAL_ID,
  });
  // 没传 duration 时由 transition 页回落到预设自带的时长
  if (typeof trigger.duration === "number") params.set("duration", String(trigger.duration));
  if (trigger.text) params.set("text", String(trigger.text));
  if (trigger.image) params.set("image", String(trigger.image));
  if (trigger.preset) params.set("preset", String(trigger.preset));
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

async function openModal(url, token) {
  try {
    localStorage.setItem("com.transition/token", token);
  } catch (error) {
    /* 隐私模式可能禁用 localStorage */
  }

  await closeModal();
  await new Promise((resolve) => {
    setTimeout(resolve, 60);
  });

  const modal = {
    id: MODAL_ID,
    url,
    fullScreen: true,
    hideBackdrop: true,
    hidePaper: true,
    disablePointerEvents: true,
  };

  try {
    await OBR.modal.open(modal);
  } catch (error) {
    await new Promise((resolve) => {
      setTimeout(resolve, 250);
    });
    await OBR.modal.open(modal);
  }
}

function currentTrigger(extra = {}) {
  const trigger = {
    id: makeId(),
    type,
    color,
    text: els.text.value.trim(),
    image: els.image.value.trim(),
    preset: presetId,
    sound: effectiveSound(),
    volume,
    audience,
    hold: els.hold.checked,
    at: Date.now(),
    ...extra,
  };
  // 时长统一由面板决定（预设选中时已是 PRESET_DURATION_OVERRIDE）
  trigger.duration = duration;
  return trigger;
}

async function play() {
  if (!isGm) {
    notify("只有 GM 能广播转场", "WARNING");
    return;
  }

  // 连点保护：太密的点击会被枭熊的元数据写入节流掉，看起来就像"没反应"
  const now = Date.now();
  if (now - lastPlayAt < 400) return;
  lastPlayAt = now;

  // ① 先广播转场：立刻盖住屏幕
  try {
    await OBR.room.setMetadata({ [TRIGGER_KEY]: currentTrigger() });
  } catch (error) {
    notify("广播失败（可能没有权限）", "ERROR");
    return;
  }

  // ② 再按「延迟」切 Phases Automated 的阶段
  const automationId = els.automation.value;
  if (!automationId) return;

  const targetPhase = Number(els.phase.value) || 1;
  const delaySeconds = Math.max(0, Math.min(15, Number(els.phaseDelay.value) || 0));

  if (pendingPhaseTimer !== null) {
    clearTimeout(pendingPhaseTimer);
    pendingPhaseTimer = null;
  }

  const runSwitch = async () => {
    try {
      await switchToPhase(automationId, targetPhase);
      await refreshAutomations();
    } catch (error) {
      notify(error?.message || "阶段切换失败", "WARNING");
    }
  };

  if (delaySeconds <= 0) {
    await runSwitch();
    return;
  }

  pendingPhaseTimer = setTimeout(() => {
    pendingPhaseTimer = null;
    void runSwitch();
  }, Math.round(delaySeconds * 1000));
}

async function preview() {
  try {
    const trigger = currentTrigger();
    await openModal(buildUrl(trigger), trigger.id);
  } catch (error) {
    notify("预览失败，检查场景是否已打开", "ERROR");
  }
}

async function clear() {
  if (!isGm) {
    notify("只有 GM 能解除", "WARNING");
    return;
  }

  // 解除时取消还没执行的延迟切换
  if (pendingPhaseTimer !== null) {
    clearTimeout(pendingPhaseTimer);
    pendingPhaseTimer = null;
  }

  try {
    await OBR.room.setMetadata({
      [TRIGGER_KEY]: { id: makeId(), type: "clear", at: Date.now() },
    });
    try {
      localStorage.removeItem("com.transition/token");
    } catch (error) {
      /* ignore */
    }
    await closeModal();
  } catch (error) {
    notify("解除失败", "ERROR");
  }
}

function renderType() {
  for (const button of els.types) {
    button.classList.toggle("active", button.dataset.type === type);
  }
  els.imageRow.classList.toggle("hidden", type !== "custom");
}

function renderDuration() {
  els.durationOut.textContent = `${(duration / 1000).toFixed(1)}s`;
}

function renderVolume() {
  els.volumeOut.textContent = `${Math.round(volume * 100)}%`;
}

function renderAudio() {
  els.audioRow.classList.toggle("hidden", sound !== "custom");
}

/**
 * 把自定义音频地址写进房间元数据：所有客户端（包括刚进房间的）会据此预加载，
 * 而不是等到播放那一刻才下载。
 */
async function publishAudio() {
  if (!isGm) return;
  const source = effectiveSound();
  const url = /^https?:\/\//i.test(source) ? source : "";
  try {
    await OBR.room.setMetadata({ [AUDIO_KEY]: url });
  } catch (error) {
    /* 没权限就算了，不影响播放 */
  }
}

function renderAudience() {
  for (const button of els.audience) {
    button.classList.toggle("active", button.dataset.audience === audience);
  }
  els.play.textContent = audience === "players" ? "播放给玩家" : "播放给所有人";
}

function renderStatus() {
  els.status.textContent = isGm
    ? "GM · 广播会对房间里的人生效；「仅玩家」时你自己不会看到画面"
    : "玩家 · 只能本地预览，不能广播";
}

let automationsCache = [];

async function refreshAutomations() {
  const result = await listAutomations();
  automationsCache = result.automations;
  const previous = els.automation.value;

  els.automation.innerHTML = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "不联动";
  els.automation.appendChild(none);

  for (const automation of automationsCache) {
    const option = document.createElement("option");
    option.value = automation.id;
    const total = Number(automation.totalPhases) || 1;
    option.textContent = `${automation.name || "未命名"}（${automation.currentPhase}/${total}）`;
    els.automation.appendChild(option);
  }

  if (automationsCache.some((item) => item.id === previous)) {
    els.automation.value = previous;
  }
  onAutomationChange();
}

/** 记住每个自动化上次选的阶段，切回来时保持原选择 */
const phaseChoices = new Map();

function onAutomationChange() {
  const automation = automationsCache.find((item) => item.id === els.automation.value);
  els.phase.innerHTML = "";

  if (!automation) {
    els.phaseHint.textContent = "—";
    return;
  }

  const total = Number(automation.totalPhases) || 1;
  const current = Number(automation.currentPhase) || 1;
  const saved = phaseChoices.get(automation.id);
  const selected =
    Number.isFinite(saved) && saved >= 1 && saved <= total ? saved : current;

  for (let phase = 1; phase <= total; phase += 1) {
    const option = document.createElement("option");
    option.value = String(phase);
    option.textContent = `阶段 ${phase}`;
    els.phase.appendChild(option);
  }

  els.phase.value = String(selected);
  els.phaseHint.textContent = `当前 ${current} / 共 ${total}`;
}

els.types.forEach((button) => {
  button.addEventListener("click", () => {
    type = button.dataset.type || "fade";
    renderType();
  });
});

els.audience.forEach((button) => {
  button.addEventListener("click", () => {
    audience = button.dataset.audience || "all";
    renderAudience();
  });
});

els.duration.addEventListener("input", () => {
  duration = Number(els.duration.value);
  durationTouched = true;
  renderDuration();
});

els.color.addEventListener("input", () => {
  color = els.color.value;
});

els.hold.addEventListener("change", () => {
  els.duration.disabled = els.hold.checked;
});

els.sound.addEventListener("change", () => {
  sound = els.sound.value;
  renderAudio();
  void publishAudio();
});

els.audio.addEventListener("change", () => {
  void publishAudio();
});

els.volume.addEventListener("input", () => {
  volume = Number(els.volume.value) / 100;
  renderVolume();
});

els.play.addEventListener("click", () => void play());
els.preview.addEventListener("click", () => void preview());
els.clear.addEventListener("click", () => void clear());
els.automation.addEventListener("change", onAutomationChange);
els.phase.addEventListener("change", () => {
  const id = els.automation.value;
  if (id) phaseChoices.set(id, Number(els.phase.value));
});
els.reloadAutomations.addEventListener("click", () => void refreshAutomations());

function populatePresets() {
  for (const preset of PRESETS) {
    const option = document.createElement("option");
    option.value = preset.id;
    option.textContent = preset.name;
    els.preset.appendChild(option);
  }
}

/** 音频预设插在「自定义音频」前面 */
function populateAudioPresets() {
  const customOption = els.sound.lastElementChild;
  for (const preset of AUDIO_PRESETS) {
    const option = document.createElement("option");
    option.value = preset.url;
    option.textContent = preset.name;
    els.sound.insertBefore(option, customOption);
  }
}

function applyPreset(id) {
  presetId = id || "";
  const preset = findPreset(presetId);
  if (!preset) return;
  type = preset.type;
  duration = PRESET_DURATION_OVERRIDE || preset.duration;
  durationTouched = false; // 换预设时回到"用统一时长"
  color = preset.color;
  els.duration.value = String(duration);
  els.color.value = color;
  if (preset.text) els.text.value = preset.text;
  if (preset.sound) {
    sound = preset.sound;
    els.sound.value = sound;
    renderAudio();
  }
  renderType();
  renderDuration();
}

els.preset.addEventListener("change", () => {
  applyPreset(els.preset.value);
});

populatePresets();
populateAudioPresets();

renderType();
renderDuration();
renderVolume();
renderAudio();
renderAudience();

/**
 * 一次性清理：早期版本会往非图片物品的 phase 数据里写 imageData: null，
 * 而枭熊的元数据清洗遇到 null 会抛
 * "TypeError: Cannot convert undefined or null to object"。
 * 这里把这类 null 字段删掉（只删值为 null 的 imageData，不动其它数据）。
 */
async function cleanupNullImageData() {
  try {
    const items = await OBR.scene.items.getItems();
    const ids = [];
    for (const item of items) {
      const metadata = item.metadata || {};
      for (const [key, value] of Object.entries(metadata)) {
        if (!/\/phase\d+$/.test(key)) continue;
        if (value && typeof value === "object" && "imageData" in value && value.imageData === null) {
          ids.push(item.id);
          break;
        }
      }
    }
    if (ids.length === 0) return;

    await OBR.scene.items.updateItems(ids, (drafts) => {
      for (const item of drafts) {
        const metadata = item.metadata || {};
        for (const [key, value] of Object.entries(metadata)) {
          if (!/\/phase\d+$/.test(key)) continue;
          if (value && typeof value === "object" && value.imageData === null) {
            delete value.imageData;
          }
        }
      }
    });
  } catch (error) {
    /* 清理失败不影响使用 */
  }
}

OBR.onReady(async () => {
  try {
    isGm = (await OBR.player.getRole()) === "GM";
  } catch (error) {
    isGm = false;
  }

  els.play.disabled = !isGm;
  els.clear.disabled = !isGm;
  renderStatus();

  try {
    const ready = await OBR.scene.isReady();
    if (ready) {
      await refreshAutomations();
      if (isGm) await cleanupNullImageData();
    }
  } catch (error) {
    /* 没打开场景时保持空列表 */
  }

  try {
    const theme = await OBR.theme.getTheme();
    const style = document.documentElement.style;
    style.setProperty("--bg", theme.background.paper);
    style.setProperty("--fg", theme.text.primary);
    style.setProperty("--fg-dim", theme.text.secondary);
    style.setProperty("--primary", theme.primary.main);
    style.setProperty("--primary-fg", theme.primary.contrastText);
  } catch (error) {
    /* 用默认深色 */
  }
});
