/**
 * SDK 加载器：多 CDN 兜底
 * ------------------------------------------------------------
 * 原来各文件直接 `import "https://esm.sh/..."`，一旦该 CDN 不通，
 * 整个模块不执行，面板按钮全哑且没有任何提示。
 *
 * 这里依次尝试多个源，全失败则返回 null，由调用方给出可见提示。
 */

const SDK_SOURCES = [
  "https://esm.sh/@owlbear-rodeo/sdk@3.1.0",
  "https://esm.run/@owlbear-rodeo/sdk@3.1.0",
  "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm",
  "https://unpkg.com/@owlbear-rodeo/sdk@3.1.0/+esm",
];

let cached = null;

export async function loadSDK() {
  if (cached) return cached;

  for (const url of SDK_SOURCES) {
    try {
      const mod = await import(url);
      const sdk = mod && (mod.default || mod.OBR);
      if (sdk && typeof sdk.onReady === "function") {
        cached = sdk;
        return sdk;
      }
    } catch (error) {
      console.warn("[transition] SDK 加载失败，换下一个源：", url);
    }
  }

  return null;
}

/** 给界面用的一句话说明 */
export const SDK_ERROR_TEXT =
  "扩展依赖（Owlbear SDK）加载失败：当前网络无法访问任何 CDN。请换网络或挂代理后重开面板。";
