# 转场效果 Transition —— 枭熊（Owlbear Rodeo 2.0）扩展

GM 一键向**所有玩家**播放全屏转场：黑场淡入、白闪、圆形收拢、卷帘，可加中途文字（比如「第二章」）。

---

## 一、文件说明

| 文件 | 作用 |
| --- | --- |
| `manifest.json` | 扩展清单，也是安装链接指向的文件 |
| `background.html` / `background.js` | 常驻后台：监听房间元数据里的播放指令，为**本客户端**打开全屏转场 |
| `action.html` / `action.js` | GM 控制面板：选效果、时长、颜色、文字，播放或本地预览 |
| `transition.html` | 转场动画页，全屏 modal 的内容，纯 CSS 动画 |
| `presets.js` | 内置转场预设（纯 CSS 渐变，无外部图片） |
| `icon.svg` | 图标 |

---

## 二、部署（注意路径前缀！）

GitHub Pages **项目站**的地址带着仓库名，比如仓库叫 `obr-transition`，那么：

- 安装链接：`https://<用户名>.github.io/obr-transition/manifest.json`
- 清单里的路径必须带这个前缀：`/obr-transition/action.html`、`/obr-transition/background.html`、`/obr-transition/icon.svg`

> **为什么**：枭熊不会把清单里的相对路径按清单地址解析，而是直接接在**域名后面**。写成 `action.html` 会被拼成 `https://用户名.github.ioaction.html`，浏览器报“找不到服务器 IP 地址”。
>
> 如果是部署在**域名根目录**（Netlify、Cloudflare Pages，或仓库名恰好是 `<用户名>.github.io`），把清单里的 `/obr-transition/` 前缀全部删掉即可。

GitHub Pages 开启方式：仓库 **Settings → Pages → Deploy from a branch → main / (root) → Save**，等 1–2 分钟。

---

## 三、安装

1. 浏览器打开 `https://<用户名>.github.io/obr-transition/manifest.json`，确认返回 JSON
2. 枭熊房间 → 左下 **Extras → Extensions → Add** → 粘贴该地址
3. 在扩展列表里打开开关，左上角出现「转场」图标

> 装了新版本后如果界面没变，按 **F12 → Network → 勾 Disable cache → Ctrl+Shift+R**（GitHub Pages 有 10 分钟浏览器缓存）。

---

## 四、使用

1. 点左上角「转场」图标打开面板
2. 选效果：**黑场淡入 / 白闪 / 圆形收拢 / 卷帘 / 自定义**
   - 自定义：可以填一个全屏图片地址（`https://…`），配合颜色和文字做章节卡；不填图片就等同黑场淡入
3. **预设**（下拉框）：转场图 1–4（GIF 动画）/ 黑场 / 夜幕 / 羊皮纸 / 血色 / 星空 / 雾白
   - 选预设会把效果、时长、颜色一起带过去；预设可以是**纯 CSS 渐变**，也可以是**图片 / GIF**（GIF 在背景里会自动播放）
   - **时长优先级**：没拖动「时长」滑条时，用**预设自带的 duration**；一旦拖动滑条，就以滑条为准（换预设会重置回预设时长）
   - 改完 `presets.js` **立刻生效**：页面每次打开都会带时间戳重新拉取预设，不吃 GitHub Pages 的 10 分钟缓存
   - 想用预设 + 自己的图片，选「自定义」填图片地址即可（图片优先于预设）
   - GIF 比转场时长长的，把「时长」调长，或者勾「保持」让它一直播到解除
4. 填**文字**（可选，显示在转场中间，比如「第二章」）、调**时长**和**颜色**
5. **音频**：无 / 钟声 / 轰响 / 呼啸（内置，实时合成，不需要文件）/ **符卡展开**（预设，需把 `spellcard.wav` 传到仓库根目录）/ 自定义音频（填 mp3 地址）
   - 手机音量旋钮是**音量**，0–100%
   - 自定义音频地址会写进房间元数据，**所有客户端进房间时预加载**
6. 选**范围**：
   - **所有人**：包括你自己在内的全场都会看到
   - **仅玩家**：GM 端不播，只有玩家看到（用来“偷偷”切场景）
5. 勾 **保持画面，直到点「解除保持」**：转场淡入后停住不消失，适合遮住换图过程；GM 点下面的「解除保持」才收起
6. **播放**：按当前范围广播
7. **仅自己预览**：只在自己屏幕上播一遍，确认效果
8. **解除保持**：把所有客户端上停住的转场收掉

只有 GM 能广播和解除；玩家打开面板只能预览。

---

## 五、原理

- 触发：GM 往 **房间元数据**（`OBR.room.setMetadata`）写一条 `{ id, type, duration, color, text, at }`
- 接收：所有客户端的后台脚本通过 `OBR.room.onMetadataChange` 收到，各自 `OBR.modal.open({ fullScreen: true, hideBackdrop: true, hidePaper: true, disablePointerEvents: true })`
- 播放：`transition.html` 用 CSS keyframes 跑动画，**GPU 渲染，60 帧**，播完自己 `OBR.modal.close`
- 预加载：所有客户端的后台脚本在扩展加载时就 `fetch` 了 `transition.html`、`import` 了 `presets.js`（并把预设里的 `url(...)` 图片提前解码），还会按房间元数据里的音频地址提前 `Audio.load()` + `fetch` 缓存，所以 GM 点播放时走的是缓存，不会现下载
- 音频：清单里声明了 `autoplay` 权限，转场页才能自动发声；内置音效是 WebAudio 实时合成（无文件、无延迟），自定义音频走 `<audio>`
- **收场时机 = 动画与音频都结束**：画面先淡出，音频继续播到自然结束（最长等 20 秒）。所以长音频会让 modal 多停留一会儿，但画面已经透明，不影响操作
- **GIF 类预设**：GIF 放在独立 `<img>` 图层，用一个纯色遮幕盖住它做淡出/淡入（不是让 GIF 自己从透明淡入）。播放前会 `await img.decode()`（最多 800ms），所以开头不卡；GIF 循环发生在不透明遮幕下面，也就看不到“跳回第一帧”
- 图片类预设的「圆形收拢 / 卷帘」会退化为普通淡入淡出（色幕方案不支持圆形/卷帘裁切），纯色与渐变预设不受影响
- 好处：完全不碰场景物件，不走 `updateItems` 那条每秒十几次的同步通道，所以不会出现“转一下停一下”的问题

---

## 六、注意事项

- **所有玩家都要在房间里**，并且这个扩展在房间中处于启用状态（扩展是按房间启用的）
- 幂等保护：同一条触发只会播一次；超过 15 秒的旧触发不会在加入房间时重播
- 转场期间玩家仍可点击（`disablePointerEvents: true`），如果要“锁住操作”，配合 `Short Rest!` 之类的扩展
- 转场页 `transition.html` 需要能联网加载 SDK（`esm.sh`）；加载失败也不影响动画播放，只是收尾靠兜底定时器
- 时长上限 6 秒（代码里夹紧了，防止误操作锁屏太久）
- **保持模式没有自动超时**：GM 忘了解除，画面会一直挡着；玩家按 F5 刷新可以先把本地遮罩清掉，或者 GM 再播一次普通转场也会把它顶掉
- 「仅玩家」模式下 GM 自己看不到画面，验证时用第二个账号或无痕窗口
- **连续点击有 400ms 保护**：太密的点击会被枭熊的元数据写入节流掉，看起来像"没反应"
- 每次播放带一个 **token**：旧转场页收尾时如果发现自己已被顶替，就不会去关掉新转场（否则连点几次后播放会"失灵"）
- **声音可能被浏览器拦截**：自动播放需要页面有过交互。玩家端如果画面出来了但没声音，让他在枭熊里点一下地图，GM 再播一次即可；GM 端因为是自己点的按钮，一般没问题
- 内置音效和自定义音频可以随时切换，音量是每个玩家本地统一的值（不随各人设备音量设置走）

---

## 七、与 Phases Automated 联动

面板里多了一块「联动」：

- **左边下拉**：列出当前场景里 Phases Automated 的所有自动化（显示 `名字（当前阶段/总阶段）`），最后一项是「不联动」
- **右边下拉**：目标阶段，列出 `阶段 1 … 阶段 N`，默认停在该自动化**当前所在阶段**（不会自动 +1），你想切哪就选哪；每个自动化会记住你上次选的值
- 点「刷新」重新读取（新建/删除自动化后点一下）

**播放时会先切阶段、再放转场**，所以切换过程正好被转场盖住；配合「保持画面」就是标准的“黑场换阶段”流程。

原理（读自 Phases Automated 的源码，没有硬编码它的 plugin id）：

| 数据 | 位置 |
| --- | --- |
| 自动化列表 | 场景元数据 `…/automations` = `{ id, name, currentPhase, totalPhases, properties }[]` |
| token 归属 | `item.metadata[…/automationId] = automation.id` |
| 各阶段存档 | `item.metadata[…/phaseN]` = `{ position, scale, rotation, visible, locked, imageData… }` |

切换 = **先改自动化指针，再套用 token 数据**：顺序反过来的话，Phases Automated 会有一小段时间仍认为"当前是旧阶段"，把新画面记进旧阶段的存档（这就是"存档被覆盖"的根源）。

之后给属于该自动化的 token **补齐**目标阶段的存档（只补缺失字段，**已有的字段一个都不覆盖、不删除**）+ 套用该阶段属性。**只由 GM 端执行一次**，不会每个玩家各切一遍。

注意事项：
- 这个联动依赖对方的**元数据格式**。作者如果改版，可能出现“切了没反应”，到时点「刷新」看列表是否还在；列表空 = 格式变了或场景里没有自动化
- 切换时**只补缺失字段**：该阶段已有的存档不会被覆盖或删除；目标阶段从未存过的属性会用 token 当前状态补上（与 Phases Automated 自身行为一致）
- 我们只认 `…/automations` 这个键，所以对方即使改前缀也能找到
- 图片类阶段（`IMAGE_URL`）也支持，但如果你在用旧版 Phases Automated 的 `imageUrl` 字段，会走兼容分支
- 切阶段会改动 token，**这一步不可撤销**（枭熊的撤销对扩展写入不一定生效），重要演出前先存个备份场景

---

## 八、自定义

| 想改什么 | 改哪里 |
| --- | --- |
| 仓库改名 | `manifest.json` 里三处 `/obr-transition/`，以及 `action.js` / `background.js` 里的 `BASE` 常量（**四个地方必须一致**） |
| 统一改所有预设时长 | `presets.js` 顶部的 `DURATION_OVERRIDE`（毫秒，设 `0` 则各预设用自己写的 `duration`） |
| 加预设 | `presets.js` 里 `RAW_PRESETS` 数组加一项（`id` / `name` / `type` / `duration` / `color` / `label` / `background`），面板下拉框会自动出现，预加载也会自动带上 |
| 加音频预设 | 把音频传到仓库根目录（建议英文名），在 `presets.js` 的 `AUDIO_PRESETS` 里加一行 `{ id, name, url: "/obr-transition/文件名.wav" }`；面板的「音频」下拉框会自动出现，进房间时会预加载 |
| 加一种转场 | `transition.html` 里加一段 `@keyframes`，再在 `known` 数组里加名字；`action.html` 里加一个 `<button class="type" data-type="xxx">` |
| 时长范围 | `action.html` 的 `<input id="duration" min max step>` |
| 默认时长/颜色 | 同上，改 `value` |
| 文字样式 | `transition.html` 里 `#label` 的 `font-size` / `letter-spacing` |
| 触发键名 | 两个 js 里的 `TRIGGER_KEY`（必须一致） |
