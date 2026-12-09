import OBR from "https://esm.sh/@owlbear-rodeo/sdk@3.1.0";

/**
 * 与 Phases Automated 插件联动
 * ------------------------------------------------------------
 * 它的数据布局（读自其源码）：
 *   场景元数据[`<pluginId>/automations`] = Automation[]
 *     Automation = { id, name, currentPhase, totalPhases, properties }
 *   token 元数据[`<pluginId>/automationId`] = automation.id
 *   token 元数据[`<pluginId>/phase{N}`]    = PhaseData
 *
 * 我们不硬编码 pluginId，而是从场景元数据里找以 `/automations` 结尾的键反推，
 * 这样对方改前缀也不会失效。
 */

const AUTOMATIONS_SUFFIX = "/automations";

function readAutomationsMetadata(sceneMetadata) {
  const metadata = sceneMetadata || {};
  const key = Object.keys(metadata).find((name) => name.endsWith(AUTOMATIONS_SUFFIX));
  if (!key) return null;
  const automations = Array.isArray(metadata[key]) ? metadata[key] : [];
  return { key, pluginId: key.slice(0, -AUTOMATIONS_SUFFIX.length), automations };
}

/** 读取当前场景里的自动化列表 */
export async function listAutomations() {
  try {
    const found = readAutomationsMetadata(await OBR.scene.getMetadata());
    if (!found) return { pluginId: null, automations: [] };
    return {
      pluginId: found.pluginId,
      automations: found.automations.filter((item) => item && typeof item.id === "string"),
    };
  } catch (error) {
    return { pluginId: null, automations: [] };
  }
}

function phaseKey(pluginId, phase) {
  return `${pluginId}/phase${phase}`;
}

function readPhase(item, pluginId, phase) {
  const value = item?.metadata?.[phaseKey(pluginId, phase)];
  return typeof value === "object" && value !== null ? value : {};
}

function isImageItem(item) {
  return item && item.type === "IMAGE" && item.image && item.grid;
}

/**
 * 把单个 token 切到目标阶段：先补齐该阶段的存档（不存在就用当前状态），再套用。
 * 语义与 Phases Automated 自己的 setPhaseData(..., preventOverwrite = true) 一致。
 */
function applyPhase(item, automation, pluginId, phase) {
  const stored = readPhase(item, pluginId, phase);
  const properties = Array.isArray(automation.properties) ? automation.properties : [];
  const data = {};

  if (properties.includes("POSITION")) {
    data.position = stored.position !== undefined ? stored.position : item.position;
  }
  if (properties.includes("SCALE")) {
    data.scale = stored.scale !== undefined ? stored.scale : item.scale;
  }
  if (properties.includes("ROTATION")) {
    data.rotation = stored.rotation !== undefined ? stored.rotation : item.rotation;
  }
  if (properties.includes("VISIBLE")) {
    data.visible = stored.visible !== undefined ? stored.visible : item.visible;
  }
  if (properties.includes("LOCKED")) {
    data.locked = stored.locked !== undefined ? stored.locked : item.locked;
  }
  if (properties.includes("IMAGE_URL")) {
    if (typeof stored.imageUrl === "string") {
      data.imageUrl = stored.imageUrl;
    } else if (stored.imageData !== undefined) {
      data.imageData = stored.imageData;
    } else {
      data.imageData = isImageItem(item)
        ? { content: item.image, grid: item.grid }
        : null;
    }
  }

  item.metadata[phaseKey(pluginId, phase)] = data;

  if (data.position) item.position = data.position;
  if (data.scale) item.scale = data.scale;
  if (typeof data.rotation === "number") item.rotation = data.rotation;
  if (typeof data.visible === "boolean") item.visible = data.visible;
  if (typeof data.locked === "boolean") item.locked = data.locked;
  if (typeof data.imageUrl === "string" && item.type === "IMAGE") {
    item.image.url = data.imageUrl;
  }
  if (
    data.imageData &&
    data.imageData.content &&
    data.imageData.grid &&
    isImageItem(item)
  ) {
    item.image = data.imageData.content;
    item.grid = data.imageData.grid;
  }
}

/**
 * 切换到指定阶段。返回 { phase, changed }。
 * 只应由 GM 端调用一次（不要每个客户端都切）。
 */
export async function switchToPhase(automationId, phase) {
  const found = readAutomationsMetadata(await OBR.scene.getMetadata());
  if (!found) {
    throw new Error("没找到 Phases Automated 的数据——场景里可能还没有创建过自动化");
  }

  const automations = [...found.automations];
  const index = automations.findIndex((item) => item && item.id === automationId);
  if (index < 0) throw new Error("找不到选中的自动化（可能已被删除）");

  const automation = automations[index];
  const total = Number(automation.totalPhases) || 1;
  const target = Math.max(1, Math.min(total, Math.round(Number(phase)) || 1));

  const idKey = `${found.pluginId}/automationId`;
  const items = await OBR.scene.items.getItems();
  const ids = items
    .filter((item) => item?.metadata?.[idKey] === automation.id)
    .map((item) => item.id);

  if (ids.length > 0) {
    await OBR.scene.items.updateItems(ids, (drafts) => {
      for (const item of drafts) {
        applyPhase(item, automation, found.pluginId, target);
      }
    });
  }

  automations[index] = { ...automation, currentPhase: target };
  await OBR.scene.setMetadata({ [found.key]: automations });

  return { phase: target, changed: ids.length };
}
