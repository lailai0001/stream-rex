// JAV聚合1 stream 资源模块 for REX (lai_stream_jav_agg1 v1.0.3)
// 22 腿大聚合拆分之其一（2026-11-30）：22 腿并行太慢，拆成 6 个 4 腿聚合，
// 本模块只含 MissAV、JavTiful、JavLust、JavRate 4 条腿，逻辑与大聚合一致（无码优先、720p+、去重、上限 24 行）。
// 1.0.3（2026-12-07）：JavTiful/JavLust 两腿跟站方播放接口改版——
// playback 对象不再带 ticket、endpoint 变 /playback/token=<hex>，旧正则
// （endpoint+ticket 相邻）落空。两腿照 JavLust 主模块 1.0.9 新链：分开抽
// endpoint/ticket（可选）-> POST 取 sources（409 renewTicket 续票一次）
// -> 每源探活，探不过走 WAF 重试（failedMedia 换 retrySrc）-> 令牌地址
// 直交播放器（绑铸造出口，不再包 javlust-r2 Worker）。其余腿不动。
// 1.0.2（2026-11-30）：修抽取器的定义顺序 bug——之前按字母顺序拼腿，
// 顶层 var 初始化引用排在后面的 var（如 API_SEARCH = HOST + ...）
// 会拿到 undefined，Eporner/JavGG/JavHD/JavHD.Today/JavNeon 5 条腿
// 的地址/请求头是错的；现按源文件顺序拼，已全修好。
// 按番号聚合 zip 里全部 22 个 JAV 源站的播放行（22 条腿）：
//   MissAV（无码流出优先）、JavTiful（无码优先）、JavLust、JavTubs、
//   Ero（去码版）、123AV（无码流出）、Manko（无码流出/无码破解/减码）、
//   7MMTV、AV01、HornyJav、JavCC、JavCT、JavDO、JavGG、JavHD、
//   JavHD.Today、JavHey、JavMove、JavNeon、JavPlayer、JavRate、OpenLoad。
// Beeg 不在内（欧美站、按标题匹配、没有番号，聚合不了）。
// 各腿逻辑原样取自对应的 stream 模块（见腿前缀：msv_/jtf_/jlu_/jtb_/
// ero_/oav_/mko_/smt_/av1_/hjv_/jcc_/jct_/jdo_/jgg_/jhd_/jht_/jhy_/
// jmv_/jne_/jpl_/jrt_/opl_），只改名防冲突、不改行为；聚合层只做三件事：
//   ① 7 腿并行跑（总耗时 = 最慢那条腿），单腿失败不影响其他腿；
//   ② 无码优先排序：无码流出(2) > 无码破解/无码/去码/减码(1) > 有码(0)，
//      同档内 1080p 在前；同地址去重；最多 24 行；
//   ③ 只保留 720p 及以上的线路（档位未知的自适应/原画/FHD 行保留）。
// 不含 Beeg（欧美站、按标题匹配、没有番号，聚合不了）。
// 纯 JS，无 setTimeout/TextDecoder/Buffer；全部取数包 try/catch。

WidgetMetadata = {
  id: "lai_stream_jav_agg1",
  title: "JAV聚合1",
  version: "1.0.3",
  requiredVersion: "0.0.1",
  description: "JAV聚合1 stream：按番号聚合 MissAV、JavTiful、JavLust、JavRate 播放源（无码优先，无匹配返回空）",
  author: "lai",
  site: "https://missav.live",
  globalParams: [],
  modules: [
    {
      id: "loadResource",
      title: "JAV聚合播放源",
      description: "详情页聚合播放资源",
      functionName: "loadResource",
      type: "stream",
      cacheDuration: 0,
      params: []
    }
  ],
  search: {
    title: "搜索",
    functionName: "search",
    params: [{ name: "keyword", title: "关键词", type: "input" }, { name: "page", title: "页码", type: "page" }]
  }
};

// ---- 聚合框架（本文件独有；各腿逻辑在文件后半部分，前缀区分） ----

function aggTextOf(params) {
  var parts = [];
  function grab(v, depth) {
    if (v == null || depth > 4) return;
    if (typeof v === "string") { parts.push(v); return; }
    if (typeof v !== "object") return;
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) grab(v[i], depth + 1); return; }
    var keys = ["title", "seriesName", "description", "id", "link", "url", "videoUrl", "item", "name"];
    for (var k = 0; k < keys.length; k++) { if (v[keys[k]] !== undefined) grab(v[keys[k]], depth + 1); }
  }
  grab(params, 0);
  return parts.join(" ");
}

// 番号提取（与各腿 subExtractCode 同口径的紧凑版）：FC2-PPV / HEYZO /
// CARIBBEANCOM / 数字码 / 标准 XX-000 形。只认番号，不认标题词。
function aggCodeOf(params) {
  var s = aggTextOf(params);
  var m = s.match(/FC2[-_ ]?PPV[-_ ]?\d+/i)
    || s.match(/HEYZO[-_ ]?\d{3,5}/i)
    || s.match(/CARIBBEANCOM(?:PR)?[-_ ]?\d{6}[-_ ]?\d{2,4}/i)
    || s.match(/KIN8[-_ ]?\d{3,5}/i)
    || s.match(/\b\d{6}[-_]\d{2,4}\b/)
    || s.match(/\b[A-Z]{2,10}[-_ ]?\d{2,5}\b/i);
  if (!m) return "";
  var c = String(m[0]).toUpperCase().replace(/[\s_]+/g, "-");
  return c;
}

// 档位：无码流出 2；无码破解/无码/去码/减码 1；其余 0。
function aggTierOf(name) {
  var n = String(name || "");
  if (/无码流出/.test(n)) return 2;
  if (/无码破解/.test(n)) return 2;
  if (/无码|去码|减码|Reducing Mosaic|Uncensored/i.test(n)) return 1;
  return 0;
}

// 清晰度高度；-1 = 行名里没写档位（自适应/原画/FHD 除外，见下）。
function aggQualityOf(name) {
  var n = String(name || "");
  var m = n.match(/(\d{3,4})\s*p\b/i);
  if (m) return parseInt(m[1], 10);
  if (/FHD/i.test(n)) return 1080;
  if (/原画/.test(n)) return 1080;
  return -1;
}

var AGG_LEGS = [
  { name: "MissAV", fn: msv_loadResource },
  { name: "JavTiful", fn: jtf_loadResource },
  { name: "JavLust", fn: jlu_loadResource },
  { name: "JavRate", fn: jrt_loadResource }
];

async function aggregateRows(params) {
  try {
    params = params || {};
    if (!aggCodeOf(params)) return [];
    var settled = await Promise.all(AGG_LEGS.map(function (leg) {
      return Promise.resolve().then(function () { return leg.fn(params); }).then(function (rows) {
        return Array.isArray(rows) ? rows : [];
      }).catch(function () { return []; });
    }));
    var tagged = [];
    for (var i = 0; i < settled.length; i++) {
      var rows = settled[i];
      for (var j = 0; j < rows.length; j++) {
        var r = rows[j] || {};
        if (!r.url || typeof r.url !== "string") continue;
        if (r.playerType === "app" && !/\.(m3u8|mp4)(\?|$)/i.test(r.url) && r.url.indexOf("/f4?") < 0 && r.url.indexOf("/v?") < 0 && r.url.indexOf("relay") < 0) continue;
        if (!r.name) r.name = AGG_LEGS[i].name + " 播放";
        var q = aggQualityOf(r.name || "");
        if (q >= 0 && q < 720) continue;
        tagged.push({ row: r, tier: aggTierOf(r.name || ""), quality: q < 0 ? 0 : q, isApp: r.playerType === "app" });
      }
    }
    tagged.sort(function (a, b) {
      if (b.tier !== a.tier) return b.tier - a.tier;
      if (a.isApp !== b.isApp) return a.isApp ? 1 : -1;
      return b.quality - a.quality;
    });
    var out = [];
    var seen = {};
    for (var k = 0; k < tagged.length && out.length < 24; k++) {
      var u = tagged[k].row.url;
      if (seen[u]) continue;
      seen[u] = 1;
      out.push(tagged[k].row);
    }
    return out;
  } catch (e) {
    return [];
  }
}

async function loadResource(params) {
  return await aggregateRows(params || {});
}

async function search(params) {
  try {
    params = params || {};
    var wd = String(params.keyword || params.wd || "");
    if (!wd) return [];
    var rows = await aggregateRows(params);
    return rows.map(function (r, i) {
      return {
        id: r.url,
        type: "url",
        title: r.name || ("JAV聚合 " + (i + 1)),
        link: r.url,
        videoUrl: r.url,
        playerType: r.playerType || "system",
        customHeaders: r.customHeaders,
        mediaType: "movie"
      };
    });
  } catch (e) {
    return [];
  }
}

// ---- 各腿逻辑（原样取自对应 stream 模块，只加前缀防冲突） ----


const msv_HOST = "https://missav.live";

const msv_HOST_FANS = "https://missav.fans";

const msv_LIVE_API = "https://missav-cover-vercel-acme-a76e1.vercel.app/api/jina";

const msv_VERCEL_HLS = "https://missav-cover-vercel-acme-a76e1.vercel.app";

const msv_MISSAV_FETCH = "https://missav-fetch.li768435813.workers.dev";

const msv_MISSAV_HLS = "https://missav-hls.li768435813.workers.dev";

const msv_COVER_PROXY = "https://missav-cover.li768435813.workers.dev/?u=";

const msv_DATA_URL = "https://raw.githubusercontent.com/lailai0001/mira-cat/main/data/missav-live.json";

const msv_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const msv_M3U8_MAP = {
    "saba-996": "https://c.surrit.com/2a572447-f785-43b6-8d1f-9132f161ba56/720p/video.m3u8"
};

const msv_HEADERS = {
    "User-Agent": msv_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Referer": msv_HOST + "/",
    "Connection": "keep-alive"
};


function msv_cleanText(s) { return String(s || "").replace(/\s+/g, " ").trim(); }


function msv_buildStatusItem(id, title, subTitle) {
    return { id: id, type: "text", title: title, subTitle: subTitle || "" };
}


function msv_absUrl(u, base) {
    u = String(u || "").trim();
    if (!u) return "";
    if (/^https?:\/\//i.test(u)) return u;
    if (u.indexOf("//") === 0) return "https:" + u;
    var b = base || msv_HOST;
    return b + (u.charAt(0) === "/" ? u : "/" + u);
}

// 敏感标题只存番号：站方标题明确描写未成年人的，返回标题只留番号。

function msv_safeTitle(title, code) {
    var t = msv_cleanText(title);
    if (/高中生|未成年|初中生|小学生|幼女|萝莉|ロリ|未满|未滿/i.test(t)) return String(code || "").toUpperCase();
    return t;
}

// 封面：可预测的 d.surrit.com/<番号>/cover-t.jpg，走 missav-cover Worker 代理。

function msv_coverUrlFor(code) {
    var c = String(code || "").toLowerCase().trim();
    if (!c) return "";
    return msv_COVER_PROXY + encodeURIComponent("https://d.surrit.com/" + c + "/cover-t.jpg");
}

// 详情页 og:image 的封面：d.surrit/surrit/c.surrit 一律回 fourhoi 再包 Worker（猫源同款）。

function msv_fixCover(u) {
    u = String(u || "").trim();
    if (!u) return "";
    u = u.replace(/^https:\/\/d\.surrit\.mrstcdn\.store\//i, "https://fourhoi.mrstcdn.store/");
    u = u.replace(/^https:\/\/surrit\.mrstcdn\.store\//i, "https://fourhoi.mrstcdn.store/");
    u = u.replace(/^https:\/\/c\.surrit\.mrstcdn\.store\//i, "https://fourhoi.mrstcdn.store/");
    if (!/^https:\/\/fourhoi\.mrstcdn\.store\//i.test(u)) return u;
    return msv_COVER_PROXY + encodeURIComponent(u);
}

// 已经包过代理的播放地址原样返回，不再二次代理（Vercel 地址再进 missav-hls 就播不了）。

function msv_isProxiedPlayUrl(u) {
    var s = String(u || "");
    return s.indexOf("missav-hls.li768435813.workers.dev/m3u8") >= 0 ||
        s.indexOf("missav-cover-vercel-acme-a76e1.vercel.app/api/m3u8") >= 0 ||
        s.indexOf("missav-cover-vercel-acme-a76e1.vercel.app/api/seg") >= 0;
}

// 拆包：已包好的代理地址（missav-hls /m3u8?u=、Vercel /api/m3u8?u=）取 u= 里的原地址，最多拆 3 层；
// 不是代理地址就原样返回。分路只认原地址 host，不认外包装。
// 4.0.4（2026-11-30）：4.0.3 的归一在 AVDB 里没生效——App 传来的是 Vercel
// 重写后的 base64 形式地址（截图里就是这种），unwrap 只做 decodeURIComponent、
// 解不开 base64，母域内链原样返回，还是死的。本版 unwrap 加纯 JS base64 解码
// （不依赖 atob），拆出原地址后再归一；其余一字不动，主模块自己页面不受影响。

function msv_unwrapProxiedPlayUrl(url) {
    var s = String(url || "");
    for (var i = 0; i < 3; i++) {
        if (!msv_isProxiedPlayUrl(s)) break;
        var m = s.match(/\/(?:m3u8|api\/m3u8)\?u=([^&]*)/);
        if (!m) break;
        try { s = decodeURIComponent(m[1]); } catch (e) { break; }
        if (!/^https?:\/\//i.test(s) && /^[A-Za-z0-9+/=_-]{16,}$/.test(s)) {
            var dec = msv_b64DecodeToString(s);
            if (/^https?:\/\//i.test(dec)) s = dec;
        }
    }
    return s;
}

// base64 解码（纯 JS，不依赖 atob）：Vercel 返回的播单会把 u= 重写成 base64 形式。

function msv_b64DecodeToString(s) {
    var t = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
    while (t.length % 4) t += "=";
    if (!t) return "";
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = "";
    for (var i = 0; i < t.length; i += 4) {
        var a = chars.indexOf(t.charAt(i)), b = chars.indexOf(t.charAt(i + 1));
        var c = t.charAt(i + 2) === "=" ? 0 : chars.indexOf(t.charAt(i + 2));
        var d = t.charAt(i + 3) === "=" ? 0 : chars.indexOf(t.charAt(i + 3));
        if (a < 0 || b < 0 || c < 0 || d < 0) return "";
        var n = (a << 18) | (b << 12) | (c << 6) | d;
        out += String.fromCharCode((n >> 16) & 255, (n >> 8) & 255, n & 255);
    }
    if (t.slice(-2) === "==") out = out.slice(0, -2);
    else if (t.slice(-1) === "=") out = out.slice(0, -1);
    return out;
}

// 播放地址：猫源 MissAV 的 playUrlFor 原样（不传详情地址当 r，r 按 host 固定；Worker 不拼 r）。
// 4.0.3：播放地址的 surrit host 一律归一到 c-surrit——Vercel 取母域变体/播单直接 403
// （实测 16B），c-surrit 同 UUID 同路径则 200。packer 变体与 Worker 改写后的 master
// 变体都可能是母域，不归一就是死行（AVDB 详情页截图坐实：选中的 MissAV_ovo 行内链
// 是母域 720p 变体）。只改播放地址；取播单仍走 Worker + 母域 master。

function msv_playUrlFor(url) {
    var u = msv_unwrapProxiedPlayUrl(url);
    try {
        var uh = new URL(u).hostname.toLowerCase();
        if (uh === "surrit.mrstcdn.store") u = u.replace(/^https:\/\/surrit\.mrstcdn\.store\//i, "https://c-surrit.mrstcdn.store/");
    } catch (e) {}
    var host = "";
    try { host = new URL(u).hostname.toLowerCase(); } catch (e) { host = ""; }
    if (host === "c.surrit.com" || host.endsWith(".c.surrit.com")) {
        return msv_VERCEL_HLS + "/api/m3u8?u=" + encodeURIComponent(u) + "&r=" + encodeURIComponent("https://missav.live/");
    }
    // 其余一律 Vercel（c-surrit / 其他 host 都是这路；missav-hls 当播放地址在手机上播不了，不再出 Worker 播放地址）。
    return msv_VERCEL_HLS + "/api/m3u8?u=" + encodeURIComponent(u) + "&r=" + encodeURIComponent("https://missav.live/");
}

// ---- AVDB 回落：从标题/简介提番号（stream 同款）----

function msv_subExtractCode(text) {
    var s = String(text || "").toUpperCase();
    s = s.replace(/[A-Z0-9]{2,}\s*[._-]\s*(?:19|20)\d{2}\s*[._-]\s*\d{1,2}\s*[._-]\s*\d{1,2}/g, " ");
    s = s.replace(/[._]/g, " ").replace(/\s+/g, " ");
    var pats = [
        /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
        /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
        /\b1PONDO[- ]?\d{6,8}\b/,
        /\bHEYZO[- ]?\d{3,6}\b/,
        /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
        /\b[A-Z]{2,10}\d{3,8}[A-Z]?\b/
    ];
    for (var i = 0; i < pats.length; i++) {
        var m = s.match(pats[i]);
        if (!m) continue;
        var got = m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
        var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
        if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
        if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
        return got;
    }
    return "";
}
// 无码档位：流出/破解/无码/去码/减码 > 有码（与 JAV 聚合同口径）

function msv_avdbTierOf(name) {
    var t = String(name || "").toLowerCase();
    if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(t)) return 1;
    return 0;
}

function msv_codeFromParams(params) {
    if (!params || typeof params !== "object") return "";
    var fields = [params.title, params.seriesName, params.description, params.name];
    for (var i = 0; i < fields.length; i++) {
        var c = msv_subExtractCode(fields[i]);
        if (c) return c;
    }
    var lk = msv_unwrapLink(params);
    if (lk) {
        var c2 = msv_codeFromDetailUrl(lk) || msv_subExtractCode(lk);
        if (c2) return c2;
    }
    return "";
}

function msv_codeFromDetailUrl(u) {
    var m = String(u || "").match(/\/cn\/([a-z0-9-]+)/i);
    if (!m) return "";
    return m[1].toLowerCase().replace(/-chinese-subtitle$/, "").replace(/-uncensored-leak$/, "");
}


function msv_isCloudflareChallengeHtml(html) {
    var raw = String(html || "");
    if (!raw) return false;
    if (raw.indexOf("Just a moment...") >= 0) return true;
    if (raw.indexOf("Attention Required") >= 0) return true;
    return false;
}


function msv_isRealHtml(t) {
    if (!t || typeof t !== "string") return false;
    if (msv_isCloudflareChallengeHtml(t)) return false;
    if (t.length < 1000) return false;
    return true;
}


function msv_parseJsonText(t) {
    try { return JSON.parse(typeof t === "string" ? t : JSON.stringify(t || "")); } catch (e) { return null; }
}


async function msv_httpGetText(url, headers, timeout) {
    try {
        var res = await Widget.http.get(url, { headers: headers || msv_HEADERS, timeout: timeout || 25000 });
        var data = res && res.data;
        return typeof data === "string" ? data : (data ? JSON.stringify(data) : "");
    } catch (e) { return ""; }
}

// GitHub 数据文件（现铸失败时的回落快照，10 分钟缓存）。

var msv__dataCache = null;

var msv__dataCacheAt = 0;

async function msv_fetchLiveData() {
    var now = Date.now();
    if (msv__dataCache && now - msv__dataCacheAt < 10 * 60 * 1000) return msv__dataCache;
    var t = await msv_httpGetText(msv_DATA_URL, { "User-Agent": msv_UA }, 15000);
    var j = msv_parseJsonText(t);
    if (j && j.lists) { msv__dataCache = j; msv__dataCacheAt = now; return j; }
    return msv__dataCache;
}

// 分类 id -> 数据文件里的 list key（猫源同款映射）。

function msv_listKeyForId(id) {
    var s = String(id || "").toLowerCase();
    if (s.indexOf("uncensored-leak") >= 0) return "uncensored-leak";
    if (s.indexOf("chinese-subtitle") >= 0) return "chinese-subtitle";
    if (s.indexOf("today-hot") >= 0) return "today-hot";
    if (s.indexOf("weekly-hot") >= 0) return "weekly-hot";
    if (s.indexOf("monthly-hot") >= 0) return "monthly-hot";
    var m = s.match(/\/genres\/([^\/\?]+)/);
    if (m) {
        try { return "genre-" + decodeURIComponent(m[1]); } catch (e) { return "genre-" + m[1]; }
    }
    var m2 = s.match(/\/cn\/([^\/\?]+)$/);
    if (m2) {
        var slug = m2[1];
        try { slug = decodeURIComponent(slug); } catch (e) {}
        if (slug && slug !== "release") return "studio-" + slug;
    }
    return "release";
}


function msv_itemsFromJinaList(jlist) {
    var out = [];
    var seen = {};
    for (var i = 0; i < (jlist || []).length; i++) {
        var it = jlist[i] || {};
        var c = String(it.code || "").toLowerCase();
        if (!c || seen[c]) continue;
        seen[c] = 1;
        var detail = it.detail || (msv_HOST + "/cn/" + c);
        out.push({
            id: detail,
            type: "link",
            title: msv_safeTitle(it.title || it.code || c, c),
            coverUrl: it.cover ? (msv_COVER_PROXY + encodeURIComponent(it.cover)) : msv_coverUrlFor(c),
            detailPoster: it.cover ? (msv_COVER_PROXY + encodeURIComponent(it.cover)) : msv_coverUrlFor(c),
            link: detail,
            description: "番号: " + c.toUpperCase(),
            customHeaders: msv_HEADERS
        });
    }
    return out;
}

// 现铸列表：Vercel + jina 现取 .live；失败回落数据文件；再失败直取 .live 解析卡片。

async function msv_fetchLiveList(endpoint, page) {
    var path = "/" + String(endpoint || "").replace(/^\/+/, "");
    // 每滑 36 条（4.0.5）：API 每页只回 12 条，App 第 N 页并行取 API
    // 第 3N-2、3N-1、3N 页合并去重。三腿并行，总耗时取最慢一腿。
    try {
        var apiPages = [page * 3 - 2, page * 3 - 1, page * 3];
        var rs = await Promise.all(apiPages.map(async function (ap) {
            try {
                var t = await msv_httpGetText(msv_LIVE_API + "?p=" + encodeURIComponent(path) + "&page=" + ap, msv_HEADERS, 25000);
                return msv_parseJsonText(t);
            } catch (e) { return null; }
        }));
        var seen = {};
        var merged = [];
        for (var i = 0; i < rs.length; i++) {
            var j = rs[i];
            if (j && Array.isArray(j.list)) {
                for (var k = 0; k < j.list.length; k++) {
                    var it = j.list[k] || {};
                    var c = String(it.code || "").toLowerCase();
                    if (!c || seen[c]) continue;
                    seen[c] = 1;
                    merged.push(it);
                }
            }
        }
        if (merged.length) return msv_itemsFromJinaList(merged);
    } catch (e) {}
    // 女优/发行商/系列在数据文件里没有快照：回落到新作列表就是错内容，直接跳过。
    var isTaxNoData = /\/(actresses?|makers?|series)\//i.test(endpoint);
    var data = isTaxNoData ? null : await msv_fetchLiveData();
    if (data && data.lists) {
        var key = msv_listKeyForId(endpoint);
        var arr = data.lists[key] || data.lists.release || [];
        var perPage = 36;
        var slice = arr.slice((page - 1) * perPage, page * perPage);
        if (slice.length) return msv_itemsFromJinaList(slice.map(function (it) {
            return { code: it.code, title: it.title, detail: it.detail };
        }));
    }
    var html = await msv_httpGetText(msv_HOST + path + (page > 1 ? "?page=" + page : ""), msv_HEADERS, 20000);
    if (msv_isRealHtml(html)) return msv_parseCards(html, msv_HOST);
    return [];
}

// 直取 .live 列表页解析（兜底）：.thumbnail 卡片，封面按番号可预测地址，不吃站方 img。

function msv_parseCards(html, host) {
    var out = [];
    if (!html || msv_isCloudflareChallengeHtml(html)) return out;
    try {
        var $ = Widget.html.load(html);
        var cards = $("div[class*='thumbnail']").toArray();
        for (var i = 0; i < cards.length; i++) {
            var el = $(cards[i]);
            var href = el.find("a").first().attr("href") || el.find(".text-secondary").attr("href") || "";
            var title = msv_cleanText(el.find(".text-secondary").text());
            if (!href || !title) continue;
            var detail = msv_absUrl(href, host);
            var code = msv_codeFromDetailUrl(detail);
            out.push({
                id: detail,
                type: "link",
                title: msv_safeTitle(title, code),
                coverUrl: msv_coverUrlFor(code),
                detailPoster: msv_coverUrlFor(code),
                link: detail,
                description: code ? ("番号: " + code.toUpperCase()) : "",
                customHeaders: msv_HEADERS
            });
        }
    } catch (e) {}
    return out;
}


async function msv_loadRecentUpdates(params) {
    params = params || {};
    return msv_loadList({ endpoint: "dm509/cn/release", page: params.page || 1 });
}

// 全覆盖派发（123AV 3.2.4 同款）：App 点 peoples/genreItems 可能调 loadList 传
// peopleId/genreId（完整 URL 或裸名），也可能把 id 放在 url/link/href/value 任一键下。
// 女优/分类/发行商页本身干净，直接现取该页即是该实体的全部作品。

async function msv_loadList(params) {
    params = params || {};
    var page = Math.max(1, parseInt(params.page, 10) || 1);
    var pid = String(params.peopleId || params.people || params.actor || params.actorId || "").trim();
    var gid = String(params.genreId || params.genre || params.category || "").trim();
    var raw = String(params.url || params.link || params.href || params.value || params.id || "").trim();
    var key = pid || gid || raw;
    if (key) {
        // 3.6.8 的 peoples/genreItems id 就是 cn/actresses/... 这种相对路径（带 cn/），
        // 直接当 endpoint 用；完整 URL 只去 host；裸名才拼 cn/actresses/ 或 cn/genres/。
        var taxPath = "";
        if (/^(cn\/|dm\d+\/)/.test(key)) {
            taxPath = msv_taxPathOf(key);
        } else if (/^https?:\/\//i.test(key)) {
            taxPath = msv_taxPathOf(key);
        } else {
            var isG = !!gid || /^\/?(genres?|tags?|categor(?:y|ies)|makers?|series)\//i.test(key);
            taxPath = "cn/" + (isG ? "genres/" : "actresses/") + encodeURIComponent(key.replace(/^\/?(actresses?|genres?|tags?|categor(?:y|ies)|makers?|series)\//i, ""));
        }
        try {
            var taxList = await msv_fetchLiveList(taxPath, page);
            if (taxList.length) return taxList;
            return [msv_buildStatusItem("empty", "暂无数据", "该演员/分类暂无作品")];
        } catch (e) {
            return [msv_buildStatusItem("err", "加载失败", e && e.message ? e.message : "分类页请求失败")];
        }
    }
    var endpoint = params.endpoint || "dm509/cn/release";
    try {
        var list = await msv_fetchLiveList(endpoint, page);
        if (list.length) return list;
        return [msv_buildStatusItem("empty", "暂无数据", "现铸列表与数据文件都取不到，请稍后重试")];
    } catch (e) {
        return [msv_buildStatusItem("err", "加载失败", e && e.message ? e.message : "分类页请求失败")];
    }
}


async function msv_searchList(params) {
    params = params || {};
    var page = Math.max(1, parseInt(params.page, 10) || 1);
    var keyword = String(params.keyword || "").trim();
    if (!keyword) return msv_loadRecentUpdates({ page: page });
    return msv_searchGlobal({ keyword: keyword, page: page });
}


async function msv_searchGlobal(params) {
    params = params || {};
    var page = Math.max(1, parseInt(params.page, 10) || 1);
    var keyword = String(params.keyword || "").trim();
    if (!keyword) return msv_loadRecentUpdates({ page: page });
    // 先搜数据文件（番号直接命中）。
    var data = await msv_fetchLiveData();
    if (data && data.lists) {
        var q = keyword.toLowerCase();
        var seen = {};
        var hits = [];
        var keys = Object.keys(data.lists);
        for (var ki = 0; ki < keys.length; ki++) {
            var arr = data.lists[keys[ki]] || [];
            for (var i = 0; i < arr.length; i++) {
                var c = String(arr[i].code || "").toLowerCase();
                var t = String(arr[i].title || "").toLowerCase();
                if (!c || seen[c]) continue;
                if (c.indexOf(q) >= 0 || t.indexOf(q) >= 0) {
                    seen[c] = 1;
                    hits.push({ code: c, title: arr[i].title, detail: arr[i].detail });
                }
            }
        }
        if (hits.length) return msv_itemsFromJinaList(hits);
    }
    // 再走 jina 现搜 .live。
    try {
        var t = await msv_httpGetText(msv_LIVE_API + "?p=" + encodeURIComponent("/cn/search/" + keyword) + "&page=" + page, msv_HEADERS, 25000);
        var j = msv_parseJsonText(t);
        if (j && Array.isArray(j.list) && j.list.length) return msv_itemsFromJinaList(j.list);
    } catch (e) {}
    return [msv_buildStatusItem("empty", "没有找到相关视频", "搜“" + keyword + "”暂无结果")];
}

// Dean Edwards packer 解包（详情页 packed JS 用，猫源同款）。

function msv_unpackPacked(src) {
    var m = String(src || "").match(/eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)[\s\S]+?\}\s*\(\s*'([\s\S]+?)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'([\s\S]+?)'[\s\S]+?\)/);
    if (!m) return "";
    var p = m[1];
    var a = parseInt(m[2], 10);
    var c = parseInt(m[3], 10);
    var k = m[4].split("|");
    var enc = function (n) { return (n < a ? "" : enc(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36)); };
    for (var i = c - 1; i >= 0; i--) {
        var key = enc(i);
        if (k[i] !== undefined && k[i] !== "") p = p.split(new RegExp("\\b" + key + "\\b", "g")).join(k[i]);
    }
    return p;
}

// 从详情页 packed JS 解出 m3u8 分档（只取分档 video.m3u8，不取 master）。
// 档位两种写法：旧 720p/video.m3u8；新 1280x720/video.m3u8。

function msv_extractTracks(html) {
    var up = msv_unpackPacked(html || "");
    if (!up) return [];
    var urls = up.match(/https?:\/\/[^\s'"<>]+\.m3u8/g) || [];
    var seen = {};
    var out = [];
    var sizeMap = { "1920x1080": "1080p", "1280x720": "720p", "842x480": "480p", "640x360": "360p", "3840x2160": "2160p" };
    for (var i = 0; i < urls.length; i++) {
        var u = urls[i];
        var m = u.match(/\/(1080p|720p|480p|360p|2160p|1920x1080|1280x720|842x480|640x360|3840x2160)\/video\.m3u8$/);
        if (!m) continue;
        var res = sizeMap[m[1]] || m[1];
        if (seen[res]) continue;
        seen[res] = 1;
        out.push({ res: res, url: u });
    }
    var order = { "2160p": 0, "1080p": 1, "720p": 2, "480p": 3, "360p": 4 };
    out.sort(function (a, b) { return (order[a.res] === undefined ? 9 : order[a.res]) - (order[b.res] === undefined ? 9 : order[b.res]); });
    return out;
}

// 详情回落：取 fans 同码详情页（.live 直取被 CF 拦时用；fans 手机 req 能通）。

async function msv_fetchFansDetail(path, code) {
    var paths = [path];
    if (code) {
        var plain = "/cn/" + String(code).toLowerCase();
        if (plain !== path) paths.push(plain);
    }
    for (var i = 0; i < paths.length; i++) {
        var p = paths[i];
        var t = await msv_httpGetText(msv_HOST_FANS + p, msv_HEADERS, 20000);
        if (msv_isRealHtml(t)) return t;
        var t2 = await msv_httpGetText(msv_MISSAV_FETCH + "/?u=" + encodeURIComponent(msv_HOST_FANS + p), msv_HEADERS, 20000);
        if (msv_isRealHtml(t2)) return t2;
    }
    return "";
}


function msv_unwrapLink(v) {
    var depth = 0;
    while (v != null && depth < 6) {
        if (typeof v === "string") return v;
        if (typeof v !== "object") return "";
        if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
        if (typeof v.link === "string" && v.link) return v.link;
        if (typeof v.videoUrl === "string" && v.videoUrl) return v.videoUrl;
        if (typeof v.id === "string" && v.id) return v.id;
        if (typeof v.url === "string" && v.url) return v.url;
        if (v.item) { v = v.item; depth++; continue; }
        return "";
    }
    return "";
}

// 现解一条详情的播放分档：[{name:"720p", url}]，url 已按 host 包好 Vercel/missav-hls。

var msv_TAX_ACTRESS_RE = /\/actress(?:es)?\//i;

var msv_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|series)\//i;

var msv_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(es)?|actors?|stars?|makers?|series|all|全部|分类|演员|标签|女优|题材|片商|系列)$/i;

var msv_TAX_NAV_SLUG_RE = /^(ranking|rank|排行榜|排行|index|all|list|top|hot|new|saved)$/i;

// 分类路径保留 cn/ 前缀（3.6.8 的 peoples/genreItems id 就是 cn/actresses/... 这种相对路径）。
// jina 只认 /cn/...，去掉 cn/ 会报 {"error":"bad p"}，再回落到新作列表，点开就不是对应内容。

function msv_taxPathOf(u) {
    var s = String(u || "").replace(/^https?:\/\/[^/]+\//, "").replace(/^\/+/, "").split("?")[0].replace(/\/$/, "");
    if (!s) return "";
    if (/^(cn\/|dm\d+\/)/.test(s)) return s;
    if (/^(actresses?|genres?|tags?|categor(?:y|ies)|makers?|series)\//i.test(s)) return "cn/" + s;
    return s;
}


function msv_parseDetailMeta(html, detailUrl, code) {
    var meta = { title: "", cover: "", actors: [], genreItems: [], makers: [], releaseDate: "", seriesName: "", html: html || "" };
    if (!html) return meta;
    try {
        var $ = Widget.html.load(html);
        meta.title = msv_cleanText($('meta[property="og:title"]').attr("content") || $("title").text());
        var ogImg = $('meta[property="og:image"]').attr("content") || $('meta[name="twitter:image"]').attr("content") || "";
        meta.cover = msv_fixCover(msv_absUrl(ogImg, msv_HOST_FANS));
        var seenP = {};
        var seenG = {};
        var seenM = {};
        var pushActor = function (name, href) {
            if (!name || seenP[name]) return;
            seenP[name] = 1;
            meta.actors.push({ name: name, avatar: "", link: msv_absUrl(href, msv_HOST_FANS), id: msv_taxPathOf(href) });
        };
        var pushGenre = function (name, href) {
            if (!name || seenG[name]) return;
            seenG[name] = 1;
            meta.genreItems.push({ id: msv_taxPathOf(href), title: name, link: msv_absUrl(href, msv_HOST_FANS) });
        };
        var pushMaker = function (name, href) {
            if (!name || seenM[name]) return;
            seenM[name] = 1;
            var item = { id: msv_taxPathOf(href), title: name, link: msv_absUrl(href, msv_HOST_FANS) };
            meta.makers.push(item);
            pushGenre(name, href);
        };
        $("[class*='text-secondary']").each(function (_, el) {
            var row = $(el);
            var label = msv_cleanText(row.find("span").first().text());
            if (/发行日期/.test(label)) {
                meta.releaseDate = msv_cleanText(row.text().replace(label, ""));
            }
            if (/系列/.test(label)) {
                row.find('a[href*="/series/"]').each(function (_, aEl) {
                    var a = $(aEl);
                    var name = msv_cleanText(a.text());
                    if (name) { meta.seriesName = name; pushGenre(name, a.attr("href") || ""); }
                });
            }
            if (/发行商|片商|制作商|厂商/.test(label)) {
                row.find('a[href*="/makers/"]').each(function (_, aEl) {
                    var a = $(aEl);
                    pushMaker(msv_cleanText(a.text()), a.attr("href") || "");
                });
            }
            if (/女优|演员|出演/.test(label)) {
                row.find('a[href*="/actresses/"], a[href*="actresses"]').each(function (_, aEl) {
                    var a = $(aEl);
                    pushActor(msv_cleanText(a.text()), a.attr("href") || "");
                });
            }
            if (/类型|类别|分类|题材|标籤|标签/.test(label)) {
                row.find('a[href*="/genres/"]').each(function (_, gEl) {
                    var g = $(gEl);
                    pushGenre(msv_cleanText(g.text()), g.attr("href") || "");
                });
            }
        });
        // 全页扫演员链接兜底（有的片女优不在标 label 的行里），排除排行/导航。
        $("a[href*='/actresses/']").each(function (_, aEl) {
            var a = $(aEl);
            var name = msv_cleanText(a.text());
            var href = a.attr("href") || "";
            if (!name || name.length > 40 || msv_TAX_NAV_NAME_RE.test(name)) return;
            if (/排行|排行榜|Ranking/i.test(name)) return;
            var slug = (href.split("/").pop() || "").split("?")[0];
            try { slug = decodeURIComponent(slug); } catch (e) {}
            if (msv_TAX_NAV_SLUG_RE.test(slug)) return;
            pushActor(name, href);
        });
    } catch (e) {}
    return meta;
}

// 相似作品：详情页底部的 .thumbnail 卡片（排除本片），封面按番号可预测地址。

function msv_extractRelatedItems(html, currentLink) {
    var out = [];
    if (!html) return out;
    var currentCode = msv_codeFromDetailUrl(currentLink);
    var seen = {};
    seen[currentCode] = 1;
    try {
        var $ = Widget.html.load(html);
        var cards = $("div[class*='thumbnail']").toArray();
        for (var i = 0; i < cards.length; i++) {
            var el = $(cards[i]);
            var href = el.find("a").first().attr("href") || el.find(".text-secondary").attr("href") || "";
            if (!href) continue;
            var detail = msv_absUrl(href, msv_HOST_FANS);
            var code = msv_codeFromDetailUrl(detail);
            if (!code || seen[code]) continue;
            seen[code] = 1;
            var title = msv_cleanText(el.find(".text-secondary").text());
            out.push({
                id: detail,
                type: "link",
                title: msv_safeTitle(title || code.toUpperCase(), code),
                coverUrl: msv_coverUrlFor(code),
                detailPoster: msv_coverUrlFor(code),
                posterPath: msv_coverUrlFor(code),
                backdropPath: msv_coverUrlFor(code),
                image: msv_coverUrlFor(code),
                link: detail,
                description: "番号: " + code.toUpperCase(),
                customHeaders: msv_HEADERS
            });
        }
    } catch (e) {}
    return out;
}

// 主清单回落：packed 里没有分档时，从详情页找 surrit UUID 拼主清单，现解析 variant 分档。

async function msv_tracksFromMaster(html, detailUrl) {
    var out = [];
    var text = String(html || "");
    var m = text.match(/https?:\/\/(?:surrit|c-surrit|c\.surrit)\.[^\/\s"'<>]+\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i);
    var uuid = m ? m[1] : "";
    if (!uuid) {
        var m2 = text.match(/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i);
        uuid = m2 ? m2[1] : "";
    }
    if (!uuid) return out;
    var master = "https://surrit.mrstcdn.store/" + uuid + "/playlist.m3u8";
    // 取播单仍走 missav-hls Worker：Vercel 取 surrit.mrstcdn.store 直接 403，只有 Worker 能取（手机跟 302 拿内容）。
    var body = await msv_httpGetText(msv_MISSAV_HLS + "/m3u8?u=" + encodeURIComponent(master), {}, 15000);
    if (!body || body.indexOf("#EXTM3U") < 0) return out;
    var lines = body.split(/\r?\n/);
    var seen = {};
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
        var next = (lines[i + 1] || "").trim();
        if (!next || next.charAt(0) === "#") continue;
        var hm = line.match(/RESOLUTION=\d+x(\d+)/i);
        var h = hm ? parseInt(hm[1], 10) : 0;
        var name = h >= 2160 ? "2160p" : h >= 1080 ? "1080p" : h >= 720 ? "720p" : h >= 480 ? "480p" : h >= 360 ? "360p" : "";
        if (!name || seen[name]) continue;
        seen[name] = 1;
        var abs = next;
        if (!/^https?:\/\//i.test(abs)) abs = "https://surrit.mrstcdn.store/" + uuid + "/" + next.replace(/^\/+/, "");
        out.push({ name: name, url: msv_playUrlFor(abs) });
    }
    var order = { "2160p": 0, "1080p": 1, "720p": 2, "480p": 3, "360p": 4 };
    out.sort(function (a, b) { return (order[a.name] === undefined ? 9 : order[a.name]) - (order[b.name] === undefined ? 9 : order[b.name]); });
    return out;
}

// 取详情页 HTML 一次（fans 直连 + Worker 回落，再回落 .live），供解析与现解共用。

async function msv_fetchDetailHtml(detailUrl, code) {
    var path = detailUrl;
    var hp = detailUrl.indexOf("://");
    if (hp >= 0) {
        var slash = detailUrl.indexOf("/", hp + 3);
        path = slash >= 0 ? detailUrl.slice(slash) : "/";
    }
    var html = await msv_fetchFansDetail(path, code);
    if (html) return html;
    var t = await msv_httpGetText(msv_HOST + path, msv_HEADERS, 20000);
    if (msv_isRealHtml(t)) return t;
    return "";
}


async function msv_loadDetail(link) {
    try {
        link = msv_unwrapLink(link);
        if (!link) return { id: "err", type: "url", title: "解析失败", description: "链接为空", link: "" };
        // 裸名兜底：App 点演员/分类可能只传名字，不带 URL。
        if (!/^https?:\/\//i.test(link) && link.indexOf("/") < 0 && !/^[a-z]{2,12}-\d/i.test(link)) {
            var bareName = link;
            var bareWorks = await msv_loadList({ peopleId: bareName, page: 1 });
            if (Array.isArray(bareWorks) && bareWorks.some(function (w) { return w && w.id !== "err" && w.id !== "empty"; })) {
                var realBare = bareWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "empty"; });
                return { id: link, type: "detail", mediaType: "movie", title: bareName, link: link, description: "演员 · 共 " + realBare.length + " 部作品", videoUrl: "", childItems: [], relatedItems: realBare };
            }
            var bareWorksG = await msv_loadList({ genreId: bareName, page: 1 });
            if (Array.isArray(bareWorksG) && bareWorksG.some(function (w) { return w && w.id !== "err" && w.id !== "empty"; })) {
                var realBareG = bareWorksG.filter(function (w) { return w && w.id !== "err" && w.id !== "empty"; });
                return { id: link, type: "detail", mediaType: "movie", title: bareName, link: link, description: "分类 · 共 " + realBareG.length + " 部作品", videoUrl: "", childItems: [], relatedItems: realBareG };
            }
        }
        var detailUrl = msv_absUrl(link);
        var code = msv_codeFromDetailUrl(detailUrl);
        // AVDB 样式：点按演员/分类/发行商/系列 → 打开该实体的全部影片。
        if (msv_TAX_ACTRESS_RE.test(detailUrl) || msv_TAX_GENRE_RE.test(detailUrl)) {
            var taxPath = msv_taxPathOf(detailUrl);
            var works = await msv_fetchLiveList(taxPath, 1);
            var realWorks = works.filter(function (w) { return w && w.id !== "err" && w.id !== "empty"; });
            var isActress = msv_TAX_ACTRESS_RE.test(detailUrl);
            var slug = "";
            try { slug = decodeURIComponent((taxPath.split("/").pop() || "").split("?")[0]); } catch (e) { slug = taxPath.split("/").pop() || ""; }
            return {
                id: detailUrl,
                type: "detail",
                mediaType: "movie",
                title: slug || (isActress ? "演员" : "分类"),
                link: detailUrl,
                description: (isActress ? "演员" : "分类") + " · 共 " + realWorks.length + " 部作品",
                videoUrl: "",
                childItems: [],
                relatedItems: realWorks.length ? realWorks : works
            };
        }
        var tracks = [];
        var known = (code && msv_M3U8_MAP[code]) || "";
        if (known) {
            tracks = [{ name: "720p", url: msv_playUrlFor(known) }];
        } else if (code) {
            var data = await msv_fetchLiveData();
            var m3u8 = data && data.m3u8 ? data.m3u8[code] : "";
            if (m3u8) tracks = [{ name: "720p", url: msv_playUrlFor(m3u8) }];
        }
        var html = await msv_fetchDetailHtml(detailUrl, code);
        if (!tracks.length) {
            var found = msv_extractTracks(html || "");
            for (var fi = 0; fi < found.length; fi++) {
                tracks.push({ name: found[fi].res, url: msv_playUrlFor(found[fi].url) });
            }
        }
        if (!tracks.length) {
            try { tracks = await msv_tracksFromMaster(html || "", detailUrl); } catch (e) {}
        }
        if (!tracks.length) return { id: detailUrl, type: "url", title: "解析失败", description: "详情页已打开，但没有找到可播放地址", link: detailUrl };
        var meta = msv_parseDetailMeta(html, detailUrl, code);
        var title = msv_safeTitle(meta.title, code) || (code ? code.toUpperCase() : "MissAV");
        var poster = meta.cover || msv_coverUrlFor(code);
        // 剧照 + 预告（JavTrailers，DMM/MGStage 图库；没有就只留封面，不编造）。
        var dvdId = "";
        try { dvdId = msv_extractDvdIdFromMissAv(Widget.html.load(html || ""), detailUrl); } catch (e) {}
        var jtMeta = dvdId ? await msv_fetchJavTrailersMeta(dvdId) : { backdropPath: "", backdropPaths: [] };
        var trailerUrl = await msv_buildJavTrailersUrl(title);
        var trailers = [];
        if (trailerUrl) {
            var trailerCover = msv_buildTrailerCoverUrl(title) || poster;
            trailers.push({ coverUrl: trailerCover, posterPath: trailerCover, backdropPath: trailerCover, image: trailerCover, thumbnail: trailerCover, url: trailerUrl });
        }
        var backdropPaths = [];
        if (jtMeta.backdropPath) backdropPaths.push(jtMeta.backdropPath);
        if (jtMeta.backdropPaths && jtMeta.backdropPaths.length) backdropPaths = backdropPaths.concat(jtMeta.backdropPaths);
        // 相似作品：详情页 DOM 卡片；没有就用第一个分类/发行商的列表顶上。
        var relatedItems = msv_extractRelatedItems(html, detailUrl);
        if (!relatedItems.length) {
            var fb = (meta.genreItems[0] && meta.genreItems[0].link) || (meta.makers[0] && meta.makers[0].link) || "";
            if (fb) {
                try {
                    var fbList = await msv_fetchLiveList(msv_taxPathOf(fb), 1);
                    relatedItems = fbList.filter(function (w) { return msv_codeFromDetailUrl(w.id) !== code; }).slice(0, 12);
                } catch (e) {}
            }
        }
        var resEps = [];
        var resSEps = [];
        var resItems = [];
        for (var vi = 0; vi < tracks.length; vi++) {
            var rr = tracks[vi];
            var grade = rr.name.toUpperCase();
            var resName = (code ? code.toUpperCase() : "MISSAV") + " - " + grade;
            resEps.push({ name: resName, link: rr.url });
            resSEps.push({ title: grade, videoUrl: rr.url, episodeNumber: vi + 1 });
            resItems.push({ id: rr.url, type: "url", title: resName, name: grade, mediaType: "movie", seasonNumber: 1, episodeNumber: vi + 1, videoUrl: rr.url, link: rr.url, posterPath: poster, coverUrl: poster, playerType: "system" });
        }
        var descParts = [];
        if (code) descParts.push("番号: " + code.toUpperCase());
        if (meta.releaseDate) descParts.push("发行日期: " + meta.releaseDate);
        if (meta.makers.length) descParts.push("发行商: " + meta.makers.map(function (m) { return m.title; }).join("、"));
        if (meta.seriesName) descParts.push("系列: " + meta.seriesName);
        var item = {
            id: detailUrl,
            type: "detail",
            title: title,
            link: detailUrl,
            description: descParts.join(" | "),
            videoUrl: tracks[0].url,
            actors: meta.actors,
            mediaType: "movie",
            playerType: "system",
            coverUrl: poster,
            posterPath: poster,
            detailPoster: poster,
            backdropPath: jtMeta.backdropPath || poster,
            image: jtMeta.backdropPath || poster,
            backdropPaths: backdropPaths,
            trailers: trailers,
            relatedItems: relatedItems,
            customHeaders: { "User-Agent": msv_UA, "Referer": msv_HOST + "/", "Origin": msv_HOST }
        };
        if (meta.actors.length) item.peoples = meta.actors.map(function (a) { return { id: a.id || a.link, title: a.name, name: a.name, link: a.link, role: "演员", avatar: a.avatar || "" }; });
        if (meta.genreItems.length) item.genreItems = meta.genreItems;
        if (meta.makers.length) item.makers = meta.makers;
        if (resSEps.length) {
            item.episodes = resEps;
            item.seasons = [{ seasonNumber: 1, title: "正片", name: "正片", episodes: resSEps }];
            item.episodeItems = resItems;
            item.childItems = resItems;
        }
        return item;
    } catch (e) {
        return { id: String(msv_unwrapLink(link) || "err"), type: "url", title: "请求错误", description: e && e.message ? e.message : "详情页请求失败", link: String(msv_unwrapLink(link) || "") };
    }
}

// 现成播放地址：原始 m3u8 直链，或已包过 Vercel / missav-hls 代理的地址（.m3u8 藏在编码后的 u 参数里）。

function msv_isReadyPlayUrl(s) {
    if (typeof s !== "string" || !s) return false;
    if (msv_isProxiedPlayUrl(s)) return true;
    return /\.m3u8/i.test(s);
}
// 自家流判定：已包代理（Vercel / missav-hls）或 surrit 系 host。AVDB 等外来条目
// 自带的 m3u8 不是 MissAV 的流，拿 Vercel 包了也播不了（4.0.6 在 AVDB 里
// “有行播不出”就是它：外来 m3u8 被当现成播放地址直出）。

function msv_isOwnPlayUrl(u) {
    var s = String(u || "");
    if (msv_isProxiedPlayUrl(s)) return true;
    try {
        var h = new URL(s).hostname.toLowerCase();
        return h === "surrit.mrstcdn.store" || h === "c-surrit.mrstcdn.store" || h === "c.surrit.com" || h.endsWith(".c.surrit.com") || h.endsWith(".mrstcdn.store");
    } catch (e) { return false; }
}

// 猫源式 id 拆包：档位名$详情地址@@播放地址 —— @@ 后就是现成播放地址，离线直出，不重解；
// 旧格式 详情地址@@档位名（@@ 后不是地址）则取 @@ 前的详情地址走重解。

function msv_splitPlayId(raw) {
    var s = String(raw || "");
    var at = s.indexOf("@@");
    if (at >= 0) {
        var after = s.slice(at + 2);
        if (/^https?:\/\//i.test(after) || /\.m3u8/i.test(after)) return after;
        return s.slice(0, at);
    }
    if (s.indexOf("$") >= 0) {
        var last = s.split("$").pop();
        if (/^https?:\/\//i.test(last) || /\.m3u8/i.test(last)) return last;
    }
    return s;
}


function msv_playHeaders() {
    return { "User-Agent": msv_UA, "Referer": msv_HOST + "/", "Origin": msv_HOST };
}

// 播放源解析（123AV 3.2.4 骨架）：现成播放地址离线直出；否则 loadDetail 重解取分集地址。

async function msv_loadResource(params) {
    var raw = msv_unwrapLink(params);
    if (!raw && params && typeof params === "object") raw = String(params.videoUrl || params.url || params.id || "");
    if (raw) {
        raw = msv_splitPlayId(raw);
        if (raw && msv_isReadyPlayUrl(raw)) {
            if (msv_isOwnPlayUrl(raw)) {
                return [{ name: "播放", url: msv_playUrlFor(raw), playerType: "system", customHeaders: msv_playHeaders() }];
            }
            // 外来 m3u8（AVDB 自带流）：不直出、也不当详情页解，落到下面 AVDB 回落现搜现解。
        } else if (raw) {
            try {
                var d = await msv_loadDetail(raw);
                var items = (d && d.episodeItems) || [];
                var out = [];
                for (var i = 0; i < items.length; i++) {
                    if (items[i].videoUrl) out.push({ name: items[i].name || items[i].title || "播放", url: msv_playUrlFor(items[i].videoUrl), playerType: "system", customHeaders: msv_playHeaders() });
                }
                if (out.length) return out;
            } catch (e) {}
        }
    }
    // AVDB 回落（4.0.6）：链接不是自家详情页时，提番号现搜现解，无码优先。
    // 自家入口（自家链接）走上面原逻辑，不受影响。
    try {
        var code = msv_codeFromParams(params);
        if (!code) return [];
        var hits = await msv_searchList({ keyword: code, page: 1 });
        var target = null;
        var normCode = code.toLowerCase().replace(/[-_]/g, "");
        for (var h = 0; h < (hits || []).length; h++) {
            var it = hits[h] || {};
            if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
            var lk = String(it.link || it.id || "");
            var tt = String(it.title || "") + " " + lk;
            var cc = (msv_codeFromDetailUrl(lk) || msv_subExtractCode(tt) || "").toLowerCase().replace(/[-_]/g, "");
            if (cc && cc === normCode) { target = lk; break; }
            if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
        }
        if (!target) return [];
        var dd = await msv_loadDetail(target);
        var eps = (dd && dd.episodeItems) || [];
        var rows = [];
        for (var j = 0; j < eps.length; j++) {
            if (eps[j].videoUrl) rows.push({ name: eps[j].name || eps[j].title || "播放", url: msv_playUrlFor(eps[j].videoUrl), playerType: "system", customHeaders: msv_playHeaders() });
        }
        rows.sort(function (a, b) { return msv_avdbTierOf(b.name) - msv_avdbTierOf(a.name); });
        return rows;
    } catch (e) {
        return [];
    }
}

// ---------- JavTrailers 剧照/预告（自 3.6.8 同款栈移植，未改逻辑）----------
// 详情页剧照：MissAV 详情页本身没有剧照，剧照走 JavTrailers（DMM/MGStage 图库）。
// 预告：buildJavTrailersUrl(title) 取 javtrailers 预告 m3u8/mp4。

function msv_normalizeText(v) { return msv_cleanText(v); }


const msv_JAVTRAILERS_URL_CACHE = {};

const msv_JAVTRAILERS_URL_PROMISE_CACHE = {};

const msv_JAVTRAILERS_FETCH_TIMEOUT_MS = 1200;

const msv_JAVTRAILERS_MGSTAGE_PREFIXES = new Set(["ABF", "ABW", "JUFE", "MAAN", "PPT", "SIRO", "LUXU", "GANA", "ABP", "CHN"]);


function msv_parseJavCodeParts(title) {
    const raw = String(title || "").toUpperCase();
    const match = raw.match(/\b([A-Z0-9]+)-?(\d{2,5})\b/);
    if (!match) return null;
    const prefix = match[1];
    const prefixLower = prefix.toLowerCase();
    const number5 = match[2].padStart(5, "0");
    const numericContentPrefixMap = {
        WSA: "2",
        // FALENO 厂牌系列：Content ID 带数字前缀 1
        FSDSS: "1", FCDSS: "1", FNS: "1", FTHTD: "1",
        FALENO: "1", FGAN: "1", FSNF: "1", FLAV: "1",
        // MGStage/Prestige 系：Content ID 带数字前缀 118
        ABP: "118", CHN: "118",
        // SOD Create 系：Content ID 带数字前缀 1
        STARS: "1", STAR: "1", START: "1",
        // SOD Create 其他系列
        SODS: "1",
        // REbecca 系：Content ID 带前缀 h_346
        REBD: "h_346", REBDB: "h_346", GSHRB: "h_346"
    };
    const numericContentPrefix = numericContentPrefixMap[prefix] || "";
    return {
        prefix,
        prefixLower,
        number: match[2],
        number3: match[2].padStart(3, "0"),
        number5,
        code: `${numericContentPrefix}${prefixLower}${number5}`,
        plainCode: `${prefixLower}${number5}`
    };
}


function msv_buildJavTrailersFallbackUrl(title) {
    const parts = msv_parseJavCodeParts(title);
    if (!parts) return "";
    const first = parts.code[0];
    const folder = parts.code.slice(0, 3);
    return `https://media.javtrailers.com/hlsvideo/freepv/${first}/${folder}/${parts.code}/playlist.m3u8`;
}


function msv_isJavTrailersMgstageTitle(title) {
    const parts = msv_parseJavCodeParts(title);
    return !!parts && msv_JAVTRAILERS_MGSTAGE_PREFIXES.has(parts.prefix);
}


function msv_shouldFetchJavTrailersPage(title) {
    const parts = msv_parseJavCodeParts(title);
    if (!parts) return false;
    return msv_isJavTrailersMgstageTitle(title) || parts.prefix.includes("VR");
}


function msv_buildJavTrailersPageIds(title) {
    const parts = msv_parseJavCodeParts(title);
    if (!parts) return [];

    const ids = [];
    if (msv_JAVTRAILERS_MGSTAGE_PREFIXES.has(parts.prefix)) {
        ids.push(`118${parts.prefixLower}${parts.number5}`);
    }
    ids.push(parts.code);

    return ids.filter((id, index, arr) => id && arr.indexOf(id) === index);
}


function msv_extractJavTrailersMediaUrl(html) {
    if (!html || msv_isCloudflareChallengeHtml(html)) return "";
    const source = String(html);
    const mediaMatches = source.match(/https:\/\/media\.javtrailers\.com\/[^"'\\\s<]+?(?:\.m3u8|\.mp4)/g);
    if (mediaMatches && mediaMatches.length > 0) return mediaMatches[0];
    const mgstageMatches = source.match(/https:\/\/sample\.mgstage\.com\/[^"'\\\s<]+?\.mp4/g);
    if (mgstageMatches && mgstageMatches.length > 0) return mgstageMatches[0];
    const dmmMatches = source.match(/https:\/\/cc3001\.dmm\.co\.jp\/[^"'\\\s<]+?(?:\.m3u8|\.mp4)/g);
    return dmmMatches && dmmMatches.length > 0 ? dmmMatches[0] : "";
}


function msv_fetchJavTrailersPageUrl(pageId) {
    return Widget.http.get(`https://javtrailers.com/video/${pageId}`, { headers: msv_HEADERS })
        .then((res) => msv_extractJavTrailersMediaUrl(res.data))
        .catch(() => "");
}


async function msv_buildJavTrailersUrl(title) {
    const parts = msv_parseJavCodeParts(title);
    if (!parts) return "";
    if (Object.prototype.hasOwnProperty.call(msv_JAVTRAILERS_URL_CACHE, parts.code)) return msv_JAVTRAILERS_URL_CACHE[parts.code];

    const fallbackUrl = msv_buildJavTrailersFallbackUrl(title);
    const isMgstage = msv_isJavTrailersMgstageTitle(title);
    if (!msv_shouldFetchJavTrailersPage(title)) {
        msv_JAVTRAILERS_URL_CACHE[parts.code] = fallbackUrl;
        return fallbackUrl;
    }

    if (!msv_JAVTRAILERS_URL_PROMISE_CACHE[parts.code]) {
        const pageIds = msv_buildJavTrailersPageIds(title);
        msv_JAVTRAILERS_URL_PROMISE_CACHE[parts.code] = Promise.all(pageIds.map((pageId) => msv_fetchJavTrailersPageUrl(pageId)))
            .then((urls) => urls.find(Boolean) || (isMgstage ? "" : fallbackUrl))
            .then((url) => {
                if (url || !isMgstage) msv_JAVTRAILERS_URL_CACHE[parts.code] = url;
                return url;
            });
    }

    try {
        if (isMgstage) return await msv_JAVTRAILERS_URL_PROMISE_CACHE[parts.code];
        return await Promise.race([
            msv_JAVTRAILERS_URL_PROMISE_CACHE[parts.code],
            new Promise((resolve) => setTimeout(() => resolve(fallbackUrl), msv_JAVTRAILERS_FETCH_TIMEOUT_MS))
        ]);
    } catch (e) {
        return isMgstage ? "" : fallbackUrl;
    }
}


function msv_buildTrailerCoverUrl(title) {
    const parts = msv_parseJavCodeParts(title);
    if (!parts) return "";

    const mgstageCoverPrefixes = new Set(["ABF", "ABW", "JUFE", "SQTE"]);
    if (mgstageCoverPrefixes.has(parts.prefix)) {
        return `https://image.mgstage.com/images/prestige/${parts.prefixLower}/${parts.number3}/pb_e_${parts.prefixLower}-${parts.number3}.jpg`;
    }

    return `https://pics.dmm.co.jp/digital/video/${parts.code}/${parts.code}pl.jpg`;
}


const msv_JAVTRAILERS_GALLERY_HEADERS = {
    "User-Agent": msv_HEADERS["User-Agent"],
    "Accept": msv_HEADERS["Accept"],
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Referer": "https://javtrailers.com/",
    "Connection": "keep-alive"
};


function msv_resolveJavTrailersUrl(path) {
    if (!path) return "";
    if (path.startsWith("http")) return path;
    return `${JAVTRAILERS_GALLERY_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}


function msv_cleanDvdId(raw) {
    return msv_normalizeText(raw)
        .replace(/-UNCENSORED-LEAK$/i, "")
        .replace(/-CHINESE-SUBTITLE$/i, "")
        .replace(/_UNCENSORED_LEAK$/i, "")
        .replace(/_CHINESE_SUBTITLE$/i, "")
        .replace(/\s+/g, "")
        .trim();
}


function msv_extractDvdIdFromMissAv($, link) {
    let dvdId = "";
    const labels = ["番号", "品番", "DVD ID"].map(l => msv_normalizeText(l).replace(/[：:]/g, "").trim());
    $('.text-secondary').each((_, el) => {
        if (dvdId) return;
        const $row = $(el);
        const label = msv_normalizeText($row.find('span').first().text()).replace(/[：:]/g, "").trim();
        if (labels.includes(label)) {
            const text = msv_normalizeText($row.find("span.font-medium").first().text());
            if (text) dvdId = text;
        }
    });
    if (!dvdId) {
        const slug = String(link || "").split("?")[0].split("/").filter(Boolean).pop() || "";
        dvdId = slug;
    }
    return msv_cleanDvdId(dvdId);
}


function msv_normalizeDvdIdForSearch(dvdId) {
    const clean = msv_cleanDvdId(dvdId).toUpperCase();
    const m = clean.match(/^([A-Z]+)[-_ ]*0*(\d+)$/);
    if (m) return `${m[1].toLowerCase()}-${parseInt(m[2], 10)}`;
    return clean.replace(/_/g, "-").replace(/\s+/g, "-").toLowerCase();
}


function msv_normalizeDvdIdForCompare(dvdId) {
    const clean = msv_cleanDvdId(dvdId).toUpperCase();
    const m = clean.match(/([A-Z]+)[-_ ]*0*(\d+)/);
    if (m) return `${m[1]}${parseInt(m[2], 10)}`;
    return clean.replace(/[^A-Z0-9]/g, "");
}


function msv_buildDmmContentIdFromDvdId(dvdId) {
    const clean = msv_cleanDvdId(dvdId).toLowerCase();
    const m = clean.match(/^([a-z]+)[-_ ]*0*(\d+)$/i);
    if (!m) return clean.replace(/[^a-z0-9]/gi, "");
    const prefix = m[1].toLowerCase();
    const number = String(parseInt(m[2], 10)).padStart(5, "0");
    return `${prefix}${number}`;
}


function msv_buildDmmGallery(contentId, count = 10) {
    const id = String(contentId || "").toLowerCase().trim();
    if (!id) return [];
    const results = [];
    for (let i = 1; i <= count; i++) {
        results.push(`https://pics.dmm.co.jp/digital/video/${id}/${id}jp-${i}.jpg`);
    }
    return results;
}


function msv_buildMgstageGalleryFromDvdId(dvdId, count = 10) {
    const clean = msv_cleanDvdId(dvdId).toLowerCase();
    const m = clean.match(/^([a-z]+)[-_ ]*0*(\d+)$/i);
    if (!m) return [];
    const prefix = m[1].toLowerCase();
    const number = String(parseInt(m[2], 10));
    const dvdDash = `${prefix}-${number}`;
    const results = [];
    for (let i = 1; i <= count; i++) {
        results.push(`https://image.mgstage.com/images/prestige/${prefix}/${number}/cap_e_${i}_${dvdDash}.jpg`);
    }
    return results;
}


function msv_buildMgstageGalleryFromHtmlOrDvdId(html, dvdId, count = 10) {
    const raw = String(html || "")
        .replace(/\\\//g, "/")
        .replace(/&amp;/g, "&")
        .replace(/\\u002F/g, "/");
    const urls = [];
    const seen = new Set();
    const pushUrl = (url) => {
        const clean = msv_normalizeImageUrl(url);
        if (!clean || seen.has(clean)) return;
        seen.add(clean);
        urls.push(clean);
    };
    const coverMatch = raw.match(/https?:\/\/image\.mgstage\.com\/images\/([^"'\\\s<>]+?)\/([a-z]+)\/(\d+)\/pf_o\d+_([a-z]+-\d+)\.(?:jpg|jpeg|webp|png)/i);
    if (coverMatch) {
        const maker = coverMatch[1];
        const prefix = coverMatch[2].toLowerCase();
        const number = coverMatch[3];
        const dvdDash = coverMatch[4].toLowerCase();
        for (let i = 1; i <= count; i++) {
            pushUrl(`https://image.mgstage.com/images/${maker}/${prefix}/${number}/cap_e_${i}_${dvdDash}.jpg`);
        }
        return urls;
    }
    return msv_buildMgstageGalleryFromDvdId(dvdId, count);
}


function msv_extractCompareIdsFromText(text) {
    const raw = String(text || "");
    const ids = [];
    const seen = new Set();
    const patterns = [
        /([a-z]{2,12})[-_\s\/]*0*(\d{2,6})/gi,
        /(\d+)([a-z]{2,12})0*(\d{2,6})/gi
    ];
    patterns.forEach((pattern) => {
        let match;
        while ((match = pattern.exec(raw)) !== null) {
            let prefix = "", num = "";
            if (match.length === 3) { prefix = match[1]; num = match[2]; }
            else if (match.length === 4) { prefix = match[2]; num = match[3]; }
            if (!prefix || !num) continue;
            const id = `${prefix.toUpperCase()}${parseInt(num, 10)}`;
            if (!seen.has(id)) { seen.add(id); ids.push(id); }
        }
    });
    return ids;
}


function msv_imageUrlMatchesDvd(url, dvdId, contentId) {
    const target = msv_normalizeDvdIdForCompare(dvdId);
    const contentCompare = msv_normalizeDvdIdForCompare(contentId);
    const candidates = msv_extractCompareIdsFromText(url);
    if (!target && !contentCompare) return true;
    return candidates.some((candidate) => {
        return (
            candidate === target ||
            candidate === contentCompare ||
            target.includes(candidate) ||
            candidate.includes(target) ||
            contentCompare.includes(candidate) ||
            candidate.includes(contentCompare)
        );
    });
}


function msv_normalizeImageUrl(url) {
    if (!url) return "";
    let clean = String(url)
        .replace(/\\\//g, "/")
        .replace(/&amp;/g, "&")
        .trim();
    if (!clean || clean.startsWith("data:")) return "";
    if (clean.startsWith("//")) clean = `https:${clean}`;
    return msv_resolveJavTrailersUrl(clean);
}


function msv_sortGalleryUrls(urls) {
    return urls.sort((a, b) => {
        const getIndex = (url) => {
            const patterns = [
                /jp-(\d+)\./i,
                /cap_e_(\d+)_/i,
                /cap_e_(\d+)\./i,
                /cap_(\d+)_/i,
                /-(\d+)\.(?:jpg|jpeg|webp|png)/i
            ];
            for (const pattern of patterns) {
                const m = url.match(pattern);
                if (m && m[1]) return parseInt(m[1], 10);
            }
            return 9999;
        };
        return getIndex(a) - getIndex(b);
    });
}


function msv_extractGalleryImagesFromSwiper($, dvdId, contentId) {
    const urls = [];
    const seen = new Set();
    const pushUrl = (url) => {
        const clean = msv_normalizeImageUrl(url);
        if (!clean || seen.has(clean)) return;
        if (!msv_imageUrlMatchesDvd(clean, dvdId, contentId)) return;
        seen.add(clean);
        urls.push(clean);
    };
    $(".swiper-wrapper .swiper-slide.image-container img, .swiper-wrapper .swiper-slide img").each((_, el) => {
        const $img = $(el);
        pushUrl($img.attr("src") || "");
        pushUrl($img.attr("data-src") || "");
        pushUrl($img.attr("data-original") || "");
        pushUrl($img.attr("data-lazy") || "");
    });
    return msv_sortGalleryUrls(urls);
}


function msv_extractGalleryImagesFromRawHtml(html, dvdId, contentId) {
    const normalized = String(html || "")
        .replace(/\\\//g, "/")
        .replace(/&amp;/g, "&")
        .replace(/\\u002F/g, "/");
    const urls = [];
    const seen = new Set();
    const pushUrl = (url) => {
        const clean = msv_normalizeImageUrl(url);
        if (!clean || seen.has(clean)) return;
        if (!msv_imageUrlMatchesDvd(clean, dvdId, contentId)) return;
        seen.add(clean);
        urls.push(clean);
    };
    const patterns = [
        /https?:\/\/pics\.dmm\.co\.jp\/digital\/video\/[^"'\\\s<>]+?\/[^"'\\\s<>]+?jp-\d+\.(?:jpg|jpeg|webp|png)/gi,
        /https?:\/\/image\.mgstage\.com\/images\/[^"'\\\s<>]+?\/cap_e_\d+_[^"'\\\s<>]+?\.(?:jpg|jpeg|webp|png)/gi,
        /https?:\/\/image\.mgstage\.com\/images\/[^"'\\\s<>]+?\/pf_o\d+_[^"'\\\s<>]+?\.(?:jpg|jpeg|webp|png)/gi,
        /src=["']([^"']*cap_e_\d+_[^"']+\.(?:jpg|jpeg|webp|png))["']/gi,
        /src=["']([^"']*pf_o\d+_[^"']+\.(?:jpg|jpeg|webp|png))["']/gi,
        /src=["']([^"']*jp-\d+\.(?:jpg|jpeg|webp|png))["']/gi
    ];
    patterns.forEach((pattern) => {
        let match;
        while ((match = pattern.exec(normalized)) !== null) {
            pushUrl(match[1] || match[0]);
        }
    });
    return msv_sortGalleryUrls(urls);
}


function msv_isMgstageCoverOnlyImage(url) {
    return /image\.mgstage\.com\/images\/.+?\/pf_o\d+_/i.test(String(url || ""));
}


function msv_isLikelyDmmContentId(contentId) {
    const id = String(contentId || "").toLowerCase().trim();
    return /^(?:\d+)?[a-z]+0\d{4,5}$/i.test(id);
}


function msv_isDmmSourceHtml(html) {
    const raw = String(html || "").toLowerCase();
    return raw.includes("pics.dmm.co.jp") || raw.includes("al.fanza.co.jp") || raw.includes("fanza");
}


function msv_isMgstageSourceHtml(html) {
    const raw = String(html || "").toLowerCase();
    return raw.includes("image.mgstage.com") || raw.includes("mgstage.nihonjav.com") || raw.includes("mgstage");
}


function msv_extractDmmGalleryFromHtml(html, contentId, dvdId) {
    const $ = Widget.html.load(html);
    const swiperImages = msv_extractGalleryImagesFromSwiper($, dvdId, contentId);
    if (swiperImages.length) return swiperImages;
    const rawImages = msv_extractGalleryImagesFromRawHtml(html, dvdId, contentId);
    const isMgstage = msv_isMgstageSourceHtml(html);
    const rawHasRealGallery = rawImages.some((url) => {
        if (msv_isMgstageCoverOnlyImage(url)) return false;
        return /cap_e_\d+_/i.test(url) || /jp-\d+\./i.test(url);
    });
    if (rawImages.length && (!isMgstage || rawHasRealGallery)) return rawImages;
    const finalId = String(contentId || "").toLowerCase().trim();
    if (msv_isDmmSourceHtml(html) && msv_isLikelyDmmContentId(finalId)) return msv_buildDmmGallery(finalId, 10);
    if (isMgstage) return msv_buildMgstageGalleryFromHtmlOrDvdId(html, dvdId, 10);
    return [];
}


function msv_buildDmmBackdropFromContentId(contentId) {
    const id = String(contentId || "").toLowerCase().trim();
    if (!id) return "";
    return `https://pics.dmm.co.jp/digital/video/${id}/${id}pl.jpg`;
}


function msv_buildMgstageBackdropFromDvdId(dvdId, maker = "prestige") {
    const clean = msv_cleanDvdId(dvdId).toLowerCase();
    const m = clean.match(/^([a-z]+)[-_ ]*0*(\d+)$/i);
    if (!m) return "";
    const prefix = m[1].toLowerCase();
    const number = String(parseInt(m[2], 10));
    const dvdDash = `${prefix}-${number}`;
    return `https://image.mgstage.com/images/${maker}/${prefix}/${number}/pb_e_${dvdDash}.jpg`;
}


function msv_extractJavTrailersBackdropPath($, html, contentId, dvdId) {
    const raw = String(html || "")
        .replace(/\\\//g, "/")
        .replace(/&amp;/g, "&")
        .replace(/\\u002F/g, "/");
    const mgstagePbMatch = raw.match(/https?:\/\/image\.mgstage\.com\/images\/[^"'\\\s<>]+?\/pb_e_[^"'\\\s<>]+?\.(?:jpg|jpeg|webp|png)/i);
    if (mgstagePbMatch && mgstagePbMatch[0]) return msv_normalizeImageUrl(mgstagePbMatch[0]);
    const dmmPlMatch = raw.match(/https?:\/\/pics\.dmm\.co\.jp\/digital\/video\/[^"'\\\s<>]+?\/[^"'\\\s<>]+?pl\.(?:jpg|jpeg|webp|png)/i);
    if (dmmPlMatch && dmmPlMatch[0]) return msv_normalizeImageUrl(dmmPlMatch[0]);
    const mgstagePfMatch = raw.match(/https?:\/\/image\.mgstage\.com\/images\/([^"'\\\s<>]+?)\/([a-z]+)\/(\d+)\/pf_o\d+_([a-z]+-\d+)\.(?:jpg|jpeg|webp|png)/i);
    if (mgstagePfMatch) {
        const maker = mgstagePfMatch[1], prefix = mgstagePfMatch[2].toLowerCase(), number = mgstagePfMatch[3], dvdDash = mgstagePfMatch[4].toLowerCase();
        return `https://image.mgstage.com/images/${maker}/${prefix}/${number}/pb_e_${dvdDash}.jpg`;
    }
    const dvdClean = msv_cleanDvdId(dvdId).toLowerCase();
    const dvdPrefixMatch = dvdClean.match(/^([a-z]+)[-_ ]*0*(\d+)$/i);
    const dvdPrefix = dvdPrefixMatch ? dvdPrefixMatch[1].toLowerCase() : "";
    if (dvdPrefix === "abf") {
        const mgstageBackdrop = msv_buildMgstageBackdropFromDvdId(dvdId, "prestige");
        if (mgstageBackdrop) return mgstageBackdrop;
    }
    const finalId = String(contentId || "").toLowerCase().trim();
    if (msv_isLikelyDmmContentId(finalId)) return msv_buildDmmBackdropFromContentId(finalId);
    return "";
}


function msv_scoreJavTrailersSearchResult($, $a, targetCompareId) {
    const href = msv_resolveJavTrailersUrl($a.attr("href") || "");
    const text = msv_normalizeText($a.text());
    const nearbyText = msv_normalizeText($a.closest("div,li,article,section").text());
    const slug = href.split("/").filter(Boolean).pop() || "";
    const candidates = [text, nearbyText, slug];
    let bestScore = 0;
    candidates.forEach((candidate) => {
        const compare = msv_normalizeDvdIdForCompare(candidate);
        if (!compare) return;

        // 只接受严格番号匹配，避免 IPZZ-014 误命中 IPZZ-149、
        // IPZZ-008 误命中 IPZZ-828 这类前缀包含错误。
        if (compare === targetCompareId) {
            bestScore = Math.max(bestScore, 100);
        }
    });
    if (href.includes("/video/")) bestScore += 10;
    return { href, slug, contentId: slug.toLowerCase(), score: bestScore };
}


async function msv_findJavTrailersDetailUrl(dvdId) {
    const searchKeyword = msv_normalizeDvdIdForSearch(dvdId);
    const targetCompareId = msv_normalizeDvdIdForCompare(dvdId);
    if (!searchKeyword || !targetCompareId) return "";
    const searchUrl = `${JAVTRAILERS_GALLERY_BASE_URL}/search/${encodeURIComponent(searchKeyword)}`;
    try {
        const res = await Widget.http.get(searchUrl, { headers: msv_JAVTRAILERS_GALLERY_HEADERS, timeout: 2500 });
        const html = res.data || "";
        const $ = Widget.html.load(html);
        const candidates = [];
        $('a[href*="/video/"]').each((_, el) => {
            const $a = $(el);
            const result = msv_scoreJavTrailersSearchResult($, $a, targetCompareId);
            if (result.href) candidates.push(result);
        });
        candidates.sort((a, b) => b.score - a.score);
        if (candidates.length && candidates[0].score >= 60) return candidates[0].href;
        const directPattern = /href=["']([^"']*\/video\/([a-z0-9_]+)[^"']*)["']/gi;
        let match;
        while ((match = directPattern.exec(html)) !== null) {
            const href = msv_resolveJavTrailersUrl(match[1]), slug = match[2] || "";
            if (msv_normalizeDvdIdForCompare(slug) === targetCompareId) return href;
        }
        return "";
    } catch (e) {
        console.log(`[JavTrailers] search failed: ${e.message}`);
        return "";
    }
}


function msv_extractJavTrailersContentId($, html, detailUrl) {
    const text = msv_normalizeText($("body").text());
    const urlMatch = String(detailUrl || "").match(/\/video\/([a-z0-9_]+)/i);
    if (urlMatch && urlMatch[1]) return urlMatch[1].toLowerCase();
    const contentIdMatch = text.match(/Content\s*ID\s*:?\s*([a-z0-9_]+)/i);
    if (contentIdMatch && contentIdMatch[1]) return contentIdMatch[1].toLowerCase();
    const imageMatch = String(html || "").match(/pics\.dmm\.co\.jp\/digital\/video\/([a-z0-9_]+)\//i);
    if (imageMatch && imageMatch[1]) return imageMatch[1].toLowerCase();
    return "";
}


async function msv_fetchJavTrailersMeta(dvdId) {
    const empty = { detailUrl: "", contentId: "", backdropPath: "", backdropPaths: [], trailers: [] };
    if (!dvdId) return empty;

    const buildFallbackBackdropPath = (contentId, dvdId) => {
        const dvdClean = msv_cleanDvdId(dvdId).toLowerCase();
        const dvdPrefixMatch = dvdClean.match(/^([a-z]+)[-_ ]*0*(\d+)$/i);
        const dvdPrefix = dvdPrefixMatch ? dvdPrefixMatch[1].toLowerCase() : "";
        if (dvdPrefix === "abf") {
            const mgstageBackdrop = msv_buildMgstageBackdropFromDvdId(dvdId, "prestige");
            if (mgstageBackdrop) return mgstageBackdrop;
        }
        const finalId = String(contentId || "").toLowerCase().trim();
        if (msv_isLikelyDmmContentId(finalId)) return msv_buildDmmBackdropFromContentId(finalId);
        return "";
    };

    try {
        const detailUrl = await msv_findJavTrailersDetailUrl(dvdId);
        if (!detailUrl) {
            const expectedContentId = msv_buildDmmContentIdFromDvdId(dvdId);
            const fallbackBackdropPath =
                buildFallbackBackdropPath(expectedContentId, dvdId) ||
                msv_buildDmmBackdropFromContentId(expectedContentId);

            const fallbackBackdropPaths = msv_isLikelyDmmContentId(expectedContentId)
                ? msv_buildDmmGallery(expectedContentId, 10)
                : [];

            return {
                detailUrl: "",
                contentId: expectedContentId || "",
                backdropPath: fallbackBackdropPath || "",
                backdropPaths: fallbackBackdropPaths,
                trailers: []
            };
        }
        const res = await Widget.http.get(detailUrl, {
            headers: { ...JAVTRAILERS_GALLERY_HEADERS, "Referer": `${JAVTRAILERS_GALLERY_BASE_URL}/` },
            timeout: 2500
        });
        const html = res.data || "";
        const $ = Widget.html.load(html);
        const contentId = msv_extractJavTrailersContentId($, html, detailUrl);
        const expectedContentId = msv_buildDmmContentIdFromDvdId(dvdId);

        // JavTrailers 搜索可能把 IPZZ-014 误命中成 IPZZ-149，
        // 或把 IPZZ-008 误命中成 IPZZ-828。
        // 如果详情页 contentId 和当前 dvdId 推导出的 contentId 不一致，
        // 就不要继续信任这个 JavTrailers 页面，直接回退到当前番号自己的图。
        // 注意：ABF-123 在 JavTrailers 上 contentId=118abf00123（带存储前缀），
        // 而 buildDmmContentIdFromDvdId 返回 abf00123，所以要去掉前缀再比较。
        const stripStoragePrefix = (s) => String(s || "").toLowerCase().replace(/^\d+/, "");
        const dvdCleanPrefixM = msv_cleanDvdId(dvdId).match(/^([a-z]+)/i);
        const dvdCleanPrefix = dvdCleanPrefixM ? dvdCleanPrefixM[1].toLowerCase() : "";
        if (
            contentId &&
            expectedContentId &&
            stripStoragePrefix(contentId) !== stripStoragePrefix(expectedContentId)
        ) {
            const expectedContentIdClean = expectedContentId.toLowerCase().trim();
            const isMgstageFallback = dvdCleanPrefix && msv_JAVTRAILERS_MGSTAGE_PREFIXES.has(dvdCleanPrefix.toUpperCase());

            const fallbackBackdropPath = isMgstageFallback
                ? msv_buildMgstageBackdropFromDvdId(dvdId, "prestige")
                : msv_buildDmmBackdropFromContentId(expectedContentIdClean);

            const fallbackBackdropPaths = isMgstageFallback
                ? msv_buildMgstageGalleryFromDvdId(dvdId, 10)
                : msv_isLikelyDmmContentId(expectedContentIdClean)
                    ? msv_buildDmmGallery(expectedContentIdClean, 10)
                    : [];

            return {
                detailUrl: "",
                contentId: expectedContentId,
                backdropPath: fallbackBackdropPath || "",
                backdropPaths: fallbackBackdropPaths,
                trailers: []
            };
        }

        let backdropPath = msv_extractJavTrailersBackdropPath($, html, contentId, dvdId);
        if (!backdropPath) backdropPath = buildFallbackBackdropPath(contentId, dvdId);

        const backdropPaths = msv_extractDmmGalleryFromHtml(html, contentId, dvdId);

        return {
            detailUrl,
            contentId,
            backdropPath,
            backdropPaths,
            trailers: []
        };
    } catch (e) {
        console.log(`[JavTrailers] detail failed: ${e.message}`);
        const fallbackBackdropPath = buildFallbackBackdropPath("", dvdId);
        if (fallbackBackdropPath) return { detailUrl: "", contentId: "", backdropPath: fallbackBackdropPath, backdropPaths: [], trailers: [] };
        return empty;
    }
}


var jtf_HOST = "https://javtiful.com";

var jtf_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";


function jtf_t(v) {
  return String(v == null ? "" : v).trim();
}


function jtf_cleanText(s) {
  return jtf_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}


function jtf_firstMatch(text, re, idx) {
  var m = String(text || "").match(re);
  return m ? jtf_t(m[idx || 1] || "") : "";
}


function jtf_absUrl(url) {
  url = jtf_t(url);
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.charAt(0) === "/") return jtf_HOST + url;
  return jtf_HOST + "/" + url;
}


function jtf_pageHeaders(referer) {
  return {
    "User-Agent": jtf_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || jtf_HOST + "/"
  };
}


async function jtf_getText(url, referer) {
  var res = await Widget.http.get(url, { headers: jtf_pageHeaders(referer) });
  var body = res && res.data != null ? String(res.data) : "";
  if (!body) throw new Error("空回应");
  return body;
}


function jtf_imgOf(block) {
  var clean = block.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  var tagRe = /<img[^>]*>/gi;
  var tagM;
  while ((tagM = tagRe.exec(clean))) {
    var tag = tagM[0];
    var dm = tag.match(/data-[a-z0-9\-]*lazy-src\s*=\s*"([^"]+)"/i)
      || tag.match(/data-src\s*=\s*"([^"]+)"/i)
      || tag.match(/data-original\s*=\s*"([^"]+)"/i);
    if (dm && dm[1] && !/placeholder/i.test(dm[1]) && dm[1].indexOf("data:image") !== 0) {
      return dm[1].charAt(0) === "/" ? jtf_HOST + dm[1] : dm[1];
    }
    var sm = tag.match(/src\s*=\s*"([^"]+)"/i);
    if (sm && sm[1] && !/placeholder/i.test(sm[1]) && sm[1].indexOf("data:image") !== 0) {
      return sm[1].charAt(0) === "/" ? jtf_HOST + sm[1] : sm[1];
    }
  }
  return "";
}


function jtf_parseCards(html) {
  var items = [];
  var seen = {};
  var re = /<a[^>]*href="(\/video\/\d+\/[^"]+)"[^>]*>([\s\S]{0,1200}?)<\/a>/gi;
  var m;
  while ((m = re.exec(html))) {
    var href = m[1];
    if (seen[href]) continue;
    seen[href] = 1;
    var inner = m[2];
    var title = "";
    var am = inner.match(/<img[^>]*alt="([^"]+)"/i);
    if (am) title = jtf_cleanText(am[1]).replace(/^Thumbnail for\s+/i, "");
    if (!title) title = jtf_cleanText(inner);
    if (!title || title.length < 2) continue;
    var url = jtf_absUrl(href);
    var cover = jtf_imgOf(inner);
    items.push({
      id: url,
      type: "url",
      title: title,
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      link: url,
      description: "",
      mediaType: "movie"
    });
    if (items.length >= 60) break;
  }
  return items;
}


function jtf_listOrMsg(html, url) {
  if (!html) return [{ id: "empty", type: "url", title: "空页面" }];
  var list = jtf_parseCards(html);
  return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关内容", description: "URL: " + url }];
}


function jtf_listUrl(cat, page) {
  page = Math.max(1, parseInt(page, 10) || 1);
  cat = jtf_t(cat) || "/category/amateur/";
  var base = jtf_HOST + "/" + cat.replace(/^\/+/, "").replace(/\/+$/, "");
  return page === 1 ? base + "/" : base + "/?page=" + page;
}


async function jtf_loadList(params) {
  params = params || {};
  var taxId = jtf_t(params.peopleId || params.genreId || params.url || params.link || "");
  if (taxId && (jtf_TAX_ACTRESS_RE.test(taxId) || jtf_TAX_GENRE_RE.test(taxId))) {
    try { var td = await jtf_taxRoute(taxId); return td.relatedItems || []; } catch (e) { return []; }
  }
  var page = parseInt(params.page, 10) || 1;
  var cat = String(params.path || params.cat || "/category/amateur/");
  var url = jtf_listUrl(cat, page);
  try {
    var html = await jtf_getText(url, jtf_HOST + "/");
    return jtf_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}


function jtf_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jtf_search(params) {
  params = params || {};
  var wd = jtf_pickKeyword(params);
  var page = parseInt(params.page, 10) || 1;
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  var url = jtf_HOST + "/search?q=" + encodeURIComponent(wd) + (page > 1 ? "&page=" + page : "");
  try {
    var html = await jtf_getText(url, jtf_HOST + "/");
    return jtf_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}

// POST（带守卫）：运行时无 post 方法时返回空，调用方按失败降级

async function jtf_httpPostRaw(url, bodyText, headers) {
  try {
    if (typeof Widget.http.post === "function") {
      var res = await Widget.http.post(url, bodyText, { headers: headers });
      if (res && res.data != null) return res.data;
      if (typeof res === "string") return res;
    }
  } catch (e) { /* 降级 */ }
  return null;
}

// POST 全量版：回 {status, data}（409 续票判定要用 status）
async function jtf_httpPostFull(url, bodyText, headers) {
  try {
    if (typeof Widget.http.post === "function") {
      var res = await Widget.http.post(url, bodyText, { headers: headers });
      if (res && typeof res === "object") return { status: res.status || 0, data: res.data != null ? res.data : "" };
      if (typeof res === "string") return { status: 0, data: res };
    }
  } catch (e) { /* 降级 */ }
  return { status: 0, data: null };
}

// 探活：手动跟 302，Range 探首字节判真媒体；探不过不丢弃地址。
async function jtf_probeMedia(url, referer) {
  var cur = jtf_t(url);
  for (var hop = 0; hop < 4; hop++) {
    var res = null;
    try {
      res = await Widget.http.get(cur, { headers: { "User-Agent": jtf_UA, "Referer": referer || jtf_HOST + "/", "Range": "bytes=0-2047", "Accept": "*/*" } });
    } catch (e) { return { ok: false, finalUrl: cur }; }
    if (!res) return { ok: false, finalUrl: cur };
    var status = res.status || 0;
    var hdrs = res.headers || {};
    var loc = hdrs.location || hdrs.Location || "";
    if (status >= 300 && status < 400 && loc) { cur = jtf_absUrl(loc); continue; }
    var data = res.data != null ? String(res.data) : "";
    var ct = String(hdrs["content-type"] || hdrs["Content-Type"] || "").toLowerCase();
    var magic = data.slice(4, 8) === "ftyp" || data.indexOf("#EXTM3U") === 0 || data.charCodeAt(0) === 0x47;
    var okStatus = status === 200 || status === 206 || status === 0;
    var okType = /video|mpegurl|octet-stream/.test(ct) || magic;
    if (okStatus && okType && data.length > 16) return { ok: true, finalUrl: cur };
    return { ok: false, finalUrl: cur };
  }
  return { ok: false, finalUrl: cur };
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----

var jtf_TAX_ACTRESS_RE = /\/actress(?:es)?\/|\/actors?\/|\/star\/|\/stars\/|\/performer\/|\/models?\/|\/pornstars?\/|\/idols?\//i;

var jtf_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|category)\//i;

var jtf_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|category|actress(es)?|actors?|stars?|star|performers?|models?|pornstars?|makers?|labels?|studios?|all|全部|分类|演员|标签|女优|题材|片商)$/i;


function jtf_taxRealWorks(works) {
  var out = [];
  for (var i = 0; i < works.length; i++) {
    var w = works[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip" && w.id !== "supjav-diag-parse" && String(w.id || "").indexOf("supjav-diag") !== 0) out.push(w);
  }
  return out;
}


function jtf_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jtf_HOST || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jtf_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jtf_absUrl(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var after = abs.split(/\/actress(?:es)?\/|\/actors?\/|\/star\/|\/stars\/|\/performer\/|\/models?\/|\/pornstars?\/|\/idols?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/category\/|\/labels?\/|\/makers?\/|\/studios?\//i)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (jtf_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      if (peoples.length < 20) peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (jtf_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      if (genreItems.length < 20) genreItems.push({ id: abs, title: name, link: abs });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}

// v1.0.4：slug 转可读名（shiromine-miu -> shiromine miu）；裸名先试女优页、再试分类页、最后搜索。

function jtf_taxPretty(slug) {
  var s = String(slug || "");
  try { s = decodeURIComponent(s); } catch (e) {}
  return s.replace(/-/g, " ").replace(/_/g, " ").trim();
}

async function jtf_taxBareName(name) {
  var slug = String(name || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  var tries = [];
  if (slug) { tries.push("/actress/" + slug); tries.push("/category/" + slug); }
  for (var i = 0; i < tries.length; i++) {
    try {
      var w = await jtf_loadList({ path: tries[i], page: 1 });
      if (Array.isArray(w)) {
        var real = jtf_taxRealWorks(w);
        if (real.length) {
          return { id: jtf_HOST + tries[i] + "/", type: "detail", mediaType: "movie", title: name, link: jtf_HOST + tries[i] + "/", description: "演员/分类 · 共 " + real.length + " 部作品", videoUrl: "", childItems: [], relatedItems: real };
        }
      }
    } catch (e) {}
  }
  var sw = [];
  try { sw = await jtf_search({ keyword: name, page: 1 }); } catch (e2) { sw = []; }
  if (!Array.isArray(sw)) sw = [];
  var sreal = jtf_taxRealWorks(sw);
  return { id: "search:" + name, type: "detail", mediaType: "movie", title: name, link: "search:" + name, description: "搜索 · 共 " + sreal.length + " 部作品", videoUrl: "", childItems: [], relatedItems: sreal.length ? sreal : sw };
}

async function jtf_taxRoute(url) {
  var isActress = jtf_TAX_ACTRESS_RE.test(url);
  var slug = "";
  try { slug = decodeURIComponent((String(url).split("?")[0].split("#")[0].replace(/\/+$/, "").split("/").pop() || "")); } catch (_) { slug = ""; }
  var taxPath = String(url).replace(/^https?:\/\/[^/]+\//, "");
  var works = [];
  try {
    works = await jtf_loadList({ path: "/" + taxPath, page: 1 });
  } catch (_) { works = []; }
  if (!Array.isArray(works)) works = [];
  var realWorks = jtf_taxRealWorks(works);
  if (!realWorks.length && slug) {
    try {
      var sw = await jtf_search({ keyword: slug.replace(/-/g, " ") });
      if (Array.isArray(sw)) { works = sw; realWorks = jtf_taxRealWorks(sw); }
    } catch (_) {}
  }
  return {
    id: url,
    type: "detail",
    mediaType: "movie",
    title: jtf_taxPretty(slug) || (isActress ? "演员" : "分类"),
    link: url,
    description: (isActress ? "演员" : "分类") + " · 共 " + realWorks.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: realWorks.length ? realWorks : works
  };
}


async function jtf_loadDetail(link) {
  try {
    var rawIn = jtf_unwrapLink(link) || String(link || "");
    if (rawIn && rawIn.indexOf("http") !== 0 && rawIn.indexOf("/") < 0 && rawIn.indexOf(":") < 0) {
      return await jtf_taxBareName(rawIn);
    }
    var url = rawIn;
    if (!/^https?:\/\//i.test(url)) url = jtf_absUrl(url);
    if (jtf_TAX_ACTRESS_RE.test(url) || jtf_TAX_GENRE_RE.test(url)) {
      return await jtf_taxRoute(url);
    }
    if (!url) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    var html = await jtf_getText(url, jtf_HOST + "/");
    var title = jtf_firstMatch(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
      || jtf_cleanText(jtf_firstMatch(html, /<h1[^>]*>([\s\S]{0,300}?)<\/h1>/i))
      || "Javtiful";
    var cover = jtf_firstMatch(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    var pb = html.match(/"playback"\s*:\s*\{([^}]*)\}/i);
    var pbScope = pb ? pb[1] : html;
    var epM = pbScope.match(/"endpoint"\s*:\s*"([^"]+)"/i);
    var videoUrl = "";
    var quals = [];
    var fbUrl = "";
    var referer = jtf_firstMatch(html, /"embedUrl"\s*:\s*"([^"]+)"/i) || url;
    if (epM) {
      var endpoint = jtf_absUrl(epM[1]);
      var tkM = pbScope.match(/"ticket"\s*:\s*"([^"]+)"/i);
      var ticket = tkM ? tkM[1] : "";
      var postHeaders = {
        "User-Agent": jtf_UA,
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "Accept": "application/json",
        "X-Requested-With": "XMLHttpRequest",
        "Referer": referer
      };
      var postSources = async function (ep, tk, failedToken) {
        var body = tk ? "ticket=" + encodeURIComponent(tk) : "";
        if (failedToken) body += (body ? "&" : "") + "failedMedia=" + encodeURIComponent(failedToken);
        var r = await jtf_httpPostFull(ep, body, postHeaders);
        var jj = null;
        try { jj = typeof r.data === "string" ? JSON.parse(r.data) : r.data; } catch (e) { jj = null; }
        return { status: r.status, j: jj };
      };
      var first = await postSources(endpoint, ticket, "");
      var j = first.j;
      if (j && j.renewTicket) {
        if (ticket) ticket = String(j.renewTicket);
        else endpoint = jtf_HOST + "/playback/token=" + encodeURIComponent(String(j.renewTicket));
        var second = await postSources(endpoint, ticket, "");
        j = second.j;
      }
      if (j && j.success && j.sources && j.sources.length) {
        var seenSrc = {};
        for (var i = 0; i < j.sources.length; i++) {
          var s = j.sources[i];
          if (!s) continue;
          if (s.fallbackSrc && !fbUrl) fbUrl = jtf_absUrl(s.fallbackSrc);
          if (!s.src) continue;
          var cand = jtf_absUrl(s.src);
          if (seenSrc[cand]) continue;
          seenSrc[cand] = 1;
          var h = parseInt(s.size, 10) || 0;
          if (!h) { var lm = String(s.src).match(/\/(\d+)p\//); h = lm ? parseInt(lm[1], 10) : 0; }
          var label = h ? (h + "p") : (jtf_t(s.label) || "正片");
          var play = cand;
          var pr = await jtf_probeMedia(cand, referer);
          if (pr.ok) play = pr.finalUrl;
          else if (s.wafAliasRetry || s.retryCdnOrigin) {
            var tokM = cand.match(/\/playback\/token=([0-9a-f]+)/i);
            if (tokM) {
              var rr = await postSources(endpoint, ticket, tokM[1]);
              if (rr.j && rr.j.success && rr.j.retrySrc) {
                var retryUrl = jtf_absUrl(rr.j.retrySrc);
                var pr2 = await jtf_probeMedia(retryUrl, referer);
                play = pr2.ok ? pr2.finalUrl : retryUrl;
              }
            }
          }
          quals.push({ name: label, h: h, url: play });
        }
        quals.sort(function (a, b) { return b.h - a.h; });
        if (quals.length) videoUrl = quals[0].url;
        else if (fbUrl) { videoUrl = fbUrl; quals.push({ name: "正片", h: 0, url: fbUrl }); }
      }
    }
    if (!videoUrl) {
      return { id: url, type: "url", title: title, description: "未找到播放地址" };
    }
    var eps = [];
    var sEps = [];
    var items = [];
    for (var qi = 0; qi < quals.length; qi++) {
      eps.push({ name: quals[qi].name, link: quals[qi].url });
      sEps.push({ title: quals[qi].name, videoUrl: quals[qi].url, episodeNumber: qi + 1 });
      items.push({ id: quals[qi].url, type: "url", title: title + " " + quals[qi].name, name: quals[qi].name, mediaType: "movie", seasonNumber: 1, episodeNumber: qi + 1, videoUrl: quals[qi].url, link: quals[qi].url, posterPath: cover, coverUrl: cover });
    }
    var ret = {
      id: url,
      type: "detail",
      title: title,
      link: url,
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      videoUrl: videoUrl,
      playerType: "app",
      customHeaders: { "User-Agent": jtf_UA, "Referer": referer },
      episodes: eps,
      seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sEps }],
      episodeItems: items,
      childItems: items
    };
    var tax = jtf_extractTaxonomyFromHtml(html);
    if (tax.peoples.length) ret.peoples = tax.peoples;
    if (tax.genreItems.length) ret.genreItems = tax.genreItems;
    return ret;
  } catch (e) {
    return { id: String(link || "err"), type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// ---- AVDB 回落：从标题/简介提番号（stream 同款）----

function jtf_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
  s = s.replace(/[A-Z0-9]{2,}\s*[._-]\s*(?:19|20)\d{2}\s*[._-]\s*\d{1,2}\s*[._-]\s*\d{1,2}/g, " ");
  s = s.replace(/[._]/g, " ").replace(/\s+/g, " ");
  var pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{3,8}[A-Z]?\b/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = s.match(pats[i]);
    if (!m) continue;
    var got = m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function jtf_avdbTierOf(name) {
  var jtf_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jtf_t)) return 1;
  return 0;
}

function jtf_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jtf_subExtractCode(fields[i]);
    if (c) return c;
  }
  var lk = jtf_unwrapLink(params);
  if (lk) {
    var c2 = jtf_subExtractCode(lk);
    if (c2) return c2;
  }
  return "";
}
// unwrapLink：App 可能把集对象直接传给 loadResource，String(对象) 得 "[object Object]"，
// 递归从对象/字符串/数组里抠出链接字符串，优先 videoUrl（集对象自带可播地址）。

function jtf_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return jtf_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return jtf_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return jtf_t(v.link);
    if (typeof v.url === "string" && v.url) return jtf_t(v.url);
    if (typeof v.id === "string" && v.id) return jtf_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}

// 自家流判定：JavTiful 剧集直链在 javtiful.com/media。AVDB 自带 m3u8/mp4 不是自家流，
// 直出会绕过无码优先、还可能因 Referer 不对播不了，落到下面 AVDB 回落现搜现解。

function jtf_isOwnStreamJtf(u) {
  try {
    var pu = new URL(String(u || ""));
    var h = pu.hostname.toLowerCase();
    return (h === "javtiful.com" || h.endsWith(".javtiful.com")) && pu.pathname.indexOf("/media/") >= 0;
  } catch (e) { return false; }
}

// 分集直链原样透传（sources 直链已是可播地址，不二次解析）

async function jtf_loadResource(params) {
  var raw = jtf_unwrapLink(params);
  if (raw && jtf_isOwnStreamJtf(raw)) {
    return [{ name: "播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jtf_UA, "Referer": jtf_HOST + "/" } }];
  }
  if (raw && /^https?:\/\//i.test(raw) && !/\.m3u8/i.test(raw) && !/\.mp4/i.test(raw)) {
    try {
      var d0 = await jtf_loadDetail(raw);
      var eps0 = (d0 && d0.episodeItems) || [];
      var out0 = [];
      for (var k = 0; k < eps0.length; k++) {
        if (eps0[k].videoUrl) out0.push({ name: eps0[k].name || eps0[k].title || "播放", url: eps0[k].videoUrl, playerType: "app", customHeaders: { "User-Agent": jtf_UA, "Referer": jtf_HOST + "/" } });
      }
      if (out0.length) return out0;
      if (d0 && d0.videoUrl) return [{ name: "播放", url: d0.videoUrl, playerType: "app", customHeaders: { "User-Agent": jtf_UA, "Referer": jtf_HOST + "/" } }];
    } catch (e) {}
  }
  // AVDB 回落（1.0.5）：链接不是自家详情页时，提番号现搜现解，无码优先。
  // 自家入口（自家链接）走上面原逻辑，不受影响。
  try {
    var code = jtf_codeFromParams(params);
    if (!code) return [];
    var hits = await jtf_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jtf_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var dd = await jtf_loadDetail(target);
    var eps = (dd && dd.episodeItems) || [];
    var rows = [];
    for (var j = 0; j < eps.length; j++) {
      if (eps[j].videoUrl) rows.push({ name: eps[j].name || eps[j].title || "播放", url: eps[j].videoUrl, playerType: "app", customHeaders: { "User-Agent": jtf_UA, "Referer": jtf_HOST + "/" } });
    }
    if (!rows.length && dd && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: "app", customHeaders: { "User-Agent": jtf_UA, "Referer": jtf_HOST + "/" } });
    rows.sort(function (a, b) { return jtf_avdbTierOf(b.name) - jtf_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}


var jlu_HOST = "https://javlust.net";

var jlu_TIFUL = "https://javtiful.com";

var jlu_WORKER = "https://javlust-r2.li768435813.workers.dev";

// 签名/R2 直链一律经 Worker 中转交给播放器（Worker 服务端跟 302、流式回传、
// HEAD 回 200；R2 预签名只认 GET，播放器直接探 R2 会 403 转圈）。


var jlu_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";


function jlu_t(v) {
  return String(v == null ? "" : v).trim();
}


function jlu_cleanText(s) {
  return jlu_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}


function jlu_firstMatch(text, re, idx) {
  var m = String(text || "").match(re);
  return m ? jlu_t(m[idx || 1] || "") : "";
}


function jlu_absUrl(url) {
  url = jlu_t(url);
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.charAt(0) === "/") return jlu_HOST + url;
  return jlu_HOST + "/" + url;
}


function jlu_absTiful(url) {
  url = jlu_t(url);
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.charAt(0) === "/") return jlu_TIFUL + url;
  return jlu_TIFUL + "/" + url;
}


function jlu_pageHeaders(referer) {
  return {
    "User-Agent": jlu_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || jlu_HOST + "/"
  };
}


async function jlu_getText(url, referer) {
  var res = await Widget.http.get(url, { headers: jlu_pageHeaders(referer) });
  var body = res && res.data != null ? String(res.data) : "";
  if (!body) throw new Error("空回应");
  return body;
}


function jlu_parseCards(html) {
  var items = [];
  var seen = {};
  var re = /<a[^>]*href="(\/video\/\d+\/[^"]+)"[^>]*>([\s\S]{0,1200}?)<\/a>/gi;
  var m;
  while ((m = re.exec(html))) {
    var href = m[1];
    if (seen[href]) continue;
    seen[href] = 1;
    var inner = m[2];
    var pic = "";
    var dm = inner.match(/data-src\s*=\s*"([^"]+)"/i);
    if (dm && dm[1] && !/placeholder/i.test(dm[1])) pic = dm[1];
    if (!pic) {
      var sm = inner.match(/<img[^>]*src\s*=\s*"([^"]+)"/i);
      if (sm && sm[1] && !/placeholder/i.test(sm[1]) && sm[1].indexOf("data:image") !== 0) pic = sm[1];
    }
    var bm = inner.match(/badge[^>]*>([^<]+)</i);
    var code = bm ? jlu_cleanText(bm[1]) : "";
    var tail = html.slice(m.index + m[0].length, m.index + m[0].length + 1200);
    var title = "";
    var tm = tail.match(/<h6[^>]*>\s*<a[^>]*title="([^"]+)"/i);
    if (tm) title = jlu_cleanText(tm[1]);
    if (!title) title = code || href.split("/").pop().replace(/-/g, " ");
    if (!title || title.length < 2) continue;
    var du = tail.match(/🕓\s*([\d:]+)/);
    var url = jlu_absUrl(href);
    items.push({
      id: url,
      type: "url",
      title: title,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: url,
      description: du ? du[1] : (code || ""),
      mediaType: "movie"
    });
    if (items.length >= 60) break;
  }
  return items;
}


function jlu_listOrMsg(html, url) {
  if (!html) return [{ id: "empty", type: "url", title: "空页面" }];
  var list = jlu_parseCards(html);
  return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关内容", description: "URL: " + url }];
}


function jlu_listUrl(cat, page) {
  page = Math.max(1, parseInt(page, 10) || 1);
  cat = jlu_t(cat) || "/";
  var base = cat;
  if (base.charAt(0) !== "/") base = "/" + base;
  if (base.indexOf("?") >= 0) {
    return jlu_HOST + base + "&sort=latest" + (page > 1 ? "&page=" + page : "");
  }
  var u = jlu_HOST + base;
  if (u.charAt(u.length - 1) === "/") u = u.slice(0, -1);
  return u + "/?sort=latest" + (page > 1 ? "&page=" + page : "");
}


async function jlu_loadList(params) {
  params = params || {};
  var page = parseInt(params.page, 10) || 1;
  var cat = String(params.path || params.cat || params.peopleId || params.genreId || "/");
  if (/^https?:\/\//i.test(cat)) cat = cat.replace(/^https?:\/\/[^/]+\//, "");
  var url = jlu_listUrl(cat, page);
  try {
    var html = await jlu_getText(url, jlu_HOST + "/");
    return jlu_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}


function jlu_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jlu_search(params) {
  params = params || {};
  var wd = jlu_pickKeyword(params);
  var page = parseInt(params.page, 10) || 1;
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  var url = jlu_HOST + "/search/?q=" + encodeURIComponent(wd) + (page > 1 ? "&page=" + page : "");
  try {
    var html = await jlu_getText(url, jlu_HOST + "/");
    return jlu_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}

// POST（带守卫）：运行时无 post 方法时返回空，调用方按失败降级

async function jlu_httpPostRaw(url, bodyText, headers) {
  try {
    if (typeof Widget.http.post === "function") {
      var res = await Widget.http.post(url, bodyText, { headers: headers });
      if (res && res.data != null) return res.data;
      if (typeof res === "string") return res;
    }
  } catch (e) { /* 降级 */ }
  return null;
}

// POST 全量版：回 {status, data}（409 续票判定要用 status）
async function jlu_httpPostFull(url, bodyText, headers) {
  try {
    if (typeof Widget.http.post === "function") {
      var res = await Widget.http.post(url, bodyText, { headers: headers });
      if (res && typeof res === "object") return { status: res.status || 0, data: res.data != null ? res.data : "" };
      if (typeof res === "string") return { status: 0, data: res };
    }
  } catch (e) { /* 降级 */ }
  return { status: 0, data: null };
}

// 探活：手动跟 302，Range 探首字节判真媒体；探不过不丢弃地址。
async function jlu_probeMedia(url, referer) {
  var cur = jlu_t(url);
  for (var hop = 0; hop < 4; hop++) {
    var res = null;
    try {
      res = await Widget.http.get(cur, { headers: { "User-Agent": jlu_UA, "Referer": referer || jlu_TIFUL + "/", "Range": "bytes=0-2047", "Accept": "*/*" } });
    } catch (e) { return { ok: false, finalUrl: cur }; }
    if (!res) return { ok: false, finalUrl: cur };
    var status = res.status || 0;
    var hdrs = res.headers || {};
    var loc = hdrs.location || hdrs.Location || "";
    if (status >= 300 && status < 400 && loc) { cur = jlu_absTiful(loc); continue; }
    var data = res.data != null ? String(res.data) : "";
    var ct = String(hdrs["content-type"] || hdrs["Content-Type"] || "").toLowerCase();
    var magic = data.slice(4, 8) === "ftyp" || data.indexOf("#EXTM3U") === 0 || data.charCodeAt(0) === 0x47;
    var okStatus = status === 200 || status === 206 || status === 0;
    var okType = /video|mpegurl|octet-stream/.test(ct) || magic;
    if (okStatus && okType && data.length > 16) return { ok: true, finalUrl: cur };
    return { ok: false, finalUrl: cur };
  }
  return { ok: false, finalUrl: cur };
}

// 详情 -> embed -> POST 取 sources（现取现投）；返回 { quals, fbUrl, embedUrl }
// 2026-12-07 新链（照 JavLust 1.0.9）：playback 对象内分开抽 endpoint/ticket
// （ticket 可选）；409 renewTicket 续票一次；每源探活，探不过走 WAF 重试。

async function jlu_resolveSources(durl, html) {
  var out = { quals: [], fbUrl: "", embedUrl: "" };
  try {
    var em = String(html || "").match(/javtiful\.com\/embed\/(\d+)/i);
    if (!em) return out;
    out.embedUrl = jlu_TIFUL + "/embed/" + em[1];
    var ehtml = await jlu_getText(out.embedUrl, durl);
    var pb = ehtml.match(/"playback"\s*:\s*\{([^}]*)\}/i);
    var scope = pb ? pb[1] : ehtml;
    var epM = scope.match(/"endpoint"\s*:\s*"([^"]+)"/i);
    if (!epM) return out;
    var endpoint = jlu_absTiful(epM[1]);
    var tkM = scope.match(/"ticket"\s*:\s*"([^"]+)"/i);
    var ticket = tkM ? tkM[1] : "";
    var postHeaders = {
      "User-Agent": jlu_UA,
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      "Accept": "application/json",
      "X-Requested-With": "XMLHttpRequest",
      "Referer": out.embedUrl
    };
    var postSources = async function (ep, tk, failedToken) {
      var body = tk ? "ticket=" + encodeURIComponent(tk) : "";
      if (failedToken) body += (body ? "&" : "") + "failedMedia=" + encodeURIComponent(failedToken);
      var r = await jlu_httpPostFull(ep, body, postHeaders);
      var j = null;
      try { j = typeof r.data === "string" ? JSON.parse(r.data) : r.data; } catch (e) { j = null; }
      return { status: r.status, j: j };
    };
    var first = await postSources(endpoint, ticket, "");
    var j = first.j;
    if (j && j.renewTicket) {
      if (ticket) ticket = String(j.renewTicket);
      else endpoint = jlu_TIFUL + "/playback/token=" + encodeURIComponent(String(j.renewTicket));
      var second = await postSources(endpoint, ticket, "");
      j = second.j;
    }
    if (!j || !j.success || !j.sources || !j.sources.length) return out;
    var seenSrc = {};
    for (var i = 0; i < j.sources.length; i++) {
      var s = j.sources[i];
      if (!s) continue;
      if (s.fallbackSrc && !out.fbUrl) out.fbUrl = jlu_absTiful(s.fallbackSrc);
      if (!s.src) continue;
      var cand = jlu_absTiful(s.src);
      if (seenSrc[cand]) continue;
      seenSrc[cand] = 1;
      var h = parseInt(s.size, 10) || 0;
      if (!h) { var lm = String(s.src).match(/\/(\d+)p\//); h = lm ? parseInt(lm[1], 10) : 0; }
      var label = h ? (h + "p") : (jlu_t(s.label) || "正片");
      var url = cand;
      var pr = await jlu_probeMedia(cand, out.embedUrl);
      if (pr.ok) url = pr.finalUrl;
      else if (s.wafAliasRetry || s.retryCdnOrigin) {
        var tokM = cand.match(/\/playback\/token=([0-9a-f]+)/i);
        if (tokM) {
          var rr = await postSources(endpoint, ticket, tokM[1]);
          if (rr.j && rr.j.success && rr.j.retrySrc) {
            var retryUrl = jlu_absTiful(rr.j.retrySrc);
            var pr2 = await jlu_probeMedia(retryUrl, out.embedUrl);
            url = pr2.ok ? pr2.finalUrl : retryUrl;
          }
        }
      }
      out.quals.push({ name: label, h: h, url: url });
    }
    out.quals.sort(function (a, b) { return b.h - a.h; });
  } catch (e) { /* 降级：quals 为空 */ }
  return out;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 取该分类的全部影片，取不到则 search 回落）。
// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 实测修正（2026-11-25，真站页验证）：本站演员/分类链接是 ?name= 查询串形式
// （/actress?name=ena-satsuki、/genre?name=orgasm），旧正则要求 /actress/ 斜杠
// 形式导致详情页 0 演员 0 分类；已改正则与 taxSlugOf（取 ?name= 值）。演员页
// 实测干净（Ena Satsuki 页 22 部，标题即本人名字；Orgasm 分类页 21 部，0 重叠）。
// 注意站方索引小 quirks：本片 VOTAN-051 未出现在演员页 p1/p2 与分类页 p1，
// 但点按仍返回该演员/分类的真实全部作品。

var jlu_TAX_HOST_OVERRIDE = "";

var jlu_TAX_BASE = jlu_HOST;

var jlu_TAX_ACTRESS_RE = /\/(actress\?name=|actress\/|actors?\/|pornstars?\/|stars?\/|models?\/|performers?\/|idols?\/)/i;

var jlu_TAX_GENRE_RE = /\/(genre\?name=|genre\/|genres?\/|tags?\/|categor(?:y|ies)\/|category\/|labels?\/|makers?\/|channels?\/)/i;

var jlu_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|category|actress(es)?|actors?|pornstars?|stars?|models?|makers?|channels?|labels?|all|全部|分类|演员|标签|女优|题材|片商)$/i;

function jlu_taxAbs(href) {
  var s = String(href || "").split("#")[0];
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  var base = jlu_TAX_HOST_OVERRIDE || jlu_TAX_BASE;
  base = String(base || "").replace(/\/+$/, "");
  if (s.charAt(0) === "/") return base + s;
  return base + "/" + s;
}

function jlu_taxSlugOf(abs, isActress) {
  var qm = String(abs || "").match(/[?&]name=([^&#]+)/i);
  if (qm) { try { return decodeURIComponent(qm[1]); } catch (e) { return qm[1]; } }
  var path = String(abs || "").split("?")[0].split("#")[0];
  var vm = path.match(/\/(vodtype|vodshow)\/(\d+)/i);
  if (vm) return vm[2];
  var parts = path.replace(/^https?:\/\/[^/]+\//, "").split("/");
  var segs = [];
  for (var i = 0; i < parts.length; i++) { if (parts[i]) segs.push(parts[i]); }
  while (segs.length > 1 && (/^\d+\.html$/i.test(segs[segs.length - 1]) || segs[segs.length - 1] === "page")) segs.pop();
  while (segs.length > 1 && /^\d+$/.test(segs[segs.length - 1])) {
    var prevSeg = segs[segs.length - 2];
    if (/^(genres?|tags?|categor(?:y|ies)|category|labels?|makers?|channels?|actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)$/i.test(prevSeg)) break;
    segs.pop();
  }
  for (var j = 0; j < segs.length; j++) {
    if (/_(category|makersr)$/i.test(segs[j]) && segs[j + 2]) return segs[j + 2];
  }
  if (!segs.length) return "";
  var last = segs[segs.length - 1];
  if (/^(genres?|tags?|categor(?:y|ies)|category|labels?|makers?|channels?|actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)$/i.test(last)) return "";
  return last;
}


function jlu_taxIsBareName(s) {
  s = String(s || "");
  if (!s) return false;
  if (s.indexOf("http") === 0 || s.indexOf("/") >= 0) return false;
  if (s.indexOf("actor:") === 0 || s.indexOf("tag:") === 0 || s.indexOf("g:") === 0) return false;
  if (/^\d+$/.test(s)) return false;
  if (/^[A-Za-z0-9]+-\d+$/.test(s)) return false;
  if (/\s/.test(s)) return true;
  if (/[^\x00-\x7F]/.test(s)) return true;
  if (/^[A-Za-z]{3,}$/.test(s)) return true;
  return false;
}

function jlu_taxSlugifyName(name) {
  var s = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s;
}

function jlu_taxRealWorks(list) {
  var out = [];
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    var w = arr[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty") out.push(w);
  }
  return out;
}


function jlu_extractTaxonomyFromHtml(html, hostOverride) {
  if (hostOverride) jlu_TAX_HOST_OVERRIDE = hostOverride;
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jlu_TAX_HOST_OVERRIDE || jlu_TAX_BASE || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jlu_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jlu_taxAbs(href).split(" ").join("%20");
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var isA = jlu_TAX_ACTRESS_RE.test(abs);
    var isG = !isA && jlu_TAX_GENRE_RE.test(abs);
    if (!isA && !isG) continue;
    var seg = jlu_taxSlugOf(abs, isA);
    if (!seg) continue;
    if (isA) {
      if (seenP[abs]) continue;
      seenP[abs] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else {
      if (seenG[abs]) continue;
      seenG[abs] = 1;
      genreItems.push({ id: abs, title: name, link: abs });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}

function jlu_taxNameFromUrl(url) {
  var s = String(url || "");
  if (s.indexOf("actor:") === 0) return s.slice(6);
  if (s.indexOf("tag:") === 0) return s.slice(4);
  if (s.indexOf("g:") === 0) return s.slice(2);
  var seg = jlu_taxSlugOf(s, false);
  var name = seg;
  try { name = decodeURIComponent(seg); } catch (e) { name = seg; }
  return String(name || "").replace(/\+/g, " ").trim();
}

function jlu_taxPathOf(u) {
  var p = String(u || "").replace(/^https?:\/\/[^/]+\//, "");
  if (p.charAt(0) === "/") p = p.slice(1);
  return p;
}

async function jlu_taxPrimaryWorks(url, name, isActress) {
  var p = jlu_taxPathOf(url).replace(/\/page\/\d+\/?$/i, "").replace(/\/+$/, "");
  try { return await jlu_loadList({ path: p, page: 1 }); } catch (e) { return []; }
}

async function jlu_taxWorksForName(name) {
  var slug = jlu_taxSlugifyName(name);
  if (slug) {
    try { var w = await jlu_loadList({ path: "actress?name=" + slug, page: 1 }); if (jlu_taxRealWorks(w).length) return { works: w, isActress: true }; } catch (e) {}
    try { var g = await jlu_loadList({ path: "genre?name=" + slug, page: 1 }); if (jlu_taxRealWorks(g).length) return { works: g, isActress: false }; } catch (e2) {}
  }
  try { var sw = await jlu_search({ keyword: name }); return { works: sw || [], isActress: true }; } catch (e3) { return { works: [], isActress: true }; }
}

async function jlu_taxRouteDetail(url, isActress, niceTitle) {
  var name = niceTitle || jlu_taxNameFromUrl(url);
  if (jlu_taxIsBareName(url)) {
    var br = null;
    try { br = await jlu_taxWorksForName(String(url)); } catch (e) { br = null; }
    var bw = (br && br.works) || [];
    var breal = jlu_taxRealWorks(bw);
    if (!breal.length) return null;
    var bisA = !!(br && br.isActress);
    return { id: url, type: "detail", mediaType: "movie", title: name || (bisA ? "演员" : "分类"), link: url, description: (bisA ? "演员" : "分类") + " · 共 " + breal.length + " 部作品", videoUrl: "", childItems: [], relatedItems: breal };
  }
  var works = [];
  try { works = await jlu_taxPrimaryWorks(url, name, isActress) || []; } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = jlu_taxRealWorks(works);
  if (!real.length) {
    try { var sw = await jlu_search({ keyword: name }); if (Array.isArray(sw)) works = sw; } catch (e2) {}
    real = jlu_taxRealWorks(works);
  }
  return { id: url, type: "detail", mediaType: "movie", title: name || (isActress ? "演员" : "分类"), link: url, description: (isActress ? "演员" : "分类") + " · 共 " + real.length + " 部作品", videoUrl: "", childItems: [], relatedItems: real.length ? real : works };
}



async function jlu_loadDetail(link) {
  try {
    var url = jlu_unwrapLink(link);
    var inTitle = (link && typeof link === "object") ? String(link.title || link.name || "") : "";
    if (jlu_taxIsBareName(url)) { try { var bd = await jlu_taxRouteDetail(url, false, inTitle); if (bd) return bd; } catch (e) {} }
    if (!url && typeof link === "string") url = jlu_t(link);
    if (!/^https?:\/\//i.test(url)) url = jlu_absUrl(url);
    if (!url) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    if (jlu_TAX_ACTRESS_RE.test(url) || jlu_TAX_GENRE_RE.test(url) || url.indexOf("actor:") === 0 || url.indexOf("tag:") === 0) { return await jlu_taxRouteDetail(url, jlu_TAX_ACTRESS_RE.test(url) || url.indexOf("actor:") === 0, inTitle); }
    var html = await jlu_getText(url, jlu_HOST + "/");
    var title = jlu_firstMatch(html, /<title>([^<]*)<\/title>/i) || "JavLust";
    title = jlu_cleanText(title);
    var pic = "";
    var pm = html.match(/https:\/\/upload18\.cc\/v\/([A-Za-z0-9-]+)\/poster\.jpg(?!&)/i);
    if (pm) pic = "https://upload18.cc/v/" + pm[1] + "/poster.jpg";
    var rs = await jlu_resolveSources(url, html);
    var quals = rs.quals;
    if (!quals.length && rs.fbUrl) quals.push({ name: "正片", h: 0, url: rs.fbUrl });
    if (!quals.length) {
      if (rs.embedUrl) {
        var webItem = { id: rs.embedUrl, type: "url", title: title + " 网页播放", name: "网页播放", mediaType: "movie", seasonNumber: 1, episodeNumber: 1, videoUrl: rs.embedUrl, link: rs.embedUrl, posterPath: pic, coverUrl: pic, playerType: "app" };
        var webTax = jlu_extractTaxonomyFromHtml(html);
        var webRet = {
          id: url, type: "detail", title: title, link: url,
          posterPath: pic, coverUrl: pic, backdropPath: pic,
          episodes: [{ name: "网页播放", link: rs.embedUrl }],
          seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: [{ title: "网页播放", videoUrl: rs.embedUrl, episodeNumber: 1 }] }],
          episodeItems: [webItem], childItems: [webItem]
        };
        if (webTax.peoples.length) webRet.peoples = webTax.peoples;
        if (webTax.genreItems.length) webRet.genreItems = webTax.genreItems;
        return webRet;
      }
      return { id: url, type: "url", title: title, description: "未找到播放地址" };
    }
    var referer = rs.embedUrl || url;
    var eps = [];
    var sEps = [];
    var items = [];
    for (var qi = 0; qi < quals.length; qi++) {
      var playUrl = quals[qi].url;
      eps.push({ name: quals[qi].name, link: quals[qi].url });
      sEps.push({ title: quals[qi].name, videoUrl: playUrl, episodeNumber: qi + 1 });
      items.push({ id: quals[qi].url, type: "url", title: title + " " + quals[qi].name, name: quals[qi].name, mediaType: "movie", seasonNumber: 1, episodeNumber: qi + 1, videoUrl: playUrl, link: quals[qi].url, posterPath: pic, coverUrl: pic, playerType: "system", customHeaders: { "User-Agent": jlu_UA, "Referer": referer } });
    }
    var tax = jlu_extractTaxonomyFromHtml(html);
    var ret = {
      id: url,
      type: "detail",
      title: title,
      link: url,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      episodes: eps,
      seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sEps }],
      episodeItems: items,
      childItems: items
    };
    if (tax.peoples.length) ret.peoples = tax.peoples;
    if (tax.genreItems.length) ret.genreItems = tax.genreItems;
    return ret;
  } catch (e) {
    return { id: String(link || "err"), type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// unwrapLink：App 可能把集对象直接传给 loadResource，String(对象) 得 "[object Object]"，
// 递归从对象/字符串/数组里抠出链接字符串，优先 videoUrl（集对象自带可播地址）。

function jlu_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return jlu_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return jlu_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return jlu_t(v.link);
    if (typeof v.url === "string" && v.url) return jlu_t(v.url);
    if (typeof v.id === "string" && v.id) return jlu_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}

// 回落：直链原样透传；详情链接现解票据；embed 链接走网页播放；全程 try/catch、永不抛错
// ---- AVDB 回落：从标题/简介提番号（stream 同款）----

function jlu_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
  s = s.replace(/[A-Z0-9]{2,}\s*[._-]\s*(?:19|20)\d{2}\s*[._-]\s*\d{1,2}\s*[._-]\s*\d{1,2}/g, " ");
  s = s.replace(/[._]/g, " ").replace(/\s+/g, " ");
  var pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{3,8}[A-Z]?\b/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = s.match(pats[i]);
    if (!m) continue;
    var got = m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function jlu_avdbTierOf(name) {
  var jlu_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jlu_t)) return 1;
  return 0;
}

function jlu_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jlu_subExtractCode(fields[i]);
    if (c) return c;
  }
  var lk = jlu_unwrapLink(params);
  if (lk) {
    var c2 = jlu_subExtractCode(lk);
    if (c2) return c2;
  }
  return "";
}

async function jlu_loadResource(params) {
  try {
    var raw = jlu_unwrapLink(params);
    if (!raw) return [];
    if (/javtiful\.com\/embed\//i.test(raw)) {
      return [{ name: "网页播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jlu_UA, "Referer": jlu_HOST + "/" } }];
    }
    // 旧 Worker 中转地址（2026-12-07 后令牌绑出口、Worker 取不到）：抠视频号现解，不再透传
    if (raw.indexOf(jlu_WORKER) === 0) {
      var inner = "";
      var um = raw.match(/[?&]u=([^&]*)/);
      if (um) { try { inner = decodeURIComponent(um[1]); } catch (e) { inner = um[1]; } }
      var idm = inner.match(/\/media\/video\/(\d+)\//i) || inner.match(/\/embed\/(\d+)/i);
      if (idm) {
        var emb = jlu_TIFUL + "/embed/" + idm[1];
        var rs0 = await jlu_resolveSources(emb, '<a href="' + emb + '">');
        var rows0 = [];
        for (var i0 = 0; i0 < rs0.quals.length; i0++) {
          rows0.push({ name: rs0.quals[i0].name, url: rs0.quals[i0].url, playerType: "system", customHeaders: { "User-Agent": jlu_UA, "Referer": emb } });
        }
        if (!rows0.length && rs0.fbUrl) rows0.push({ name: "正片", url: rs0.fbUrl, playerType: "system", customHeaders: { "User-Agent": jlu_UA, "Referer": emb } });
        if (rows0.length) return rows0;
      }
      // 抠不到号：落到下面按番号现搜现解
    }
    if (/r2\.cloudflarestorage\.com/i.test(raw)) {
      var prR = await jlu_probeMedia(raw, jlu_TIFUL + "/");
      return [{ name: "播放", url: prR.ok ? prR.finalUrl : raw, playerType: "system", customHeaders: { "User-Agent": jlu_UA, "Referer": jlu_TIFUL + "/" } }];
    }
    var _ownMedia = false;
    try { var _mh = new URL(raw).hostname.toLowerCase(); _ownMedia = (_mh === "javtiful.com" || _mh.endsWith(".javtiful.com") || _mh === "javlust.net" || _mh.endsWith(".javlust.net")); } catch (e) {}
    if (_ownMedia && (/\/media\/video\//i.test(raw) || /\.(m3u8|mp4)/i.test(raw) || /\/playback\/token=/i.test(raw) || /cdn\.jav\.si/i.test(raw))) {
      // 令牌/CDN 直链：探活选路，探通交最终地址，探不过也交原地址给播放器试
      var prM = await jlu_probeMedia(raw, jlu_TIFUL + "/");
      return [{ name: "播放", url: prM.ok ? prM.finalUrl : raw, playerType: "system", customHeaders: { "User-Agent": jlu_UA, "Referer": jlu_TIFUL + "/" } }];
    }
    if (/javlust\.net\/video\//i.test(raw)) {
      var html = await jlu_getText(raw, jlu_HOST + "/");
      var rs = await jlu_resolveSources(raw, html);
      var rows = [];
      for (var i = 0; i < rs.quals.length; i++) {
        rows.push({ name: rs.quals[i].name, url: rs.quals[i].url, playerType: "system", customHeaders: { "User-Agent": jlu_UA, "Referer": rs.embedUrl || raw } });
      }
      if (!rows.length && rs.fbUrl) rows.push({ name: "正片", url: rs.fbUrl, playerType: "system", customHeaders: { "User-Agent": jlu_UA, "Referer": rs.embedUrl || raw } });
      if (!rows.length && rs.embedUrl) rows.push({ name: "网页播放", url: rs.embedUrl, playerType: "app", customHeaders: { "User-Agent": jlu_UA, "Referer": raw } });
      return rows;
    }
    // AVDB 回落（1.0.6）：raw 不是自家可播地址时，提番号现搜现解，无码优先。
    // 自家入口（自家链接/Worker/R2/media 直链）走上面原逻辑，不受影响。
    try {
      var code = jlu_codeFromParams(params);
      if (!code) return [];
      var hits = await jlu_search({ keyword: code, page: 1 });
      var target = "";
      var normCode = code.toLowerCase().replace(/[-_]/g, "");
      for (var h = 0; h < (hits || []).length; h++) {
        var it = hits[h] || {};
        if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
        var lk = String(it.link || it.id || "");
        var tt = String(it.title || "") + " " + lk;
        var cc = jlu_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
        if (cc && cc === normCode) { target = lk; break; }
        if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
      }
      if (!target) return [];
      var dd = await jlu_loadDetail(target);
      var eps = (dd && dd.episodeItems) || [];
      var rows = [];
      for (var j = 0; j < eps.length; j++) {
        if (eps[j].videoUrl) rows.push({ name: eps[j].name || eps[j].title || "播放", url: eps[j].videoUrl, playerType: "app", customHeaders: { "User-Agent": jlu_UA, "Referer": jlu_HOST + "/" } });
      }
      if (!rows.length && dd && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: "app", customHeaders: { "User-Agent": jlu_UA, "Referer": jlu_HOST + "/" } });
      rows.sort(function (a, b) { return jlu_avdbTierOf(b.name) - jlu_avdbTierOf(a.name); });
      return rows;
    } catch (e2) {
      return [];
    }
  } catch (e) {
    return [];
  }
}


var jrt_HOST = "https://www.javrate.com";

var jrt_RELAY = "https://javrate.li768435813.workers.dev";

var jrt_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

// 分类表照抄猫源 CATS：3 菜单 + 14 关键词

var jrt_CATS = [
  { id: "menu_censored", name: "日本A片", kind: "menu", path: "censored" },
  { id: "menu_uncensored", name: "無碼A片", kind: "menu", path: "uncensored" },
  { id: "menu_chinese", name: "國產AV", kind: "menu", path: "chinese" },
  { id: "kw_wumapojie", name: "無碼破解", kind: "kw", path: "無碼破解" },
  { id: "kw_juru", name: "巨乳", kind: "kw", path: "巨乳" },
  { id: "kw_meitun", name: "美臀", kind: "kw", path: "美臀" },
  { id: "kw_juqiao", name: "巨尻", kind: "kw", path: "巨尻" },
  { id: "kw_meiru", name: "美乳", kind: "kw", path: "美乳" },
  { id: "kw_zhongwen", name: "中文字幕", kind: "kw", path: "中文字幕" },
  { id: "kw_4k", name: "4K", kind: "kw", path: "4k" },
  { id: "kw_zhifu", name: "制服", kind: "kw", path: "制服" },
  { id: "kw_renqi", name: "人妻", kind: "kw", path: "人妻" },
  { id: "kw_shunv", name: "熟女", kind: "kw", path: "熟女" },
  { id: "kw_nvjiaoshi", name: "女教師", kind: "kw", path: "女教師" },
  { id: "kw_hushi", name: "護士", kind: "kw", path: "護士" },
  { id: "kw_kongjie", name: "空姐", kind: "kw", path: "空姐" },
  { id: "kw_ol", name: "OL", kind: "kw", path: "ol" }
];


function jrt_t(v) {
  return String(v == null ? "" : v).trim();
}


function jrt_unescapeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9A-Fa-f]+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 16)); });
}


function jrt_cleanLabel(s) {
  return jrt_unescapeHtml(String(s || "").replace(/<[^>]+>/g, ""))
    .replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").replace(/[$#]/g, "").trim();
}


function jrt_absUrl(u, host) {
  u = jrt_t(u);
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return host + u;
  return u;
}


function jrt_normUrl(u) {
  var s = jrt_t(u);
  if (!s) return "";
  s = s.replace(/^(https?:)\/([^/])/, "$1//$2");
  return s;
}

// 纯 JS base64url（REX 沙箱无 Buffer/btoa 保证）：先手动 UTF-8 编码再查表

var jrt_B64CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function jrt_utf8Bytes(s) {
  var bytes = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 128) {
      bytes.push(c);
    } else if (c < 2048) {
      bytes.push(192 | (c >> 6), 128 | (c & 63));
    } else if (c >= 55296 && c < 57344 && i + 1 < s.length) {
      var c2 = s.charCodeAt(i + 1);
      if (c2 >= 56320 && c2 < 57344) {
        var cp = 65536 + ((c - 55296) << 10) + (c2 - 56320);
        bytes.push(240 | (cp >> 18), 128 | ((cp >> 12) & 63), 128 | ((cp >> 6) & 63), 128 | (cp & 63));
        i++;
      } else {
        bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
      }
    } else {
      bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
  }
  return bytes;
}

function jrt_b64url(str) {
  var bytes = jrt_utf8Bytes(String(str));
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i];
    var b1 = (i + 1 < bytes.length) ? bytes[i + 1] : 0;
    var b2 = (i + 2 < bytes.length) ? bytes[i + 2] : 0;
    out += jrt_B64CHARS.charAt(b0 >> 2);
    out += jrt_B64CHARS.charAt(((b0 & 3) << 4) | (b1 >> 4));
    out += (i + 1 < bytes.length) ? jrt_B64CHARS.charAt(((b1 & 15) << 2) | (b2 >> 6)) : "=";
    out += (i + 2 < bytes.length) ? jrt_B64CHARS.charAt(b2 & 63) : "=";
  }
  return out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}


function jrt_viaWorker(url) {
  return jrt_RELAY + "/f/" + jrt_b64url(url);
}

// hls-relay 中转（与 818 relay 同构的通用 HLS 中转；须用户部署为 hls-relay.li768435813.workers.dev）。
// 密钥 HLS_RELAY_KEY 须与 Worker 里的常量一致（部署时可改，改完模块同步改）。
// 注意：本文件的 RELAY 是 javrate 取数 Worker（/f/ 拉站方页面），与 hls-relay 是两个 Worker。

function jrt_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return jrt_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.link === "string" && v.link) return jrt_t(v.link);
    if (typeof v.id === "string" && v.id) return jrt_t(v.id);
    if (typeof v.url === "string" && v.url) return jrt_t(v.url);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    return "";
  }
  return "";
}

// v1.0.4：从签名 master 构造指定档位变体地址。master 如
// https://cloud-warm-7.avking.xyz/20261025/<guid>/playlist.m3u8?token=…&expires=…，
// 变体为相对路径 1080p/video.m3u8、720p/video.m3u8，继承同一套 token 查询串。
// 自适应（auto）直接回 master 本身。

var jrt_JR_RELAY = "https://f4-sess-acme-a76e1.vercel.app/api/jrrelay";

function jrt_jrRelayUrl(payload, h) {
  return jrt_JR_RELAY + "?payload=" + encodeURIComponent(payload) + "&h=" + h;
}


function jrt_isChallengeHtml(html) {
  if (!html) return false;
  return /Just a moment|Attention Required|challenges\.cloudflare\.com|cf-ray|cf-challenge/i.test(html);
}

// 取数：直连先行（REX 客户端常能过蜘蛛过不了的验证），直连失败/挑战页时走 Worker /f/ 腿兜底

async function jrt_getHtml(path) {
  var url = jrt_t(path);
  if (url.indexOf("//") === 0) url = "https:" + url;
  else if (url.charAt(0) === "/") url = jrt_HOST + url;
  var headers = {
    "User-Agent": jrt_UA,
    "Referer": jrt_HOST + "/",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
  };
  var legDefs = [
    { u: url, h: headers },
    { u: jrt_viaWorker(url), h: headers },
    { u: "https://r.jina.ai/" + url, h: { "User-Agent": jrt_UA, "x-respond-with": "html" } },
    { u: "https://f4-sess-acme-a76e1.vercel.app/api/jfetch?u=" + encodeURIComponent(url), h: { "User-Agent": jrt_UA } },
    { u: "https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=" + encodeURIComponent(url), h: { "User-Agent": jrt_UA } }
  ];
  function tryLeg(d) {
    return (async function () {
      try {
        var res = await Widget.http.get(d.u, { headers: d.h, timeout: 25000 });
        var body = res && res.data != null ? String(res.data) : "";
        if (res && res.status != null && res.status !== 200) return "";
        return body && body.length > 500 && !jrt_isChallengeHtml(body) ? body : "";
      } catch (e) { return ""; }
    })();
  }
  function scoreBody(b) {
    if (!b) return -1;
    var sc = b.length;
    if (/payload|player\/v2|avking/.test(b)) sc += 1000000;
    return sc;
  }
  for (var round = 0; round < 2; round++) {
    var settled = await Promise.all(legDefs.map(function (d) { return Promise.resolve(tryLeg(d)).then(function (v) { return v; }).catch(function () { return ""; }); }));
    var best = "";
    for (var i = 0; i < settled.length; i++) if (scoreBody(settled[i]) > scoreBody(best)) best = settled[i];
    if (best && scoreBody(best) >= 1000000) return best;
    if (best && round === 1) return best;
    if (round === 0) await new Promise(function (r) { setTimeout(r, 1500); });
  }
  return "";
}

// 本站卡片是“图链 + 文链”多个 <a> 共用同一 /movie/detail/<uuid>.html，按 URL 合并图与标题（照抄猫源）

function jrt_extractPic(inner) {
  var attrs = ["data-original", "data-src", "src"];
  for (var ai = 0; ai < attrs.length; ai++) {
    var re = new RegExp(attrs[ai] + "=['\"]([^'\"]+)['\"]", "i");
    var m = inner.match(re);
    if (m) {
      var cand = jrt_t(m[1]);
      if (cand) {
        var low = cand.toLowerCase();
        if (low.indexOf("loading.jpg") >= 0 || low.indexOf("loading.png") >= 0 ||
            low.indexOf("placeholder") >= 0 || low.indexOf("default") >= 0) continue;
        return cand;
      }
    }
  }
  return "";
}


function jrt_parseCards(html, host) {
  var body = String(html || "");
  // v1.0.3 翻页修：带主列表的页（菜单/关键词/搜索）除 mgn-grid 外还有推荐栏（<div class="right">），
  // 栏内约 9-12 条每页都出现，致跨页重复；只解析 mgn-grid（无 mgn-grid 的页如 /movie/new 保持原样全页解析）。
  var gi = body.indexOf('<div class="mgn-grid');
  if (gi >= 0) {
    var ge = body.indexOf('<div class="right">', gi);
    if (ge < 0) ge = body.indexOf("pagination-wrapper", gi);
    if (ge > gi) body = body.slice(gi, ge);
  }
  var byUrl = {};
  var order = [];
  var re = /<a[^>]+href=["'](\/movie\/detail\/[^"']+\.html)["'][^>]*>([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(body))) {
    var vUrl = jrt_t(m[1]);
    var inner = m[2];
    var it = byUrl[vUrl];
    if (!it) {
      it = { id: vUrl, type: "url", title: "", posterPath: "", coverUrl: "", backdropPath: "", link: vUrl, description: "", mediaType: "movie" };
      byUrl[vUrl] = it;
      order.push(vUrl);
    }
    var pic = jrt_extractPic(inner);
    if (pic && !it.posterPath) {
      var full = jrt_normUrl(pic.indexOf("http") === 0 ? pic : jrt_absUrl(pic, host));
      it.posterPath = full;
      it.coverUrl = full;
      it.backdropPath = full;
    }
    var txt = jrt_cleanLabel(inner);
    if (txt && txt.length > 2 && txt.length > it.title.length) it.title = txt;
    if (!it.title || it.title.length < 3) {
      var altM = inner.match(/alt=["']([^"']+)["']/i);
      if (altM) {
        var altTxt = jrt_cleanLabel(altM[1]).replace(/\s*封面\s*$/, "");
        if (altTxt && altTxt.length > it.title.length) it.title = altTxt;
      }
    }
    var durM = inner.match(/(\d{1,2}:\d{2}(?::\d{2})?)/);
    if (durM && !it.description) it.description = durM[1];
  }
  var out = [];
  for (var i = 0; i < order.length; i++) {
    var item = byUrl[order[i]];
    if (item.posterPath || item.title) {
      if (!item.title) item.title = "精彩视频";
      out.push(item);
    }
  }
  return out;
}


function jrt_emptyItem(msg) {
  return [{ id: "empty", type: "url", title: msg || "没有找到相关内容" }];
}


function jrt_findCat(catId) {
  for (var i = 0; i < jrt_CATS.length; i++) {
    if (jrt_CATS[i].id === catId) return jrt_CATS[i];
  }
  return null;
}


function jrt_catUrl(cat, page) {
  if (cat.kind === "menu") {
    return page <= 1 ? ("/menu/" + cat.path) : ("/menu/" + cat.path + "/5-2-" + page);
  }
  var base = "/keywords/movie/" + encodeURIComponent(cat.path);
  return page <= 1 ? base : (base + "?page=" + page + "&moviesort=5");
}


async function jrt_loadList(params) {
  params = params || {};
  var taxId = String(params.peopleId || params.genreId || params.url || params.link || "");
  if (taxId && (/\/actor\/detail\//i.test(taxId) || /\/keywords\/movie\//i.test(taxId))) {
    try { var td = await jrt_taxRoute(taxId); return td.relatedItems || []; } catch (e) { return []; }
  }
  var catId = jrt_t(params.cat || "");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  try {
    var path = "";
    if (!catId || catId === "new") {
      // v1.0.3 翻页修：原代码漏带 page 参数，第 2 页总回同样 60 条；站方 /movie/new?page=2 回 40 条新内容。
      path = page <= 1 ? "/movie/new" : ("/movie/new?page=" + page);
    } else {
      var cat = jrt_findCat(catId);
      if (!cat) return jrt_emptyItem();
      path = jrt_catUrl(cat, page);
    }
    var html = await jrt_getHtml(path);
    // v1.0.3 翻页修：页内 totalPages 是站方总页数，超页不再返重复内容（如中文字幕 totalPages=1，第 2 页应为空）。
    var tpM = String(html || "").match(/totalPages:\s*(\d+)/);
    if (tpM && page > parseInt(tpM[1], 10)) return jrt_emptyItem();
    var list = jrt_parseCards(html, jrt_HOST);
    return list.length ? list : jrt_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "载入失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


function jrt_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jrt_search(params) {
  params = params || {};
  var wd = jrt_pickKeyword(params);
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  try {
    var html = await jrt_getHtml("/search/" + encodeURIComponent(wd));
    var list = jrt_parseCards(html, jrt_HOST);
    return list.length ? list : jrt_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


function jrt_extractPayload(html) {
  var m = String(html || "").match(/\/player\/v2\?payload=([^"'&]+)/);
  return m ? m[1] : "";
}


function jrt_extractLd(html, key) {
  var m = String(html || "").match(new RegExp('"' + key + '":\\s*"([^"]+)"'));
  return m ? jrt_unescapeHtml(m[1]) : "";
}


function jrt_detailPath(link) {
  var s = jrt_t(link);
  if (!s) return "";
  var m = s.match(/\/movie\/detail\/[^"'?#]+\.html/);
  if (m) return m[0];
  return s;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----

var jrt_TAX_ACTRESS_RE = /\/actress(?:es)?\/|\/actors?\/|\/star\/|\/stars\/|\/performer\/|\/models?\/|\/pornstars?\/|\/idols?\//i;

var jrt_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|keywords\/movie)\//i;

function jrt_taxRealWorks(works) {
  var out = [];
  for (var i = 0; i < works.length; i++) {
    var w = works[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip" && w.id !== "supjav-diag-parse" && String(w.id || "").indexOf("supjav-diag") !== 0) out.push(w);
  }
  return out;
}

// v1.0.8：演员只取 JSON-LD actor 数组（权威）+ actress-swiper-link 锚点；
// 分类只取 /keywords/movie/<名> 链接（# 标签与普通关键词同形）；
// /menu/*、/actor/list/*、/keywords/actress/*、/9gc2w7/* 全是导航，一律排除。

function jrt_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var ld = String(html || "").match(/"actor"\s*:\s*\[([\s\S]*?)\]/);
  if (ld) {
    var reLd = /"name"\s*:\s*"([^"]+)"[^}]*"url"\s*:\s*"([^"]+)"/g;
    var mLd;
    while ((mLd = reLd.exec(ld[1])) !== null) {
      var nm = mLd[1];
      var uLd = mLd[2];
      if (!nm || seenP[uLd]) continue;
      seenP[uLd] = 1;
      peoples.push({ id: uLd, title: nm, name: nm, link: uLd, role: "演员" });
    }
  }
  var reSw = /<a[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi;
  var mSw;
  while ((mSw = reSw.exec(html)) !== null) {
    var tagSw = mSw[0];
    if (tagSw.indexOf("actress-swiper-link") < 0) continue;
    var hrefSw = mSw[1] || "";
    var absSw = jrt_absUrl(hrefSw, jrt_HOST);
    if (!/^https?:\/\//i.test(absSw) || seenP[absSw]) continue;
    var nmM = tagSw.match(/data-actress-name\s*=\s*["']([^"']+)["']/);
    var nmSw = nmM ? nmM[1] : (peoples.length ? peoples[0].title : "");
    if (!nmSw) continue;
    seenP[absSw] = 1;
    peoples.push({ id: absSw, title: nmSw, name: nmSw, link: absSw, role: "演员" });
  }
  var reKw = /<a[^>]*href\s*=\s*["'](\/keywords\/movie\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var mKw;
  while ((mKw = reKw.exec(html)) !== null) {
    var gname = jrt_cleanLabel(mKw[2]).replace(/^#/, "").trim();
    if (!gname || gname.length > 40 || seenG[gname]) continue;
    var gabs = jrt_absUrl(mKw[1], jrt_HOST);
    seenG[gname] = 1;
    if (genreItems.length < 20) genreItems.push({ id: gabs, title: gname, link: gabs });
  }
  return { peoples: peoples, genreItems: genreItems };
}

// v1.0.8：点按直接取演员/分类页（getHtml + parseCards，已实测演员页 20 条、分类页 32 条）；
// CATS 只有 17 个条目（如顏控不在表里），只作回落；最后才走搜索。
// 演员页 URL 是 uuid，标题取点按对象传来的 hintTitle，没有时取页 <title> 首段。

async function jrt_taxBareName(name) {
  var works = [];
  try { works = await jrt_search({ keyword: name }); } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = jrt_taxRealWorks(works);
  return { id: "search:" + name, type: "detail", mediaType: "movie", title: name, link: "search:" + name, description: "搜索 · 共 " + real.length + " 部作品", videoUrl: "", childItems: [], relatedItems: real.length ? real : works };
}

async function jrt_taxRoute(url, hintTitle) {
  var isActress = /\/actor\/detail\//i.test(url);
  var slug = "";
  try { slug = decodeURIComponent((String(url).split("?")[0].split("#")[0].replace(/\/+$/, "").split("/").pop() || "")); } catch (_) { slug = ""; }
  var works = [];
  var pageTitle = "";
  try {
    var html = await jrt_getHtml(url);
    if (html) {
      works = jrt_parseCards(html, jrt_HOST);
      var tm = html.match(/<title>([\s\S]*?)<\/title>/i);
      if (tm) pageTitle = jrt_cleanLabel(tm[1]).split("|")[0].split("/")[0].trim();
    }
  } catch (_) { works = []; }
  if (!Array.isArray(works)) works = [];
  var realWorks = jrt_taxRealWorks(works);
  if (!realWorks.length) {
    try {
      var catId = "";
      var mm = url.match(/\/menu\/([^/?#]+)/);
      var km = url.match(/\/keywords\/movie\/([^/?#]+)/);
      var want = "";
      if (mm) want = mm[1];
      if (km) { try { want = decodeURIComponent(km[1]); } catch (_) { want = km[1]; } }
      for (var ci = 0; ci < jrt_CATS.length; ci++) { if (jrt_CATS[ci].path === want) { catId = jrt_CATS[ci].id; break; } }
      if (catId) {
        var lw = await jrt_loadList({ cat: catId, page: 1 });
        if (Array.isArray(lw)) { works = lw; realWorks = jrt_taxRealWorks(lw); }
      }
    } catch (_) {}
  }
  if (!realWorks.length && slug) {
    try {
      var sw = await jrt_search({ keyword: slug.replace(/-/g, " ") });
      if (Array.isArray(sw)) { works = sw; realWorks = jrt_taxRealWorks(sw); }
    } catch (_) {}
  }
  var title = hintTitle || (isActress ? pageTitle : slug) || slug || (isActress ? "演员" : "分类");
  return {
    id: url,
    type: "detail",
    mediaType: "movie",
    title: title,
    link: url,
    description: (isActress ? "演员" : "分类") + " · 共 " + realWorks.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: realWorks.length ? realWorks : works
  };
}


async function jrt_loadDetail(link) {
  try {
    var inObj = (link && typeof link === "object") ? link : null;
    var rawLink = jrt_unwrapLink(link);
    if (!rawLink) rawLink = jrt_t(link);
    if (rawLink && rawLink.indexOf("http") !== 0 && rawLink.indexOf("/") < 0 && rawLink.indexOf(":") < 0) {
      return await jrt_taxBareName(rawLink);
    }
    if (jrt_TAX_ACTRESS_RE.test(rawLink) || jrt_TAX_GENRE_RE.test(rawLink)) {
      return await jrt_taxRoute(rawLink, inObj ? inObj.title : null);
    }
    var path = jrt_detailPath(link);
    if (!path) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    var durl = path.indexOf("http") === 0 ? path : jrt_HOST + path;
    var html = await jrt_getHtml(path);
    if (!html) return { id: durl, type: "url", title: "详情获取失败", description: "页面无返回" };
    var mainTitle = jrt_extractLd(html, "name");
    if (!mainTitle) {
      var tM = html.match(/<title>(.*?)<\/title>/i);
      if (tM) mainTitle = jrt_cleanLabel(tM[1]).replace(/\s*\|\s*Javrate\s*$/i, "").trim();
    }
    if (!mainTitle) mainTitle = "精彩视频";
    // 封面：详情页 _m.webp 大图优先，退回 JSON-LD thumbnailUrl，均为 picture.avking.xyz 直链
    var posterPic = "";
    var mPosters = html.match(/https:\/\/picture\.avking\.xyz[^"' \s<>]+?_m\.webp/g);
    if (mPosters && mPosters.length) posterPic = mPosters[0];
    if (!posterPic) posterPic = jrt_extractLd(html, "thumbnailUrl");
    if (!posterPic) {
      var ogM = html.match(/property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
      if (ogM) posterPic = jrt_normUrl(jrt_t(ogM[1]));
    }
    var desc = jrt_extractLd(html, "description");
    var code = jrt_extractLd(html, "value");
    var payload = jrt_extractPayload(html);
    var result = {
      id: durl,
      type: "detail",
      title: mainTitle,
      name: mainTitle,
      description: desc || "JavRate",
      mediaType: "movie",
      link: durl,
      coverUrl: posterPic,
      posterPath: posterPic,
      backdropPath: posterPic,
      playerType: "app"
    };
    if (code) result.description = (code ? code : "") + (desc ? "\n" + desc : "");
    if (payload) {
      // v1.0.5（照 my-rex 结构）：详情现取签名 master 构造三档变体地址，seasons[].episodes
      // 与 episodeItems[] 每项都带 videoUrl（hls-relay 中转地址，ctx 带 payload 供自愈），
      // REX episodes 数组同步保留作兼容。App 渲染的正是 seasons/episodes + episodeItems
      // 这套；REX episodes 数组本身不被渲染。master 现取现用、token 仅 30 秒。
      var epBase = durl + "@@" + payload;
      var master = "";
      try { master = await jrt_resolveSignedMaster(durl, payload); } catch (e) { master = ""; }
      if (!master) master = "relay";
      if (master) {
        var resNames = ["1080p", "720p"];
        var resKeys = ["1080p", "720p"];
        var eps = [];
        var sEps = [];
        var items = [];
        var playHdrs = { "User-Agent": jrt_UA, "Referer": jrt_HOST + "/" };
        for (var ri = 0; ri < resNames.length; ri++) {
          var epLink = epBase + "@@" + resKeys[ri];
          // 变体/分片行是裸地址，token 必须逐请求贴：直出必 403（2026-12-03 实证）。
          // 集里带 jrrelay 中转地址（单次调用内现铸+贴 token 取片，已实测分片通）。
          var rowUrl = jrt_jrRelayUrl(payload, resKeys[ri].replace("p", ""));
          var directOk = true;
          eps.push({ name: resNames[ri], link: epLink, videoUrl: rowUrl });
          sEps.push({ title: resNames[ri], link: epLink, videoUrl: rowUrl, episodeNumber: ri + 1 });
          items.push({ id: epLink, type: "url", title: mainTitle + " " + resNames[ri], name: resNames[ri], mediaType: "movie", seasonNumber: 1, episodeNumber: ri + 1, link: epLink, videoUrl: rowUrl, posterPath: posterPic, coverUrl: posterPic, backdropPath: posterPic, playerType: directOk ? "system" : "app", customHeaders: playHdrs });
        }
        result.episodes = eps;
        result.seasons = [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sEps }];
        result.episodeItems = items;
        result.childItems = items;
      } else {
        var epLink = epBase;
        result.episodes = [{ name: "正片", link: epLink }];
        result.episodeItems = [{ id: epLink, title: mainTitle + " 正片", name: "正片", mediaType: "movie", seasonNumber: 1, episodeNumber: 1, link: epLink }];
        result.childItems = result.episodeItems;
      }
    }
    var tax = jrt_extractTaxonomyFromHtml(html);
    if (tax.peoples.length) result.peoples = tax.peoples;
    if (tax.genreItems.length) result.genreItems = tax.genreItems;
    var stills = [];
    var reSt = /data-photo-url="([^"]+_l\.webp)"/g;
    var mSt;
    while ((mSt = reSt.exec(html)) !== null) {
      if (stills.indexOf(mSt[1]) < 0) stills.push(mSt[1]);
      if (stills.length >= 8) break;
    }
    if (stills.length) result.backdropPaths = stills;
    return result;
  } catch (e) {
    return { id: String(link || "err"), type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// 播放：现取 player v2 抽签名 master（cloud-*.avking.xyz…playlist.m3u8…token=…）
// 播放页取数：直连腿单独先行（token 绑铸造出口 IP，只有手机直连铸的 token 手机能播；
// 竞速让中转腿抢赢会铸出绑中转 IP 的死 token）。直连失败才依次走中转腿。

async function jrt_getPlayerHtml(payload) {
  var url = jrt_HOST + "/player/v2?payload=" + encodeURIComponent(payload);
  var headers = {
    "User-Agent": jrt_UA,
    "Referer": jrt_HOST + "/",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
  };
  var legs = [
    { u: url, h: headers },
    { u: jrt_viaWorker(url), h: headers },
    { u: "https://r.jina.ai/" + url, h: { "User-Agent": jrt_UA, "x-respond-with": "html" } },
    { u: "https://f4-sess-acme-a76e1.vercel.app/api/jfetch?u=" + encodeURIComponent(url), h: { "User-Agent": jrt_UA } },
    { u: "https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=" + encodeURIComponent(url), h: { "User-Agent": jrt_UA } }
  ];
  for (var i = 0; i < legs.length; i++) {
    try {
      var res = await Widget.http.get(legs[i].u, { headers: legs[i].h, timeout: 20000 });
      var body = res && res.data != null ? String(res.data) : "";
      if (res && res.status != null && res.status !== 200) continue;
      if (body && body.length > 500 && !jrt_isChallengeHtml(body) && /avking\.xyz/.test(body)) return body;
    } catch (e) {}
  }
  return "";
}


// ---- 纯 JS SHA-256 + HMAC（REX 沙箱无 crypto；/api/token/generate 签名用）----

function jrt_jrSha256(bytes) {
  var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  var msg = bytes.slice();
  var bitLen = msg.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  msg.push(0, 0, 0, 0, (bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
  function rr(x, n) { return (x >>> n) | (x << (32 - n)); }
  for (var off = 0; off < msg.length; off += 64) {
    var w = new Array(64);
    for (var i = 0; i < 16; i++) w[i] = (msg[off + i * 4] << 24) | (msg[off + i * 4 + 1] << 16) | (msg[off + i * 4 + 2] << 8) | msg[off + i * 4 + 3];
    for (var i2 = 16; i2 < 64; i2++) {
      var s0 = rr(w[i2 - 15], 7) ^ rr(w[i2 - 15], 18) ^ (w[i2 - 15] >>> 3);
      var s1 = rr(w[i2 - 2], 17) ^ rr(w[i2 - 2], 19) ^ (w[i2 - 2] >>> 10);
      w[i2] = (w[i2 - 16] + s0 + w[i2 - 7] + s1) | 0;
    }
    var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (var jrt_t = 0; jrt_t < 64; jrt_t++) {
      var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
      var ch = (e & f) ^ (~e & g);
      var t1 = (h + S1 + ch + K[jrt_t] + w[jrt_t]) | 0;
      var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
      var maj = (a & b) ^ (a & c) ^ (b & c);
      var t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  var out = [];
  for (var j = 0; j < 8; j++) out.push((H[j] >>> 24) & 255, (H[j] >>> 16) & 255, (H[j] >>> 8) & 255, H[j] & 255);
  return out;
}

function jrt_jrStrBytes(s) {
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 128) out.push(c);
    else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
    else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
  }
  return out;
}

function jrt_jrB64(bytes) {
  var T = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += T[a >> 2] + T[((a & 3) << 4) | (b >> 4)] + (i + 1 < bytes.length ? T[((b & 15) << 2) | (c >> 6)] : "=") + (i + 2 < bytes.length ? T[c & 63] : "=");
  }
  return out;
}

function jrt_jrHmacB64(keyStr, msgStr) {
  var key = jrt_jrStrBytes(keyStr);
  if (key.length > 64) key = jrt_jrSha256(key);
  while (key.length < 64) key.push(0);
  var ipad = key.map(function (b) { return b ^ 0x36; });
  var opad = key.map(function (b) { return b ^ 0x5c; });
  return jrt_jrB64(jrt_jrSha256(opad.concat(jrt_jrSha256(ipad.concat(jrt_jrStrBytes(msgStr))))));
}

function jrt_extractPlayerCfg(html) {
  function get(k) {
    // sessionId 是 var 赋值式（var sessionId = '...'），其余冒号式：两种都认
    var m = html.match(new RegExp(k + "\\s*[:=]\\s*'([^']+)'")) || html.match(new RegExp(k + "\\s*[:=]\\s*(\\d+)"));
    return m ? m[1] : "";
  }
  var cfg = {
    sessionId: get("sessionId"), movieId: get("movieId"), guidId: get("guidId"),
    apiSecret: get("apiSecret"), apiSecretIssuedAt: get("apiSecretIssuedAt"),
    initialSignedUrl: get("initialSignedUrl")
  };
  return (cfg.sessionId && cfg.movieId && cfg.guidId && cfg.apiSecret) ? cfg : null;
}

async function jrt_mintTokenApi(cfg, playerUrl) {
  var ts = Math.floor(Date.now() / 1000);
  var signature = jrt_jrHmacB64(cfg.apiSecret, cfg.movieId + "|" + ts + "|" + cfg.sessionId);
  var body = JSON.stringify({
    sessionId: cfg.sessionId, movieId: cfg.movieId, guidId: cfg.guidId,
    apiSecretIssuedAt: parseInt(cfg.apiSecretIssuedAt, 10) || ts,
    timestamp: ts, url: playerUrl, signature: signature
  });
  function parseTok(res) {
    if (!res) return null;
    var raw = res.data != null ? String(res.data) : "";
    var j = null;
    try { j = JSON.parse(raw); } catch (e) { j = null; }
    var d = j && j.data;
    return (d && d.token) ? { token: String(d.token), tokenPath: String(d.tokenPath || ""), expires: parseInt(d.expires, 10) || (ts + 30) } : null;
  }
  try {
    var r = await Widget.http.post(jrt_HOST + "/api/token/generate", body, {
      headers: { "User-Agent": jrt_UA, "Referer": playerUrl, "Origin": jrt_HOST, "Content-Type": "application/json", "Accept": "application/json" },
      timeout: 15000
    });
    var tok = parseTok(r);
    if (tok) return tok;
  } catch (e) {}
  try {
    var r2 = await Widget.http.post("https://f4-sess-acme-a76e1.vercel.app/api/jpost?u=" + encodeURIComponent(jrt_HOST + "/api/token/generate"), body, {
      headers: { "User-Agent": jrt_UA, "Content-Type": "application/json", "x-json": "1", "x-ref": playerUrl },
      timeout: 15000
    });
    var tok2 = parseTok(r2);
    if (tok2) return tok2;
  } catch (e) {}
  return null;
}


async function jrt_resolveSignedMaster(durl, payload) {
  var playerHtml = await jrt_getPlayerHtml(payload);
  if (!playerHtml) return "";
  var found = [];
  var re = /https:\/\/cloud-[a-z0-9-]+\.avking\.xyz[^"' \s<>]+?playlist\.m3u8[^"' \s<>]*/g;
  var m;
  while ((m = re.exec(playerHtml)) !== null) {
    var u = jrt_unescapeHtml(m[0]);
    if (u.indexOf("token=") >= 0 && found.indexOf(u) < 0) found.push(u);
  }
  if (!found.length) return "";
  // 页面 token 绑取页出口 IP: 用 config apiSecret 在手机侧现铸新 token 替换
  // (2026-12-03 /api/token/generate 实测协议; 中转腿取页时不现铸分片必 403)。
  var cfg = jrt_extractPlayerCfg(playerHtml);
  if (cfg) {
    var playerUrl = jrt_HOST + "/player/v2?payload=" + encodeURIComponent(payload);
    var tok = await jrt_mintTokenApi(cfg, playerUrl);
    if (tok) {
      var base = (cfg.initialSignedUrl && cfg.initialSignedUrl.indexOf("playlist.m3u8") >= 0)
        ? jrt_unescapeHtml(cfg.initialSignedUrl) : found[0];
      var tpM = base.match(/[?&]token_path=([^&]+)/);
      var tp = tpM ? tpM[1] : (tok.tokenPath || "");
      return base.split("?")[0] + "?token=" + encodeURIComponent(tok.token) + "&expires=" + tok.expires + (tp ? "&token_path=" + tp : "");
    }
  }
  return found[0];
}


// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jrt_subExtractCode(text) {
  var s = String(text || "").toUpperCase();
  s = s.replace(/[A-Z0-9]{2,}\s*[._-]\s*(?:19|20)\d{2}\s*[._-]\s*\d{1,2}\s*[._-]\s*\d{1,2}/g, " ");
  s = s.replace(/[._]/g, " ").replace(/\s+/g, " ");
  var pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{3,8}[A-Z]?\b/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = s.match(pats[i]);
    if (!m) continue;
    var got = m[0].replace(/\s+/g, "-").replace(/-+/g, "-");
    var ym = got.match(/^([A-Z]{2,10})-(\d{2,8})$/);
    if (ym && /^(19|20)\d{2}$/.test(ym[2])) continue;
    if (ym && ym[1].length > 6 && !/\d/.test(ym[1])) continue;
    return got;
  }
  return "";
}

function jrt_avdbTierOf(name) {
  var jrt_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jrt_t)) return 1;
  return 0;
}

function jrt_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jrt_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jrt_unwrapLink === "function") ? jrt_unwrapLink(params) : "";
    if (lk) {
      var c2 = jrt_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jrt_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var u = eps[i] && (eps[i].videoUrl || eps[i].url || eps[i].link);
    if (u) rows.push({ name: eps[i].name || eps[i].title || "播放", url: u, playerType: eps[i].playerType || "app", customHeaders: eps[i].customHeaders });
  }
  if (!rows.length && dd.videoUrl) rows.push({ name: "播放", url: dd.videoUrl, playerType: dd.playerType || "app", customHeaders: dd.customHeaders });
  return rows;
}
// ---- AVDB 外来流判定（补丁）：裸 m3u8/mp4 只有自家流 host 才算自家链接；
// AVDB 自带的外来流不算，先走回落现搜现解（无码优先），搜不到才最后透传。----

function jrt_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["javrate.li768435813.workers.dev", "hls-relay.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javrate.com"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jrt_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jrt_avdbIsOwnStreamHost(u);
}

function jrt_avdbRawLinkOf(params) {
  var v = params, depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return v;
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.link === "string" && v.link) return v.link;
    if (typeof v.videoUrl === "string" && v.videoUrl) return v.videoUrl;
    if (typeof v.id === "string" && v.id) return v.id;
    if (typeof v.url === "string" && v.url) return v.url;
    if (v.item) { v = v.item; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    return "";
  }
  return "";
}

function jrt_avdbIsOwnLink(raw) {
  if (jrt_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jrt_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    if (typeof jrt_HOST !== "undefined" && jrt_HOST) host = String(jrt_HOST);
    else if (typeof BASE !== "undefined" && BASE) host = String(BASE);
    else if (typeof SITE !== "undefined" && SITE) host = String(SITE);
  } catch (e) {}
  if (!host) return true;
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jrt_loadResourceWrap(params) {
  var rawLink = jrt_avdbRawLinkOf(params);
  if (jrt_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jrt_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jrt_codeFromParams(params);
    if (!code) return [];
    var hits = await jrt_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jrt_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var dd = await jrt_loadDetail(target);
    var rows = jrt_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return jrt_avdbTierOf(b.name) - jrt_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jrt_loadResource(params) {
  var rows = await jrt_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jrt_avdbRawLinkOf(params);
    if (jrt_avdbIsBareForeignStream(rawLink)) {
      var o = await jrt_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jrt_loadResourceOrig(params) {
  // v1.0.4：先 unwrapLink（App 可能把集对象直接传参），再按 @@ 切段。
  // 集链接形态：<详情地址>@@<payload>@@<1080p|720p|auto>；兼容旧单集 <详情地址>@@<payload>（默认自适应）。
  var raw = jrt_unwrapLink(params);
  if (!raw && params && typeof params === "object") {
    raw = jrt_unwrapLink(params.link) || jrt_unwrapLink(params.url) || jrt_unwrapLink(params.id) || jrt_unwrapLink(params.item);
  }
  if (!raw) return [];
  var parts = raw.split("@@");
  var durl = parts[0] || "";
  var payload = parts[1] || "";
  var want = parts[2] || "auto";
  if (!payload) {
    // 兼容直接传 payload
    payload = durl;
    durl = "";
    want = "auto";
  }
  if (!payload) return [];
  var target = "";
  try { target = await jrt_resolveSignedMaster(durl, payload); } catch (e) { target = ""; }
  if (!target) {
    try {
      var html2 = await jrt_getHtml(durl || jrt_HOST + "/");
      var p2 = html2 ? jrt_extractPayload(html2) : "";
      if (p2 && p2 !== payload) target = await jrt_resolveSignedMaster(durl, p2);
    } catch (e) {}
  }
  // 拿不到签名 master 就返回空，让 App 明确显示无播放地址（已知裸 contentUrl 直接取 403，返回它只会让播放器空转）。
  if (!target) return [];
  // 1.0.14：签名 token 与取 player 页的出口 IP 绑定，Worker 中转出口不一致必 502；
  // 改直出签名变体地址（设备取页与播放同 IP），先设备侧验播单，验不过再回落中转行。
  if (want === "auto") want = "1080p";
  // 变体/分片裸地址须逐请求贴 token：走 jrrelay（单次调用现铸+取片）。
  return [{ name: want, url: jrt_jrRelayUrl(payload, want.replace("p", "")), playerType: "system", customHeaders: { "User-Agent": jrt_UA } }];
}

