/**
 * src/diagnostics/conflictSelfCheck.js — 跨扩展 / 酒馆助手脚本 / 美化主题冲突归因与深度自检引擎
 *
 * 设计目标：
 *  1. 零控制台门槛：无需用户打开 F12，自动定位「是谁挡住了按键」「是谁误藏了节点」「报错来自哪个扩展或脚本」。
 *  2. 纯函数 + 依赖注入：不直接耦合 modules/* 全局单例，既可在真实酒馆 DOM 实时运行，也可在 Node 测试套件离线验证。
 *  3. 严格边界预算：所有 DOM 与图层探测均带节点上限与异常保护，避免在手机端引发同步回流卡顿。
 */
import { normalizeAdapterContext } from '../adapters/baseAdapter.js';
import { scanInstalledExtensions, attributeDomToExtension } from '../scanners/extensionScanner.js';

const DOCK_SELF_ORIGIN_RE = /(st_floating_dock|glass-storage-box|st-glass-dock|st-dock|modules\/(?:state|scanner|dockEngine|ui|diagnostics)\.js|src\/(?:core|adapters|scanners|services|ui|diagnostics)\/)/i;
const ST_EXT_PATH_RE = /\/scripts\/extensions\/(third-party\/[^/?#:\s)'"]+|[^/?#:\s)'"]+)/i;
const TAVERN_HELPER_ORIGIN_RE = /(tavern[_-]?helper|js-slash-runner|slash[_-]?runner)/i;
const USERSCRIPT_ORIGIN_RE = /(?:userscript\.html\?name=|chrome-extension:\/\/[^/]+\/userscript|moz-extension:\/\/[^/]+\/userscript)([^&:#\s)'"]*)/i;
const ST_CORE_SCRIPT_RE = /\/(?:script\.js|scripts\/(?!extensions\/)[a-z0-9_.-]+\.js)\b/i;

const GENERIC_TOKENS = new Set([
  'st', 'fab', 'btn', 'button', 'main', 'open', 'close', 'float', 'floating',
  'ball', 'icon', 'dock', 'parked', 'wrap', 'wrapper', 'container', 'control',
  'root', 'panel', 'toggle', 'trigger', 'fixed', 'active', 'show', 'hide',
  'mode', 'video', 'widget', 'popup', 'modal', 'drawer', 'menu', 'item',
  'bar', 'box', 'card', 'header', 'footer', 'body', 'content', 'overlay',
]);

// 酒馆原生高频关键交互按钮选择器（用于自动检测是否被悬浮球热区或第三方透明浮层遮挡、或被误标记隐藏）
export const NATIVE_CRITICAL_CONTROLS = [
  { selector: '#options_button', label: '左下角选项菜单键 (#options_button)' },
  { selector: '#extensionsMenuButton', label: '输入框旁扩展菜单键 (#extensionsMenuButton)' },
  { selector: '#send_but', label: '发送消息按钮 (#send_but)' },
  { selector: '#sys-settings-button', label: '顶栏系统设置图标 (#sys-settings-button)' },
  { selector: '#ai-config-button', label: '顶栏 AI 响应配置图标 (#ai-config-button)' },
  { selector: '#WI-SP-button', label: '顶栏世界书图标 (#WI-SP-button)' },
  { selector: '#user-settings-button', label: '顶栏用户界面设置图标 (#user-settings-button)' },
  { selector: '#backgrounds-button', label: '顶栏背景设置图标 (#backgrounds-button)' },
  { selector: '#extensions-settings-button', label: '顶栏扩展管理图标 (#extensions-settings-button)' },
  { selector: '#persona-management-button', label: '顶栏用户人设图标 (#persona-management-button)' },
  { selector: '#rightNavHolder, #right-nav-panel .drawer-icon', label: '右侧角色管理顶栏图标' },
  { selector: '[data-preset-manager-delete]', label: '预设删除垃圾桶按钮 ([data-preset-manager-delete])' },
  { selector: '#delete_oai_preset', label: '预设删除垃圾桶按钮 (#delete_oai_preset)' },
  { selector: '#delete_preset', label: '预设删除按钮 (#delete_preset)' },
  { selector: '#openai_preset_delete', label: 'OpenAI 预设删除按钮 (#openai_preset_delete)' },
  { selector: '#dialogue_popup_ok', label: '弹窗确认按钮 (#dialogue_popup_ok)' },
  { selector: '#update_oai_preset', label: '预设保存更新按钮 (#update_oai_preset)' },
  { selector: '.popup-button-ok', label: '当前弹窗确认按钮 (.popup-button-ok)' },
  { selector: '.popup-button-cancel', label: '当前弹窗取消按钮 (.popup-button-cancel)' },
];

const NATIVE_PROTECTED_CONTAINERS = [
  '#top-settings-holder',
  '#top-bar',
  '#form_sheld',
  '#send_form',
  '#options',
  '#extensionsMenu',
  '.popup',
  '#dialogue_popup',
];

function shortNodeTag(el) {
  if (!el || el.nodeType !== 1) return '(未知节点)';
  const tag = String(el.tagName || 'DIV').toLowerCase();
  const id = el.id ? `#${String(el.id).trim().slice(0, 40)}` : '';
  const cls = typeof el.className === 'string' && el.className.trim()
    ? '.' + el.className.trim().split(/\s+/).filter((c) => !c.startsWith('st-dock-')).slice(0, 2).join('.')
    : '';
  return `<${tag}${id}${cls}>`;
}

function inferReadableControlName(el, fallback = '') {
  if (!el || el.nodeType !== 1) return fallback || '未知控件';
  const candidates = [
    el.getAttribute?.('aria-label'),
    el.getAttribute?.('title'),
    el.dataset?.name,
    el.dataset?.title,
    (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28),
  ];
  for (const raw of candidates) {
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
  }
  return fallback || (el.id ? `#${el.id}` : shortNodeTag(el));
}

function rectsOverlapArea(a, b) {
  if (!a || !b) return 0;
  const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
}

/**
 * 收集当前用户酒馆环境中的已装扩展、酒馆助手脚本、美化样式表与宿主 CSS 包含块特征。
 */
export function collectEnvironmentInventory(options = {}) {
  const ctx = normalizeAdapterContext(options.context || {
    hostWin: options.hostWin || null,
    doc: options.doc || null,
    stContext: options.stContext || null,
    tavernHelper: options.tavernHelper || null,
  });
  const doc = options.doc || ctx.doc;
  const hostWin = options.hostWin || ctx.hostWin;

  // 1. 已安装扩展清单
  let extensions = [];
  try {
    extensions = scanInstalledExtensions(ctx);
  } catch (_) {
    extensions = [];
  }

  // 补充扫描页面 <script src="/scripts/extensions/..."> 以防部分未写入抽屉的纯脚本扩展遗漏
  const seenExtIds = new Set(extensions.map((e) => e.source?.pluginId).filter(Boolean));
  try {
    const scriptTags = doc?.querySelectorAll ? Array.from(doc.querySelectorAll('script[src]')).slice(0, 120) : [];
    for (const s of scriptTags) {
      const src = s.getAttribute?.('src') || s.src || '';
      const m = src.match(ST_EXT_PATH_RE);
      if (!m || !m[1]) continue;
      const pid = decodeURIComponent(m[1]).replace(/\/+$/, '');
      if (!pid || seenExtIds.has(pid) || /glass-storage-box/i.test(pid)) continue;
      seenExtIds.add(pid);
      const shortTitle = pid.includes('/') ? pid.split('/').pop() : pid;
      extensions.push({
        id: `ext:${pid}`,
        source: { pluginId: pid, provider: 'sillytavern' },
        metadata: { title: shortTitle, extra: { sourceType: 'script-tag' } },
        state: { enabled: true, available: true },
      });
    }
  } catch (_) {}

  // 2. 酒馆助手 (TavernHelper) 脚本清单（合并结构化 getScripts 与 getScriptTrees 内容树）
  const tavernScripts = [];
  const seenScripts = new Set();
  const addScriptRecord = (rec) => {
    if (!rec || !rec.name) return;
    const key = `${rec.id || ''}::${rec.name}`;
    if (seenScripts.has(key)) return;
    seenScripts.add(key);
    tavernScripts.push(rec);
  };

  try {
    const th = ctx.tavernHelper || hostWin?.TavernHelper || null;
    let structured = [];
    if (typeof th?.getScripts === 'function') {
      const res = th.getScripts();
      if (Array.isArray(res)) structured = res;
    } else if (Array.isArray(ctx.stContext?.extensionSettings?.tavern_helper?.scripts)) {
      structured = ctx.stContext.extensionSettings.tavern_helper.scripts;
    }
    for (const sc of structured) {
      if (!sc || typeof sc !== 'object') continue;
      const name = String(sc.name || sc.title || sc.id || '').trim();
      if (!name) continue;
      addScriptRecord({
        id: String(sc.id || '').trim(),
        name,
        enabled: typeof sc.enabled === 'boolean' ? sc.enabled : true,
        scope: typeof sc.scope === 'string' ? sc.scope : 'global',
        content: typeof sc.content === 'string' ? sc.content : '',
      });
    }
  } catch (_) {}

  if (Array.isArray(options.scriptEntries)) {
    for (const entry of options.scriptEntries) {
      if (!entry || !entry.name) continue;
      const existing = tavernScripts.find((s) => s.name === entry.name);
      if (existing) {
        if (!existing.content && typeof entry.content === 'string') existing.content = entry.content;
      } else {
        addScriptRecord({
          id: entry.id || '',
          name: String(entry.name).trim(),
          enabled: entry.enabled !== false,
          scope: entry.scope || 'tree',
          content: typeof entry.content === 'string' ? entry.content : '',
        });
      }
    }
  }

  // 3. 宿主美化主题与包含块 CSS 特征检测
  const containingBlockIssues = [];
  const customThemes = [];
  try {
    const checkTargets = [
      { label: 'html', el: doc?.documentElement },
      { label: 'body', el: doc?.body },
      { label: '#sheld', el: doc?.getElementById?.('sheld') },
    ];
    for (const t of checkTargets) {
      if (!t.el || typeof hostWin?.getComputedStyle !== 'function') continue;
      const cs = hostWin.getComputedStyle(t.el);
      if (!cs) continue;
      const traits = [];
      if (cs.transform && cs.transform !== 'none') traits.push(`transform: ${cs.transform.slice(0, 48)}`);
      if (cs.filter && cs.filter !== 'none') traits.push(`filter: ${cs.filter.slice(0, 48)}`);
      const bf = cs.backdropFilter || cs.webkitBackdropFilter || '';
      if (bf && bf !== 'none' && t.label !== '#sheld') traits.push(`backdrop-filter: ${bf.slice(0, 48)}`);
      if (cs.perspective && cs.perspective !== 'none') traits.push(`perspective: ${cs.perspective}`);
      if (cs.contain && /(paint|layout|strict|content)/.test(cs.contain)) traits.push(`contain: ${cs.contain}`);
      if (traits.length > 0) {
        containingBlockIssues.push({ target: t.label, traits });
      }
    }

    const customCssEl = doc?.getElementById?.('customCSS');
    if (customCssEl && String(customCssEl.textContent || '').trim().length > 20) {
      customThemes.push('酒馆自定义 CSS (#customCSS)');
    }
    const styleNodes = doc?.querySelectorAll
      ? Array.from(doc.querySelectorAll('style[id], link[rel="stylesheet"][href]')).slice(0, 80)
      : [];
    for (const sn of styleNodes) {
      const sid = String(sn.id || '').trim();
      if (sid && !/^st-glass-dock/i.test(sid) && /(theme|beautif|custom|tt[-_]|ui[-_]|skin)/i.test(sid)) {
        customThemes.push(`样式表 #${sid}`);
      }
      const href = sn.getAttribute?.('href') || '';
      const extMatch = href.match(ST_EXT_PATH_RE);
      if (extMatch && extMatch[1] && !/glass-storage-box/i.test(extMatch[1])) {
        const pid = decodeURIComponent(extMatch[1]);
        if (/(theme|ui|skin|beautif|tt)/i.test(pid)) {
          customThemes.push(`扩展样式 ${pid}`);
        }
      }
    }
  } catch (_) {}

  return {
    extensions,
    enabledExtensions: extensions.filter((e) => e.state?.enabled !== false),
    tavernScripts,
    enabledTavernScripts: tavernScripts.filter((s) => s.enabled !== false),
    containingBlockIssues,
    customThemes: Array.from(new Set(customThemes)).slice(0, 12),
  };
}

/**
 * 根据插件目录名或短标识在已安装扩展清单中匹配可读名称。
 */
export function resolveExtensionDisplayLabel(rawPluginId, extensions = []) {
  const clean = String(rawPluginId || '').trim().replace(/^\/+|\/+$/g, '');
  if (!clean) return '';
  const shortId = clean.includes('/') ? clean.split('/').pop() : clean;
  const hit = extensions.find((ext) => {
    const pid = String(ext.source?.pluginId || '').trim();
    const pShort = pid.includes('/') ? pid.split('/').pop() : pid;
    return pid.toLowerCase() === clean.toLowerCase() || (pShort && pShort.toLowerCase() === shortId.toLowerCase());
  });
  const title = hit?.metadata?.title ? String(hit.metadata.title).trim() : '';
  if (title && title.toLowerCase() !== shortId.toLowerCase()) {
    return `${title} (${shortId})`;
  }
  return title || clean;
}

/**
 * 将页面运行时报错（window.error / unhandledrejection）精准归因到具体扩展、酒馆助手脚本或酒馆本体。
 */
export function attributeErrorToOwner({ filename = '', stack = '', message = '' } = {}, inventory = null) {
  const combined = `${filename}\n${stack}\n${message}`;
  if (DOCK_SELF_ORIGIN_RE.test(combined)) {
    return {
      kind: 'self',
      id: 'glass-storage-box',
      label: '玻璃收纳盒自身',
      isSelf: true,
    };
  }

  const exts = inventory?.extensions || [];
  const scripts = inventory?.tavernScripts || [];

  // 1. 匹配 SillyTavern 扩展路径 (/scripts/extensions/third-party/xxx 或 /scripts/extensions/xxx)
  const extMatch = combined.match(ST_EXT_PATH_RE);
  if (extMatch && extMatch[1]) {
    const rawPid = decodeURIComponent(extMatch[1]).replace(/\/+$/, '');
    if (/tavern[_-]?helper|js-slash-runner/i.test(rawPid)) {
      const matchedScript = matchTavernScriptFromText(combined, scripts);
      if (matchedScript) {
        return {
          kind: 'tavern-script',
          id: matchedScript.id || matchedScript.name,
          label: `酒馆助手脚本「${matchedScript.name}」`,
          isSelf: false,
        };
      }
      return {
        kind: 'tavern-helper',
        id: rawPid,
        label: '酒馆助手 (TavernHelper) 或其内部脚本',
        isSelf: false,
      };
    }
    const readable = resolveExtensionDisplayLabel(rawPid, exts);
    return {
      kind: 'extension',
      id: rawPid,
      label: `第三方扩展「${readable}」`,
      isSelf: false,
    };
  }

  // 2. 匹配浏览器油猴脚本
  const usMatch = combined.match(USERSCRIPT_ORIGIN_RE);
  if (usMatch) {
    const usName = usMatch[1] ? decodeURIComponent(usMatch[1]).trim() : '';
    return {
      kind: 'userscript',
      id: usName || 'userscript',
      label: usName ? `浏览器油猴脚本「${usName}」` : '浏览器油猴脚本 (Tampermonkey/Violentmonkey)',
      isSelf: false,
    };
  }

  // 3. 匹配酒馆助手脚本名称或特征标识
  const matchedScript = matchTavernScriptFromText(combined, scripts);
  if (matchedScript) {
    return {
      kind: 'tavern-script',
      id: matchedScript.id || matchedScript.name,
      label: `酒馆助手脚本「${matchedScript.name}」`,
      isSelf: false,
    };
  }
  if (TAVERN_HELPER_ORIGIN_RE.test(combined)) {
    return {
      kind: 'tavern-helper',
      id: 'tavern-helper',
      label: '酒馆助手 (TavernHelper) 脚本环境',
      isSelf: false,
    };
  }

  // 4. 匹配 SillyTavern 核心脚本（如 /script.js、/scripts/i18n.js 等非 /scripts/extensions/ 路径，优先于短名模糊匹配以防 translateElement 被误判给 translate 扩展）
  if (ST_CORE_SCRIPT_RE.test(combined) && !ST_EXT_PATH_RE.test(combined)) {
    return {
      kind: 'sillytavern-core',
      id: 'sillytavern',
      label: 'SillyTavern 酒馆本体前端',
      isSelf: false,
    };
  }

  // 5. 匹配已安装扩展的短标识（针对 eval / 匿名异步堆栈中包含扩展全局变量或选择器名的情形）
  for (const ext of exts) {
    const pid = String(ext.source?.pluginId || '').trim();
    const shortName = pid.includes('/') ? pid.split('/').pop() : pid;
    if (!shortName || shortName.length < 4 || /glass-storage-box/i.test(shortName)) continue;
    if (combined.toLowerCase().includes(shortName.toLowerCase())) {
      const readable = resolveExtensionDisplayLabel(pid, exts);
      return {
        kind: 'extension',
        id: pid,
        label: `第三方扩展「${readable}」`,
        isSelf: false,
      };
    }
  }

  return {
    kind: 'unknown-external',
    id: 'external',
    label: '其他未具名外部脚本 / 主题代码',
    isSelf: false,
  };
}

function matchTavernScriptFromText(text, scripts = []) {
  if (!text || !Array.isArray(scripts) || scripts.length === 0) return null;
  const lower = String(text).toLowerCase();
  for (const sc of scripts) {
    const name = String(sc?.name || '').trim();
    if (!name || name === '玻璃收纳盒') continue;
    if (name.length >= 2 && lower.includes(name.toLowerCase())) return sc;
    if (sc.id && String(sc.id).length >= 4 && lower.includes(String(sc.id).toLowerCase())) return sc;
  }
  // 提取报错文本中的 #id 或特定 DOM token 反查脚本源码
  const idTokens = Array.from(String(text).matchAll(/#([A-Za-z][A-Za-z0-9_-]{3,36})/g)).map((m) => m[1]);
  for (const tok of idTokens) {
    const hit = scripts.find((s) => s.name !== '玻璃收纳盒' && typeof s.content === 'string' && s.content.includes(tok));
    if (hit) return hit;
  }
  return null;
}

/**
 * 识别任意 DOM 节点的归属方（玻璃收纳盒自身 / 酒馆原生控件 / 具体第三方扩展 / 具体酒馆助手脚本）。
 */
export function attributeDomNodeOwner(el, inventory = null, helpers = {}) {
  if (!el || el.nodeType !== 1) {
    return { kind: 'unknown', id: '', label: '未知节点', isSelf: false, isNative: false };
  }

  const rootId = helpers.rootId || 'st-glass-dock-root';
  const hubOverlayId = helpers.hubOverlayId || 'st-glass-dock-hub-overlay';

  // 1. 玻璃收纳盒自身节点
  if (
    el.id === rootId ||
    el.id === hubOverlayId ||
    el.closest?.(`#${rootId}`) ||
    el.closest?.(`#${hubOverlayId}`) ||
    el.classList?.contains?.('st-diag-probe-banner') ||
    el.classList?.contains?.('st-diag-bypass-banner')
  ) {
    return {
      kind: 'self',
      id: 'glass-storage-box',
      label: '玻璃收纳盒自身',
      isSelf: true,
      isNative: false,
    };
  }

  const exts = inventory?.extensions || [];
  const scripts = inventory?.tavernScripts || [];

  // 2. 向上回溯最多 6 层检查显式扩展属性、酒馆助手脚本匹配或扩展目录匹配
  let cur = el;
  let depth = 0;
  const candidateTokens = [];
  while (cur && cur.nodeType === 1 && depth < 6) {
    const tag = String(cur.tagName || '').toUpperCase();
    if (tag === 'BODY' || tag === 'HTML') break;

    const attrResult = attributeDomToExtension(cur, exts);
    if (attrResult.pluginId) {
      const readable = resolveExtensionDisplayLabel(attrResult.pluginId, exts);
      return {
        kind: 'extension',
        id: attrResult.pluginId,
        label: `第三方扩展「${readable}」`,
        isSelf: false,
        isNative: false,
      };
    }

    if (typeof helpers.findMatchingTavernScriptName === 'function') {
      const scName = helpers.findMatchingTavernScriptName(cur);
      if (scName) {
        return {
          kind: 'tavern-script',
          id: scName,
          label: `酒馆助手脚本「${scName}」`,
          isSelf: false,
          isNative: false,
        };
      }
    }

    if (typeof helpers.findMatchingExtensionDrawerTitle === 'function') {
      const drawerTitle = helpers.findMatchingExtensionDrawerTitle(cur);
      if (drawerTitle) {
        return {
          kind: 'extension',
          id: drawerTitle,
          label: `第三方扩展「${drawerTitle}」`,
          isSelf: false,
          isNative: false,
        };
      }
    }

    if (typeof helpers.extractExtensionDirName === 'function') {
      const dirName = helpers.extractExtensionDirName(cur);
      if (dirName) {
        const readable = resolveExtensionDisplayLabel(dirName, exts);
        return {
          kind: 'extension',
          id: dirName,
          label: `第三方扩展「${readable}」`,
          isSelf: false,
          isNative: false,
        };
      }
    }

    if (cur.id && cur.id.length >= 3) candidateTokens.push(cur.id);
    if (typeof cur.className === 'string' && cur.className.trim()) {
      for (const c of cur.className.trim().split(/\s+/)) {
        if (c.length >= 5 && !c.startsWith('st-dock-') && !GENERIC_TOKENS.has(c.toLowerCase())) {
          candidateTokens.push(c);
        }
      }
    }
    cur = cur.parentElement;
    depth++;
  }

  // 3. 在离线或无 helpers 时，使用 inventory.tavernScripts 内容做精确 token 反查
  if (scripts.length > 0 && candidateTokens.length > 0) {
    for (const tok of candidateTokens) {
      const hit = scripts.find((s) => s.name !== '玻璃收纳盒' && typeof s.content === 'string' && s.content.includes(tok));
      if (hit) {
        return {
          kind: 'tavern-script',
          id: hit.id || hit.name,
          label: `酒馆助手脚本「${hit.name}」`,
          isSelf: false,
          isNative: false,
        };
      }
    }
  }

  // 4. Iframe 专属识别（常见于酒馆助手悬浮窗或外部嵌入面板）
  if (el.tagName === 'IFRAME') {
    const frameName = el.getAttribute?.('name') || el.id || el.getAttribute?.('title') || '';
    const src = el.getAttribute?.('src') || '';
    const extMatch = src.match(ST_EXT_PATH_RE);
    if (extMatch && extMatch[1]) {
      const readable = resolveExtensionDisplayLabel(decodeURIComponent(extMatch[1]), exts);
      return { kind: 'extension', id: extMatch[1], label: `第三方扩展内嵌窗「${readable}」`, isSelf: false, isNative: false };
    }
    return {
      kind: 'iframe',
      id: frameName || 'iframe',
      label: frameName ? `脚本内嵌框架 (${frameName})` : '第三方脚本内嵌网页框 (iframe)',
      isSelf: false,
      isNative: false,
    };
  }

  // 5. SillyTavern 原生界面与底层背景容器节点判定（含 #bg1 / #bg2 / #bg_custom 等酒馆原生背景层）
  const NATIVE_ROOT_IDS = new Set([
    'bg1', 'bg2', 'bg_custom', 'bg_menu', 'bg_tabs', 'bg-tabs',
    'preloader', 'movingDivs', 'shadow_popup', 'toast-container', 'sheld', 'chat',
  ]);
  const isNativeContainer = Boolean(
    (el.id && NATIVE_ROOT_IDS.has(el.id)) ||
    el.closest?.('#bg1, #bg2, #bg_custom, #bg_menu, #preloader, #top-settings-holder, #top-bar, #form_sheld, #send_form, #left-nav-panel, #right-nav-panel, #dialogue_popup, #shadow_popup, .popup, #options, #extensionsMenu, #WorldInfo, #chat')
  );
  if (isNativeContainer) {
    return {
      kind: 'sillytavern-native',
      id: 'sillytavern-ui',
      label: 'SillyTavern 酒馆原生界面',
      isSelf: false,
      isNative: true,
    };
  }

  return {
    kind: 'external-node',
    id: el.id || '',
    label: `未具名外部脚本/美化节点 ${shortNodeTag(el)}`,
    isSelf: false,
    isNative: false,
  };
}

function isInteractiveTarget(el, getComputedStyleFn) {
  if (!el || el.nodeType !== 1) return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'LABEL'].includes(tag)) return true;
  const role = String(el.getAttribute?.('role') || '').toLowerCase();
  if (['button', 'menuitem', 'tab', 'switch', 'checkbox', 'link'].includes(role)) return true;
  if (el.hasAttribute?.('onclick') || el.classList?.contains?.('drawer-icon') || el.classList?.contains?.('menu_button')) {
    return true;
  }
  try {
    const cs = getComputedStyleFn?.(el);
    if (cs && cs.cursor === 'pointer') return true;
  } catch (_) {}
  return false;
}

function findDockedMatchForElement(el, dockedItems) {
  if (!el || !dockedItems || typeof dockedItems.entries !== 'function') return null;
  for (const [sig, item] of dockedItems.entries()) {
    if (!item?.el) continue;
    if (item.el === el || item.el.contains?.(el) || el.contains?.(item.el)) {
      return { sig, item };
    }
  }
  return null;
}

function isElementParkedOrPreHidden(el, preHideCssText = '') {
  if (!el || el.nodeType !== 1) return false;
  let cur = el;
  let depth = 0;
  while (cur && cur.nodeType === 1 && depth < 4) {
    if (
      cur.getAttribute?.('data-st-dock-parked') === '1' ||
      cur.classList?.contains?.('st-dock-parked')
    ) {
      return true;
    }
    if (cur.id && preHideCssText && preHideCssText.includes(`#${cur.id}`)) {
      return true;
    }
    cur = cur.parentElement;
    depth++;
  }
  return false;
}

/**
 * 分析屏幕坐标 (x, y) 处的完整 Z 轴命中栈（用于「指哪查哪」及原生按钮遮挡检测）。
 */
export function analyzePointHitStack({
  x = 0,
  y = 0,
  elementsAtPoint = [],
  hostWin = null,
  dockedItems = null,
  preHideCssText = '',
  inventory = null,
  externalErrors = [],
  helpers = {},
} = {}) {
  const getCs = (node) => {
    try {
      return typeof hostWin?.getComputedStyle === 'function' ? hostWin.getComputedStyle(node) : null;
    } catch (_) {
      return null;
    }
  };

  const ignoreDiagnosticSurface = Boolean(helpers.ignoreDiagnosticSurface);
  const rootId = helpers.rootId || 'st-glass-dock-root';
  const hubOverlayId = helpers.hubOverlayId || 'st-glass-dock-hub-overlay';

  // 过滤掉探针提示条自身；当自动后台体检穿透当前打开的诊断面板时，跳过管理中心遮罩和诊断子面板自身（但保留悬浮球 .st-dock-orb）
  const filteredStack = [];
  for (const el of elementsAtPoint) {
    if (!el || el.nodeType !== 1) continue;
    if (el.classList?.contains?.('st-diag-probe-banner') || el.classList?.contains?.('st-diag-bypass-banner')) continue;
    if (ignoreDiagnosticSurface) {
      if (el.id === hubOverlayId || el.closest?.(`#${hubOverlayId}`)) continue;
      if (el.closest?.('.st-dock-panel') || el.closest?.('.st-dock-pick-banner')) continue;
    }
    filteredStack.push(el);
  }

  const stackSummary = filteredStack.slice(0, 8).map((el) => {
    const cs = getCs(el);
    const owner = attributeDomNodeOwner(el, inventory, helpers);
    return {
      node: shortNodeTag(el),
      name: inferReadableControlName(el),
      ownerLabel: owner.label,
      ownerKind: owner.kind,
      isSelf: owner.isSelf,
      pointerEvents: cs?.pointerEvents || 'auto',
      zIndex: cs?.zIndex || 'auto',
      opacity: cs?.opacity || '1',
      position: cs?.position || 'static',
      parkedByDock: isElementParkedOrPreHidden(el, preHideCssText),
    };
  });

  // 找出真正接管点击的最顶层元素（pointer-events !== 'none'）
  let topReceiver = null;
  let topReceiverIdx = -1;
  for (let i = 0; i < filteredStack.length; i++) {
    const el = filteredStack[i];
    const cs = getCs(el);
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none')) {
      continue;
    }
    topReceiver = el;
    topReceiverIdx = i;
    break;
  }

  // 检查栈中是否存在被收纳盒停泊锁死（pointer-events: none + st-dock-parked）的原按钮
  const parkedTargetInStack = filteredStack.find((el) => isElementParkedOrPreHidden(el, preHideCssText));
  if (parkedTargetInStack) {
    const dockedMatch = findDockedMatchForElement(parkedTargetInStack, dockedItems);
    const targetName = dockedMatch?.item?.labelEl?.textContent || inferReadableControlName(parkedTargetInStack);
    const targetOwner = attributeDomNodeOwner(parkedTargetInStack, inventory, helpers);
    return {
      x: Math.round(x),
      y: Math.round(y),
      verdictCode: 'PARKED_BY_DOCK',
      isDockFault: true,
      culpritLabel: '玻璃收纳盒（停泊隐藏状态）',
      targetName,
      targetSig: dockedMatch?.sig || '',
      targetElementId: parkedTargetInStack.id || '',
      verdictTitle: `找到了！「${targetName}」当前被玻璃收纳盒隐藏/收进盒子里了`,
      verdictReason: `你点击的位置下方的「${targetName}」（归属：${targetOwner.label}）带有收纳盒隐藏标记，因此在原位置点不动。`,
      verdictSolution: '如果你希望它回到原位单独点击，直接点下方「一键移出并永久放行」即可马上恢复。',
      fixAction: 'unpark-and-whitelist-target',
      stackSummary,
    };
  }

  if (!topReceiver) {
    return {
      x: Math.round(x),
      y: Math.round(y),
      verdictCode: 'NO_RECEIVER',
      isDockFault: false,
      culpritLabel: '未检测到可点击节点',
      targetName: '空白区域',
      verdictTitle: '该坐标处没有检测到可交互按钮',
      verdictReason: '你点击的位置落在页面背景或被设为忽略点击的区域。',
      verdictSolution: '请重新点「指哪查哪」，对准失灵按钮的正中心点一下。',
      fixAction: null,
      stackSummary,
    };
  }

  const topOwner = attributeDomNodeOwner(topReceiver, inventory, helpers);
  const topCs = getCs(topReceiver);

  // 情形 A：最顶层命中了玻璃收纳盒自己的悬浮球 / 热区 / 残留根容器
  if (topOwner.isSelf || topReceiver.closest?.(`#${rootId}`)) {
    const isOrb = Boolean(topReceiver.classList?.contains?.('st-dock-orb') || topReceiver.closest?.('.st-dock-orb'));
    const underInteractive = filteredStack.slice(topReceiverIdx + 1).find((el) => {
      if (el.closest?.(`#${rootId}`)) return false;
      return isInteractiveTarget(el, getCs);
    });
    const underLabel = underInteractive ? inferReadableControlName(underInteractive) : '下方酒馆按键';
    return {
      x: Math.round(x),
      y: Math.round(y),
      verdictCode: isOrb ? 'BLOCKED_BY_DOCK_ORB' : 'BLOCKED_BY_DOCK_RESIDUE',
      isDockFault: true,
      culpritLabel: '玻璃收纳盒自身热区',
      targetName: underLabel,
      verdictTitle: isOrb
        ? `定位成功：玻璃收纳盒的边缘悬浮热区刚好盖住了「${underLabel}」`
        : `定位成功：玻璃收纳盒面板或遮罩层挡住了「${underLabel}」`,
      verdictReason: isOrb
        ? '悬浮球/贴边粗线/书签周围有一圈防滑手的透明触控区，当前停靠高度刚好与底下的按钮重叠，所以点击被悬浮球接走了。'
        : '收纳盒当前处于展开或拾取拦截状态，挡在了底层界面前面。',
      verdictSolution: isOrb
        ? '点下方「一键移开悬浮球避让」，盒子会自动挪到不挡按钮的安全高度（你也可以按住悬浮球拖到顺手的位置）。'
        : '点下方「一键复位拦截状态」即可恢复。',
      fixAction: isOrb ? 'relocate-orb-safe' : 'reset-pick-mode',
      stackSummary,
    };
  }

  // 查找 topReceiver 下方是否压着另一个不属于同一组件树的可点击按钮
  const underlyingButton = filteredStack.slice(topReceiverIdx + 1).find((el) => {
    if (topReceiver.contains?.(el) || el.contains?.(topReceiver)) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'BODY' || tag === 'HTML') return false;
    return isInteractiveTarget(el, getCs);
  });

  // 判断 topReceiver 本身是不是一个大面积遮罩 / 非按钮浮层盖在了真实按钮上面
  const topIsInteractiveSelf = isInteractiveTarget(topReceiver, getCs) || Boolean(topReceiver.closest?.('button, a, [role="button"], .drawer-icon, .menu_button'));
  if (underlyingButton && !topIsInteractiveSelf) {
    const underName = inferReadableControlName(underlyingButton);
    const underOwner = attributeDomNodeOwner(underlyingButton, inventory, helpers);
    const zText = topCs?.zIndex && topCs.zIndex !== 'auto' ? `z-index: ${topCs.zIndex}` : '上层覆盖';
    return {
      x: Math.round(x),
      y: Math.round(y),
      verdictCode: 'BLOCKED_BY_THIRD_PARTY',
      isDockFault: false,
      culpritLabel: topOwner.label,
      targetName: underName,
      blockerNode: shortNodeTag(topReceiver),
      verdictTitle: `破案了！挡住「${underName}」的不是收纳盒，而是${topOwner.label}`,
      verdictReason: `「${underName}」（${underOwner.label}）上面盖着一层来自【${topOwner.label}】的节点 ${shortNodeTag(topReceiver)}（${zText}），点击全部被这层浮层吞掉了。`,
      verdictSolution: `请去酒馆扩展管理或酒馆助手里暂时关闭/调整【${topOwner.label}】后再试，无需卸载玻璃收纳盒。`,
      fixAction: null,
      stackSummary,
    };
  }

  // 情形 C：最顶层直接命中了目标按钮自身（没有任何浮层遮挡）
  const hitButton = topReceiver.closest?.('button, a, [role="button"], .drawer-icon, .menu_button, input, select') || topReceiver;
  const hitOwner = attributeDomNodeOwner(hitButton, inventory, helpers);
  const hitName = inferReadableControlName(hitButton);
  const isDisabled = Boolean(
    hitButton.disabled ||
    hitButton.getAttribute?.('disabled') !== null ||
    hitButton.getAttribute?.('aria-disabled') === 'true' ||
    hitButton.classList?.contains?.('disabled')
  );

  // 关联检查该扩展/脚本近期是否抛出了 JS 运行时错误
  const relatedErr = Array.isArray(externalErrors)
    ? externalErrors.find((e) => e && e.ownerLabel === hitOwner.label)
    : null;

  if (isDisabled) {
    return {
      x: Math.round(x),
      y: Math.round(y),
      verdictCode: 'DIRECT_HIT_DISABLED',
      isDockFault: false,
      culpritLabel: hitOwner.label,
      targetName: hitName,
      verdictTitle: `检测完成：「${hitName}」没有被挡住，但它自身处于禁用状态 (disabled)`,
      verdictReason: `点击已直接命中【${hitOwner.label}】的「${hitName}」，没有任何浮层遮挡；点不动是因为该功能当前不允许此操作（例如默认内置预设不可删除，或未满足前置条件）。`,
      verdictSolution: '这是酒馆或对应插件自身的防误删/禁用逻辑，不属于插件冲突。',
      fixAction: null,
      stackSummary,
    };
  }

  return {
    x: Math.round(x),
    y: Math.round(y),
    verdictCode: 'DIRECT_HIT_CLEAR',
    isDockFault: false,
    culpritLabel: hitOwner.label,
    targetName: hitName,
    verdictTitle: relatedErr
      ? `检测完成：「${hitName}」未被遮挡，但所属的${hitOwner.label}自身发生了代码报错`
      : `检测完成：「${hitName}」最顶层无任何遮挡（非收纳盒阻挡）`,
    verdictReason: relatedErr
      ? `点击可以直接命中【${hitOwner.label}】的「${hitName}」，但自检捕获到该脚本近期报错：「${relatedErr.message}」，导致点击后内部逻辑中断。`
      : `你的点击直接命中了【${hitOwner.label}】的「${hitName}」${shortNodeTag(hitButton)}，玻璃收纳盒没有遮挡或拦截它。如果点了没反应，通常是该按钮绑定脚本内部逻辑未触发或弹窗在屏幕外。`,
    verdictSolution: relatedErr
      ? `请检查或更新【${hitOwner.label}】，也可复制下方自检报告发给对应插件作者。`
      : `可尝试点旁边的「暂停 8 秒验真凶」做最终确认，或检查【${hitOwner.label}】的设置。`,
    fixAction: null,
    stackSummary,
  };
}

/**
 * 执行全页面跨扩展 / 脚本 / 美化主题自动冲突审计，返回可直接并入诊断面板的 issues 列表与环境摘要。
 */
export function auditEnvironmentConflicts({
  doc = null,
  hostWin = null,
  orbRect = null,
  viewport = { vw: 0, vh: 0 },
  rootId = 'st-glass-dock-root',
  hubOverlayId = 'st-glass-dock-hub-overlay',
  preHideStyleEl = null,
  dockedItems = new Map(),
  isPickMode = false,
  pickSuppressUntil = 0,
  reparentTrippedSigs = new Set(),
  externalErrors = [],
  inventory = null,
  helpers = {},
} = {}) {
  const env = inventory || collectEnvironmentInventory({ doc, hostWin });
  const issues = [];
  const preHideCssText = String(preHideStyleEl?.textContent || '');
  const getCs = (node) => {
    try {
      return typeof hostWin?.getComputedStyle === 'function' ? hostWin.getComputedStyle(node) : null;
    } catch (_) {
      return null;
    }
  };

  // 1. 检测残留拾取捕获锁（会导致全页面按钮点不动）
  if (isPickMode || (pickSuppressUntil && pickSuppressUntil > Date.now() + 600)) {
    issues.push({
      severity: 'error',
      code: 'ERR_PICK_MODE_STUCK',
      title: '收纳盒「手动拾取模式」还没退出，正在拦截页面点击',
      sig: '',
      targetName: '全局点击事件',
      ownerLabel: '玻璃收纳盒自身',
      reason: '手动拾取悬浮球的模式未正常关闭，导致你点酒馆其他按钮时被当成拾取操作拦住了。',
      solution: '点下面「一键修复」立即解除拾取拦截，所有原生按钮会马上恢复响应。',
      fixAction: 'reset-pick-mode',
      snippet: JSON.stringify({ isPickMode, pickSuppressUntil }, null, 2),
    });
  }

  if (doc && typeof doc.querySelectorAll === 'function') {
    // 2. 检测酒馆原生受保护区域内是否有按钮被误标记停泊隐藏（st-dock-parked 或 #prehide）
    const accidentallyParked = [];
    for (const containerSel of NATIVE_PROTECTED_CONTAINERS) {
      let containers = [];
      try {
        containers = Array.from(doc.querySelectorAll(containerSel)).slice(0, 6);
      } catch (_) { continue; }
      for (const c of containers) {
        if (!c || c.id === rootId) continue;
        let parkedNodes = [];
        try {
          parkedNodes = Array.from(c.querySelectorAll('.st-dock-parked, [data-st-dock-parked="1"]')).slice(0, 6);
        } catch (_) {}
        for (const pn of parkedNodes) {
          accidentallyParked.push({
            node: shortNodeTag(pn),
            id: pn.id || '',
            name: inferReadableControlName(pn),
            container: containerSel,
            el: pn,
          });
        }
      }
    }
    if (accidentallyParked.length > 0) {
      const names = accidentallyParked.map((p) => p.name).slice(0, 3).join('、');
      issues.push({
        severity: 'error',
        code: 'ERR_NATIVE_ACCIDENTALLY_PARKED',
        title: `检测到酒馆原生按键「${names}」被误隐藏，已定位根因`,
        sig: '',
        targetName: names,
        ownerLabel: '玻璃收纳盒（误收纳拦截）',
        targetElementIds: accidentallyParked.map((p) => p.id).filter(Boolean),
        reason: `共有 ${accidentallyParked.length} 个位于酒馆原生操作区（${accidentallyParked[0].container}）内的按键带有停泊隐藏标记，会导致它们看不见或点不动。`,
        solution: '点下面「一键修复」，盒子会立刻恢复这些原生按键并加入永久放行白名单，不再误碰。',
        fixAction: 'unpark-and-whitelist-native',
        snippet: JSON.stringify(accidentallyParked.map(({ el: _el, ...rest }) => rest), null, 2),
      });
    }

    // 3. 自动探测可见酒馆关键按钮是否被「悬浮球热区」或「第三方扩展透明层」遮挡
    const orbBlockedControls = [];
    const thirdPartyBlockedControls = [];
    const vw = viewport.vw || hostWin?.innerWidth || 0;
    const vh = viewport.vh || hostWin?.innerHeight || 0;

    // 检查当前是否有原生正常打开的弹窗（避免把正常打开的酒馆确认框/抽屉误判为遮挡顶栏）
    let hasActiveNativeModal = false;
    try {
      const modals = Array.from(doc.querySelectorAll('dialog[open], .popup, #dialogue_popup')).slice(0, 5);
      for (const m of modals) {
        const mcs = getCs(m);
        const mr = m.getBoundingClientRect?.();
        if (mcs && mcs.display !== 'none' && mcs.visibility !== 'hidden' && mr && mr.width > 120 && mr.height > 80) {
          hasActiveNativeModal = true;
          break;
        }
      }
    } catch (_) {}

    for (const ctrl of NATIVE_CRITICAL_CONTROLS) {
      let nodes = [];
      try {
        nodes = Array.from(doc.querySelectorAll(ctrl.selector)).slice(0, 3);
      } catch (_) { continue; }

      for (const el of nodes) {
        if (!el || !el.isConnected) continue;
        const cs = getCs(el);
        if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
        const rect = el.getBoundingClientRect?.();
        if (!rect || rect.width < 8 || rect.height < 8) continue;
        if (vw > 0 && vh > 0 && (rect.right <= 2 || rect.bottom <= 2 || rect.left >= vw - 2 || rect.top >= vh - 2)) {
          continue;
        }

        // 3a. 几何热区重叠检测（即使打开管理中心时悬浮球临时隐藏，也能用 orbRect 精准算出平时是否压住原生按钮！）
        if (orbRect && orbRect.width > 0 && orbRect.height > 0) {
          const overlap = rectsOverlapArea(orbRect, rect);
          const ctrlArea = Math.max(1, rect.width * rect.height);
          if (overlap >= Math.min(36, ctrlArea * 0.18)) {
            orbBlockedControls.push({
              control: ctrl.label,
              node: shortNodeTag(el),
              controlRect: { x: Math.round(rect.left), y: Math.round(rect.top), w: Math.round(rect.width), h: Math.round(rect.height) },
              orbRect: { x: Math.round(orbRect.left), y: Math.round(orbRect.top), w: Math.round(orbRect.width), h: Math.round(orbRect.height) },
            });
            continue;
          }
        }

        // 3b. 真实坐标 elementsFromPoint 穿透检测（跳过当前打开的诊断窗口自身）
        if (typeof doc.elementsFromPoint === 'function') {
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          let rawStack = [];
          try {
            rawStack = doc.elementsFromPoint(cx, cy) || [];
          } catch (_) { rawStack = []; }
          if (rawStack.length === 0) continue;

          const hitRes = analyzePointHitStack({
            x: cx,
            y: cy,
            elementsAtPoint: rawStack,
            hostWin,
            dockedItems,
            preHideCssText,
            inventory: env,
            externalErrors,
            helpers: { ...helpers, rootId, hubOverlayId, ignoreDiagnosticSurface: true },
          });

          if (hitRes.verdictCode === 'BLOCKED_BY_DOCK_ORB') {
            orbBlockedControls.push({
              control: ctrl.label,
              node: shortNodeTag(el),
              point: { x: hitRes.x, y: hitRes.y },
            });
          } else if (hitRes.verdictCode === 'BLOCKED_BY_THIRD_PARTY') {
            // 若当前正打开酒馆原生弹窗遮罩盖住底层顶栏，属于正常模态弹窗而非第三方恶意遮挡
            if (hasActiveNativeModal && /SillyTavern 酒馆原生界面/.test(hitRes.culpritLabel)) continue;
            thirdPartyBlockedControls.push({
              control: ctrl.label,
              culprit: hitRes.culpritLabel,
              blockerNode: hitRes.blockerNode || '',
              point: { x: hitRes.x, y: hitRes.y },
            });
          }
        }
      }
    }

    if (orbBlockedControls.length > 0) {
      const names = orbBlockedControls.map((c) => c.control).slice(0, 2).join('、');
      issues.push({
        severity: 'error',
        code: 'ERR_ORB_OCCLUDES_NATIVE_UI',
        title: `收纳盒贴边热区当前压住了「${names}」`,
        sig: '',
        targetName: names,
        ownerLabel: '玻璃收纳盒自身位置重叠',
        reason: '收纳盒悬浮球/粗竖线/书签停靠的位置刚好与酒馆原生按钮重叠，点那个按钮时其实点到了收纳盒的透明热区上。',
        solution: '点下面「一键修复」，自动把悬浮球移到不挡任何按钮的安全位置。',
        fixAction: 'relocate-orb-safe',
        snippet: JSON.stringify(orbBlockedControls.slice(0, 4), null, 2),
      });
    }

    if (thirdPartyBlockedControls.length > 0) {
      const first = thirdPartyBlockedControls[0];
      const names = Array.from(new Set(thirdPartyBlockedControls.map((c) => c.control))).slice(0, 2).join('、');
      const culprits = Array.from(new Set(thirdPartyBlockedControls.map((c) => c.culprit))).join('、');
      issues.push({
        severity: 'warn',
        code: 'WARN_THIRD_PARTY_BLOCKS_NATIVE_UI',
        title: `查出真凶：「${names}」被${culprits}的浮层挡住了（非收纳盒问题）`,
        sig: '',
        targetName: names,
        ownerLabel: first.culprit,
        reason: `自检模拟点击发现，盖在「${names}」最上面的不是玻璃收纳盒，而是【${culprits}】创建的浮层 ${first.blockerNode}，它会拦截你的鼠标/手指点击。`,
        solution: `如果觉得按键失灵，请去扩展或酒馆助手里暂时关闭【${culprits}】验证，无需折腾玻璃收纳盒。`,
        fixAction: null,
        snippet: JSON.stringify(thirdPartyBlockedControls.slice(0, 5), null, 2),
      });
    }

    // 4. 扫描全屏/大面积透明点击劫持层（覆盖 >=30% 视口、近似全透明但 pointer-events: auto）
    if (vw > 0 && vh > 0) {
      const viewportArea = vw * vh;
      const transparentBlockers = [];
      let topChildren = [];
      try {
        topChildren = [
          ...Array.from(doc.body?.children || []).slice(0, 60),
          ...Array.from(doc.getElementById?.('sheld')?.children || []).slice(0, 30),
        ];
      } catch (_) {}

      for (const node of topChildren) {
        if (!node || node.nodeType !== 1) continue;
        if (node.id === rootId || node.id === hubOverlayId || node.id === 'sheld' || node.id === 'chat') continue;
        if (node.classList?.contains?.('st-diag-probe-banner') || node.classList?.contains?.('st-diag-bypass-banner')) continue;
        const owner = attributeDomNodeOwner(node, env, { ...helpers, rootId, hubOverlayId });
        if (owner.isNative) continue;
        const cs = getCs(node);
        if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue;
        if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
        const zNum = Number.parseInt(String(cs.zIndex ?? ''), 10);
        if (Number.isFinite(zNum) && zNum < 0) continue;
        const r = node.getBoundingClientRect?.();
        if (!r || r.width * r.height < viewportArea * 0.3) continue;

        const op = parseFloat(cs.opacity);
        const bg = String(cs.backgroundColor || '');
        const isTransparentBg = bg === 'transparent' || /rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0(?:\.0+)?\s*\)/i.test(bg);
        const isNearInvisible = (!Number.isNaN(op) && op <= 0.08) || (isTransparentBg && (node.childElementCount || 0) === 0);
        if (isNearInvisible) {
          transparentBlockers.push({
            node: shortNodeTag(node),
            owner: owner.label,
            zIndex: cs.zIndex || 'auto',
            coverage: `${Math.round((r.width * r.height * 100) / viewportArea)}%`,
          });
        }
      }

      if (transparentBlockers.length > 0) {
        const owners = Array.from(new Set(transparentBlockers.map((b) => b.owner))).join('、');
        issues.push({
          severity: 'warn',
          code: 'WARN_INVISIBLE_CLICK_BLOCKER',
          title: `发现${owners}留下了大面积透明遮罩，可能吞掉屏幕点击`,
          sig: '',
          targetName: owners,
          ownerLabel: transparentBlockers[0].owner,
          reason: `页面上存在覆盖屏幕 ${transparentBlockers[0].coverage} 的全透明浮层（${transparentBlockers[0].node}，层级 ${transparentBlockers[0].zIndex}），却没有放行点击（pointer-events: auto），极易导致底下大片按钮按不动。`,
          solution: `建议在扩展或酒馆助手里检查/重启【${owners}】，或刷新酒馆清除它残留的透明层。`,
          fixAction: null,
          snippet: JSON.stringify(transparentBlockers.slice(0, 4), null, 2),
        });
      }
    }
  }

  // 5. 检测与第三方脚本发生高频样式/节点抢夺而触发防卡死熔断的条目
  if (reparentTrippedSigs && typeof reparentTrippedSigs[Symbol.iterator] === 'function') {
    for (const sig of reparentTrippedSigs) {
      const item = dockedItems?.get?.(sig);
      if (!item) continue;
      const label = item.labelEl?.textContent || item.label || sig;
      const owner = item.el ? attributeDomNodeOwner(item.el, env, helpers) : { label: label };
      issues.push({
        severity: 'warn',
        code: 'ERR_STYLE_TUG_OF_WAR',
        title: `「${label}」正与${owner.label}争抢位置，盒子已自动防卡死降级`,
        sig,
        targetName: label,
        ownerLabel: owner.label,
        reason: `【${owner.label}】在后台高频强改自己悬浮球的样式或父节点，与盒子的收纳模式打架；盒子已自动熔断保护避免页面卡死。`,
        solution: '如果它在盒子里仍不好点，点下面「移出恢复此项」让它单独留在外面并设为不再自动收纳。',
        fixAction: 'release-item',
        snippet: JSON.stringify({ sig, owner: owner.label, dockMode: item.dockMode }, null, 2),
      });
    }
  }

  // 6. 宿主美化主题 CSS 包含块偏移风险提示
  if (env.containingBlockIssues.length > 0) {
    const detailStr = env.containingBlockIssues.map((c) => `${c.target}(${c.traits.join(', ')})`).join('；');
    const themeHint = env.customThemes.length > 0 ? `（当前检测到美化样式：${env.customThemes.slice(0, 3).join('、')}）` : '';
    issues.push({
      severity: 'info',
      code: 'WARN_HOST_CSS_CONTAINING_BLOCK',
      title: '当前美化主题开启了全局滤镜/变换，可能影响部分第三方悬浮窗坐标',
      sig: '',
      targetName: '宿主美化 CSS',
      ownerLabel: env.customThemes[0] || '当前酒馆美化主题',
      reason: `你的酒馆顶层容器设置了 ${detailStr}${themeHint}。这会改变浏览器 fixed 定位基准，玻璃收纳盒已内置反向偏移补偿，但其他未做适配的悬浮球脚本可能会出现位置偏移或弹窗跑偏。`,
      solution: '玻璃收纳盒自身无需处理；若发现别的悬浮插件弹窗飞出屏幕，可暂时关闭主题里的全局滤镜（filter/transform）排查。',
      fixAction: null,
      snippet: JSON.stringify({ containingBlockIssues: env.containingBlockIssues, customThemes: env.customThemes }, null, 2),
    });
  }

  // 7. 汇总页面上其他第三方扩展 / 酒馆助手脚本自身抛出的报错（帮用户分清不是收纳盒坏了）
  if (Array.isArray(externalErrors) && externalErrors.length > 0) {
    const byOwner = new Map();
    for (const err of externalErrors) {
      if (!err) continue;
      const key = err.ownerLabel || '其他外部脚本';
      if (!byOwner.has(key)) {
        byOwner.set(key, { ownerLabel: key, count: 0, latestMessage: err.message || '', location: err.location || '' });
      }
      const g = byOwner.get(key);
      g.count += Number(err.count || 1);
      g.latestMessage = err.message || g.latestMessage;
      if (err.location) g.location = err.location;
    }
    const groups = Array.from(byOwner.values());
    const ownerNames = groups.map((g) => `${g.ownerLabel} (${g.count}次)`).slice(0, 3).join('、');
    issues.push({
      severity: 'info',
      code: 'INFO_THIRD_PARTY_SCRIPT_ERROR',
      title: `顺手抓到其他扩展/脚本自身的报错：${ownerNames}`,
      sig: '',
      targetName: groups[0].ownerLabel,
      ownerLabel: groups[0].ownerLabel,
      reason: `这些报错来自对应扩展或脚本内部代码异常（最新一条：${groups[0].latestMessage}），不是玻璃收纳盒报错；但如果它正好负责某个按钮或预设功能，就会导致那个功能失灵。`,
      solution: `若遇到酒馆某处功能异常，可优先在扩展/酒馆助手中暂时停用【${groups.map((g) => g.ownerLabel).slice(0, 2).join('、')}】测试。`,
      fixAction: null,
      snippet: JSON.stringify(groups, null, 2),
    });
  }

  return {
    issues,
    inventorySummary: {
      extensionsTotal: env.extensions.length,
      enabledExtensions: env.enabledExtensions.map((e) => ({
        id: e.source?.pluginId || e.id,
        title: e.metadata?.title || e.id,
      })),
      tavernScriptsTotal: env.tavernScripts.length,
      enabledTavernScripts: env.enabledTavernScripts.map((s) => ({
        id: s.id || '',
        name: s.name,
        scope: s.scope || '',
      })),
      customThemes: env.customThemes,
      containingBlockIssues: env.containingBlockIssues,
      thirdPartyErrorCount: Array.isArray(externalErrors) ? externalErrors.length : 0,
    },
  };
}
