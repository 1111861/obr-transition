import { loadSDK, SDK_ERROR_TEXT } from "./sdk.js";

const OBR = await loadSDK();

function requireSDK() {
  if (!OBR) throw new Error(SDK_ERROR_TEXT);
  return OBR;
}

/**
 * �?Phases Automated 插件联动
 * ------------------------------------------------------------
 * 它的数据布局（读自其源码）：
 *   场景元数据[`<pluginId>/automations`] = Automation[]
 *     Automation = { id, name, currentPhase, totalPhases, properties }
 *   token 元数据[`<pluginId>/automationId`] = automation.id
 *   token 元数据[`<pluginId>/phase{N}`]    = PhaseData
 *
 * 我们不硬编码 pluginId，而是从场景元数据里找�?`/automations` 结尾的键反推�? * 这样对方改前缀也不会失效�? */

const AUTOMATIONS_SUFFIX = "/automations";

function readAutomationsMetadata(sceneMetadata) {
  const metadata = sceneMetadata || {};
  const key = Object.keys(metadata).find((name) => name.endsWith(AUTOMATIONS_SUFFIX));
  if (!key) return null;
  const automations = Array.isArray(metadata[key]) ? metadata[key] : [];
  return { key, pluginId: key.slice(0, -AUTOMATIONS_SUFFIX.length), automations };
}

/** 读取当前场景里的自动化列�?*/
export async function listAutomations() {
  try {
    const found = readAutomationsMetadata(await requireSDK().scene.getMetadata());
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
 * 把单�?token 切到目标阶段：先补齐该阶段的存档（缺失字段用当前状态填充），再套用�? * 语义�?Phases Automated 自己�?setPhaseData(..., preventOverwrite = true) 一致：
 * 已经有值的字段不会被覆盖，也不会删除已有字段�? */
function applyPhase(item, automation, pluginId, phase) {
  const stored = readPhase(item, pluginId, phase);
  const properties = Array.isArray(automation.properties) ? automation.properties : [];
  const next = { ...stored };
  let changed = false;

  const fill = (name, key, current) => {
    if (!properties.includes(name)) return; // 不涉及的属性完全不�?    if (next[key] !== undefined) return; // 已有存档：保留原�?    next[key] = current();
    changed = true;
  };

  fill("POSITION", "position", () => item.position);
  fill("SCALE", "scale", () => item.scale);
  fill("ROTATION", "rotation", () => item.rotation);
  fill("VISIBLE", "visible", () => item.visible);
  fill("LOCKED", "locked", () => item.locked);

  if (
    properties.includes("IMAGE_URL") &&
    next.imageUrl === undefined &&
    next.imageData === undefined
  ) {
    if (typeof stored.imageUrl === "string") {
      next.imageUrl = stored.imageUrl;
    } else {
      next.imageData = isImageItem(item) ? { content: item.image, grid: item.grid } : null;
    }
    changed = true;
  }

  // 只有真的补了字段才写回，避免无意义地触碰元数�?  if (changed || Object.keys(stored).length === 0) {
    item.metadata[phaseKey(pluginId, phase)] = next;
  }

  // 套用该阶段存�?  if (next.position) item.position = next.position;
  if (next.scale) item.scale = next.scale;
  if (typeof next.rotation === "number") item.rotation = next.rotation;
  if (typeof next.visible === "boolean") item.visible = next.visible;
  if (typeof next.locked === "boolean") item.locked = next.locked;
  if (typeof next.imageUrl === "string" && item.type === "IMAGE") {
    item.image.url = next.imageUrl;
  }
  if (next.imageData && next.imageData.content && next.imageData.grid && isImageItem(item)) {
    item.image = next.imageData.content;
    item.grid = next.imageData.grid;
  }
}

/**
 * 切换到指定阶段。返�?{ phase, changed }�? * 只应�?GM 端调用一次（不要每个客户端都切）�? */
export async function switchToPhase(automationId, phase) {
  const found = readAutomationsMetadata(await requireSDK().scene.getMetadata());
  if (!found) {
    throw new Error("没找�?Phases Automated 的数据——场景里可能还没有创建过自动�?);
  }

  const automations = [...found.automations];
  const index = automations.findIndex((item) => item && item.id === automationId);
  if (index < 0) throw new Error("找不到选中的自动化（可能已被删除）");

  const automation = automations[index];
  const total = Number(automation.totalPhases) || 1;
  const target = Math.max(1, Math.min(total, Math.round(Number(phase)) || 1));

  const idKey = `${found.pluginId}/automationId`;
  const items = await requireSDK().scene.items.getItems();
  const ids = items
    .filter((item) => item?.metadata?.[idKey] === automation.id)
    .map((item) => item.id);

  // �?先更新自动化指针，再�?token�?  //    顺序反过来的话，Phases Automated 会有一小段时间仍认�?当前是旧阶段"�?  //    从而把新画面记进旧阶段的存档——这就是"存档被覆�?的根源�?  automations[index] = { ...automation, currentPhase: target };
  await requireSDK().scene.setMetadata({ [found.key]: automations });

  // �?再套用目标阶段的数据（只补缺失字段，已有的不覆盖、不删除�?  if (ids.length > 0) {
    await requireSDK().scene.items.updateItems(ids, (drafts) => {
      for (const item of drafts) {
        applyPhase(item, automation, found.pluginId, target);
      }
    });
  }

  return { phase: target, changed: ids.length };
}
