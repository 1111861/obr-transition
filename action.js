import OBR from "https://esm.sh/@owlbear-rodeo/sdk@3.1.0";
import { PRESETS, AUDIO_PRESETS, findPreset } from "./presets.js";

/**
 * 转场 · 控制面板
 * 触发写进房间元数据，所有客户端各自打开全屏 modal 播放。
 */

const TRIGGER_KEY = "com.transition/trigger";
const AUDIO_KEY = "com.transition/audio";
const MODAL_ID = "com.transition/modal";
// 枭熊把 URL 接在"域名根"后面解析，必须带仓库前缀（部署在域名根目录时改成 "/"）
const BASE = "/obr-transition/";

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
    duration: String(trigger.duration || 1200),
    color: String(trigger.color || "#000000"),
    id: MODAL_ID,
  });
  if (trigger.text) params.set("text", String(trigger.text));
  if (trigger.image) params.set("image", String(trigger.image));
  if (trigger.preset) params.set("preset", String(trigger.preset));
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

async function openModal(url) {
  await closeModal();
  await OBR.modal.open({
    id: MODAL_ID,
    url,
    fullScreen: true,
    hideBackdrop: true,
    hidePaper: true,
    disablePointerEvents: true,
  });
}

function currentTrigger(extra = {}) {
  return {
    id: makeId(),
    type,
    duration,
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
}

async function play() {
  if (!isGm) {
    notify("只有 GM 能广播转场", "WARNING");
    return;
  }
  try {
    await OBR.room.setMetadata({ [TRIGGER_KEY]: currentTrigger() });
  } catch (error) {
    notify("广播失败（可能没有权限）", "ERROR");
  }
}

async function preview() {
  try {
    await openModal(buildUrl(currentTrigger()));
  } catch (error) {
    notify("预览失败，检查场景是否已打开", "ERROR");
  }
}

async function clear() {
  if (!isGm) {
    notify("只有 GM 能解除", "WARNING");
    return;
  }
  try {
    await OBR.room.setMetadata({
      [TRIGGER_KEY]: { id: makeId(), type: "clear", at: Date.now() },
    });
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
  duration = preset.duration;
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
