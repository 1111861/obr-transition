import OBR from "https://esm.sh/@owlbear-rodeo/sdk@3.1.0";

/**
 * 转场 · 后台
 * ------------------------------------------------------------
 * GM 在房间里写一条 room metadata（含唯一 id），所有客户端都收到 onChange，
 * 各自打开一个 fullScreen 的 modal，用 CSS 动画播放转场。
 *
 * 这样每个玩家看到的是本地 60 帧 CSS 动画，完全不依赖物件更新同步，
 * 也就不受 updateItems 那个每秒十几次的广播节奏限制。
 */

const TRIGGER_KEY = "com.transition/trigger";
const MODAL_ID = "com.transition/modal";
// 枭熊把 URL 接在"域名根"后面解析，不会按文件所在目录解析。
// 所以这里必须写成带仓库前缀的绝对路径（部署在域名根目录时改成 "/"）。
const BASE = "/obr-transition/";
const STALE_MS = 15000; // 超过 15 秒的触发不重播（避免新加入的人看到旧转场）

let lastPlayedId = null;

OBR.onReady(() => {
  OBR.room.onMetadataChange((metadata) => {
    const trigger = metadata?.[TRIGGER_KEY];
    if (!trigger || typeof trigger !== "object") return;
    if (!trigger.id || trigger.id === lastPlayedId) return;

    lastPlayedId = trigger.id;
    if (Date.now() - Number(trigger.at || 0) > STALE_MS) return;

    void play(trigger);
  });
});

function buildUrl(trigger) {
  const type = String(trigger.type || "fade");
  const duration = Math.max(300, Math.min(6000, Number(trigger.duration) || 1200));
  const color = String(trigger.color || "#000000");
  const text = String(trigger.text || "");
  const params = new URLSearchParams({
    type,
    duration: String(duration),
    color,
    id: MODAL_ID,
  });
  if (text) params.set("text", text);
  return `${BASE}transition.html?${params.toString()}`;
}

async function play(trigger) {
  // 先关掉可能还在播的上一次
  try {
    await OBR.modal.close(MODAL_ID);
  } catch (error) {
    /* 没有打开的 modal 时会报错，忽略 */
  }

  try {
    await OBR.modal.open({
      id: MODAL_ID,
      url: buildUrl(trigger),
      fullScreen: true,
      hideBackdrop: true,
      hidePaper: true,
      disablePointerEvents: true,
    });
  } catch (error) {
    /* 打不开就算了，不要影响别的功能 */
  }
}
