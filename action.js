import OBR from "https://esm.sh/@owlbear-rodeo/sdk@3.1.0";

/**
 * 转场 · 控制面板
 * 只负责两件事：把触发写进 room metadata（所有人可见），以及本地预览。
 */

const TRIGGER_KEY = "com.transition/trigger";
const MODAL_ID = "com.transition/modal";
// 必须带仓库前缀：枭熊会把 URL 接在域名根后面解析
const BASE = "/obr-transition/";

const els = {
  duration: document.getElementById("duration"),
  durationOut: document.getElementById("durationOut"),
  color: document.getElementById("color"),
  text: document.getElementById("text"),
  play: document.getElementById("play"),
  preview: document.getElementById("preview"),
  status: document.getElementById("status"),
  types: [...document.querySelectorAll("button.type")],
};

let type = "fade";
let duration = Number(els.duration.value);
let color = els.color.value;
let isGm = false;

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
  return `${BASE}transition.html?${params.toString()}`;
}

async function openModal(url) {
  try {
    await OBR.modal.close(MODAL_ID);
  } catch (error) {
    /* 没有打开中的 modal 会报错，忽略 */
  }
  await OBR.modal.open({
    id: MODAL_ID,
    url,
    fullScreen: true,
    hideBackdrop: true,
    hidePaper: true,
    disablePointerEvents: true,
  });
}

async function play() {
  if (!isGm) {
    notify("只有 GM 能广播转场", "WARNING");
    return;
  }
  const trigger = {
    id: makeId(),
    type,
    duration,
    color,
    text: els.text.value.trim(),
    at: Date.now(),
  };
  try {
    await OBR.room.setMetadata({ [TRIGGER_KEY]: trigger });
  } catch (error) {
    notify("广播失败（可能没有权限）", "ERROR");
  }
}

async function preview() {
  try {
    await openModal(
      buildUrl({ type, duration, color, text: els.text.value.trim() })
    );
  } catch (error) {
    notify("预览失败，检查场景是否已打开", "ERROR");
  }
}

function renderType() {
  for (const button of els.types) {
    button.classList.toggle("active", button.dataset.type === type);
  }
}

function renderDuration() {
  els.durationOut.textContent = `${(duration / 1000).toFixed(1)}s`;
}

function renderStatus() {
  els.status.textContent = isGm
    ? "GM · 播放会给房间里所有人看"
    : "玩家 · 只能本地预览，不能广播";
}

els.types.forEach((button) => {
  button.addEventListener("click", () => {
    type = button.dataset.type || "fade";
    renderType();
  });
});

els.duration.addEventListener("input", () => {
  duration = Number(els.duration.value);
  renderDuration();
});

els.color.addEventListener("input", () => {
  color = els.color.value;
});

els.play.addEventListener("click", () => void play());
els.preview.addEventListener("click", () => void preview());

renderType();
renderDuration();

OBR.onReady(async () => {
  try {
    isGm = (await OBR.player.getRole()) === "GM";
  } catch (error) {
    isGm = false;
  }

  els.play.disabled = !isGm;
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
