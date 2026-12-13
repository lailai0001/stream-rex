// JAV聚合4 stream 资源模块 for REX (lai_stream_jav_agg4 v1.0.2)
// 22 腿大聚合拆分之其一（2026-11-30）：22 腿并行太慢，拆成 6 个 4 腿聚合，
// 本模块只含 JavDO、JavGG、JavHD、JavHD.Today 4 条腿，逻辑与大聚合一致（无码优先、720p+、去重、上限 24 行）。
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
  id: "lai_stream_jav_agg4",
  title: "JAV聚合4",
  version: "1.0.3",
  requiredVersion: "0.0.1",
  description: "JAV聚合4 stream：按番号聚合 JavDO、JavGG、JavHD、JavHD.Today 播放源（无码优先，无匹配返回空）",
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
  { name: "JavDO", fn: jdo_loadResource },
  { name: "JavGG", fn: jgg_loadResource },
  { name: "JavHD", fn: jhd_loadResource },
  { name: "JavHD.Today", fn: jht_loadResource }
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


var jdo_HOST = "https://jav.do";

var jdo_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

var jdo_WORKER = "https://javdo-fetch.li768435813.workers.dev";
// 播放中转：mostplayer HEAD 回 403，REX system 播放器探针 HEAD 会卡住转圈
// （与 javlust R2 同款问题）。改走已部署的 javlust-r2 通用中转（HEAD 回 200、
// Range 透传），播放器只碰 workers.dev。

var jdo_RELAY = "https://javlust-r2.li768435813.workers.dev/play?u=";


function jdo_t(v) {
  return String(v == null ? "" : v).trim();
}


function jdo_cleanText(s) {
  return jdo_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}


function jdo_firstMatch(text, re, idx) {
  var m = String(text || "").match(re);
  return m ? jdo_t(m[idx || 1] || "") : "";
}


function jdo_absUrl(url) {
  url = jdo_t(url);
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.charAt(0) === "/") return jdo_HOST + url;
  return jdo_HOST + "/" + url;
}


function jdo_pageHeaders(referer) {
  return {
    "User-Agent": jdo_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || jdo_HOST + "/"
  };
}


async function jdo_getFull(url, referer) {
  var res = await Widget.http.get(url, { headers: jdo_pageHeaders(referer) });
  var body = res && res.data != null ? String(res.data) : "";
  var headers = (res && res.headers) || {};
  return { body: body, headers: headers, status: (res && res.status) || 0 };
}


async function jdo_getText(url, referer) {
  var r = await jdo_getFull(url, referer);
  if (!r.body) throw new Error("空回应");
  return r.body;
}


function jdo_parseCards(html) {
  var items = [];
  var seen = {};
  var re = /<a href="(https:\/\/jav\.do\/videos\/[^"]+)" title="([^"]*)" aria-label="[^"]*">([\s\S]{0,2000}?)<\/a>/gi;
  var m;
  while ((m = re.exec(html))) {
    var href = m[1];
    if (seen[href]) continue;
    seen[href] = 1;
    var title = jdo_cleanText(m[2]);
    if (!title || title.length < 2) continue;
    var pic = "";
    var im = m[3].match(/<img[^>]*src\s*=\s*"([^"]+)"/i);
    if (im && im[1] && !/placeholder/i.test(im[1])) pic = im[1];
    items.push({
      id: href,
      type: "url",
      title: title,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: href,
      description: "",
      mediaType: "movie"
    });
    if (items.length >= 60) break;
  }
  return items;
}


function jdo_listOrMsg(html, url) {
  if (!html) return [{ id: "empty", type: "url", title: "空页面" }];
  var list = jdo_parseCards(html);
  return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关内容", description: "URL: " + url }];
}


function jdo_listUrl(cat, page) {
  page = Math.max(1, parseInt(page, 10) || 1);
  cat = jdo_t(cat) || "/videos";
  var u = jdo_HOST + "/" + cat.replace(/^\/+/, "");
  if (page > 1) u += (u.indexOf("?") >= 0 ? "&" : "?") + "page=" + page;
  return u;
}


async function jdo_loadList(params) {
  params = params || {};
  var page = parseInt(params.page, 10) || 1;
  var cat = String(params.path || params.cat || params.peopleId || params.genreId || "/videos");
  if (/^https?:\/\//i.test(cat)) cat = cat.replace(/^https?:\/\/[^/]+\//, "");
  var url = jdo_listUrl(cat, page);
  try {
    var html = await jdo_getText(url, jdo_HOST + "/");
    return jdo_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}


function jdo_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jdo_search(params) {
  params = params || {};
  var wd = jdo_pickKeyword(params);
  var page = parseInt(params.page, 10) || 1;
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  var url = jdo_HOST + "/search?q=" + encodeURIComponent(wd) + (page > 1 ? "&page=" + page : "");
  try {
    var html = await jdo_getText(url, jdo_HOST + "/");
    return jdo_listOrMsg(html, url);
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}

// Set-Cookie -> Cookie 头（只取真实 cookie 名值，剔 expires/path/domain 等属性）

function jdo_cookieFromHeaders(headers) {
  try {
    if (!headers) return "";
    var raw = "";
    if (typeof headers.getSetCookie === "function") {
      var arr = headers.getSetCookie();
      if (arr && arr.length) raw = arr.join(", ");
    }
    if (!raw) raw = headers["set-cookie"] || headers["Set-Cookie"] || "";
    if (Array.isArray(raw)) raw = raw.join(", ");
    if (typeof raw !== "string" || !raw) return "";
    var attrs = { expires: 1, path: 1, domain: 1, "max-age": 1, samesite: 1, secure: 1, httponly: 1 };
    var pairs = [];
    var seen = {};
    var re = /([A-Za-z0-9_-]+)=([^;,]+)/g;
    var m;
    while ((m = re.exec(raw))) {
      var name = m[1];
      if (attrs[name.toLowerCase()]) continue;
      if (seen[name]) continue;
      seen[name] = 1;
      pairs.push(name + "=" + jdo_t(m[2]));
    }
    return pairs.join("; ");
  } catch (e) {
    return "";
  }
}

// POST（带守卫）：运行时无 post 方法时返回空，调用方按失败降级

async function jdo_httpPostRaw(url, bodyText, headers) {
  try {
    if (typeof Widget.http.post === "function") {
      var res = await Widget.http.post(url, bodyText, { headers: headers });
      if (res && res.data != null) return res.data;
      if (typeof res === "string") return res;
    }
  } catch (e) { /* 降级 */ }
  return null;
}

// Worker 中转解析（主修法，与猫源同款）：GET {WORKER}/resolve?u=<详情URL>，
// Worker 在单次调用内完成 详情页取 Cookie -> POST resolve 全链，返回新鲜直链；
// 沙箱里只要 GET，不用 POST、不用 Cookie。失败返回空，不抛错。

async function jdo_resolveViaWorker(durl) {
  var out = { url: "", embedUrl: "" };
  try {
    var res = await Widget.http.get(jdo_WORKER + "/resolve?u=" + encodeURIComponent(durl), { headers: { "User-Agent": jdo_UA } });
    var raw = res && res.data != null ? res.data : "";
    var j = null;
    try { j = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { j = null; }
    if (j && j.ok && j.url) out.url = String(j.url);
    if (j && j.embedUrl) out.embedUrl = String(j.embedUrl);
  } catch (e) { /* 降级 */ }
  return out;
}

// 详情页 -> resolve POST 取直链（现取现投，票据 180 秒）；返回 { url, embedUrl }

function jdo_unpackDoo(html) {
  var m = String(html || "").match(/eval\(function\(p,a,c,k,e,[dr]\)[\s\S]*?\}\('([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([^']*)'\.split\('\|'\)/);
  if (!m) return "";
  var p = m[1], a = parseInt(m[2], 10), c = parseInt(m[3], 10), k = m[4].split("|");
  function e(n) { return (n < a ? "" : e(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36)); }
  while (c--) { if (k[c]) p = p.replace(new RegExp("\\b" + e(c) + "\\b", "g"), k[c]); }
  return p;
}

async function jdo_resolveDooplayer(embedUrl, durl) {
  var out = { url: "", rows: [] };
  if (!embedUrl) return out;
  var html = "";
  var legs = [embedUrl, "https://site-fetch.li768435813.workers.dev/?u=" + encodeURIComponent(embedUrl)];
  for (var li = 0; li < legs.length && !html; li++) {
    try {
      var res = await Widget.http.get(legs[li], { headers: { "User-Agent": jdo_UA, "Referer": durl || jdo_HOST + "/" }, timeout: 9000 });
      var b = res && res.data != null ? String(res.data) : "";
      if (b && b.length > 500 && b.indexOf("522") < 0) html = b;
    } catch (e) {}
  }
  if (!html) return out;
  var up = jdo_unpackDoo(html) || html;
  var cands = [];
  ["hls3", "hls4", "hls2", "hls1"].forEach(function (key) {
    var mm = up.match(new RegExp('"' + key + '"\\s*:\\s*"([^"]+)"'));
    if (mm && mm[1]) {
      var u = mm[1].replace(/\\\//g, "/").replace(/\\u0026/g, "&");
      if (!/^https?:\/\//i.test(u)) {
        var om = String(embedUrl).match(/^(https?:\/\/[^\/]+)/);
        u = om ? om[1] + (u.charAt(0) === "/" ? u : "/" + u) : u;
      }
      if (cands.indexOf(u) < 0) cands.push(u);
    }
  });
  var fm = up.match(/file\s*:\s*"([^"]+\.m3u8[^"]*)"/);
  if (fm) { var fu = fm[1].replace(/\\\//g, "/"); if (cands.indexOf(fu) < 0) cands.push(fu); }
  var hdrs = { "User-Agent": jdo_UA, "Referer": embedUrl, "Origin": (String(embedUrl).match(/^(https?:\/\/[^\/]+)/) || [])[1] || "" };
  for (var ci = 0; ci < cands.length; ci++) {
    try {
      var mr = await Widget.http.get(cands[ci], { headers: hdrs, timeout: 10000 });
      var mb = mr && mr.data != null ? String(mr.data) : "";
      if (mb.indexOf("#EXTM3U") < 0) continue;
      var vars = [];
      var lines = mb.split("\n");
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i].trim();
        if (ln.indexOf("#EXT-X-STREAM-INF") === 0) {
          var rm = ln.match(/RESOLUTION=(\d+)x(\d+)/);
          var vu = (lines[i + 1] || "").trim();
          if (vu && vu.charAt(0) !== "#") {
            if (!/^https?:\/\//i.test(vu)) {
              var om2 = String(cands[ci]).match(/^(https?:\/\/[^\/]+)/);
              vu = vu.charAt(0) === "/" ? (om2 ? om2[1] + vu : vu) : String(cands[ci]).replace(/[^\/]*$/, "") + vu;
            }
            vars.push({ h: rm ? parseInt(rm[2], 10) : 0, url: vu });
          }
        }
      }
      if (vars.length) {
        vars.sort(function (a, b) { return b.h - a.h; });
        var keep = vars.filter(function (v) { return v.h >= 720; });
        if (!keep.length) keep = vars;
        out.rows = keep.map(function (v) { return { name: v.h ? v.h + "p" : "正片", url: v.url, headers: hdrs }; });
        out.url = out.rows[0].url;
        return out;
      }
      out.rows = [{ name: "正片", url: cands[ci], headers: hdrs }];
      out.url = cands[ci];
      return out;
    } catch (e) {}
  }
  return out;
}

async function jdo_resolvePlay(durl, html, cookie) {
  var out = { url: "", embedUrl: "" };
  try {
    var em = String(html || "").match(/data-embed-url="([^"]+)"/i);
    if (em) out.embedUrl = em[1];
    var tm = String(html || "").match(/name="csrf-token"\s+content="([^"]+)"/i);
    var rm = String(html || "").match(/data-resolve-url="([^"]+)"/i);
    if (!tm || !rm) return out;
    var headers = {
      "User-Agent": jdo_UA,
      "Accept": "application/json",
      "Content-Type": "application/json",
      "X-CSRF-TOKEN": tm[1],
      "X-Requested-With": "XMLHttpRequest",
      "Referer": durl
    };
    if (cookie) headers["Cookie"] = cookie;
    var raw = await jdo_httpPostRaw(rm[1], "{}", headers);
    if (raw == null) return out;
    var j = null;
    try { j = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { j = null; }
    if (j && j.ok && j.url) out.url = String(j.url);
  } catch (e) { /* 降级 */ }
  return out;
}

// unwrapLink：App 可能把卡片对象直接传给 loadDetail/loadResource，String(对象)
// 得 "[object Object]"，递归从对象/字符串/数组里抠出链接字符串，优先 videoUrl
// （集对象自带可播地址）。

function jdo_unwrapLink(v) {
  var depth = 0;
  while (v != null && depth < 6) {
    if (typeof v === "string") return jdo_t(v);
    if (typeof v !== "object") return "";
    if (Array.isArray(v)) { v = v.length ? v[0] : ""; depth++; continue; }
    if (typeof v.videoUrl === "string" && v.videoUrl) return jdo_t(v.videoUrl);
    if (typeof v.link === "string" && v.link) return jdo_t(v.link);
    if (typeof v.url === "string" && v.url) return jdo_t(v.url);
    if (typeof v.id === "string" && v.id) return jdo_t(v.id);
    if (v.item) { v = v.item; depth++; continue; }
    if (v.videoUrl) { v = v.videoUrl; depth++; continue; }
    if (v.link) { v = v.link; depth++; continue; }
    if (v.url) { v = v.url; depth++; continue; }
    if (v.id) { v = v.id; depth++; continue; }
    return "";
  }
  return "";
}


function jdo_buildDetailRows(url, title, pic, rows, embedUrl) {
  var eps = [];
  var sEps = [];
  var items = [];
  for (var i = 0; i < rows.length; i++) {
    var n = i + 1;
    eps.push({ name: rows[i].name, link: url });
    sEps.push({ title: rows[i].name, videoUrl: rows[i].url, episodeNumber: n });
    items.push({ id: url + "@@" + rows[i].name, type: "url", title: title + " " + rows[i].name, name: rows[i].name, mediaType: "movie", seasonNumber: 1, episodeNumber: n, videoUrl: rows[i].url, link: url, posterPath: pic, coverUrl: pic, playerType: "system", customHeaders: rows[i].headers });
  }
  if (!items.length) return null;
  return { id: url, type: "detail", title: title, link: url, posterPath: pic, coverUrl: pic, backdropPath: pic, episodes: eps, seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sEps }], episodeItems: items, childItems: items };
}

function jdo_buildDetail(url, title, pic, mp4Url, embedUrl) {
  var eps = [];
  var sEps = [];
  var items = [];
  if (mp4Url) {
    // 对照 javlust：集直接带真 videoUrl，App 直接播，不再显示“按需解析”。
    // 1.0.2 的懒解析在真机上基本不工作（用户明令）。地址是 loadDetail 时现铸的
    // 新鲜 mostplayer 链接，包进 javlust-r2 中转（HEAD 回 200，解决 mostplayer
    // HEAD 403 卡转圈）。票据若过期，刷新详情即可重取。
    var playUrl = jdo_RELAY + encodeURIComponent(mp4Url);
    eps.push({ name: "正片", link: url });
    sEps.push({ title: "正片", videoUrl: playUrl, episodeNumber: 1 });
    items.push({ id: url, type: "url", title: title + " 正片", name: "正片", mediaType: "movie", seasonNumber: 1, episodeNumber: 1, videoUrl: playUrl, link: url, posterPath: pic, coverUrl: pic, playerType: "system", customHeaders: { "User-Agent": jdo_UA, "Referer": url } });
  }
  if (embedUrl) {
    var n = items.length + 1;
    eps.push({ name: "网页播放", link: embedUrl });
    sEps.push({ title: "网页播放", videoUrl: embedUrl, episodeNumber: n });
    items.push({ id: embedUrl, type: "url", title: title + " 网页播放", name: "网页播放", mediaType: "movie", seasonNumber: 1, episodeNumber: n, videoUrl: embedUrl, link: embedUrl, posterPath: pic, coverUrl: pic, playerType: "app", customHeaders: { "User-Agent": jdo_UA, "Referer": url } });
  }
  if (!items.length) return null;
  return {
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
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 取该分类的全部影片，取不到则 search 回落）。
// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 实测修正（2026-11-25，真站页验证）：详情页有大量 /stars/by-attribute/ 属性
// 筛选链接（Twenties/Slim/MILF……），旧正则把它们当成演员（23 个假演员）；已
// 过滤 by-attribute，只保留 /stars/<人名> 真演员（如 Hitomi Enshiro）。演员页
// 实测干净（Hitomi Enshiro 页 25 部含本片 CESD-175；Drama 分类页 25 部）。
// 注意：FC2PPV 合集类详情页本身无个人演员字段，该类留空 peoples、不编造。

var jdo_TAX_HOST_OVERRIDE = "";

var jdo_TAX_BASE = jdo_HOST;

var jdo_TAX_ACTRESS_RE = /\/(actress(es)?|actors?|pornstars?|stars?|models?|performers?|idols?)\//i;

var jdo_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|category|labels?|makers?|channels?)\//i;

var jdo_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|category|actress(es)?|actors?|pornstars?|stars?|models?|makers?|channels?|labels?|all|全部|分类|演员|标签|女优|题材|片商)$/i;

function jdo_taxAbs(href) {
  var s = String(href || "").split("#")[0];
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  var base = jdo_TAX_HOST_OVERRIDE || jdo_TAX_BASE;
  base = String(base || "").replace(/\/+$/, "");
  if (s.charAt(0) === "/") return base + s;
  return base + "/" + s;
}

function jdo_taxSlugOf(abs, isActress) {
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


function jdo_taxIsBareName(s) {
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

function jdo_taxSlugifyName(name) {
  var s = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s;
}

function jdo_taxRealWorks(list) {
  var out = [];
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    var w = arr[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty") out.push(w);
  }
  return out;
}


function jdo_extractTaxonomyFromHtml(html, hostOverride) {
  if (hostOverride) jdo_TAX_HOST_OVERRIDE = hostOverride;
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jdo_TAX_HOST_OVERRIDE || jdo_TAX_BASE || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jdo_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jdo_taxAbs(href).split(" ").join("%20");
    if (!/^https?:\/\//i.test(abs)) continue;
    if (/\/stars\/by-attribute\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var isA = jdo_TAX_ACTRESS_RE.test(abs);
    var isG = !isA && jdo_TAX_GENRE_RE.test(abs);
    if (!isA && !isG) continue;
    var seg = jdo_taxSlugOf(abs, isA);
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

function jdo_taxNameFromUrl(url) {
  var s = String(url || "");
  if (s.indexOf("actor:") === 0) return s.slice(6);
  if (s.indexOf("tag:") === 0) return s.slice(4);
  if (s.indexOf("g:") === 0) return s.slice(2);
  var seg = jdo_taxSlugOf(s, false);
  var name = seg;
  try { name = decodeURIComponent(seg); } catch (e) { name = seg; }
  return String(name || "").replace(/\+/g, " ").trim();
}

function jdo_taxPathOf(u) {
  var p = String(u || "").replace(/^https?:\/\/[^/]+\//, "");
  if (p.charAt(0) === "/") p = p.slice(1);
  return p;
}

async function jdo_taxPrimaryWorks(url, name, isActress) {
  var p = jdo_taxPathOf(url).replace(/\/page\/\d+\/?$/i, "").replace(/\/+$/, "");
  try { return await jdo_loadList({ path: p, page: 1 }); } catch (e) { return []; }
}

async function jdo_taxWorksForName(name) {
  var slug = jdo_taxSlugifyName(name);
  if (slug) {
    try { var w = await jdo_loadList({ path: "stars/" + slug, page: 1 }); if (jdo_taxRealWorks(w).length) return { works: w, isActress: true }; } catch (e) {}
    try { var g = await jdo_loadList({ path: "genres/" + slug, page: 1 }); if (jdo_taxRealWorks(g).length) return { works: g, isActress: false }; } catch (e2) {}
  }
  try { var sw = await jdo_search({ keyword: name }); return { works: sw || [], isActress: true }; } catch (e3) { return { works: [], isActress: true }; }
}

async function jdo_taxRouteDetail(url, isActress, niceTitle) {
  var name = niceTitle || jdo_taxNameFromUrl(url);
  if (jdo_taxIsBareName(url)) {
    var br = null;
    try { br = await jdo_taxWorksForName(String(url)); } catch (e) { br = null; }
    var bw = (br && br.works) || [];
    var breal = jdo_taxRealWorks(bw);
    if (!breal.length) return null;
    var bisA = !!(br && br.isActress);
    return { id: url, type: "detail", mediaType: "movie", title: name || (bisA ? "演员" : "分类"), link: url, description: (bisA ? "演员" : "分类") + " · 共 " + breal.length + " 部作品", videoUrl: "", childItems: [], relatedItems: breal };
  }
  var works = [];
  try { works = await jdo_taxPrimaryWorks(url, name, isActress) || []; } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = jdo_taxRealWorks(works);
  if (!real.length) {
    try { var sw = await jdo_search({ keyword: name }); if (Array.isArray(sw)) works = sw; } catch (e2) {}
    real = jdo_taxRealWorks(works);
  }
  return { id: url, type: "detail", mediaType: "movie", title: name || (isActress ? "演员" : "分类"), link: url, description: (isActress ? "演员" : "分类") + " · 共 " + real.length + " 部作品", videoUrl: "", childItems: [], relatedItems: real.length ? real : works };
}



async function jdo_loadDetail(link) {
  try {
    var url = jdo_unwrapLink(link);
    var inTitle = (link && typeof link === "object") ? String(link.title || link.name || "") : "";
    if (jdo_taxIsBareName(url)) { try { var bd = await jdo_taxRouteDetail(url, false, inTitle); if (bd) return bd; } catch (e) {} }
    if (!/^https?:\/\//i.test(url)) url = jdo_absUrl(url);
    if (!url) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    if (jdo_TAX_ACTRESS_RE.test(url) || jdo_TAX_GENRE_RE.test(url) || url.indexOf("actor:") === 0 || url.indexOf("tag:") === 0) { return await jdo_taxRouteDetail(url, jdo_TAX_ACTRESS_RE.test(url) || url.indexOf("actor:") === 0, inTitle); }
    var r = await jdo_getFull(url, jdo_HOST + "/");
    var html = r.body;
    if (!html) return { id: url, type: "url", title: "解析失败", description: "详情页为空" };
    var title = jdo_firstMatch(html, /<title>([^<]*)<\/title>/i) || "jav.do";
    title = jdo_cleanText(title);
    var pic = jdo_firstMatch(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    var cookie = jdo_cookieFromHeaders(r.headers);
    var em0 = String(html || "").match(/data-embed-url="([^"]+)"/i);
    var embed0 = em0 ? em0[1] : "";
    var race = await Promise.all([
      jdo_resolveViaWorker(url).catch(function () { return { url: "", embedUrl: "" }; }),
      jdo_resolvePlay(url, html, cookie).catch(function () { return { url: "", embedUrl: "" }; }),
      jdo_resolveDooplayer(embed0, url).catch(function () { return { url: "", rows: [] }; })
    ]);
    var rs = race[0].url ? race[0] : (race[1].url ? race[1] : { url: "", embedUrl: race[1].embedUrl || race[0].embedUrl || embed0 });
    if (!rs.url && race[2].rows && race[2].rows.length) {
      var doo = race[2];
      if (doo.rows && doo.rows.length) {
        var tax0 = jdo_extractTaxonomyFromHtml(html);
        var d0 = jdo_buildDetailRows(url, title, pic, doo.rows, rs.embedUrl);
        if (d0) { if (tax0.peoples.length) d0.peoples = tax0.peoples; if (tax0.genreItems.length) d0.genreItems = tax0.genreItems; return d0; }
      }
    }
    var tax = jdo_extractTaxonomyFromHtml(html);
    var d = jdo_buildDetail(url, title, pic, rs.url, rs.embedUrl);
    if (d) { if (tax.peoples.length) d.peoples = tax.peoples; if (tax.genreItems.length) d.genreItems = tax.genreItems; return d; }
    return { id: url, type: "url", title: title, description: "未找到播放地址" };
  } catch (e) {
    return { id: String((link && link.link) || link || "err"), type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// 从入参对象里抠 jav.do 详情地址（旧版缓存详情的集只有 mostplayer 票据地址，
// link/id 里若有详情地址，点播时优先按它重新现铸）。

function jdo_detailUrlOf(params) {
  if (!params || typeof params !== "object") return "";
  var cands = [params.link, params.url, params.id];
  if (params.item && typeof params.item === "object") cands.push(params.item.link, params.item.url, params.item.id);
  for (var i = 0; i < cands.length; i++) {
    var s = cands[i];
    if (typeof s === "string" && /jav\.do\/videos\//i.test(s)) return s;
  }
  return "";
}

// 回落：直链原样透传；详情链接点播时经 Worker 重新现铸（票据 180 秒，点播那刻
// 的地址一定新鲜），Worker 失败再直连重解；仍失败给站内嗅探回落；全程
// try/catch、永不抛错、永不回空。

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jdo_subExtractCode(text) {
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

function jdo_avdbTierOf(name) {
  var jdo_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jdo_t)) return 1;
  return 0;
}

function jdo_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jdo_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jdo_unwrapLink === "function") ? jdo_unwrapLink(params) : "";
    if (lk) {
      var c2 = jdo_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jdo_avdbRowsFromDetail(dd) {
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

function jdo_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["javdo-fetch.li768435813.workers.dev", "javlust-r2.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["jav.do"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jdo_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jdo_avdbIsOwnStreamHost(u);
}

function jdo_avdbRawLinkOf(params) {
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

function jdo_avdbIsOwnLink(raw) {
  if (jdo_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jdo_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    if (typeof jdo_HOST !== "undefined" && jdo_HOST) host = String(jdo_HOST);
    else if (typeof BASE !== "undefined" && BASE) host = String(BASE);
    else if (typeof SITE !== "undefined" && SITE) host = String(SITE);
  } catch (e) {}
  if (!host) return true;
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jdo_loadResourceWrap(params) {
  var rawLink = jdo_avdbRawLinkOf(params);
  if (jdo_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jdo_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jdo_codeFromParams(params);
    if (!code) return [];
    var hits = await jdo_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jdo_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) {
      // 搜索无果时按 slug 直达详情（详情有集才认，防 404 页误认）
      var slugBase = code.toLowerCase();
      var cands = [jdo_HOST + "/videos/" + slugBase];
      for (var ci = 0; ci < cands.length && !target; ci++) {
        try {
          var dd0 = await jdo_loadDetail(cands[ci]);
          if (dd0 && dd0.episodeItems && dd0.episodeItems.length) target = cands[ci];
        } catch (e0) {}
      }
      if (!target) return [];
    }
    var dd = await jdo_loadDetail(target);
    var rows = jdo_avdbRowsFromDetail(dd);
    rows = rows.filter(function (r) { return r && /^https?:\/\//i.test(r.url || ""); });
    rows.sort(function (a, b) { return jdo_avdbTierOf(b.name) - jdo_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jdo_loadResource(params) {
  var rows = await jdo_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jdo_avdbRawLinkOf(params);
    if (jdo_avdbIsBareForeignStream(rawLink)) {
      var o = await jdo_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jdo_loadResourceOrig(params) {
  try {
    var raw = jdo_unwrapLink(params);
    if (!raw) return [];
    if (/dooplayer\.com/i.test(raw)) {
      return [{ name: "网页播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jdo_UA, "Referer": jdo_HOST + "/" } }];
    }
    // 旧版缓存详情的集自带 mostplayer 地址（详情时铸的票据已过期）：若入参里
    // 另有 jav.do 详情地址，优先按详情地址重新现铸，绝不直接播旧票据。
    var durl = jdo_detailUrlOf(params);
    if (durl) raw = durl;
    if (/mostplayer\.com\/stream/i.test(raw) || /\.(m3u8|mp4)/i.test(raw)) {
      return [{ name: "正片", url: jdo_RELAY + encodeURIComponent(raw), playerType: "system", customHeaders: { "User-Agent": jdo_UA, "Referer": jdo_HOST + "/" } }];
    }
    if (/jav\.do\/videos\//i.test(raw)) {
      var rs = await jdo_resolveViaWorker(raw);
      if (!rs.url) {
        var r = await jdo_getFull(raw, jdo_HOST + "/");
        if (r.body) {
          var cookie = jdo_cookieFromHeaders(r.headers);
          rs = await jdo_resolvePlay(raw, r.body, cookie);
        }
      }
      var rows = [];
      if (rs.url) rows.push({ name: "正片", url: jdo_RELAY + encodeURIComponent(rs.url), playerType: "system", customHeaders: { "User-Agent": jdo_UA, "Referer": raw } });
      if (rs.embedUrl) rows.push({ name: "网页播放", url: rs.embedUrl, playerType: "app", customHeaders: { "User-Agent": jdo_UA, "Referer": raw } });
      if (!rows.length) rows.push({ name: "网页播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jdo_UA, "Referer": jdo_HOST + "/" } });
      return rows;
    }
    if (/^https?:\/\//i.test(raw)) return [{ name: "播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jdo_UA, "Referer": jdo_HOST + "/" } }];
    return [];
  } catch (e) {
    return [];
  }
}


var jgg_SITE = "https://javgg.co";

var jgg_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

var jgg_REFERER = jgg_SITE + "/";
// vidhide 全链代理 Worker（用户已部署，沿用蜘蛛写死地址）

var jgg_VIDHIDE_WORKER = "https://javgg-vidhide.li768435813.workers.dev";

// 10 个真实分类（与蜘蛛 CATS 一致，2026-10-20 蜘蛛实测）
// kind: 'path' 普通列表页翻页 /page/N/；'search' 搜索页翻页 &paged=N

function jgg_t(v) {
  return String(v == null ? "" : v).trim();
}


function jgg_clean(s) {
  return jgg_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&ndash;/g, "-")
    .replace(/&mdash;/g, "-")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}


function jgg_fixUrl(u) {
  u = jgg_t(u);
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return jgg_SITE + u;
  return u;
}


function jgg_hostOf(u) {
  var m = String(u || "").match(/^https?:\/\/([^/]+)/i);
  return m ? m[1].toLowerCase() : "";
}


function jgg_originOf(u) {
  var m = String(u || "").match(/^(https?:\/\/[^/]+)/i);
  return m ? m[1] : "";
}


function jgg_codeOf(u) {
  var path = String(u || "").split("?")[0].split("#")[0];
  var parts = path.split("/").filter(function (x) { return x !== ""; });
  return parts.length ? parts[parts.length - 1] : "";
}


function jgg_pageHeaders(referer) {
  return {
    "User-Agent": jgg_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || jgg_REFERER
  };
}

// GET 文本：主域名失败自动切备用域名（与蜘蛛 getText 一致；minLen 过短视为失败）

async function jgg_fetchText(url, referer, minLen) {
  var need = minLen || 500;
  var candidates = [url];
  if (url.indexOf("javgg.co") >= 0) candidates.push(url.replace("javgg.co", "javgg.net"));
  if (url.indexOf("javgg.net") >= 0) candidates.push(url.replace("javgg.net", "javgg.co"));
  for (var i = 0; i < candidates.length; i++) {
    try {
      var res = await Widget.http.get(candidates[i], { headers: jgg_pageHeaders(referer) });
      var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
      if (body && body.length >= need) return body;
    } catch (e) { /* 换下一个域名 */ }
  }
  return "";
}

// POST：Widget.http.post 带守卫（运行时若无 post 则返回空，直解线自动降级，
// vidhide Worker 线不受影响）。返回原始 res.data（字符串或对象）。

async function jgg_httpPostRaw(url, bodyText, headers) {
  try {
    if (typeof Widget.http.post === "function") {
      var res = await Widget.http.post(url, bodyText, { headers: headers });
      if (res && res.data != null) return res.data;
      if (typeof res === "string") return res;
    }
  } catch (e) { /* 降级 */ }
  return null;
}


async function jgg_postJson(url, obj, headers) {
  var raw = await jgg_httpPostRaw(url, JSON.stringify(obj), {
    "User-Agent": jgg_UA,
    "Content-Type": "application/json",
    "Accept": "application/json",
    "Referer": jgg_REFERER,
    ...(headers || {})
  });
  if (raw == null) return null;
  if (typeof raw === "object") return raw;
  try { return JSON.parse(String(raw)); } catch (e) { return null; }
}


function jgg_settleAll(promises) {
  return Promise.all(promises.map(function (p) {
    return Promise.resolve(p).then(function (v) { return v; }, function () { return null; });
  }));
}

// 列表卡片解析（与蜘蛛 parseCards 完全一致的两种结构）
// 结构1: article.item.movies；结构2: 搜索页 div.result-item

function jgg_parseCards(html) {
  var out = [];
  var seen = {};
  function push(durl, pic, name) {
    if (!durl || seen[durl]) return;
    seen[durl] = true;
    var cover = pic || "";
    out.push({
      id: durl,
      type: "url",
      title: name || durl,
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      link: durl,
      description: "",
      mediaType: "movie"
    });
  }
  var m;
  var re1 = /<article[^>]*class="[^"]*item movies[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
  while ((m = re1.exec(html)) !== null) {
    var card = m[1];
    var linkM = card.match(/<a[^>]*href="(https?:\/\/javgg\.(net|co)\/jav\/[^"]+\/)"/);
    if (!linkM) continue;
    var imgM = card.match(/<img[^>]*data-src="([^"]+)"/) || card.match(/<img[^>]*src="([^"]+)"/);
    var titleM = card.match(/<div class="titlecontent">([\s\S]*?)<\/div>/);
    var codeM = card.match(/<h3><a[^>]*>([^<]+)<\/a><\/h3>/);
    push(linkM[1], imgM ? jgg_fixUrl(imgM[1]) : "", titleM ? jgg_clean(titleM[1]) : (codeM ? jgg_clean(codeM[1]) : ""));
  }
  var re2 = /<div class="result-item">([\s\S]*?)<\/article>/g;
  while ((m = re2.exec(html)) !== null) {
    var card2 = m[1];
    var linkM2 = card2.match(/<a[^>]*href="(https?:\/\/javgg\.(net|co)\/jav\/[^"]+\/)"/);
    if (!linkM2) continue;
    var imgM2 = card2.match(/<img[^>]*src="([^"]+)"/);
    var titleM2 = card2.match(/<div class="title">\s*<a[^>]*>([\s\S]*?)<\/a>/);
    push(linkM2[1], imgM2 ? jgg_fixUrl(imgM2[1]) : "", titleM2 ? jgg_clean(titleM2[1]) : "");
  }
  return out;
}


function jgg_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jgg_search(params) {
  params = params || {};
  var wd = jgg_pickKeyword(params);
  var page = parseInt(params.page, 10) || 1;
  if (!wd) return [{ id: "tip", type: "url", title: "输入关键词搜索" }];
  var url = jgg_SITE + "/?s=" + encodeURIComponent(wd);
  if (page > 1) url += "&paged=" + page;
  try {
    var html = await jgg_fetchText(url, jgg_REFERER, 500);
    if (!html) return [{ id: "err", type: "url", title: "搜索失败（站点无响应）" }];
    var list = jgg_parseCards(html);
    return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关影片" }];
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}

// ---- 播放解码（只有 playmate / vidara 两类在端内直解，与蜘蛛一致） ----

// vidara 系: POST {origin}/api/stream {filecode, device:'ios', codecs:['h265']} → streaming_url

async function jgg_tryVidara(embedUrl) {
  try {
    var origin = jgg_originOf(embedUrl);
    var code = jgg_codeOf(embedUrl);
    if (!origin || !code) return null;
    var resp = await jgg_postJson(origin + "/api/stream",
      { filecode: code, device: "ios", codecs: ["h265"] },
      { "Referer": embedUrl, "Origin": origin });
    var src = resp && jgg_t(resp.streaming_url || resp.src || resp.url);
    if (!src || !/^https?:\/\//.test(src)) return null;
    return { url: src, headers: { "User-Agent": jgg_UA, "Referer": embedUrl } };
  } catch (e) {
    return null;
  }
}

// playmate 系: POST {origin}/api/s {c:filecode, d:'web'} → sx (master)

async function jgg_tryPlaymate(embedUrl) {
  try {
    var origin = jgg_originOf(embedUrl);
    var code = jgg_codeOf(embedUrl);
    if (!origin || !code) return null;
    var resp = await jgg_postJson(origin + "/api/s", { c: code, d: "web" }, { "Referer": embedUrl });
    var src = resp && jgg_t(resp.sx || resp.src || resp.url);
    if (!src || !/^https?:\/\//.test(src)) return null;
    return { url: src, headers: { "User-Agent": jgg_UA, "Referer": embedUrl } };
  } catch (e) {
    return null;
  }
}

// 线路分类（与蜘蛛 classifyEmbed 一致）

function jgg_classifyEmbed(embedUrl) {
  var host = jgg_hostOf(embedUrl);
  if (!host) return null;
  if (host.indexOf("playmate") >= 0) return { embedUrl: embedUrl, prio: 1, kind: "playmate", decoder: jgg_tryPlaymate };
  if (host.indexOf("shadowbyte") >= 0 || host.indexOf("dstyladsg") >= 0 || host.indexOf("vidara") >= 0) return { embedUrl: embedUrl, prio: 2, kind: "vidara", decoder: jgg_tryVidara };
  if (host.indexOf("earnvidjavgg") >= 0 || host.indexOf("vidhide") >= 0 || host.indexOf("streamhg") >= 0) return { embedUrl: embedUrl, prio: 3, kind: "vidhide", decoder: null };
  if (host.indexOf("f4jav") >= 0 || host.indexOf("f4scdn") >= 0 || /\/e\/[A-Za-z0-9]+/.test(embedUrl)) return { embedUrl: embedUrl, prio: 4, kind: "f4", decoder: null };
  return { embedUrl: embedUrl, prio: 99, kind: "other", decoder: null };
}

// 并行收集 server1~3 的 embed（dooplayer API 是 GET）

async function jgg_collectEmbeds(postId) {
  var jobs = [1, 2, 3].map(function (srv) {
    return (async function () {
      try {
        var txt = await jgg_fetchText(jgg_SITE + "/wp-json/dooplayer/v2/" + postId + "/movie/" + srv, jgg_REFERER, 10);
        if (!txt) return null;
        var json = JSON.parse(txt);
        var embedUrl = jgg_t(json.embed_url);
        if (!embedUrl || !/^https?:\/\//.test(embedUrl)) return null;
        return jgg_classifyEmbed(embedUrl);
      } catch (e) { return null; }
    })();
  });
  var embeds = (await jgg_settleAll(jobs)).filter(function (x) { return !!x; });
  embeds.sort(function (a, b) { return a.prio - b.prio; });
  return embeds;
}

// 按优先级竞速：高优先级先出结果就用它；高优先级失败才轮到低优先级，
// 不必等全部完成（与蜘蛛 bestWithin 的语义一致，无计时器依赖）

var jgg_TAX_ACTRESS_RE = /\/(actress(?:es)?|actors?|stars?|pornstars?|performers?|models?|idols?)\//i;

var jgg_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|studios?|directors?|codes?)\//i;

var jgg_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(es)?|actors?|stars?|makers?|all|全部|分类|演员|标签|女优|题材|片商)$/i;

var jgg_TAX_AFTER_RE = /\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/pornstars?\/|\/performers?\/|\/models?\/|\/idols?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/labels?\/|\/makers?\/|\/studios?\/|\/directors?\/|\/codes?\//i;


function jgg_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jgg_SITE || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    // 实测：只有本片元数据行（jav-info-rows）的链接带 rel="tag"，侧栏明星/分类榜没有；只取 rel="tag"。
    if ((m[0] || "").indexOf('rel="tag"') < 0 && (m[0] || "").indexOf("rel='tag'") < 0) continue;
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    name = name.replace(/\s*\(\d+\)\s*$/, "");
    if (!name || name.length > 40 || jgg_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jgg_fixUrl(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    // 站方双域名：SITE 是 javgg.net，详情页实链是 javgg.co（fetchText 本就双域回落），两域都算同源。
    if (baseHost && host !== baseHost && !(baseHost === "javgg.net" && host === "javgg.co") && !(baseHost === "javgg.co" && host === "javgg.net")) continue;
    var after = abs.split(jgg_TAX_AFTER_RE)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (jgg_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (jgg_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      genreItems.push({ id: abs, title: name });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


function jgg_taxWire(ret, html) {
  if (!ret || !html) return ret;
  var tax = jgg_extractTaxonomyFromHtml(html);
  if (tax.peoples.length) ret.peoples = tax.peoples;
  if (tax.genreItems.length) ret.genreItems = tax.genreItems;
  return ret;
}


function jgg_taxNameOf(url) {
  var s = String(url || "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  var parts = s.split("/");
  var last = parts[parts.length - 1] || "";
  try { return decodeURIComponent(last); } catch (e) { return last; }
}


async function jgg_loadDetail(link) {
    // 裸名（App 只传名字）：先试 /star/<slug>/，取不到再搜；绝不回 null。
    try {
      var _bare = jgg_t(jgg_unwrapLink(link));
      if (_bare && _bare.indexOf("actor:") === 0) _bare = _bare.slice(6);
      else if (_bare && _bare.indexOf("tag:") === 0) _bare = _bare.slice(4);
      if (_bare && !/^https?:\/\//i.test(_bare) && (_bare.indexOf(" ") >= 0 || /[^\x00-\x7F]/.test(_bare))) {
        var _slug = _bare.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9\-]/g, "").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
        var _bWorks = [];
        if (_slug) { try { var _bh = await jgg_fetchText(jgg_SITE + "/star/" + _slug + "/", jgg_REFERER, 500); if (_bh) _bWorks = jgg_parseCards(_bh); } catch (eB1) {} }
        if (!_bWorks.length) _bWorks = await jgg_search({ keyword: _bare, page: 1 });
        if (!Array.isArray(_bWorks)) _bWorks = [];
        var _bReal = _bWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return { id: _bare, type: "detail", mediaType: "movie", title: _bare, link: jgg_SITE + "/star/" + _slug + "/", description: "演员 · 共 " + _bReal.length + " 部作品", videoUrl: "", childItems: [], relatedItems: _bReal.length ? _bReal : _bWorks };
      }
    } catch (eBare) {}

    // AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片。
    try {
      var taxUrl = jgg_t(jgg_unwrapLink(link));
      if (taxUrl && (jgg_TAX_ACTRESS_RE.test(taxUrl) || jgg_TAX_GENRE_RE.test(taxUrl))) {
        var taxIsActress = jgg_TAX_ACTRESS_RE.test(taxUrl);
        var taxName = jgg_taxNameOf(taxUrl);
        var taxWorks = [];
        try { var _th = await jgg_fetchText(taxUrl, jgg_REFERER, 500); if (_th) taxWorks = jgg_parseCards(_th); } catch (eT2) {}
        if (!taxWorks.length) taxWorks = await jgg_search({ keyword: taxName, page: 1 });
        if (!Array.isArray(taxWorks)) taxWorks = [];
        var taxReal = taxWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return {
          id: taxUrl,
          type: "detail",
          mediaType: "movie",
          title: taxName || (taxIsActress ? "演员" : "分类"),
          link: taxUrl,
          description: (taxIsActress ? "演员" : "分类") + " · 共 " + taxReal.length + " 部作品",
          videoUrl: "",
          childItems: [],
          relatedItems: taxReal.length ? taxReal : taxWorks
        };
      }
    } catch (eTax) {}

  var durl = jgg_t(jgg_unwrapLink(link));
  try {
    if (!/^https?:\/\//.test(durl)) durl = jgg_SITE + "/jav/" + durl.replace(/^\//, "") + "/";
    var html = await jgg_fetchText(durl, jgg_REFERER, 500);
    if (!html) {
      return { id: durl, type: "url", title: "载入失败", description: "详情页无响应" };
    }

    var name = "";
    var titleM = html.match(/<title>([^<]+)<\/title>/);
    if (titleM) name = jgg_clean(titleM[1]).replace(/\s*[-|]\s*JAVGG.*$/i, "").trim();
    if (!name) {
      var ogM = html.match(/<meta property="og:title" content="([^"]+)"/);
      if (ogM) name = jgg_clean(ogM[1]);
    }
    var pic = "";
    var picM = html.match(/<meta property="og:image" content="([^"]+)"/);
    if (picM) pic = jgg_fixUrl(picM[1]);
    var desc = "";
    var descM = html.match(/<meta property="og:description" content="([^"]+)"/);
    if (descM) desc = jgg_clean(descM[1]);

    var postM = html.match(/data-post=['"](\d+)['"]/);
    var postId = postM ? postM[1] : "";
    if (!postId) {
      return { id: durl, type: "url", title: name || "解析失败", description: "未找到播放地址" };
    }

    var embeds = await jgg_collectEmbeds(postId);

    // 1) v1.0.1：playmate 与 vidara 两路都解、各出一集（vidara 1080p、playmate 720p 封顶）；
    //    只有同一片同时有两条 embed 时才有两档，单条时单集；两路都失败才走 vidhide。
    var cands = embeds.filter(function (e) { return !!e.decoder; });
    var decoded = [];
    if (cands.length) {
      var settled = await jgg_settleAll(cands.map(function (c) { return c.decoder(c.embedUrl); }));
      for (var ci = 0; ci < cands.length; ci++) {
        var rr = settled[ci];
        if (rr && rr.url) decoded.push({ kind: cands[ci].kind, url: rr.url, headers: rr.headers || { "User-Agent": jgg_UA, "Referer": cands[ci].embedUrl } });
      }
    }
    if (decoded.length) {
      decoded.sort(function (a, b) { return (a.kind === "vidara" ? 0 : 1) - (b.kind === "vidara" ? 0 : 1); });
      var eps = [];
      var sEps = [];
      var items = [];
      for (var di = 0; di < decoded.length; di++) {
        var nm = decoded[di].kind === "vidara" ? "1080p" : "720p";
        var vu = decoded[di].url;
        eps.push({ name: nm, id: vu, link: vu });
        sEps.push({ title: nm, videoUrl: vu, episodeNumber: di + 1 });
        items.push({ id: vu, type: "url", title: (name || durl) + " " + nm, name: nm, mediaType: "movie", seasonNumber: 1, episodeNumber: di + 1, videoUrl: vu, link: vu, posterPath: pic, coverUrl: pic });
      }
      return jgg_taxWire({
        id: durl,
        type: "detail",
        title: name || durl,
        link: durl,
        posterPath: pic,
        coverUrl: pic,
        backdropPath: pic,
        videoUrl: decoded[0].url,
        playerType: "app",
        customHeaders: decoded[0].headers || { "User-Agent": jgg_UA, "Referer": durl },
        description: desc,
        episodes: eps,
        seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sEps }],
        episodeItems: items,
        childItems: items
      }, html);
    }

    // 2) vidhide 系：走全链 Worker（铸 token/拉列表/拉分片同出口），
    //    Worker v3 的 /v 直接返回最高档媒体列表，播放器零自定义头要求
    var vh = null;
    for (var i = 0; i < embeds.length; i++) if (embeds[i].kind === "vidhide") { vh = embeds[i]; break; }
    if (vh) {
      var vhUrl = jgg_VIDHIDE_WORKER + "/v?u=" + encodeURIComponent(vh.embedUrl) + "&r=" + encodeURIComponent(durl);
      return jgg_taxWire({
        id: durl,
        type: "detail",
        title: name || durl,
        link: durl,
        posterPath: pic,
        coverUrl: pic,
        backdropPath: pic,
        videoUrl: vhUrl,
        playerType: "app",
        customHeaders: { "User-Agent": jgg_UA, "Referer": durl },
        description: desc,
        episodes: [{ name: "正片", id: vhUrl, link: vhUrl }],
        seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: [{ title: "正片", videoUrl: vhUrl, episodeNumber: 1 }] }],
        episodeItems: [{ id: vhUrl, type: "url", title: (name || durl) + " 正片", name: "正片", mediaType: "movie", seasonNumber: 1, episodeNumber: 1, videoUrl: vhUrl, link: vhUrl, posterPath: pic, coverUrl: pic }],
        childItems: [{ id: vhUrl, type: "url", title: (name || durl) + " 正片", name: "正片", mediaType: "movie", seasonNumber: 1, episodeNumber: 1, videoUrl: vhUrl, link: vhUrl, posterPath: pic, coverUrl: pic }]
      }, html);
    }

    // 3) 只剩 f4/other 线：f4 强制 Origin、端内直出必挂（蜘蛛靠嗅探，REX 无嗅探通道），如实报
    return { id: durl, type: "url", title: name || "解析失败", description: "未找到播放地址（该片只有 f4 等需嗅探的线路）" };
  } catch (e) {
    return { id: durl || String(link || "err"), type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// v1.0.1 新增：unwrapLink（App 把集对象直接传给 loadDetail/loadResource 时摊平）与点集回落入口。
// 集 videoUrl 即已解出的直链（playmate sx / vidara streaming_url / vidhide Worker /v），原样透传。

function jgg_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.videoUrl || x.link || x.id || x.url || x.href || "");
  return String(x);
}


// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jgg_subExtractCode(text) {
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

function jgg_avdbTierOf(name) {
  var jgg_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jgg_t)) return 1;
  return 0;
}

function jgg_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jgg_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jgg_unwrapLink === "function") ? jgg_unwrapLink(params) : "";
    if (lk) {
      var c2 = jgg_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jgg_avdbRowsFromDetail(dd) {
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

function jgg_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["javgg-vidhide.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javgg.net", "javgg.co"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jgg_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jgg_avdbIsOwnStreamHost(u);
}

function jgg_avdbRawLinkOf(params) {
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

function jgg_avdbIsOwnLink(raw) {
  if (jgg_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jgg_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    if (typeof HOST !== "undefined" && HOST) host = String(HOST);
    else if (typeof BASE !== "undefined" && BASE) host = String(BASE);
    else if (typeof jgg_SITE !== "undefined" && jgg_SITE) host = String(jgg_SITE);
  } catch (e) {}
  if (!host) return true;
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jgg_loadResourceWrap(params) {
  var rawLink = jgg_avdbRawLinkOf(params);
  if (jgg_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jgg_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jgg_codeFromParams(params);
    if (!code) return [];
    var hits = await jgg_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jgg_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var dd = await jgg_loadDetail(target);
    var rows = jgg_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return jgg_avdbTierOf(b.name) - jgg_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jgg_loadResource(params) {
  var rows = await jgg_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jgg_avdbRawLinkOf(params);
    if (jgg_avdbIsBareForeignStream(rawLink)) {
      var o = await jgg_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jgg_loadResourceOrig(params) {
  var raw = jgg_unwrapLink(params);
  if (!raw && params && typeof params === "object") raw = jgg_unwrapLink(params.item);
  if (!raw) return [];
  if (/^https?:\/\//.test(raw)) {
    return [{ name: "播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jgg_UA, "Referer": jgg_REFERER } }];
  }
  return [];
}


var jhd_SITE = "https://javhd.icu";

var jhd_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

var jhd_REFERER = jhd_SITE + "/";

// 5 个真实分类（与蜘蛛 CATS 一致，2026-10-20 蜘蛛从首页导航实测）

var jhd_CATS = ["latest", "censored", "jav-hd-uncen", "jav-hd-engsub", "jav-hd-uncensored-leaked"];


function jhd_t(v) {
  return String(v == null ? "" : v).trim();
}


function jhd_clean(s) {
  return jhd_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}


function jhd_fixUrl(u) {
  u = jhd_t(u);
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return jhd_SITE + u;
  return u;
}


function jhd_pageHeaders(referer) {
  return {
    "User-Agent": jhd_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.7",
    "Referer": referer || jhd_REFERER
  };
}


async function jhd_fetchText(url, referer) {
  var res = await Widget.http.get(url, { headers: jhd_pageHeaders(referer), timeout: 25000 });
  var body = res && res.data != null ? String(res.data) : "";
  return body;
}

// POST JSON（带守卫）：运行时无 Widget.http.post 时返回 null，播放自动降级为失败卡

async function jhd_postJson(url, obj, referer) {
  if (!Widget.http || typeof Widget.http.post !== "function") return null;
  var headers = {
    "User-Agent": jhd_UA,
    "Content-Type": "application/json",
    "Accept": "application/json",
    "Referer": referer || jhd_REFERER,
    "Origin": jhd_SITE
  };
  try {
    var res = await Widget.http.post(url, JSON.stringify(obj), { headers: headers, timeout: 25000 });
    var data = res && res.data;
    if (!data) return null;
    if (typeof data === "string") {
      try { return JSON.parse(data); } catch (e) { return null; }
    }
    return typeof data === "object" ? data : null;
  } catch (e) { return null; }
}

// 解析列表卡片：div.item-img > a[href="/video/{slug}/"] > img[src,alt]（与蜘蛛 parseCards 同逻辑）

function jhd_parseCards(html) {
  var out = [];
  var seen = {};
  var re = /<div class="item-img">\s*<a href="(https?:\/\/javhd\.icu\/video\/[^"]+\/)"/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var durl = m[1];
    if (seen[durl]) continue;
    seen[durl] = 1;
    var win = html.slice(m.index, m.index + 2000);
    var imgTagM = win.match(/<img[^>]+>/);
    var imgTag = imgTagM ? imgTagM[0] : "";
    var srcM = imgTag.match(/\ssrc="([^"]+)"/);
    var altM = imgTag.match(/\salt="([^"]*)"/);
    var pic = srcM ? srcM[1] : "";
    var title = altM ? altM[1] : "";
    if (!title) {
      var h3M = win.match(/class="post-title[^"]*"[^>]*>\s*<a[^>]*>([^<]+)<\/a>/);
      if (h3M) title = h3M[1];
    }
    title = jhd_clean(title) || durl.split("/video/")[1].replace(/\/$/, "");
    var cover = jhd_fixUrl(pic);
    out.push({
      id: durl,
      type: "url",
      title: title,
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      link: durl,
      description: title,
      mediaType: "movie"
    });
  }
  return out;
}


function jhd_catUrl(tid, page) {
  var base;
  if (!tid || tid === "latest") base = jhd_SITE + "/";
  else base = jhd_SITE + "/categories/" + encodeURIComponent(tid) + "/";
  if (page > 1) return base + "page/" + page + "/";
  return base;
}


async function jhd_loadList(params) {
  params = params || {};
  var _pid = jhd_t(params.peopleId || params.genreId || params.url || "");
  if (_pid) {
    if (_pid.indexOf("tag:") === 0) return await jhd_search({ keyword: jhd_taxCleanSlug(_pid.slice(4)), page: Math.max(1, parseInt(params.page, 10) || 1) });
    if (/\/categories\//i.test(_pid)) { var _cs = _pid.split("/categories/")[1] || ""; _cs = _cs.split("/")[0].split("?")[0]; try { return await jhd_loadList({ cat: _cs, page: Math.max(1, parseInt(params.page, 10) || 1) }); } catch (ePid) {} }
  }
  var page = parseInt(params.page, 10) || 1;
  var tid = jhd_t(params.path || params.cat || "latest");
  if (jhd_CATS.indexOf(tid) < 0) tid = "latest";
  var url = jhd_catUrl(tid, page);
  try {
    var html = await jhd_fetchText(url);
    if (!html || html.length < 200) {
      return [{ id: "err", type: "url", title: "载入失败：页面为空", description: url }];
    }
    var list = jhd_parseCards(html);
    return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关影片" }];
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg + " | URL: " + url }];
  }
}


function jhd_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jhd_search(params) {
  params = params || {};
  var wd = jhd_pickKeyword(params);
  var page = parseInt(params.page, 10) || 1;
  if (!wd) {
    return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  }
  var url = jhd_SITE + "/?s=" + encodeURIComponent(wd);
  if (page > 1) url = jhd_SITE + "/page/" + page + "/?s=" + encodeURIComponent(wd);
  try {
    var html = await jhd_fetchText(url);
    var list = html ? jhd_parseCards(html) : [];
    return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关影片" }];
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg }];
  }
}

// 从详情页提取播放器 iframe 的 host + filecode（与蜘蛛 extractPlayer 同逻辑）

function jhd_extractPlayer(html) {
  var m = html.match(/<iframe[^>]+src="(https?:\/\/[^"/]+)\/e\/([A-Za-z0-9]+)"[^>]*>/);
  if (m) return { host: m[1], filecode: m[2] };
  var m2 = html.match(/(https?:\/\/[^"/\s]+)\/e\/([A-Za-z0-9]{6,})/);
  if (m2) return { host: m2[1], filecode: m2[2] };
  return null;
}

// 调播放 API 获取 m3u8（token 时效短，实时调用）

async function jhd_fetchStreamUrl(host, filecode, referer) {
  var apiUrl = host.replace(/\/$/, "") + "/api/stream";
  var resp = await jhd_postJson(apiUrl, {
    filecode: filecode,
    device: "web",
    codecs: ["h264"]
  }, referer);
  if (resp && resp.streaming_url && /^https?:\/\//.test(resp.streaming_url)) {
    return resp.streaming_url;
  }
  return "";
}


// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 或 search 取该分类的全部影片）。

var jhd_TAX_ACTRESS_RE = /\/(actress(?:es)?|actors?|stars?|pornstars?|performers?|models?|idols?)\//i;

var jhd_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|studios?|directors?|codes?)\//i;

var jhd_JAVHD_CAT_NAMES = { "censored": "Censored", "jav-hd-uncen": "Uncensored", "jav-hd-engsub": "English Subtitles", "jav-hd-uncensored-leaked": "Uncensored Leaked" };

function jhd_taxCleanSlug(s) {
  var x = String(s || "").replace(/-x+$/, "").replace(/x{3,}$/, "").replace(/s{2,}$/, "s").replace(/-+/g, " ").replace(/\s+/g, " ").trim();
  return x;
}

function jhd_extractTaxonomyFromHtml(html) {
  var genreItems = [];
  var seenG = {};
  var am = String(html || "").match(/<article[^>]*class="([^"]*)"/i);
  if (!am) return { peoples: [], genreItems: [] };
  var cls = am[1] || "";
  var cm;
  var cre = /(?:^|\s)categories-([A-Za-z0-9\-]+)/g;
  while ((cm = cre.exec(cls)) !== null) {
    var slug = cm[1];
    if (seenG["c:" + slug]) continue;
    seenG["c:" + slug] = 1;
    genreItems.push({ id: jhd_SITE + "/categories/" + slug + "/", title: jhd_JAVHD_CAT_NAMES[slug] || jhd_taxCleanSlug(slug) });
  }
  var tre = /(?:^|\s)video_tag-([A-Za-z0-9\-]+)/g;
  while ((cm = tre.exec(cls)) !== null) {
    var tslug = cm[1];
    if (seenG["t:" + tslug]) continue;
    seenG["t:" + tslug] = 1;
    genreItems.push({ id: "tag:" + tslug, title: jhd_taxCleanSlug(tslug) });
  }
  return { peoples: [], genreItems: genreItems };
}


function jhd_taxWire(ret, html) {
  if (!ret || !html) return ret;
  var tax = jhd_extractTaxonomyFromHtml(html);
  if (tax.peoples.length) ret.peoples = tax.peoples;
  if (tax.genreItems.length) ret.genreItems = tax.genreItems;
  return ret;
}


function jhd_taxNameOf(url) {
  var s = String(url || "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  var parts = s.split("/");
  var last = parts[parts.length - 1] || "";
  try { return decodeURIComponent(last); } catch (e) { return last; }
}



function jhd_subExtractCode(text) {
  var jhd_t = String(text || "");
  var m = jhd_t.match(/FC2-?PPV-?(\d{6,7})/i);
  if (m) return "FC2-PPV-" + m[1];
  m = jhd_t.match(/HEYZO-?(\d{4})/i);
  if (m) return "HEYZO-" + m[1];
  m = jhd_t.match(/CARIBBEANCOM-?(\d{6})-?(\d{3})/i);
  if (m) return "CARIBBEANCOM-" + m[1] + "-" + m[2];
  m = jhd_t.match(/1PONDO-?(\d{6})-?(\d{3})/i);
  if (m) return "1PONDO-" + m[1] + "-" + m[2];
  m = jhd_t.match(/\b([A-Za-z]{2,5})-?(\d{3,5})\b/);
  if (m) return (m[1] + "-" + m[2]).toUpperCase();
  return "";
}

// ---- AVDB 回落（loadResource 由 add_lr.py 加入）----

function jhd_avdbTierOf(name) {
  var jhd_t = String(name || "");
  if (/无码|流出|破解|去码|减码| uncensored|leak|RM|LTX/i.test(jhd_t)) return 1;
  return 0;
}

function jhd_avdbRowsFromDetail(dd) {
  var rows = [];
  if (!dd || typeof dd !== "object") return rows;
  var eps = dd.episodeItems || dd.childItems || [];
  for (var i = 0; i < eps.length; i++) {
    var e = eps[i] || {};
    var u = String(e.videoUrl || e.url || e.link || "");
    if (!u) continue;
    rows.push({ name: String(e.title || e.name || "播放"), videoUrl: u });
  }
  if (!rows.length && dd.videoUrl) {
    rows.push({ name: String(dd.title || "播放"), videoUrl: String(dd.videoUrl) });
  }
  return rows;
}

function jhd_codeFromParams(params) {
  var p = params || {};
  var fields = [p.title, p.seriesName, p.description, p.name, p.link, p.url, p.id];
  for (var i = 0; i < fields.length; i++) {
    var c = jhd_subExtractCode(String(fields[i] || ""));
    if (c) return c;
  }
  return "";
}

async function jhd_loadResource(params) {
  try {
    var code = jhd_codeFromParams(params);
    if (!code) return [];
    var hits = await jhd_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk0 = String(it.link || it.id || "");
      var tt0 = String(it.title || "");
      if (lk0.indexOf("/empty") >= 0 || tt0.indexOf("没有找到") >= 0 || tt0.indexOf("没有相关") >= 0 || tt0.toLowerCase().indexOf("not found") >= 0) continue;
      var lk = String(it.link || it.id || "");
      if (!lk) continue;
      var tt = tt0 + " " + lk;
      var cc = jhd_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) {
      // 搜索无果时按 slug 直达详情（详情有集才认，防 404 页误认）
      var slugBase = code.toLowerCase();
      var cands = [jhd_SITE + "/video/" + slugBase + "/"];
      for (var ci = 0; ci < cands.length && !target; ci++) {
        try {
          var dd0 = await jhd_loadDetail(cands[ci]);
          if (dd0 && dd0.episodeItems && dd0.episodeItems.length) target = cands[ci];
        } catch (e0) {}
      }
      if (!target) return [];
    }
    var dd = await jhd_loadDetail(target);
    var rows = jhd_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return jhd_avdbTierOf(b.name) - jhd_avdbTierOf(a.name); });
    return rows;
  } catch (e) { return []; }
}


async function jhd_loadDetail(link) {
    // 裸名（App 只传名字）：走站内搜索；绝不回 null。
    try {
      var _bare = (link && typeof link === "object") ? String(link.link || link.id || link.url || "") : jhd_t(link);
      if (_bare && _bare.indexOf("actor:") === 0) _bare = _bare.slice(6);
      else if (_bare && _bare.indexOf("tag:") === 0) _bare = _bare.slice(4);
      if (_bare && !/^https?:\/\//i.test(_bare) && (_bare.indexOf(" ") >= 0 || /[^\x00-\x7F]/.test(_bare))) {
        var _bWorks = await jhd_search({ keyword: _bare, page: 1 });
        if (!Array.isArray(_bWorks)) _bWorks = [];
        var _bReal = _bWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return { id: _bare, type: "detail", mediaType: "movie", title: _bare, link: _bare, description: "搜索 · 共 " + _bReal.length + " 部作品", videoUrl: "", childItems: [], relatedItems: _bReal.length ? _bReal : _bWorks };
      }
    } catch (eBare) {}

    // AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片。
    try {
      var taxUrl = (link && typeof link === "object") ? String(link.link || link.id || link.url || "") : jhd_t(link);
      if (taxUrl && (jhd_TAX_ACTRESS_RE.test(taxUrl) || jhd_TAX_GENRE_RE.test(taxUrl) || taxUrl.indexOf("tag:") === 0)) {
        var taxIsActress = jhd_TAX_ACTRESS_RE.test(taxUrl);
        var taxName = taxUrl.indexOf("tag:") === 0 ? jhd_taxCleanSlug(taxUrl.slice(4)) : jhd_taxNameOf(taxUrl);
        var taxWorks = null;
        if (taxUrl.indexOf("tag:") === 0) taxWorks = await jhd_search({ keyword: taxName, page: 1 });
        else if (/\/categories\//i.test(taxUrl)) taxWorks = await jhd_loadList({ cat: jhd_taxNameOf(taxUrl), page: 1 });
        else taxWorks = await jhd_search({ keyword: taxName, page: 1 });
        if (!Array.isArray(taxWorks)) taxWorks = [];
        var taxReal = taxWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return {
          id: taxUrl,
          type: "detail",
          mediaType: "movie",
          title: taxName || (taxIsActress ? "演员" : "分类"),
          link: taxUrl,
          description: (taxIsActress ? "演员" : "分类") + " · 共 " + taxReal.length + " 部作品",
          videoUrl: "",
          childItems: [],
          relatedItems: taxReal.length ? taxReal : taxWorks
        };
      }
    } catch (eTax) {}

  var durl = jhd_t(link);
  try {
    if (!/^https?:\/\//.test(durl)) durl = jhd_SITE + "/video/" + durl.replace(/^\//, "");
    var html = await jhd_fetchText(durl, jhd_REFERER);
    if (!html) {
      return { id: durl, type: "url", title: "载入失败", description: "详情页为空" };
    }

    var titleM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    var name = titleM ? jhd_clean(titleM[1]) : durl.split("/video/")[1].replace(/\/$/, "");

    var pic = "";
    var picM = html.match(/<meta property="og:image" content="([^"]+)"/);
    if (picM) pic = jhd_fixUrl(picM[1]);

    var player = jhd_extractPlayer(html);
    if (!player) {
      return { id: durl, type: "url", title: name || "解析失败", description: "未找到播放器" };
    }
    var streamUrl = await jhd_fetchStreamUrl(player.host, player.filecode, durl);
    if (!streamUrl) {
      return { id: durl, type: "url", title: name || "解析失败", description: "未找到播放地址" };
    }

    return jhd_taxWire({
      id: durl,
      type: "detail",
      title: name,
      link: durl,
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      videoUrl: streamUrl,
      playerType: "app",
      customHeaders: {
        "User-Agent": jhd_UA,
        "Referer": player.host + "/"
      }
    }, html);
  } catch (e) {
    return { id: durl || String(link || "err"), type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}


var jht_SITE = "https://javhd.today";

var jht_CN = jht_SITE + "/cn";

var jht_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

var jht_REFERER = jht_CN + "/";

// 排序分类（与蜘蛛 SORT_CATS 一致）

var jht_SORT_IDS = ["recent", "popular", "rated", "discussed", "downloaded", "longest", "watched"];
// 标签分类（与蜘蛛 TAG_CATS 一致）：type_id -> slug

var jht_TAG_SLUGS = {
  "tag:uncensored-jav": "uncensored-jav",
  "tag:chinese-subtitle": "chinese-subtitle",
  "tag:jav-sub": "jav-sub",
  "tag:big-tits": "big-tits",
  "tag:creampie": "creampie",
  "tag:reducing-mosaic": "reducing-mosaic",
  "tag:married-woman": "married-woman",
  "tag:beautiful-girl": "beautiful-girl",
  "tag:mature-woman": "mature-woman"
};


function jht_t(v) {
  return String(v == null ? "" : v).trim();
}


function jht_clean(s) {
  return jht_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}


function jht_fixUrl(u) {
  u = jht_t(u);
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return jht_SITE + u;
  return u;
}

// 纯 JS base64 -> UTF-8 字符串（不依赖 Buffer/atob/TextDecoder）

function jht_b64dec(s) {
  s = jht_t(s).replace(/[^A-Za-z0-9+/=]/g, "");
  if (!s) return "";
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var bytes = [];
  var buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (c === "=") break;
    var v = chars.indexOf(c);
    if (v < 0) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buf >> bits) & 0xff);
    }
  }
  var out = "";
  var j = 0;
  while (j < bytes.length) {
    var b = bytes[j++];
    if (b < 0x80) { out += String.fromCharCode(b); continue; }
    if (b >= 0xc0 && b < 0xe0 && j < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[j++] & 0x3f));
      continue;
    }
    if (b >= 0xe0 && b < 0xf0 && j + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[j++] & 0x3f) << 6) | (bytes[j++] & 0x3f));
      continue;
    }
    if (b >= 0xf0 && j + 2 < bytes.length) {
      var cp = ((b & 0x07) << 18) | ((bytes[j++] & 0x3f) << 12) | ((bytes[j++] & 0x3f) << 6) | (bytes[j++] & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      continue;
    }
    out += "?";
  }
  return out;
}

// 手工解析 URL 的 origin 与最后一段路径（不依赖 URL 构造器）

function jht_urlParts(u) {
  var m = String(u || "").match(/^(https?:\/\/[^/?#]+)([^?#]*)/);
  if (!m) return { origin: "", page: "" };
  var path = m[2] || "/";
  var segs = path.split("/").filter(function (x) { return x.length > 0; });
  return { origin: m[1], page: segs.length ? segs[segs.length - 1] : "" };
}


function jht_pageHeaders(referer) {
  return {
    "User-Agent": jht_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Referer": referer || jht_REFERER
  };
}


async function jht_fetchText(url, referer) {
  var res = await Widget.http.get(url, { headers: jht_pageHeaders(referer), timeout: 25000 });
  var body = res && res.data != null ? String(res.data) : "";
  return body;
}


async function jht_fetchJson(url, referer) {
  try {
    var headers = jht_pageHeaders(referer);
    headers["Accept"] = "application/json";
    var res = await Widget.http.get(url, { headers: headers, timeout: 25000 });
    var data = res && res.data;
    if (!data) return null;
    if (typeof data === "string") {
      try { return JSON.parse(data); } catch (e) { return null; }
    }
    return typeof data === "object" ? data : null;
  } catch (e) { return null; }
}

// 解析视频卡片：li#video-{id} > a.thumbnail[href,title] > img + span.video-title（与蜘蛛 parseCards 同逻辑）

function jht_parseCards(html) {
  var out = [];
  var seen = {};
  var re = /<li[^>]*id="video-(\d+)"[^>]*>([\s\S]*?)<\/li>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var vid = m[1];
    var card = m[2];
    var am = card.match(/<a[^>]*href="([^"]+)"[^>]*title="([^"]*)"[^>]*class="thumbnail"/)
      || card.match(/<a[^>]*class="thumbnail"[^>]*href="([^"]+)"[^>]*title="([^"]*)"/)
      || card.match(/<a[^>]*href="([^"]+)"[^>]*>/);
    if (!am) continue;
    var durl = jht_fixUrl(am[1]);
    if (seen[durl]) continue;
    seen[durl] = 1;
    var title = am[2] ? jht_clean(am[2]) : "";
    if (!title) {
      var tm = card.match(/<span class="video-title">([\s\S]*?)<\/span>/);
      if (tm) title = jht_clean(tm[1]);
    }
    var im = card.match(/<img[^>]+src="([^"]+)"/);
    var rm = card.match(/<span class="video-overlay[^"]*"[^>]*>\s*HD\s*([\d:]+)/);
    var cover = im ? jht_fixUrl(im[1]) : "";
    out.push({
      id: durl,
      type: "url",
      title: title || ("视频 " + vid),
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      link: durl,
      description: title || "",
      releaseDate: rm ? rm[1].trim() : "",
      mediaType: "movie"
    });
  }
  return out;
}


async function jht_loadList(params) {
  params = params || {};
  var _pid = jht_t(params.peopleId || params.genreId || params.url || "");
  if (_pid && /^https?:\/\//i.test(_pid)) {
    try {
      if (/\/pornstar\//i.test(_pid)) { var _ph = await jht_fetchText(_pid, jht_REFERER); var _pl = _ph ? jht_parseCards(_ph) : []; return _pl.length ? _pl : [{ id: "empty", type: "url", title: "没有找到相关影片" }]; }
      if (/\/tag\//i.test(_pid)) { var _tg = _pid.split("/tag/")[1] || ""; _tg = _tg.split("/")[0].split("?")[0]; var _tj2 = await jht_fetchJson(jht_CN + "/tag/" + _tg + "/?ajax=1&page=" + Math.max(1, parseInt(params.page, 10) || 1), jht_REFERER); if (_tj2 && _tj2.html) { var _tl = jht_parseCards(String(_tj2.html)); return _tl.length ? _tl : [{ id: "empty", type: "url", title: "没有找到相关影片" }]; } return [{ id: "empty", type: "url", title: "没有找到相关影片" }]; }
    } catch (ePid) {}
  }
  var page = parseInt(params.page, 10) || 1;
  var tid = jht_t(params.path || params.cat || "recent");
  try {
    if (tid.indexOf("tag:") === 0) {
      var slug = jht_TAG_SLUGS[tid] || tid.slice(4);
      var j = await jht_fetchJson(jht_CN + "/" + slug + "/?ajax=1&page=" + page, jht_REFERER);
      if (!j || !j.html) {
        return [{ id: "err", type: "url", title: "载入失败：标签接口无回应", description: tid }];
      }
      var tlist = jht_parseCards(String(j.html));
      return tlist.length ? tlist : [{ id: "empty", type: "url", title: "没有找到相关影片" }];
    }
    var sort = jht_SORT_IDS.indexOf(tid) >= 0 ? tid : "recent";
    var url = jht_CN + "/" + sort + "/";
    if (page > 1) url += page + "/";
    var html = await jht_fetchText(url);
    if (!html || html.length < 200) {
      return [{ id: "err", type: "url", title: "载入失败：页面为空", description: url }];
    }
    var list = jht_parseCards(html);
    return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关影片" }];
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg }];
  }
}


function jht_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jht_search(params) {
  params = params || {};
  var wd = jht_pickKeyword(params);
  if (!wd) {
    return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  }
  // 站方搜索页为 JS 动态渲染，服务端直抓多数情况下无结果（与蜘蛛同口径，尽力解析）
  var url = jht_CN + "/search/video/?s=" + encodeURIComponent(wd);
  try {
    var html = await jht_fetchText(url);
    var list = html ? jht_parseCards(html) : [];
    return list.length ? list : [{ id: "empty", type: "url", title: "没有找到相关影片（站方搜索需 JS 渲染）" }];
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg }];
  }
}

// 从详情页提取 embed 页地址

function jht_extractEmbed(html) {
  var m = html.match(/<iframe[^>]+src="([^"]*\/cn\/embed\/\d+\/?)"/);
  return m ? jht_fixUrl(m[1]) : "";
}

// 从 embed 页提取播放器地址（data-embeds/data-embed 为 base64）

function jht_extractPlayers(embedHtml) {
  var out = [];
  var re = /<div class="server-option[^"]*"[^>]*>/g;
  var m;
  while ((m = re.exec(embedHtml)) !== null) {
    var end = embedHtml.indexOf(">", m.index);
    var tag = embedHtml.slice(m.index, end + 1);
    var nameM = tag.match(/data-name="([^"]*)"/);
    var name = nameM ? nameM[1] : "";
    if (!name) {
      var inner = embedHtml.slice(end + 1, end + 300).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      name = inner.split(" ")[0] || "";
    }
    var embedsM = tag.match(/data-embeds="([^"]+)"/);
    var embedM = tag.match(/data-embed="([^"]+)"/);
    if (embedsM) {
      var dec = jht_b64dec(embedsM[1]);
      try {
        var arr = JSON.parse(dec);
        if (Object.prototype.toString.call(arr) === "[object Array]") {
          for (var i = 0; i < arr.length; i++) out.push({ name: name, url: arr[i] });
        }
      } catch (e) { /* ignore */ }
    } else if (embedM) {
      var dec2 = jht_b64dec(embedM[1]);
      if (/^https?:\/\//.test(dec2)) out.push({ name: name, url: dec2 });
    }
  }
  return out;
}

// server 页 -> 同名 php 的 ?json=1 接口取源
// 返回 {kind:'hls'|'mp4', url, playerUrl} 或 null

async function jht_resolveServerJson(playerUrl, referer) {
  var pM = String(playerUrl).match(/[?&]p=([^&]+)/);
  if (!pM) return null;
  var parts = jht_urlParts(playerUrl);
  if (!parts.origin) return null;
  var page = parts.page || "embed.php";
  var apiUrl = parts.origin + "/" + page + "?json=1&next=0&p=" + encodeURIComponent(pM[1]);
  var j = await jht_fetchJson(apiUrl, referer);
  if (!j) j = await jht_fetchJson(apiUrl, referer);
  if (!j || !j.success) return null;
  if (j.src && typeof j.src === "string") {
    return { kind: "hls", url: j.src.indexOf("http") === 0 ? j.src : parts.origin + j.src, playerUrl: playerUrl };
  }
  if (j.media && typeof j.media === "string") {
    return { kind: "mp4", url: j.media.indexOf("http") === 0 ? j.media : parts.origin + j.media, playerUrl: playerUrl };
  }
  return null;
}

// f4 系 embed 页 -> api/play -> m3u8（降级用）

async function jht_resolveF4(embedUrl, referer) {
  var html = await jht_fetchText(embedUrl, referer);
  if (!html) return null;
  var vidM = html.match(/data-video-id="([a-f0-9-]+)"/);
  if (!vidM) return null;
  var vid = vidM[1];
  var apiM = html.match(/data-api="([^"]+)"/);
  var parts = jht_urlParts(embedUrl);
  var host = parts.origin || "https://f4scdn.com";
  var playApi = apiM
    ? (apiM[1].charAt(0) === "/" ? host + apiM[1] : apiM[1])
    : host + "/api/play/" + vid;
  var srcUrl = playApi + "?ab=0&r=" + encodeURIComponent(referer || jht_REFERER);
  var j = await jht_fetchJson(srcUrl, embedUrl);
  if (j && j.src && /^https?:\/\//.test(j.src)) return { url: j.src, origin: host };
  if (j && j.url && /^https?:\/\//.test(j.url)) return { url: j.url, origin: host };
  return null;
}

// 主列表挑最高档（vidara master 多码率时用；请求只带 UA，带 Referer 会被限速）
// v1.0.1：master 全部变体解析（原 pickHighest 只挑最高档）。返回按清晰度降序的
// [{name:"1080p", url:<变体绝对地址>, h}]；相对路径按 master 同目录拼接；无变体回 []。

async function jht_pickVariants(masterUrl) {
  try {
    var res = await Widget.http.get(masterUrl, { headers: { "User-Agent": jht_UA }, timeout: 15000 });
    var text = res && res.data != null ? String(res.data) : "";
    if (text.indexOf("#EXT-X-STREAM-INF") < 0) return [];
    var lines = text.split(/\r?\n/);
    var out = [];
    var seen = {};
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
      var uri = "";
      for (var k = i + 1; k < lines.length; k++) {
        var nx = lines[k].trim();
        if (nx) { uri = nx; break; }
      }
      if (!uri || uri.charAt(0) === "#") continue;
      var rm = line.match(/RESOLUTION=(\d+)x(\d+)/i);
      var bm = line.match(/BANDWIDTH=(\d+)/i);
      var h = rm ? parseInt(rm[2], 10) : 0;
      if (!h && bm) {
        var bw = parseInt(bm[1], 10);
        h = bw >= 2500000 ? 1080 : (bw >= 1100000 ? 720 : 480);
      }
      var abs = uri;
      if (!/^https?:\/\//i.test(uri)) {
        var base = masterUrl.split("?")[0];
        base = base.slice(0, base.lastIndexOf("/") + 1);
        abs = base + uri.replace(/^\.\//, "");
      }
      if (seen[abs]) continue;
      seen[abs] = 1;
      out.push({ name: h ? h + "p" : "自适应", url: abs, h: h });
    }
    out.sort(function (a, b) { return b.h - a.h; });
    return out;
  } catch (e) { return []; }
}

// v1.0.2：详情按 embed 页真实 server 列表全解（Myserver/Streamtape/Mycloudz/Cloudwish/
//   Dood/F4splay），每条线一集、集内带真 videoUrl；Myserver 走 ?json=1（vidara master 时
//   每档一集，streamhg 单播单时一集），直链行 playerType "system"；外站嵌页出嗅探行
//   （app，manko Upload18 形状）；F4 正则补 f4splay.vip；全部腿失败时出 embed 页嗅探行，
//   永不 0 集；loadResource 只作回落。
//   注意：Myserver 的 universal-stream-hls 地址约 10 分钟过期（实测：详情时取的地址 15 分钟
//   后 404，重新 ?json=1 即出新地址），打开详情后尽快点播，过期重进详情即刷新。
// 多集详情构造：rows 为 [{name, url, playerType, customHeaders}]；顶层取首行。

function jht_detailMulti(durl, name, pic, rows, tax) {
  var eps = [];
  var sEps = [];
  var items = [];
  for (var i = 0; i < rows.length; i++) {
    var nm = rows[i].name;
    var vu = rows[i].url;
    eps.push({ name: nm, id: vu, link: vu });
    sEps.push({ title: nm, videoUrl: vu, episodeNumber: i + 1, customHeaders: rows[i].customHeaders });
    items.push({ id: vu, type: "url", title: nm, name: nm, mediaType: "movie", seasonNumber: 1, episodeNumber: i + 1, videoUrl: vu, link: vu, posterPath: pic, coverUrl: pic, playerType: rows[i].playerType, customHeaders: rows[i].customHeaders });
  }
  return jht_taxAttach({
    id: durl,
    type: "detail",
    title: name,
    link: durl,
    posterPath: pic,
    coverUrl: pic,
    backdropPath: pic,
    videoUrl: rows.length ? rows[0].url : "",
    playerType: rows.length ? rows[0].playerType : "app",
    customHeaders: rows.length ? rows[0].customHeaders : { "User-Agent": jht_UA },
    description: "",
    episodes: eps,
    seasons: [{ seasonNumber: 1, title: "线路", name: "线路", episodes: sEps }],
    episodeItems: items,
    childItems: items
  }, tax);
}

// 按站方 server 名找播放器（data-name），名字大小写不敏感

function jht_findServer(players, name) {
  var want = String(name || "").toLowerCase();
  for (var i = 0; i < players.length; i++) {
    if (String(players[i].name || "").toLowerCase() === want) return players[i];
  }
  return null;
}

// Myserver 腿：站内 embed.php 走 ?json=1 取源；vidara master 时每档一集，
// streamhg 单播单/MP4 时一集；只带 UA（vidara 带 Referer 会被限速）。
// 解不出时留嵌页嗅探行。
// 站内 php 服务器腿：embed 页所有 javhdz *.php 服务器（Myserver/Fastserver/
// Topserver/BpServer 等）并行走 ?json=1 取源——单服常回 no_source，只解
// Myserver 会整片无行（2026-12-02 实测 C-3000：Myserver no_source，
// Fastserver/Topserver 有源）。hls 时拆变体每档一行；解不出的服留嗅探行。

async function jht_legPhpServers(players, embedUrl, durl) {
  var srvs = [];
  var seen = {};
  for (var i = 0; i < players.length; i++) {
    var u = String(players[i].url || "");
    if (/javhdz\.today\/embed(_server\d+)?\.php/i.test(u) && !seen[u]) {
      seen[u] = 1;
      srvs.push(players[i]);
    }
  }
  if (!srvs.length) return [];
  var settled = await Promise.all(srvs.map(async function (srv) {
    try {
      var r = await jht_resolveServerJson(srv.url, embedUrl);
      if (r && r.url) {
        if (r.kind === "hls") {
          var variants = await jht_pickVariants(r.url);
          if (variants.length) {
            return variants.map(function (v) {
              return { name: srv.name + " · " + v.name, url: v.url, playerType: "system", customHeaders: { "User-Agent": jht_UA } };
            });
          }
        }
        return [{ name: srv.name, url: r.url, playerType: "system", customHeaders: { "User-Agent": jht_UA } }];
      }
    } catch (e) { /* 单服失败不堵其他服 */ }
    return [{ name: srv.name + "·站内播放", url: srv.url, playerType: "app", customHeaders: { "User-Agent": jht_UA, "Referer": durl } }];
  }));
  var rows = [];
  for (var a = 0; a < settled.length; a++) {
    for (var b = 0; b < settled[a].length; b++) rows.push(settled[a][b]);
  }
  // 同地址去重（data-embeds 数组常重复同一服）
  var seenU = {};
  rows = rows.filter(function (r) { if (seenU[r.url]) return false; seenU[r.url] = 1; return true; });
  // 直链行在前、嗅探行在后
  rows.sort(function (x, y) { return (x.playerType === "system" ? 0 : 1) - (y.playerType === "system" ? 0 : 1); });
  return rows;
}

// 外站嵌页腿（Mycloudz/Cloudwish/Dood/Streamtape）：各家直解需逐站提取且 token 常绑 IP，
// 详情时只出嗅探行（app，站内页地址 + 头），点它走站内播放器；loadResource 不再二次解。

function jht_legSniff(players, name, durl) {
  var rows = [];
  var srv = jht_findServer(players, name);
  if (!srv || !srv.url) return rows;
  rows.push({ name: name + "·站内播放", url: srv.url, playerType: "app", customHeaders: { "User-Agent": jht_UA, "Referer": durl } });
  return rows;
}

// F4 腿（api/play 降级；f4splay.vip 全网 502 时解不出，留嵌页嗅探行、host 恢复后自愈）

async function jht_legF4(players, durl) {
  var rows = [];
  var f4 = jht_findServer(players, "F4splay");
  if (!f4) {
    for (var i = 0; i < players.length; i++) {
      if (/f4\w*\.(com|vip)|f4scdn/i.test(players[i].url)) { f4 = players[i]; break; }
    }
  }
  if (!f4) return rows;
  try {
    var rf = await jht_resolveF4(f4.url, durl);
    if (rf && rf.url) {
      rows.push({ name: "F4splay", url: rf.url, playerType: "system", customHeaders: { "User-Agent": jht_UA, "Referer": f4.url, "Origin": rf.origin } });
      return rows;
    }
  } catch (e) { /* 解不出走嗅探行 */ }
  rows.push({ name: "F4splay·站内播放", url: f4.url, playerType: "app", customHeaders: { "User-Agent": jht_UA, "Referer": durl } });
  return rows;
}


// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 或 search 取该分类的全部影片）。

var jht_TAX_ACTRESS_RE = /\/(actress(?:es)?|actors?|stars?|pornstars?|performers?|models?|idols?)\//i;

var jht_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|studios?|directors?|codes?)\//i;

function jht_extractTaxonomyFromHtml(html) {
  // 实测（2026-11-25 真站详情页）：详情页无本片演员/分类链接——/cn/pornstar/ 链接全是
  // 导航栏“顶级偶像”下拉与侧栏榜单，/cn/tag/ 只有“国家 Japan”一个；工作室块被注释掉。
  // 导航/侧栏名单不是本片数据，绝不能当 peoples/genreItems 发；两项留空。
  return { peoples: [], genreItems: [] };
}


function jht_taxAttach(ret, tax) {
  if (!ret || !tax) return ret;
  if (tax.peoples.length) ret.peoples = tax.peoples;
  if (tax.genreItems.length) ret.genreItems = tax.genreItems;
  return ret;
}


function jht_taxNameOf(url) {
  var s = String(url || "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  var parts = s.split("/");
  var last = parts[parts.length - 1] || "";
  try { return decodeURIComponent(last); } catch (e) { return last; }
}


async function jht_loadDetail(link) {
    // 裸名（App 只传名字）：先试 /cn/pornstar/<slug>/，再试标签 ajax，最后搜；绝不回 null。
    try {
      var _bare = jht_t(jht_unwrapLink(link));
      if (_bare && _bare.indexOf("actor:") === 0) _bare = _bare.slice(6);
      else if (_bare && _bare.indexOf("tag:") === 0) _bare = _bare.slice(4);
      if (_bare && !/^https?:\/\//i.test(_bare) && (_bare.indexOf(" ") >= 0 || /[^\x00-\x7F]/.test(_bare))) {
        var _slug = _bare.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9\-]/g, "").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
        var _bWorks = [];
        if (_slug) { try { var _bh = await jht_fetchText(jht_CN + "/pornstar/" + _slug + "/", jht_REFERER); if (_bh) _bWorks = jht_parseCards(_bh); } catch (eB1) {} }
        if (!_bWorks.length && _slug) { try { var _bj = await jht_fetchJson(jht_CN + "/tag/" + _slug + "/?ajax=1&page=1", jht_REFERER); if (_bj && _bj.html) _bWorks = jht_parseCards(String(_bj.html)); } catch (eB2) {} }
        if (!_bWorks.length) _bWorks = await jht_search({ keyword: _bare, page: 1 });
        if (!Array.isArray(_bWorks)) _bWorks = [];
        var _bReal = _bWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return { id: _bare, type: "detail", mediaType: "movie", title: _bare, link: jht_CN + "/pornstar/" + _slug + "/", description: "演员 · 共 " + _bReal.length + " 部作品", videoUrl: "", childItems: [], relatedItems: _bReal.length ? _bReal : _bWorks };
      }
    } catch (eBare) {}

    // AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片。
    try {
      var taxUrl = jht_t(jht_unwrapLink(link));
      if (taxUrl && (jht_TAX_ACTRESS_RE.test(taxUrl) || jht_TAX_GENRE_RE.test(taxUrl))) {
        var taxIsActress = jht_TAX_ACTRESS_RE.test(taxUrl);
        var taxName = jht_taxNameOf(taxUrl);
        var taxSeg = jht_taxNameOf(taxUrl);
        var taxWorks = null;
        if (/\/pornstar\//i.test(taxUrl)) { try { var _ah = await jht_fetchText(taxUrl, jht_REFERER); if (_ah) taxWorks = jht_parseCards(_ah); } catch (eT3) {} if (!taxWorks || !taxWorks.length) taxWorks = await jht_search({ keyword: taxName, page: 1 }); }
        else if (/\/tag\//i.test(taxUrl)) { try { var _tj = await jht_fetchJson(jht_CN + "/tag/" + taxSeg + "/?ajax=1&page=1", jht_REFERER); if (_tj && _tj.html) taxWorks = jht_parseCards(String(_tj.html)); } catch (eT4) {} if (!taxWorks || !taxWorks.length) taxWorks = await jht_loadList({ path: "tag:" + taxSeg, page: 1 }); }
        else if (jht_TAG_SLUGS["tag:" + taxSeg]) taxWorks = await jht_loadList({ path: "tag:" + taxSeg, page: 1 });
        else taxWorks = await jht_search({ keyword: taxName, page: 1 });
        if (!Array.isArray(taxWorks)) taxWorks = [];
        var taxReal = taxWorks.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return {
          id: taxUrl,
          type: "detail",
          mediaType: "movie",
          title: taxName || (taxIsActress ? "演员" : "分类"),
          link: taxUrl,
          description: (taxIsActress ? "演员" : "分类") + " · 共 " + taxReal.length + " 部作品",
          videoUrl: "",
          childItems: [],
          relatedItems: taxReal.length ? taxReal : taxWorks
        };
      }
    } catch (eTax) {}

  var durl = jht_t(jht_unwrapLink(link));
  try {
    if (!/^https?:\/\//.test(durl)) durl = jht_fixUrl(durl);
    var html = await jht_fetchText(durl, jht_REFERER);
    var tax = jht_extractTaxonomyFromHtml(html);
    if (!html) {
      return { id: durl, type: "url", title: "载入失败", description: "详情页为空" };
    }

    var name = "";
    var tm = html.match(/<title>([^<]*)<\/title>/);
    if (tm) name = jht_clean(tm[1]).split("|")[0].trim();

    var pic = "";
    var pm = html.match(/<meta property="og:image" content="([^"]+)"/);
    if (pm) pic = jht_fixUrl(pm[1]);
    if (!pic) {
      var vm = html.match(/<video[^>]+poster="([^"]+)"/);
      if (vm) pic = jht_fixUrl(vm[1]);
    }

    function fail(msg) {
      return { id: durl, type: "url", title: name || "解析失败", description: msg };
    }

    var embedUrl = jht_extractEmbed(html);
    if (!embedUrl) return fail("未找到播放器");
    var embedHtml = await jht_fetchText(embedUrl, durl);
    if (!embedHtml) return fail("播放器页面为空");
    var players = jht_extractPlayers(embedHtml);
    if (!players.length) {
      // 解不出 server 列表时仍留 embed 页嗅探行，永不 0 集
      return jht_detailMulti(durl, name, pic, [{ name: "站内播放", url: embedUrl, playerType: "app", customHeaders: { "User-Agent": jht_UA, "Referer": durl } }], tax);
    }

    // Myserver 与 F4 并行解；外站腿只出嗅探行（无取数）
    var legRows = await Promise.all([
      jht_legPhpServers(players, embedUrl, durl),
      jht_legF4(players, durl)
    ]);
    var rows = [];
    for (var li = 0; li < legRows.length; li++) {
      for (var ri = 0; ri < legRows[li].length; ri++) rows.push(legRows[li][ri]);
    }
    // 外站腿按 embed 页出现顺序追加嗅探行
    var sniffNames = ["Mycloudz", "Cloudwish", "Dood", "Streamtape"];
    for (var si = 0; si < players.length; si++) {
      var nm = String(players[si].name || "");
      for (var nj = 0; nj < sniffNames.length; nj++) {
        if (nm.toLowerCase() === sniffNames[nj].toLowerCase()) {
          var srows = jht_legSniff(players, sniffNames[nj], durl);
          for (var sk = 0; sk < srows.length; sk++) rows.push(srows[sk]);
        }
      }
    }
    // 其余未认出的 server 名也照样出嗅探行，不丢线
    var known = { myserver: 1, fastserver: 1, topserver: 1, bpserver: 1, f4splay: 1, mycloudz: 1, cloudwish: 1, dood: 1, streamtape: 1 };
    for (var ui = 0; ui < players.length; ui++) {
      var un = String(players[ui].name || "").toLowerCase();
      if (un && !known[un] && !/f4/i.test(un)) {
        rows.push({ name: players[ui].name + "·站内播放", url: players[ui].url, playerType: "app", customHeaders: { "User-Agent": jht_UA, "Referer": durl } });
      }
    }
    if (!rows.length) {
      return jht_detailMulti(durl, name, pic, [{ name: "站内播放", url: embedUrl, playerType: "app", customHeaders: { "User-Agent": jht_UA, "Referer": durl } }], tax);
    }
    return jht_detailMulti(durl, name, pic, rows, tax);
  } catch (e) {
    return { id: durl || String(link || "err"), type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// unwrapLink（App 把集对象直接传给 loadDetail/loadResource 时摊平）与点集回落入口。
// 集 videoUrl 即已解出的变体/直链地址，原样透传为 system 行（Myserver 变体只带 UA、不带 Referer）。

function jht_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.videoUrl || x.link || x.id || x.url || x.href || "");
  return String(x);
}


// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jht_subExtractCode(text) {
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

function jht_avdbTierOf(name) {
  var jht_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jht_t)) return 1;
  return 0;
}

function jht_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jht_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jht_unwrapLink === "function") ? jht_unwrapLink(params) : "";
    if (lk) {
      var c2 = jht_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jht_avdbRowsFromDetail(dd) {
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

function jht_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = [];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javhd.today", "javhdz.today", "f4splay.vip", "f4splay.com", "cloudatacdn.com", "f4scdn.com"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jht_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jht_avdbIsOwnStreamHost(u);
}

function jht_avdbRawLinkOf(params) {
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

function jht_avdbIsOwnLink(raw) {
  if (jht_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jht_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    if (typeof HOST !== "undefined" && HOST) host = String(HOST);
    else if (typeof BASE !== "undefined" && BASE) host = String(BASE);
    else if (typeof jht_SITE !== "undefined" && jht_SITE) host = String(jht_SITE);
  } catch (e) {}
  if (!host) return true;
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jht_loadResourceWrap(params) {
  var rawLink = jht_avdbRawLinkOf(params);
  // 自家详情集（带 seasonNumber 的集对象）一律走原逻辑，不进 AVDB 回落
  var ownEp = params && typeof params === "object" && (params.seasonNumber != null || params.episodeNumber != null);
  if (ownEp || jht_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jht_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jht_codeFromParams(params);
    if (!code) return [];
    var hits = await jht_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jht_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) {
      // 搜索无果时按 slug 直达详情（详情有集才认，防 404 页误认）
      var slugBase = code.toLowerCase();
      var cands = [jht_SITE + "/cn/video/" + slugBase + "/", jht_SITE + "/video/" + slugBase + "/"];
      for (var ci = 0; ci < cands.length && !target; ci++) {
        try {
          var dd0 = await jht_loadDetail(cands[ci]);
          if (dd0 && dd0.episodeItems && dd0.episodeItems.length) target = cands[ci];
        } catch (e0) {}
      }
      if (!target) return [];
    }
    var dd = await jht_loadDetail(target);
    var rows = jht_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return jht_avdbTierOf(b.name) - jht_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jht_loadResource(params) {
  var rows = await jht_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jht_avdbRawLinkOf(params);
    if (jht_avdbIsBareForeignStream(rawLink)) {
      var o = await jht_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jht_loadResourceOrig(params) {
  var raw = jht_unwrapLink(params);
  if (!raw && params && typeof params === "object") raw = jht_unwrapLink(params.item);
  if (!raw) return [];
  try {
    // 详情页地址：重跑详情，取其全部行（Myserver 地址短命，点播时现解最新地址）
    if (/javhd\.today\/cn\//.test(raw)) {
      var d = await jht_loadDetail(raw);
      var rows2 = [];
      var items2 = d.episodeItems || [];
      for (var qi = 0; qi < items2.length; qi++) {
        if (items2[qi].videoUrl) rows2.push({ name: items2[qi].title, url: items2[qi].videoUrl, playerType: items2[qi].playerType || "system", customHeaders: items2[qi].customHeaders });
      }
      return rows2;
    }
    // 已是嵌页地址（嗅探行）：交 WebView 嗅探
    if (/^https?:\/\//.test(raw) && !/\.m3u8(\?|$)/i.test(raw) && !/\.mp4(\?|$)/i.test(raw) && raw.indexOf("javhdz.today") < 0) {
      return [{ name: "站内播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jht_UA } }];
    }
    // 已解出的直链（m3u8/MP4/站内流）：system 行原样透传
    if (/^https?:\/\//.test(raw)) {
      return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": jht_UA } }];
    }
    return [];
  } catch (e) {
    return [];
  }
}

