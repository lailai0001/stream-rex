// JAV聚合5 stream 资源模块 for REX (lai_stream_jav_agg5 v1.0.2)
// 22 腿大聚合拆分之其一（2026-11-30）：22 腿并行太慢，拆成 6 个 4 腿聚合，
// 本模块只含 JavHey、JavMove、JavNeon、JavPlayer 4 条腿，逻辑与大聚合一致（无码优先、720p+、去重、上限 24 行）。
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
  id: "lai_stream_jav_agg5",
  title: "JAV聚合5",
  version: "1.0.3",
  requiredVersion: "0.0.1",
  description: "JAV聚合5 stream：按番号聚合 JavHey、JavMove、JavNeon、JavPlayer 播放源（无码优先，无匹配返回空）",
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
  { name: "JavHey", fn: jhy_loadResource },
  { name: "JavMove", fn: jmv_loadResource },
  { name: "JavNeon", fn: jne_loadResource },
  { name: "JavPlayer", fn: jpl_loadResource }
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


var jhy_HOST = "https://javhey.com";

var jhy_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

// hls-relay 中转（与 818 relay 同构的通用 HLS 中转；须用户部署为 hls-relay.li768435813.workers.dev）。
// 密钥 RELAY_KEY 须与 Worker 里的常量一致（部署时可改，改完模块同步改）。

var jhy_WORKER = "https://javhey-hls.li768435813.workers.dev";
// 纯 JS base64url（REX 沙箱无 Buffer/btoa 保证）：先手动 UTF-8 编码再查表

function jhy_isJsubindo(u) { return /subindo\./i.test(String(u || "")); }
// v1.0.4：全部直连 + UA+Referer（照猫源 play() 的路子），不再走 relay。
// relay 对 JavHey 的上游全军覆没（jsubindo 10/10 502、其它源也 502）；而猫源
// 直出同一批流 + {UA, Referer} 在设备上能播，xnxx 也证实 REX 播直连 + {UA, Referer}。

function jhy_streamEntry(url, name, referer) {
  // referer === ""：只带 UA，不带 Referer（jsubindo 专用，见 v1.0.2 注释与 probe_jsubindo5/6.log）；
  // 不传则默认站根 Referer（luluvido 等线）。
  var hdrs = { "User-Agent": jhy_UA };
  if (referer === "") { /* UA only */ }
  else { hdrs["Referer"] = referer || jhy_HOST + "/"; }
  return [{ name: name, url: url, playerType: "system", customHeaders: hdrs }];
}

// 分类：全部取自站内 /categories 实测（id/slug/名均原文）；中文名为用户点名近义项的诚实映射

var jhy_CATS = [
  { v: "76/uncensored", n: "无码流出" },
  { v: "31/decensored", n: "无码破解" },
  { v: "222/sensor-dihapus", n: "去码" },
  { v: "1/big-tits", n: "巨乳" },
  { v: "219/toket-gede", n: "巨乳 (印尼)" },
  { v: "15/super-milk", n: "爆乳" },
  { v: "50/beautiful-breasts", n: "美乳" },
  { v: "48/busty-fetish", n: "巨乳癖" },
  { v: "20/big-butt", n: "大屁股" },
  { v: "231/pantat-besar", n: "大屁股 (印尼)" },
  { v: "41/ass-fetish", n: "臀部癖" },
  { v: "2/censored", n: "有码" },
  { v: "4/digital-mosaic", n: "数码马赛克" },
  { v: "3/creampie", n: "中出" },
  { v: "11/mature-woman", n: "熟女" },
  { v: "10/incest", n: "乱伦" },
  { v: "9/housewife", n: "人妻" },
  { v: "24/aunt", n: "阿姨" },
  { v: "59/female-teacher", n: "女教师" },
  { v: "42/schoolgirl", n: "女学生" },
  { v: "33/blowjob", n: "口交" },
  { v: "14/slut", n: "淫荡" },
  { v: "127/cosplay", n: "Cosplay" },
  { v: "152/lesbian", n: "女同" },
  { v: "67/bdsm", n: "BDSM" },
  { v: "5/high-vision", n: "高清" }
];


function jhy_t(v) {
  return String(v == null ? "" : v).trim();
}


function jhy_unescapeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); });
}


function jhy_cleanLabel(s) {
  return jhy_unescapeHtml(String(s || "").replace(/<[^>]+>/g, ""))
    .replace(/[\r\n\t]+/g, " ").replace(/[$#]/g, "").trim();
}


function jhy_absUrl(u, host) {
  u = jhy_t(u);
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return host + u;
  return u;
}


function jhy_normUrl(u) {
  var s = jhy_t(u);
  if (!s) return "";
  s = s.replace(/^(https?:)\/([^/])/, "$1//$2");
  return s;
}


async function jhy_getHtml(path, referer) {
  var url = jhy_t(path);
  if (url.indexOf("//") === 0) url = "https:" + url;
  else if (url.charAt(0) === "/") url = jhy_HOST + url;
  try {
    var res = await Widget.http.get(url, {
      headers: {
        "User-Agent": jhy_UA,
        "Referer": referer || jhy_HOST + "/",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
      }
    });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    return body;
  } catch (e) { return ""; }
}


async function jhy_reqRaw(url, referer) {
  try {
    var res = await Widget.http.get(url, {
      headers: { "User-Agent": jhy_UA, "Referer": referer || jhy_HOST + "/" }
    });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    return { status: (res && res.status) || 0, body: body };
  } catch (e) { return { status: 0, body: "" }; }
}

// 首页/分类卡片：<a href="/video/<id>/<slug>"><img src alt></a>；alt 含 "JAV Subtitle Indonesia - <番号> <印尼语标题>"

function jhy_parseCards(html, host) {
  var byUrl = {};
  var order = [];
  var re = /<a[^>]+href=["'](\/video\/\d+\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(String(html || "")))) {
    var vUrl = jhy_t(m[1]);
    var inner = m[2];
    var it = byUrl[vUrl];
    if (!it) { it = { id: vUrl, type: "url", title: "", posterPath: "", coverUrl: "", backdropPath: "", link: vUrl, description: "", mediaType: "movie" }; byUrl[vUrl] = it; order.push(vUrl); }
    var imgM = inner.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
    if (imgM && !it.posterPath) {
      var pic = jhy_normUrl(jhy_absUrl(jhy_t(imgM[1]), host));
      it.posterPath = pic; it.coverUrl = pic; it.backdropPath = pic;
    }
    var altM = inner.match(/alt=["']([^"']+)["']/i);
    var txt = jhy_cleanLabel(altM ? altM[1] : inner);
    if (txt && !it.title) it.title = txt.replace(/^JAV Subtitle Indonesia\s*-\s*/i, "");
    // alt 常被标题内的双引号截断成 bare 番号（如 "ATID-710"）：此时用 URL slug 补全标题
    if (!it.title || /^[A-Z0-9]{2,10}-\d{2,8}$/i.test(it.title)) {
      var slug = (vUrl.split("/")[3] || "").replace(/^[a-z0-9]{2,10}-\d{2,8}-/i, "").replace(/-/g, " ").trim();
      if (slug) it.title = (it.title ? it.title + " " : "") + slug;
    }
    if (!it.title) it.title = "精彩视频";
  }
  var out = [];
  for (var i = 0; i < order.length; i++) {
    var item = byUrl[order[i]];
    if (item.posterPath || item.title) out.push(item);
  }
  return out;
}


function jhy_emptyItem(msg) {
  return [{ id: "empty", type: "url", title: msg || "没有找到相关内容" }];
}


async function jhy_loadList(params) {
  params = params || {};
  var _pid = jhy_t(params.peopleId || params.genreId || params.url || "");
  if (_pid && /^https?:\/\//i.test(_pid)) {
    var _td = await jhy_loadTaxonomyDetail(_pid);
    return (_td && _td.relatedItems) || [];
  }
  var zone = jhy_t(params.zone || "home");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var path = "";
  if (zone === "most") {
    path = page === 1 ? "/videos/paling-dilihat" : ("/videos/paling-dilihat/page=" + page);
  } else if (zone === "cat") {
    var cat = jhy_t(params.cat || "");
    if (!cat) return jhy_emptyItem();
    path = page === 1 ? ("/category/" + cat) : ("/category/" + cat + "/page=" + page);
  } else {
    path = page === 1 ? "/" : ("/videos/paling-baru/page=" + page);
  }
  try {
    var html = await jhy_getHtml(path);
    var list = jhy_parseCards(html, jhy_HOST);
    return list.length ? list : jhy_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "载入失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


async function jhy_search(params) {
  // 站内搜索实测可用（/search?s=，2026-12-07）：解析 /video/<id>/<slug> 卡片，
  // 番号在 slug 前缀；模糊命中多，靠 wrap 层番号精确匹配过滤。
  params = params || {};
  var kw = jhy_t(params.keyword || params.wd || "");
  if (!kw) return [{ id: "tip", type: "url", title: "输入关键词后搜索" }];
  try {
    var rr0 = await jhy_reqRaw(jhy_HOST + "/search?s=" + encodeURIComponent(kw), jhy_HOST + "/");
    var html = (rr0 && rr0.body) || "";
    var out = [];
    var seen = {};
    var re = /href="(\/video\/(\d+)\/([^"]+))"/gi;
    var m;
    while ((m = re.exec(html || "")) !== null) {
      var link = jhy_HOST + m[1];
      if (seen[link]) continue;
      seen[link] = 1;
      var slugTitle = m[3].replace(/-/g, " ").toUpperCase();
      out.push({ id: link, type: "url", title: slugTitle, link: link, mediaType: "movie" });
      if (out.length >= 30) break;
    }
    return out.length ? out : [{ id: "empty", type: "url", title: "没有找到相关内容" }];
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}

// ---- embed 解析 ----
// 纯 JS base64 解码（REX 沙箱无 Buffer / TextDecoder，不依赖 atob）

function jhy_b64decode(b64) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var s = String(b64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  var out = "";
  var i = 0;
  while (i < s.length) {
    var c1 = chars.indexOf(s.charAt(i++));
    var c2 = chars.indexOf(s.charAt(i++));
    var c3 = chars.indexOf(s.charAt(i++));
    var c4 = chars.indexOf(s.charAt(i++));
    if (c1 < 0 || c2 < 0) break;
    var n = (c1 << 18) | (c2 << 12) | ((c3 & 63) << 6) | (c4 & 63);
    out += String.fromCharCode((n >> 16) & 255);
    if (c3 !== 64 && c3 >= 0) out += String.fromCharCode((n >> 8) & 255);
    if (c4 !== 64 && c4 >= 0) out += String.fromCharCode(n & 255);
  }
  // base64 的字节流是 UTF-8：还原多字节字符（无 TextDecoder 的手工解码）
  var utf8 = "";
  var j = 0;
  while (j < out.length) {
    var b = out.charCodeAt(j);
    if (b < 128) { utf8 += out.charAt(j); j += 1; }
    else if (b > 191 && b < 224 && j + 1 < out.length) {
      utf8 += String.fromCharCode(((b & 31) << 6) | (out.charCodeAt(j + 1) & 63)); j += 2;
    } else if (b > 223 && b < 240 && j + 2 < out.length) {
      utf8 += String.fromCharCode(((b & 15) << 12) | ((out.charCodeAt(j + 1) & 63) << 6) | (out.charCodeAt(j + 2) & 63)); j += 3;
    } else { utf8 += out.charAt(j); j += 1; }
  }
  return utf8;
}

// vidhide 系 packer 解包：eval(function(p,a,c,k,e,d){while(c--)if(k[c])p=p.replace(...)}('...',a,c,'...'.split('|')))

function jhy_unpackVidhide(html) {
  var m = String(html || "").match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?return p\}\('([\s\S]*?)',(\d+),(\d+),'(.*?)'\.split\('\|'\)/);
  if (!m) return "";
  var p = m[1];
  var a = parseInt(m[2], 10);
  var c = parseInt(m[3], 10);
  var k = m[4].split("|");
  if (!a || !c || !k.length) return "";
  // v1.1.1：正经 base-a 解码（Worker unpackDeanEdwards 同款）。旧写法 parseInt(w, a)
  // 在 a>36 时恒回 NaN（parseInt 只认 2-36 进制）；实测 vidhide 用 a=36 故一直能用，
  // 但 a=62 的 packer 会整段解不出。a=36 时与旧版行为一致（合成载荷双向验过）。
  var digits = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  function enc(n) {
    var s2 = "";
    do { s2 = digits.charAt(n % a) + s2; n = Math.floor(n / a); } while (n > 0);
    return s2;
  }
  var out = p;
  for (var ii = c - 1; ii >= 0; ii--) {
    if (k[ii]) {
      var word = k[ii];
      out = out.replace(new RegExp("\\b" + enc(ii) + "\\b", "g"), function () { return word; });
    }
  }
  // 解包文本里引号常带反斜杠转义（qualityLabels\':{\"616\":\"720p\"}），先还原再提取
  return out.replace(/\\(['"])/g, "$1");
}


function jhy_embedHostLabel(embedUrl) {
  var h = "";
  try {
    var hm = String(embedUrl).match(/^https?:\/\/([^/]+)/);
    h = hm ? hm[1].replace(/^www\./, "") : "";
  } catch (e) { h = ""; }
  var map = { "javsubindo.world": "JavSubIndo", "embedwish.com": "EmbedWish", "vidhidepre.com": "VidHide", "morencius.com": "Morencius", "hgplaycdn.com": "HgPlay", "dhtpre.com": "DhtPre", "luluvdo.com": "LuluVdo", "dood.li": "Dood", "dropload.io": "Dropload", "mixdrop.to": "MixDrop", "bestx.stream": "BestX", "d000d.com": "D000D" };
  return map[h] || h || "Server";
}

// 解析单个 embed 页，返回直链候选 [{url, label}]（label 仅当解包给出 qualityLabels 时才有，绝不编造）

async function jhy_resolveEmbed(embedUrl, referer) {
  var out = [];
  function push(url, label) {
    url = jhy_normUrl(jhy_t(url));
    if (!url || !/^https?:\/\//.test(url)) return;
    for (var i = 0; i < out.length; i++) { if (out[i].url === url) return; }
    out.push({ url: url, label: label || "" });
  }
  var r = await jhy_reqRaw(embedUrl, referer);
  if (r.status !== 200 || !r.body) return out;
  var html = r.body;
  var base = String(embedUrl).replace(/^(https?:\/\/[^/]+).*$/, "$1");
  // JavSubIndo：页内 var src = "/s/<ts>/<hash>/<id>/index.m3u8"
  var srcM = html.match(/var\s+src\s*=\s*"([^"]*index\.m3u8[^"]*)"/);
  if (srcM) push(jhy_absUrl(srcM[1].replace(/\\/g, ""), base), "");
  // vidhide 系：解包后 links.hls3 > hls2 > hls4
  var unpacked = jhy_unpackVidhide(html);
  if (unpacked) {
    var qM = unpacked.match(/qualityLabels['"]?\s*:\s*\{[^}]*"([^"]+)"\s*:\s*"([^"]+)"/);
    var qLabel = qM ? qM[2] : "";
    var hls3 = unpacked.match(/"hls3"\s*:\s*"([^"]+)"/);
    var hls2 = unpacked.match(/"hls2"\s*:\s*"([^"]+)"/);
    var hls4 = unpacked.match(/"hls4"\s*:\s*"([^"]+)"/);
    if (hls3) push(hls3[1].replace(/\\/g, ""), qLabel);
    if (hls2) push(hls2[1].replace(/\\/g, ""), qLabel);
    if (hls4) push(jhy_absUrl(hls4[1].replace(/\\/g, ""), base), qLabel);
    // LuluStream（luluvido）：解包后 jwplayer setup 的 file:"...master.m3u8?..."，
    // 播单/子播单/分片全要浏览器 UA（带不带 Referer 都可），无 jsubindo 的分裂头要求，
    // token 有效期 8 小时，远长于 jsubindo 短签。优先于 jsubindo。
    var lf = unpacked.match(/file\s*:\s*"(https?:\/\/[^\"]+\.m3u8[^\"]*)"/);
    if (lf) push(lf[1].replace(/\\/g, ""), qLabel);
  }
  // 通用兜底：页内直出的 m3u8/mp4（dood 系为 Turnstile 验证墙，不在此硬解）
  var re = /https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)(?:\?[^\s"'<>]*)?/g;
  var gm;
  while ((gm = re.exec(html))) {
    if (!/\.js|\.css/.test(gm[0])) push(gm[0], "");
  }
  return out;
}

// 详情页隐藏 input#links：base64 -> embed URL 列表（",,," 分隔）

function jhy_extractEmbeds(html) {
  var m = String(html || "").match(/id=["']links["'][^>]*value=["']([^"']+)["']/);
  if (!m) return [];
  var dec = "";
  try { dec = jhy_b64decode(m[1]); } catch (e) { return []; }
  var parts = dec.split(",,,");
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var s = jhy_t(parts[i]);
    if (/^https?:\/\//.test(s)) out.push(s);
  }
  return out;
}


function jhy_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || "");
  return String(x);
}


function jhy_detailPath(link) {
  var s = jhy_t(link);
  if (!s) return "";
  var m = s.match(/\/video\/\d+\/[^/?#]*/);
  if (m) return m[0];
  return s;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（见 loadTaxonomyDetail）。
// 注意：演员模式必须用 actress(?:es)?（单复数都匹配），不要用 actresses?
//   分类模式必须用 categor(?:y|ies)（单复数都匹配），不要用 categor(?:y|ies)
//   （categor(?:y|ies) 只匹配 categorie/categories，漏掉单数 category——2026-11-25
//   实测坐实：/category/ 链接扫不到、路由也不触发；试点 123AV 的同款写法同病）。
// （它只匹配 actresse/actresses，漏掉单数 actress）；站方用单数 /actor/，故
// 另含 actors?。分类模式含站方实际用的 /tag/ 与 /category/。

var jhy_TAX_ACTOR_RE = /\/(?:actress(?:es)?|actors?)\//i;

var jhy_TAX_GENRE_RE = /\/(?:genres?|tags?|categor(?:y|ies)|labels?|makers?)\//i;

var jhy_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(?:es)?|actors?|stars?|makers?|all|全部|分类|演员|标签|女优|题材|片商)$/i;


function jhy_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jhy_HOST || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jhy_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jhy_absUrl(href, jhy_HOST);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    // 只要带具体 slug 的链接（/tags/、/categories/ 本身这种“全部”页不要）。
    var after = abs.split(/\/(?:actress(?:es)?|actors?)\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/labels?\/|\/makers?\//i)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (jhy_TAX_ACTOR_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (jhy_TAX_GENRE_RE.test(abs)) {
      // 实测：/tag/ 里混有番号（jul-788）、日期（2021-11-19）、年份（2021）这种假标签，点开无意义；过滤掉。
      if (abs.indexOf("/tag/") >= 0 && (/^\d{4}(-\d{2}-\d{2})?$/.test(name) || /^[A-Za-z]{2,10}-?\d{3,}$/.test(name))) continue;
      if (seenG[name]) continue;
      seenG[name] = 1;
      genreItems.push({ id: abs, title: name });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


function jhy_slugToName(slug) {
  return String(slug || "").replace(/-/g, " ").replace(/\s+/g, " ").trim();
}

// 分类页标题：优先取页面 <title>（"Actor - Uno Kanaya - JAVHEY" /
// "Tag - big-tits - JAVHEY"），取不到则用 URL 最后一段（横线转空格）。

function jhy_taxTitleFromHtml(html, fallback) {
  var tm = String(html || "").match(/<title>\s*(?:Actor|Tag|Category)\s*-\s*([^<]+?)\s*-\s*JAVHEY/i);
  if (tm && tm[1]) return jhy_cleanLabel(tm[1]);
  return fallback || "";
}

// 点按演员/分类/标签：返回该演员/分类/标签的全部影片（type "detail" + relatedItems）。
// 分类走模块自有 loadList（zone cat，cat 为 <id>/<slug>，p1 无尾斜杠）；
// 演员/标签页取 HTML 用 parseCards 解析（与分类页同一卡片结构）。

async function jhy_loadTaxonomyDetail(durl) {
  var isActor = jhy_TAX_ACTOR_RE.test(durl);
  var isCat = /\/category\//i.test(durl);
  var kind = isActor ? "演员" : "分类";
  var title = "";
  var works = [];
  if (isCat) {
    var cat = durl.replace(/^https?:\/\/[^/]+\//, "").replace(/^category\//i, "").split("?")[0].split("#")[0].replace(/\/+$/, "");
    var catName = "";
    for (var ci = 0; ci < jhy_CATS.length; ci++) {
      if (jhy_CATS[ci].v === cat) { catName = jhy_CATS[ci].n; break; }
    }
    title = catName || jhy_slugToName((cat.split("/").pop() || ""));
    works = await jhy_loadList({ zone: "cat", cat: cat, page: 1 });
  } else {
    var html = await jhy_getHtml(durl);
    if (html) {
      title = jhy_taxTitleFromHtml(html, "");
      works = jhy_parseCards(html, jhy_HOST);
    }
    if (!title) {
      var last = durl.split("?")[0].split("#")[0].replace(/\/+$/, "").split("/").pop() || "";
      title = jhy_slugToName(last);
    }
  }
  if (!Array.isArray(works)) works = [];
  var real = [];
  for (var i = 0; i < works.length; i++) {
    var w = works[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty") real.push(w);
  }
  return {
    id: durl,
    type: "detail",
    mediaType: "movie",
    title: title || kind,
    link: durl,
    description: kind + " · 共 " + real.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: real.length ? real : works
  };
}


async function jhy_loadDetail(link) {
    // 裸名：本站无搜索接口（search 只回提示卡），如实返回提示详情，不编造。
    try {
      var _bare = jhy_unwrapLink(link);
      if (_bare && _bare.indexOf("actor:") === 0) _bare = _bare.slice(6);
      else if (_bare && _bare.indexOf("tag:") === 0) _bare = _bare.slice(4);
      if (_bare && !/^https?:\/\//i.test(_bare) && _bare.indexOf("/") < 0 && (_bare.indexOf(" ") >= 0 || /[^\x00-\x7F]/.test(_bare))) {
        var _bw = await jhy_search({ keyword: _bare, page: 1 });
        if (!Array.isArray(_bw)) _bw = [];
        return { id: _bare, type: "detail", mediaType: "movie", title: _bare, link: _bare, description: "演员/分类", videoUrl: "", childItems: [], relatedItems: _bw };
      }
    } catch (eBare) {}

  try {
    var path = jhy_detailPath(jhy_unwrapLink(link));
    if (!path) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    var durl = path.indexOf("http") === 0 ? path : jhy_HOST + path;
    // AVDB 样式：点按演员/分类/标签 → 打开该演员/分类/标签的全部影片。
    if (jhy_TAX_ACTOR_RE.test(durl) || jhy_TAX_GENRE_RE.test(durl)) {
      return await jhy_loadTaxonomyDetail(durl);
    }
    // v1.1.0 主路：Worker /resolve 与详情页 HTML 并行取（HTML 仅用于扫演员/分类，
    // 失败不影响 Worker 主路；Worker 不通时复用已取的 HTML 走回落，不重复请求）。
    // Worker /resolve 只回 {ok,title,poster,lines}、无演员/分类字段，故演员/分类
    // 只能从详情页 HTML 扫（见文件头 v1.1.5 说明）。
    var wPromise = jhy_workerResolve(durl);
    var htmlPromise = jhy_getHtml(path);
    var w = await wPromise;
    if (w && w.ok && w.lines && w.lines.length) {
      var det = jhy_buildDetailFromWorker(durl, w);
      try {
        var taxHtml = await htmlPromise;
        if (taxHtml) {
          var tax = jhy_extractTaxonomyFromHtml(taxHtml);
          if (tax.peoples.length) det.peoples = tax.peoples;
          if (tax.genreItems.length) det.genreItems = tax.genreItems;
        }
      } catch (e2) { /* 无演员/分类数据，不影响播放 */ }
      return det;
    }
    // Worker 不通：回落——用已取的详情页，线全留懒解析入口，不现解。
    var html = await htmlPromise;
    if (!html) return { id: durl, type: "url", title: "详情获取失败", description: "页面无返回" };
    var h1M = html.match(/<h1\s+class=["']product_title["']>([\s\S]*?)<\/h1>/i);
    var mainTitle = "精彩视频";
    if (h1M) mainTitle = jhy_cleanLabel(h1M[1]).replace(/^JAV Subtitle Indonesia\s*-\s*/i, "").trim() || "精彩视频";
    var posterPic = "";
    var imgRe = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
    var im;
    while ((im = imgRe.exec(html))) {
      if (im[0].indexOf("AjaxLoader") >= 0) continue;
      var src = jhy_t(im[1]);
      if (src && (/^https?:\/\//.test(src) || src.indexOf("//") === 0)) { posterPic = jhy_normUrl(jhy_absUrl(src, jhy_HOST)); break; }
    }
    var embeds = jhy_extractEmbeds(html);
    var epLinks = [];
    var childItems = [];
    for (var ei = 0; ei < embeds.length; ei++) {
      var emb = embeds[ei];
      var label = jhy_embedHostLabel(emb);
      var id = durl + "@@EMBED:" + emb;
      epLinks.push({ name: label, link: id });
      childItems.push({ id: id, title: mainTitle + " " + label, name: label, mediaType: "movie", link: id, posterPath: posterPic, episode: ei + 1, episodeNumber: ei + 1, seasonIndex: 1, seasonNumber: 1 });
    }
    var result = {
      id: durl,
      type: "detail",
      title: mainTitle,
      name: mainTitle,
      description: epLinks.length ? "线路（点播时现解）" : "未找到播放地址",
      mediaType: "movie",
      link: durl,
      coverUrl: posterPic,
      posterPath: posterPic,
      backdropPath: posterPic,
      playerType: "app"
    };
    if (epLinks.length) {
      result.episodes = epLinks;
      result.seasons = [{ seasonNumber: 1, title: "全部线路", name: "全部线路", episodes: childItems }];
      result.episodeItems = childItems;
      result.childItems = childItems;
    }
    // AVDB 样式：详情页演员/分类建成 peoples / genreItems（点按出对应全部内容）。
    var tax2 = jhy_extractTaxonomyFromHtml(html);
    if (tax2.peoples.length) result.peoples = tax2.peoples;
    if (tax2.genreItems.length) result.genreItems = tax2.genreItems;
    return result;
  } catch (e) {
    return { id: jhy_unwrapLink(link) || "err", type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// Worker /resolve：GET <WORKER>/resolve?u=<详情页> -> {ok,title,poster,lines:[{name,host,embed,url}]}

async function jhy_workerResolve(durl) {
  try {
    var res = await Widget.http.get(jhy_WORKER + "/resolve?u=" + encodeURIComponent(durl), {
      headers: { "User-Agent": jhy_UA, "Accept": "application/json" }
    });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    if (!body) return null;
    var obj = JSON.parse(body);
    return obj;
  } catch (e) { return null; }
}

// Worker 线是否可播（v1.1.1 扩）：luluv*（luluvido/luluvdo）+ *subindo.* 家族 +
// vidhide 系（morencius/hgplaycdn/vidhidepre/embedwish/dhtpre，packer 解包出 .txt/.m3u8）。
// 是否真能播仍由 Worker /v 逐条裁决（点播现解；解不出点它走 @@EMBED: 验 /v→legacy→[]）。
// bysebuho（JS SPA）、playmogo（DoodStream + Turnstile）、dood/dropload/mixdrop/
// bestx/d000d/mdy48tn97/vide0/listeamed/iplayerhls 无流，留懒解析入口。

function jhy_workerLinePlayable(host) {
  var h = String(host || "").toLowerCase();
  if (h.indexOf("luluv") >= 0) return true;
  if (/subindo\./.test(h)) return true;
  if (h === "morencius.com" || h === "hgplaycdn.com" || h === "vidhidepre.com" || h === "embedwish.com" || h === "dhtpre.com") return true;
  return false;
}

// 按 Worker /resolve 的 lines 建详情：可播线带 videoUrl（Worker /v 地址，零自定义头，
// 播放器只跟 Worker 说话）；死线留名 + @@EMBED: 入口，点它由 loadResource 验 Worker /v。

function jhy_buildDetailFromWorker(durl, w) {
  var mainTitle = jhy_t(w.title) || "精彩视频";
  var posterPic = jhy_t(w.poster) || "";
  var eps = [];
  var seasonEps = [];
  var epItems = [];
  var topUrl = "";
  for (var i = 0; i < w.lines.length; i++) {
    var ln = w.lines[i];
    var n = i + 1;
    if (jhy_workerLinePlayable(ln.host) && ln.url) {
      if (!topUrl) topUrl = ln.url;
      eps.push({ name: ln.name, link: ln.url });
      seasonEps.push({ title: ln.name, videoUrl: ln.url, episodeNumber: n });
      epItems.push({
        id: ln.url,
        type: "url",
        title: ln.name,
        mediaType: "movie",
        posterPath: posterPic,
        videoUrl: ln.url,
        link: ln.url,
        episode: n,
        episodeNumber: n,
        seasonIndex: 1,
        seasonNumber: 1,
        playerType: "system"
      });
    } else {
      var id = durl + "@@EMBED:" + (ln.embed || ln.url || "");
      eps.push({ name: ln.name, link: id });
      seasonEps.push({ title: ln.name, episodeNumber: n });
      epItems.push({
        id: id,
        type: "url",
        title: ln.name,
        mediaType: "movie",
        posterPath: posterPic,
        link: id,
        episode: n,
        episodeNumber: n,
        seasonIndex: 1,
        seasonNumber: 1
      });
    }
  }
  var result = {
    id: durl,
    type: "detail",
    title: mainTitle,
    name: mainTitle,
    description: "全部线路",
    mediaType: "movie",
    link: durl,
    coverUrl: posterPic,
    posterPath: posterPic,
    backdropPath: posterPic,
    playerType: "app",
    episodes: eps,
    seasons: [{ seasonNumber: 1, title: "全部线路", name: "全部线路", episodes: seasonEps }],
    episodeItems: epItems,
    childItems: epItems
  };
  if (topUrl) result.videoUrl = topUrl;
  return result;
}


function jhy_isVideoFormat(url) {
  var low = String(url || "").toLowerCase();
  return low.indexOf(".m3u8") >= 0 || low.indexOf(".mp4") >= 0 || low.indexOf(".txt") >= 0 || low.indexOf(".flv") >= 0 || low.indexOf(".ts") >= 0;
}


// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jhy_subExtractCode(text) {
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

function jhy_avdbTierOf(name) {
  var jhy_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jhy_t)) return 1;
  return 0;
}

function jhy_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jhy_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jhy_unwrapLink === "function") ? jhy_unwrapLink(params) : "";
    if (lk) {
      var c2 = jhy_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jhy_avdbRowsFromDetail(dd) {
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

function jhy_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["hls-relay.li768435813.workers.dev", "javhey-hls.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javhey.com"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jhy_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jhy_avdbIsOwnStreamHost(u);
}

function jhy_avdbRawLinkOf(params) {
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

function jhy_avdbIsOwnLink(raw) {
  if (jhy_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jhy_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    if (typeof jhy_HOST !== "undefined" && jhy_HOST) host = String(jhy_HOST);
    else if (typeof BASE !== "undefined" && BASE) host = String(BASE);
    else if (typeof SITE !== "undefined" && SITE) host = String(SITE);
  } catch (e) {}
  if (!host) return true;
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jhy_loadResourceWrap(params) {
  var rawLink = jhy_avdbRawLinkOf(params);
  if (jhy_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jhy_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jhy_codeFromParams(params);
    if (!code) return [];
    var hits = await jhy_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jhy_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var dd = await jhy_loadDetail(target);
    var rows = jhy_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return jhy_avdbTierOf(b.name) - jhy_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jhy_loadResource(params) {
  var rows = await jhy_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jhy_avdbRawLinkOf(params);
    if (jhy_avdbIsBareForeignStream(rawLink)) {
      var o = await jhy_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jhy_loadResourceOrig(params) {
  if (typeof params === "string") params = { link: params };
  params = params || {};
  var raw = jhy_t(params.link || params.url || params.id || "");
  if (!raw && params.item) raw = jhy_t(params.item.link || params.item.id || "");
  if (!raw) return [];
  // 懒解析：play 时重取详情、逐个 Server 解直链（拿新鲜签名；jsubindo 签名短效，详情时
  //   解出的直链到播放时常已过期），解出的流经 hls-relay 中转（分片须带 Referer，
  //   REX 播放器不转发 customHeaders 到分片请求，直出必死）。
  var at = raw.indexOf("@@EMBED:");
  if (at >= 0) {
    // v1.0.9：只解被点的这一条线，不串扰到别的 Server（点哪条播哪条）；仍解不出回 []，
    //   由 App 报解不出，不再把 embed 页交给 WebView 嗅探兜底。
    var durl = raw.slice(0, at);
    var emb0 = raw.slice(at + 8);
    // v1.1.0：先验 Worker /v（Worker 桌面 UA 现解，播单改写后播放器零头直连 Worker）。
    try {
      var wv = jhy_WORKER + "/v?u=" + encodeURIComponent(emb0) + "&r=" + encodeURIComponent(durl);
      var wr = await jhy_reqRaw(wv, durl);
      if (wr.status === 200 && wr.body && wr.body.indexOf("#EXTM3U") >= 0) {
        return [{ name: jhy_embedHostLabel(emb0), url: wv, playerType: "system" }];
      }
    } catch (e) { /* 回落 legacy 直连 */ }
    try {
      var streams = await jhy_resolveEmbed(emb0, durl);
      if (streams.length) {
        // jsubindo 行只带 UA（分片不认站根 Referer，见 probe_jsubindo5.log）
        return jhy_streamEntry(streams[0].url, jhy_embedHostLabel(emb0), jhy_isJsubindo(streams[0].url) ? "" : undefined);
      }
      return [];
    } catch (e) {
      return [];
    }
  }
  // Worker 地址（/v 改写播单）：先验 /v 真回 #EXTM3U 再交给播放器（v1.1.1）。
  // 1.1.0 是不验直接出线：Worker 回 502 的线（死线/403 播单）也会把 502 地址交给
  // 播放器转圈或报“解析不出来地址”。验失败则从 /v 的 u= 参数取 embed 走 legacy
  // 直连（与 @@EMBED: 分支同一回落）；仍无流回 []，由 App 报解不出。
  if (raw.indexOf(jhy_WORKER) === 0) {
    try {
      var wv2 = await jhy_reqRaw(raw, "");
      if (wv2.status === 200 && wv2.body && wv2.body.indexOf("#EXTM3U") >= 0) {
        return [{ name: "播放", url: raw, playerType: "system" }];
      }
    } catch (e) { /* 回落 legacy 直连 */ }
    try {
      var um = raw.match(/[?&]u=([^&]+)/);
      if (um) {
        var emb2 = decodeURIComponent(um[1]);
        var streams2 = await jhy_resolveEmbed(emb2, "");
        if (streams2.length) {
          return jhy_streamEntry(streams2[0].url, jhy_embedHostLabel(emb2), jhy_isJsubindo(streams2[0].url) ? "" : undefined);
        }
      }
    } catch (e) { /* fall through */ }
    return [];
  }
  // 直链（.m3u8/.mp4/.txt）同样中转：分片须带 Referer
  if (jhy_isVideoFormat(raw)) {
    return jhy_streamEntry(raw, "播放", jhy_isJsubindo(raw) ? "" : undefined);
  }
  // 兜底：直接传了详情地址时，现取详情取首个 Server 再走懒解析
  try {
    var det = await jhy_loadDetail(raw);
    var eps = det && det.episodes;
    if (eps && eps.length) {
      return await jhy_loadResource({ link: eps[0].link });
    }
  } catch (e) { /* fall through */ }
  return [];
}


var jmv_HOST = "https://javmove.com";

var jmv_WORKER = "https://javmove-fetch.li768435813.workers.dev";

var jmv_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";

// 顶级题材 type_id -> 站内题材页（与 GENRES 前 40 里的同一地址）

var jmv_GENRE_TOP = {
  "g-uncensored": "genres/javuncensored/jav-uncensored",
  "g-bigtits": "genres/BJiygps/big-tits",
  "g-hugebutt": "genres/BmfzJNE/huge-butt",
  "g-creampie": "genres/GVWkCw/creampie",
  "g-married": "genres/BcEqYww/married-woman",
  "g-mature": "genres/DFiQTPU/mature-woman",
  "g-solowork": "genres/QxHGjE/solowork",
  "g-amateur": "genres/BHCJmMg/amateur"
};


function jmv_t(v) {
  return String(v == null ? "" : v).trim().replace(/\s+/g, " ");
}


function jmv_decodeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, function (m, d) { var c = parseInt(d, 10); return (c > 0 && c < 0x110000) ? String.fromCharCode(c) : m; })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { var c = parseInt(h, 16); return (c > 0 && c < 0x110000) ? String.fromCharCode(c) : m; });
}


function jmv_cleanText(s) {
  return jmv_decodeHtml(jmv_t(String(s || "").replace(/<[^>]*>/g, " ")));
}


function jmv_attrVal(tag, name) {
  var m = String(tag || "").match(new RegExp(name + "\\s*=\\s*\"([^\"]*)\"", "i"))
    || String(tag || "").match(new RegExp(name + "\\s*=\\s*'([^']*)'", "i"));
  return m ? m[1] : "";
}

// 封面取法（猫源 R2 坐实）：data-srcset > data-src/data-original > srcset > src，
// 一律只收 http(s)，data: URI 与相对地址一律拒收。

function jmv_pickImg(tag) {
  if (!tag) return "";
  var s = String(tag);
  var fromSet = jmv_attrVal(s, "data-srcset") || jmv_attrVal(s, "srcset");
  if (fromSet) {
    var u = fromSet.split(/[\s,]+/).filter(Boolean)[0] || "";
    if (/^https?:\/\//i.test(u)) return u;
  }
  var names = ["data-src", "data-original"];
  for (var i = 0; i < names.length; i++) {
    var u2 = jmv_attrVal(s, names[i]);
    if (/^https?:\/\//i.test(u2)) return u2;
  }
  var src = jmv_attrVal(s, "src");
  if (/^https?:\/\//i.test(src)) return src;
  return "";
}


async function jmv_getHtml(url, referer) {
  try {
    var res = await Widget.http.get(url, {
      headers: { "User-Agent": jmv_UA, "Referer": referer || jmv_HOST + "/" }
    });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    return body;
  } catch (e) { return ""; }
}


function jmv_parseList(html) {
  var out = [];
  var byId = {};
  if (!html) return out;
  var re = /<a[^>]*href="(\/movie\/([A-Za-z0-9]+)\/([^"]*))"[^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var path = m[1];
    var mid = m[2];
    var slug = m[3];
    var body = m[4] || "";
    if (!mid || !slug) continue;
    var imTag = body.match(/<img[^>]*>/i);
    var pic = jmv_pickImg(imTag ? imTag[0] : "");
    var text = jmv_cleanText(body);
    if (!imTag && !text) continue;
    var item = byId[mid];
    if (!item) {
      item = { id: jmv_HOST + path, type: "url", title: "", posterPath: "", coverUrl: "", backdropPath: "", link: jmv_HOST + path, description: "", mediaType: "movie" };
      byId[mid] = item;
      out.push(item);
    }
    if (pic && !item.posterPath) { item.posterPath = pic; item.coverUrl = pic; item.backdropPath = pic; }
    if (text && (!item.title || text.length > item.title.length)) item.title = text;
  }
  var res = [];
  for (var i = 0; i < out.length; i++) {
    var it = out[i];
    if (!it.title) continue;
    var cm = it.title.match(/^([A-Za-z]{2,10}-\d{2,8})/);
    if (cm) it.description = cm[1].toUpperCase();
    res.push(it);
  }
  return res;
}


function jmv_emptyItem(msg) {
  return [{ id: "empty", type: "url", title: msg || "没有找到相关内容" }];
}


function jmv_listUrl(zone, sub, page) {
  var url;
  if (sub && (sub.indexOf("genres/") === 0 || sub.indexOf("maker/") === 0 || sub.indexOf("stars/") === 0 || sub.indexOf("label/") === 0)) {
    url = jmv_HOST + "/" + sub;
    if (page > 1) url += "?page=" + page;
  } else if (jmv_GENRE_TOP[zone]) {
    url = jmv_HOST + "/" + jmv_GENRE_TOP[zone];
    if (page > 1) url += "?page=" + page;
  } else if (zone === "release") {
    url = jmv_HOST + "/release";
    if (page > 1) url += "?page=" + page;
  } else if (zone === "upcoming") {
    url = jmv_HOST + "/upcoming";
    if (page > 1) url += "?page=" + page;
  } else {
    url = page <= 1 ? jmv_HOST + "/" : jmv_HOST + "/?page=" + page;
  }
  return url;
}


async function jmv_loadList(params) {
  params = params || {};
  var taxId = jmv_t(params.peopleId || params.genreId || params.url || params.link || "");
  if (taxId && (jmv_TAX_ACTRESS_RE.test(taxId) || jmv_TAX_GENRE_RE.test(taxId))) {
    try { var td = await jmv_taxRoute(taxId); return td.relatedItems || []; } catch (e) { return []; }
  }
  var zone = jmv_t(params.zone || params.path || params.cat || "latest");
  var sub = jmv_t(params.genre || params.maker || params.sub || "");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  try {
    var html = await jmv_getHtml(jmv_listUrl(zone, sub, page));
    var list = jmv_parseList(html);
    return list.length ? list : jmv_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "载入失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


async function jmv_search(params) {
  params = params || {};
  var wd = jmv_t(params.keyword || params.wd || "");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  if (!wd) return jmv_emptyItem("请输入关键词");
  try {
    var url = jmv_HOST + "/search?q=" + encodeURIComponent(wd);
    if (page > 1) url += "&page=" + page;
    var html = await jmv_getHtml(url);
    var list = jmv_parseList(html);
    return list.length ? list : jmv_emptyItem();
  } catch (e) {
    return [{ id: "err", type: "url", title: "搜索失败: " + String((e && e.message) || e).slice(0, 50) }];
  }
}


function jmv_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || "");
  return String(x);
}


function jmv_movieOf(durl) {
  var m = String(durl || "").match(/\/movie\/([A-Za-z0-9]+)\/([^/?#]+)/i);
  return m ? { id: m[1], slug: m[2] } : { id: "", slug: "" };
}

// 详情页格式区：<h3 class="video-format-header">FullHD</h3> + 其后 part 按钮；
// 每组每 part 出一线；token 只嵌在当前（active）part 那一行。

function jmv_parseFormats(html, mv, token) {
  var lines = [];
  if (!html) return lines;
  var tok = token ? ":" + token : "";
  var heads = [];
  var hre = /video-format-header[^>]*>\s*([^<]+?)\s*<\/h3>/g;
  var hm;
  while ((hm = hre.exec(html)) !== null) heads.push({ name: hm[1], index: hm.index, len: hm[0].length });
  for (var i = 0; i < heads.length; i++) {
    var fmt = jmv_t(heads[i].name);
    if (!fmt) continue;
    var type = fmt.toUpperCase().replace(/[^A-Z0-9]/g, "");
    var segStart = heads[i].index + heads[i].len;
    var segEnd = (i + 1 < heads.length) ? heads[i + 1].index : Math.min(html.length, segStart + 4000);
    var seg = html.slice(segStart, segEnd);
    var typeInSeg = seg.match(/[?&]type=([A-Za-z0-9_-]+)/i);
    var canonType = typeInSeg ? typeInSeg[1].toUpperCase() : type;
    var bre = /<a[^>]*video-source-btn[^>]*>([^<]*)<\/a>/g;
    var bm;
    var hasBtn = false;
    while ((bm = bre.exec(seg)) !== null) {
      hasBtn = true;
      var tag = bm[0] || "";
      var href = jmv_attrVal(tag, "href");
      var part = jmv_t(bm[1]) || "1";
      var isActive = /video-source-active/.test(tag);
      var ptype = canonType;
      var pnum = part;
      var qm = href.match(/[?&]type=([^&]+)&p=(\d+)/i);
      if (qm) { ptype = qm[1].toUpperCase(); pnum = qm[2]; }
      lines.push({ name: fmt + "·P" + pnum, id: "move:" + mv.id + ":" + mv.slug + ":" + ptype + ":" + pnum + (isActive ? tok : "") });
    }
    if (!hasBtn) lines.push({ name: fmt + "·P1", id: "move:" + mv.id + ":" + mv.slug + ":" + canonType + ":1" + tok });
  }
  return lines;
}



function jmv_taxAbs(u) {
  var s = String(u || "").split("#")[0];
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (s.charAt(0) === "/") return jmv_HOST + s;
  return jmv_HOST + "/" + s;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 或 search 取该分类的全部影片）。

var jmv_TAX_ACTRESS_RE = /\/(actress(?:es)?|actors?|stars?|pornstars?|performers?|models?|idols?)\//i;

var jmv_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|studios?|directors?|codes?)\//i;

var jmv_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(es)?|actors?|stars?|makers?|all|全部|分类|演员|标签|女优|题材|片商)$/i;

var jmv_TAX_AFTER_RE = /\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/pornstars?\/|\/performers?\/|\/models?\/|\/idols?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/labels?\/|\/makers?\/|\/studios?\/|\/directors?\/|\/codes?\//i;


function jmv_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jmv_HOST || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jmv_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jmv_taxAbs(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var after = abs.split(jmv_TAX_AFTER_RE)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (jmv_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (jmv_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      genreItems.push({ id: abs, title: name, link: abs });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


function jmv_taxPathOf(url) {
  var s = String(url || "").replace(/^https?:\/\/[^/]+/i, "").split("?")[0].split("#")[0].replace(/^\/+|\/+$/g, "");
  return s;
}


function jmv_taxNameOf(url) {
  var s = String(url || "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  var parts = s.split("/");
  var last = parts[parts.length - 1] || "";
  try { return decodeURIComponent(last); } catch (e) { return last; }
}

// v1.0.5：点按演员/分类直接取该页（演员页 /stars/<id>/<slug> 与题材页 /genres/<id>/<slug>
// 均已对真站页实测：各 12 条、0 重叠；裸名走站内搜索（搜人名已实测 12 条全是本人）。

function jmv_taxPretty(slug) {
  var s = String(slug || "");
  try { s = decodeURIComponent(s); } catch (e) {}
  return s.replace(/-/g, " ").replace(/_/g, " ").trim();
}

function jmv_taxFilterReal(works) {
  var out = [];
  for (var i = 0; i < (works || []).length; i++) {
    var w = works[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip") out.push(w);
  }
  return out;
}

async function jmv_taxRoute(url) {
  var isActress = jmv_TAX_ACTRESS_RE.test(url);
  var name = jmv_taxPretty(jmv_taxNameOf(url));
  var path = jmv_taxPathOf(url);
  var works = [];
  try { works = await jmv_loadList({ genre: path, page: 1 }); } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = jmv_taxFilterReal(works);
  if (!real.length && name) {
    try {
      var sw = await jmv_search({ keyword: name, page: 1 });
      if (Array.isArray(sw)) { works = sw; real = jmv_taxFilterReal(sw); }
    } catch (e2) {}
  }
  return {
    id: url,
    type: "detail",
    mediaType: "movie",
    title: name || (isActress ? "演员" : "分类"),
    link: url,
    description: (isActress ? "演员" : "分类") + " · 共 " + real.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: real.length ? real : works
  };
}

async function jmv_taxBareName(name) {
  var works = [];
  try { works = await jmv_search({ keyword: name, page: 1 }); } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = jmv_taxFilterReal(works);
  return {
    id: "search:" + name,
    type: "detail",
    mediaType: "movie",
    title: name,
    link: "search:" + name,
    description: "搜索 · 共 " + real.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: real.length ? real : works
  };
}

async function jmv_loadDetail(link) {
    // AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片。
    try {
      var taxUrl = jmv_unwrapLink(link);
      if (taxUrl && (jmv_TAX_ACTRESS_RE.test(taxUrl) || jmv_TAX_GENRE_RE.test(taxUrl))) {
        return await jmv_taxRoute(taxUrl);
      }
      if (taxUrl && taxUrl.indexOf("http") !== 0 && taxUrl.indexOf("/") < 0 && taxUrl.indexOf(":") < 0) {
        return await jmv_taxBareName(taxUrl);
      }
    } catch (eTax) {}

  try {
    var durl = jmv_unwrapLink(link);
    if (!durl) return { id: "err", type: "url", title: "解析失败", description: "链接为空" };
    if (durl.indexOf("http") !== 0) durl = jmv_HOST + durl;
    var mv = jmv_movieOf(durl);
    var html = await jmv_getHtml(durl);
    if (!html) return { id: durl, type: "url", title: "详情获取失败", description: "页面无返回" };
    var name = "";
    var tm = html.match(/<title>([^<]*)<\/title>/i);
    if (tm) name = jmv_cleanText(tm[1]).replace(/\s*\|\s*JAVMove\s*$/i, "").trim();
    var pic = "";
    var pm = html.match(/data-srcset\s*=\s*"([^"]+)"/i);
    if (pm) {
      var u = pm[1].split(/[\s,]+/).filter(Boolean)[0] || "";
      if (/^https?:\/\//i.test(u)) pic = u;
    }
    if (!pic) {
      var sm = html.match(/<li class="splide__slide">[\s\S]{0,600}?<img[^>]*>/i);
      if (sm) pic = jmv_pickImg(sm[0]);
    }
    var dm0 = html.match(/data-id="([^"]+)"/);
    var token = dm0 ? dm0[1] : "";
    var lines = jmv_parseFormats(html, mv, token);
    // 无格式区且无 token：即将上映无片源（猫源 v5 结论），不给播放按钮。
    if (!lines.length && token) lines = [{ name: "正片", id: "move:" + mv.id + ":" + mv.slug + "::1:" + token }];
    var eps = [];
    var epItems = [];
    var seasonEps = [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      eps.push({ name: ln.name, link: ln.id });
      seasonEps.push({ title: ln.name, episodeNumber: i + 1 });
      // 详情直交 Worker 地址：每集调一次 /resolve 拿 .cfd 直链，包成 /stream
      // 写进 episodeItem（点播即播，不再全靠 loadResource 二次解析——
      // sextb 1.0.3 / PubJav 同款交接）；拿不到的集保留纯懒集作回落。
      var epUrl = "";
      var lp = String(ln.id || "").split(":");
      if (lp.length >= 5 && lp[0] === "move") {
        var cfd = await jmv_watchByWorker(lp[1] || "", lp[2] || "", lp[3] || "", lp[4] || "");
        if (cfd) epUrl = jmv_streamUrl(cfd);
      }
      var epItem = {
        id: ln.id,
        type: "url",
        title: ln.name,
        mediaType: "movie",
        posterPath: pic,
        link: ln.id,
        episode: i + 1,
        episodeNumber: i + 1,
        seasonIndex: 1,
        seasonNumber: 1
      };
      if (epUrl) { epItem.videoUrl = epUrl; epItem.playerType = "system"; }
      epItems.push(epItem);
    }
    var result = {
      id: durl,
      type: "detail",
      title: name || mv.slug || durl,
      name: name || mv.slug || durl,
      description: lines.length ? "格式·分集（点哪条播哪条）" : "即将上映，暂无片源",
      mediaType: "movie",
      link: durl,
      coverUrl: pic,
      posterPath: pic,
      backdropPath: pic,
      playerType: "app"
    };
    if (eps.length) {
      result.episodes = eps;
      result.seasons = [{ seasonNumber: 1, title: "线路", name: "线路", episodes: seasonEps }];
      result.episodeItems = epItems;
      result.childItems = epItems;
      // 顶层播放入口：首个有 videoUrl 的集
      for (var vi = 0; vi < epItems.length; vi++) {
        if (epItems[vi].videoUrl) { result.videoUrl = epItems[vi].videoUrl; result.playerType = "system"; break; }
      }
    }
    var tax = jmv_extractTaxonomyFromHtml(html);
    if (tax.peoples.length) result.peoples = tax.peoples;
    if (tax.genreItems.length) result.genreItems = tax.genreItems;
    return result;
  } catch (e) {
    return { id: jmv_unwrapLink(link) || "err", type: "url", title: "请求错误", description: String((e && e.message) || e) };
  }
}

// /watch 直取（必须带 Referer；不带则 200 但正文仅 "re"）

async function jmv_watchByToken(token, referer) {
  try {
    var txt = await jmv_getHtml(jmv_HOST + "/watch?token=" + encodeURIComponent(token), referer);
    var url = jmv_t(txt);
    return /^https?:\/\//i.test(url) ? url : "";
  } catch (e) { return ""; }
}

// Worker 整链代取：/resolve 在 Worker 内做 part 页 -> data-id -> /watch

async function jmv_watchByWorker(mid, slug, type, part) {
  try {
    var u = jmv_WORKER + "/resolve?mid=" + encodeURIComponent(mid)
      + "&slug=" + encodeURIComponent(slug)
      + "&type=" + encodeURIComponent(type || "")
      + "&p=" + encodeURIComponent(part || "1");
    var res = await Widget.http.get(u, { headers: { "User-Agent": jmv_UA } });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    var j = null;
    try { j = JSON.parse(body); } catch (e) { return ""; }
    if (j && j.ok && /^https?:\/\//i.test(j.url || "")) return j.url;
    return "";
  } catch (e) { return ""; }
}

// .cfd/vs/ 直链走 Worker /stream 包一层（猫源 streamUrl 同款）

function jmv_streamUrl(url) {
  if (!jmv_WORKER || !/^https?:\/\/[^/]+\.cfd\/vs\//i.test(url || "")) return url;
  return jmv_WORKER + "/stream?u=" + encodeURIComponent(url);
}


async function jmv_probeVideo(url) {
  try {
    var res = await Widget.http.get(url, { headers: { "User-Agent": jmv_UA, "Referer": jmv_HOST + "/", "Range": "bytes=0-1023" } });
    if (!res) return 0;
    var st = res.status || 0;
    if (st !== 200 && st !== 206) return -1;
    var ct = "";
    try {
      ct = res.headers ? (typeof res.headers.get === "function" ? (res.headers.get("content-type") || "") : (res.headers["content-type"] || res.headers["Content-Type"] || "")) : "";
    } catch (e) {}
    if (ct && /video|octet-stream/i.test(ct)) return 1;
    if (ct && /text|json|html/i.test(ct)) return -1;
    return 1;
  } catch (e) { return 0; }
}


function jmv_rowOf(name, url, durl) {
  return { name: name, url: url, playerType: "system", customHeaders: { "User-Agent": jmv_UA, "Referer": jmv_HOST + "/", "Connection": "keep-alive" } };
}

// 出线：Worker /stream 行 + 直连 .cfd 行各一（直连绕开 Worker 20 秒排空中断）。
// 验真通过的行排前；Worker 行明确死链时直连行排前；其余情况保持 Worker 行在前。

async function jmv_playRows(url, durl) {
  var wUrl = jmv_streamUrl(url);
  var wRow = jmv_rowOf("JavMove（中转）", wUrl, durl);
  if (!/^https?:\/\/[^/]+\.cfd\/vs\//i.test(url || "") || wUrl === url) return [wRow];
  var dRow = jmv_rowOf("JavMove（直连）", url, durl);
  var pv = await jmv_probeVideo(wUrl);
  if (pv < 0) return [dRow, wRow];
  return [wRow, dRow];
}


// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jmv_subExtractCode(text) {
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

function jmv_avdbTierOf(name) {
  var jmv_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jmv_t)) return 1;
  return 0;
}

function jmv_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jmv_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jmv_unwrapLink === "function") ? jmv_unwrapLink(params) : "";
    if (lk) {
      var c2 = jmv_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jmv_avdbRowsFromDetail(dd) {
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

function jmv_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["javmove-fetch.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javmove.com"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jmv_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jmv_avdbIsOwnStreamHost(u);
}

function jmv_avdbRawLinkOf(params) {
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

function jmv_avdbIsOwnLink(raw) {
  if (jmv_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jmv_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    var _hn = ["HOST", "BASE", "SITE", "JN_HOST", "HOST_URL", "BASE_URL", "SITE_URL", "DOMAIN", "ORIGIN", "SITE_HOST", "MAIN_URL", "WEB_HOST", "API_HOST", "HOSTNAME"];
    for (var _hi = 0; _hi < _hn.length; _hi++) {
      try {
        var _hv = eval("typeof " + _hn[_hi] + ' !== "undefined" ? ' + _hn[_hi] + " : ''");
        if (_hv && String(_hv).indexOf("http") === 0) { host = String(_hv); break; }
      } catch (e2) {}
    }
  } catch (e) {}
  if (!host) {
    // 认不出自家域名时：AVDB/API 链接一律当外站
    if (/avdb/i.test(raw)) return false;
    return true;
  }
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jmv_loadResourceWrap(params) {
  var rawLink = jmv_avdbRawLinkOf(params);
  if (jmv_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jmv_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jmv_codeFromParams(params);
    if (!code) return [];
    var hits = await jmv_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var _lk0 = String(it.link || it.id || "");
      var _tt0 = String(it.title || "");
      if (_lk0.indexOf("/empty") >= 0 || _tt0.indexOf("没有找到") >= 0 || _tt0.indexOf("没有相关") >= 0 || _tt0.toLowerCase().indexOf("not found") >= 0) continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jmv_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var rows = [];
    try {
      var rr = await jmv_loadResourceOrig({ link: target });
      if (rr && rr.length) rows = rr;
    } catch (e2) {}
    if (!rows.length) {
      try {
        var dd = await jmv_loadDetail(target);
        rows = jmv_avdbRowsFromDetail(dd);
      } catch (e3) {}
    }
    rows.sort(function (a, b) { return jmv_avdbTierOf(b.name) - jmv_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jmv_loadResource(params) {
  var rows = await jmv_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jmv_avdbRawLinkOf(params);
    if (jmv_avdbIsBareForeignStream(rawLink)) {
      var o = await jmv_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jmv_loadResourceOrig(params) {
  try {
  if (typeof params === "string") params = { link: params };
  params = params || {};
  var raw = jmv_t(params.link || params.url || params.id || "");
  if (!raw && params.item) raw = jmv_t(params.item.link || params.item.id || "");
  if (!raw) return [];
  // 已是 Worker /stream 直链（详情集内 videoUrl 被 App 回传时）：直接出 system 行
  if (raw.indexOf(jmv_WORKER + "/stream?") === 0) {
    return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": jmv_UA, "Referer": jmv_HOST + "/", "Connection": "keep-alive" } }];
  }
  // 播放 id: move:<mid>:<slug>:<type>:<part>[:<token>]
  var parts = raw.split(":");
  if (parts.length < 5 || parts[0] !== "move") {
    // 直链 mp4 兜底
    if (/\.mp4(\?|#|$)/i.test(raw)) return await jmv_playRows(raw, jmv_HOST + "/");
    return [];
  }
  var mid = parts[1] || "";
  var slug = parts[2] || "";
  var type = parts[3] || "";
  var part = parts[4] || "";
  var token = parts.length > 5 ? parts.slice(5).join(":") : "";
  if (!mid || !slug || !/^\d+$/.test(part)) return [];
  var durl = jmv_HOST + "/movie/" + mid + "/" + slug;
  var partUrl = type ? durl + "?type=" + type + "&p=" + part : durl;
  // (1) 快径：详情嵌的 token，单次 /watch 直取
  if (token) {
    var u1 = await jmv_watchByToken(token, durl);
    if (u1) return await jmv_playRows(u1, durl);
  }
  // (2) Worker 整链代取
  var u2 = await jmv_watchByWorker(mid, slug, type, part);
  if (u2) return await jmv_playRows(u2, durl);
  // (3) 直连：按 part 地址现取 data-id，再调 /watch
  var html = "";
  try { html = await jmv_getHtml(partUrl); } catch (e3) { html = ""; }
  if (!html) return [];
  var dm = html.match(/data-id="([^"]+)"/);
  if (!dm) return [];
  var u3 = await jmv_watchByToken(dm[1], partUrl);
  if (!u3) return [];
  return await jmv_playRows(u3, durl);
  } catch (e) { return []; }
}


var jne_JN_HOST = "https://javneon.tv/";

var jne_JN_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

var jne_JN_PLAY_HEADERS = { "User-Agent": jne_JN_UA, "Referer": "https://javneon.tv/" };

var jne_JN_RELAY = "https://javsb-relay.li768435813.workers.dev/jn";

var jne_JN_MIRROR_BASES = [
  "https://ghfast.top/https://raw.githubusercontent.com/lailai0001/mira-cat/refs/heads/main/mirror/javneon/",
  "https://raw.githubusercontent.com/lailai0001/mira-cat/refs/heads/main/mirror/javneon/"
];
// 深页直连路径映射（仅直连回落时用；镜像文件统一用 key 名）

var jne_JN_CAT_PATHS = {
  "tag-big-tits": "tag/big-tits", "tag-creampie": "tag/creampie",
  "tag-solowork": "tag/solowork", "tag-married-woman": "tag/married-woman",
  "tag-beautiful-girl": "tag/beautiful-girl", "maker-s1-no-1-style": "maker/s1-no-1-style",
  "tag-huge-butt": "tag/huge-butt"
};


function jne_jnPageHeaders(referer) {
  return {
    "User-Agent": jne_JN_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || jne_JN_HOST
  };
}


function jne_jnLowerHeaders(h) {
  var out = {};
  if (!h || typeof h !== "object") return out;
  var keys = Object.keys(h);
  for (var i = 0; i < keys.length; i++) {
    var v = h[keys[i]];
    out[keys[i].toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v == null ? "" : v);
  }
  return out;
}

// HTTP GET：返回 {status, headers(小写键), text, finalUrl}，永不抛错。
// REX 运行时对 302 两种形态都处理：未跟随时读 headers.location，
// 已跟随时 finalUrl 给最终地址、正文即最终页；错误响应里若带 Location 也挖出。

async function jne_jnHttpRaw(url, headers, timeoutMs) {
  try {
    var opts = { headers: headers || { "User-Agent": jne_JN_UA } };
    if (timeoutMs) opts.timeout = timeoutMs;
    var res = await Widget.http.get(url, opts);
    if (!res) return { status: 0, headers: {}, text: "", finalUrl: "" };
    if (typeof res === "string") return { status: 200, headers: {}, text: res, finalUrl: "" };
    var rawData = res.data != null ? res.data : (res.body != null ? res.body : "");
    var text = typeof rawData === "string" ? rawData : (rawData ? JSON.stringify(rawData) : "");
    var status = 0;
    if (typeof res.status === "number") status = res.status;
    else if (typeof res.statusCode === "number") status = res.statusCode;
    else if (typeof res.code === "number") status = res.code;
    else if (text) status = 200;
    var finalUrl = res.url || res.finalUrl || res.responseURL || "";
    return { status: status, headers: jne_jnLowerHeaders(res.headers), text: text || "", finalUrl: finalUrl ? String(finalUrl) : "" };
  } catch (e) {
    var st = 0, hh = {}, body = "";
    if (e) {
      if (typeof e.status === "number") st = e.status;
      else if (typeof e.statusCode === "number") st = e.statusCode;
      if (e.response) {
        if (typeof e.response.status === "number") st = e.response.status;
        else if (typeof e.response.statusCode === "number") st = e.response.statusCode;
        hh = jne_jnLowerHeaders(e.response.headers);
        var ed = e.response.data != null ? e.response.data : e.response.body;
        body = typeof ed === "string" ? ed : (ed ? JSON.stringify(ed) : "");
      }
    }
    return { status: st, headers: hh, text: body, finalUrl: "" };
  }
}

// 取 JSON 数据：字符串则 JSON.parse、对象则直用；失败回 null。

async function jne_jnHttpGetData(url, headers, timeoutMs) {
  try {
    var opts = { headers: headers || {} };
    if (timeoutMs) opts.timeout = timeoutMs;
    var res = await Widget.http.get(url, opts);
    if (!res) return null;
    if (typeof res === "string") return res;
    if (res.data != null) return res.data;
    if (res.body != null) return res.body;
    return null;
  } catch (e) {
    return null;
  }
}

// POST JSON：运行时无 post 时回 null，调用方自动降级；返回解析后的对象。

async function jne_jnHttpPostJson(url, obj, headers, timeoutMs) {
  try {
    if (!Widget.http || typeof Widget.http.post !== "function") return null;
    var opts = { headers: headers || {}, timeout: timeoutMs || 30000 };
    var res = await Widget.http.post(url, JSON.stringify(obj || {}), opts);
    var data = res && res.data != null ? res.data : (typeof res === "string" ? res : null);
    if (data == null) return null;
    if (typeof data === "string") {
      try { return JSON.parse(data); } catch (e) { return null; }
    }
    return typeof data === "object" ? data : null;
  } catch (e) {
    return null;
  }
}

// 相对地址按 base 解析（手写，避免依赖运行时 URL 实现差异；REX 沙箱不保证 URL 全局）

function jne_jnResolveUrl(u, base) {
  u = String(u || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  var bm = String(base || "").match(/^(https?:\/\/[^/?#]+)([^?#]*)/i);
  if (!bm) return u;
  var origin = bm[1];
  var path = bm[2] || "/";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return origin + u;
  if (u.charAt(0) === "?") return origin + path + u;
  var dir = path.slice(0, path.lastIndexOf("/") + 1);
  return origin + dir + u;
}


function jne_jnHostOf(u) {
  var m = String(u || "").match(/^https?:\/\/([^/?#]+)/i);
  return m ? m[1].toLowerCase() : "";
}


function jne_jnOriginOf(u) {
  var m = String(u || "").match(/^(https?:\/\/[^/?#]+)/i);
  return m ? m[1] : "";
}


function jne_jnStripTags(s) {
  return String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#[0-9]+;/g, "").replace(/\s+/g, " ").trim();
}

// vod_id（完整 URL / path）统一归一化为站内 path（/video/<slug>/）

function jne_jnToMirrorPath(raw) {
  var s = String(raw || "").trim();
  var m = s.match(/\/video\/[^?#\s]+/i);
  if (m) { s = m[0]; if (s.charAt(s.length - 1) !== "/") s += "/"; return s; }
  if (s.charAt(0) === "/") { if (s.charAt(s.length - 1) !== "/") s += "/"; return s; }
  return s;
}

// 镜像读取（ghfast 优先，raw 兜底；任一拿到含 items 的 JSON 即算成功）

async function jne_jnFetchMirrorLookup() {
  for (var i = 0; i < jne_JN_MIRROR_BASES.length; i++) {
    try {
      var d = await jne_jnHttpGetData(jne_JN_MIRROR_BASES[i] + "lookup.json", { "User-Agent": jne_JN_UA, "Accept": "application/json,*/*" }, 20000);
      var j = (typeof d === "string") ? JSON.parse(d) : d;
      if (j && j.items && typeof j.items === "object" && !Array.isArray(j.items) && Object.keys(j.items).length) return j.items;
    } catch (e) {}
  }
  return null;
}


async function jne_jnFetchMirrorJson(slug) {
  for (var i = 0; i < jne_JN_MIRROR_BASES.length; i++) {
    try {
      var d = await jne_jnHttpGetData(jne_JN_MIRROR_BASES[i] + slug + ".json", { "User-Agent": jne_JN_UA, "Accept": "application/json,*/*" }, 20000);
      var j = (typeof d === "string") ? JSON.parse(d) : d;
      if (j && Array.isArray(j.items) && j.items.length) return j;
    } catch (e) {}
  }
  return null;
}

// 列表卡解析：<div class="post"> 块内 /video/ 链接 + h3 + data-original 封面（去 ! 后缀）

function jne_jnParsePosts(html) {
  var items = [];
  var seen = {};
  var re = /<div class="post">([\s\S]{0,4000}?)<\/a>/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var blk = m[1];
    var lm = blk.match(/<a[^>]*href="([^"]*\/video\/[^"]+)"[^>]*>/i);
    if (!lm) continue;
    var url = lm[1].indexOf("http") === 0 ? lm[1] : jne_JN_HOST.replace(/\/$/, "") + lm[1];
    if (seen[url]) continue;
    var hm = blk.match(/<h3[^>]*>([\s\S]{0,400}?)<\/h3>/i);
    var title = hm ? jne_jnStripTags(hm[1]) : "";
    if (!title || title.length < 2) continue;
    var pm = blk.match(/data-original="([^"]+)"/i);
    var pic = pm ? pm[1] : "";
    if (pic) pic = pic.split("!")[0];
    var dm = blk.match(/<span class="date">([^<]+)<\/span>/i);
    seen[url] = true;
    items.push({ vod_id: url, vod_name: title, vod_pic: pic, vod_remarks: dm ? dm[1].trim() : "" });
    if (items.length >= 24) break;
  }
  return items;
}

// Dean Edwards 打包脚本解包：与页内 eval(function(p,a,c,k,e,d){...}) 等价（纯字符串逻辑）

function jne_jnUnpackPacked(html) {
  var m = html.match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'(.*?)'\.split\('\|'\)\)\)/);
  if (!m) return "";
  var p = m[1];
  var a = parseInt(m[2], 10);
  var c = parseInt(m[3], 10);
  var k = m[4].split("|");
  var chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  var toBase = function (n) {
    if (n === 0) return "0";
    var r = "";
    while (n > 0) { r = chars[n % a] + r; n = Math.floor(n / a); }
    return r;
  };
  for (var i = c - 1; i >= 0; i--) {
    if (i < k.length && k[i]) {
      var tok = toBase(i);
      p = p.replace(new RegExp("\\b" + tok + "\\b", "g"), k[i]);
    }
  }
  return p;
}


function jne_jnExtractM3u8(embedHtml) {
  var unpacked = jne_jnUnpackPacked(embedHtml);
  if (!unpacked) return "";
  var lm = unpacked.match(/"hls2"\s*:\s*"([^"]+)"/) || unpacked.match(/hls2["']?\s*:\s*["']([^"']+)["']/);
  if (lm) return lm[1];
  var l4 = unpacked.match(/"hls4"\s*:\s*"([^"]+)"/);
  if (l4) return l4[1];
  var l3 = unpacked.match(/"hls3"\s*:\s*"([^"]+)"/);
  if (l3) return l3[1];
  var any = unpacked.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/i);
  return any ? any[0] : "";
}

// 单个按钮：lk1 → 嵌套页（Location 头优先，已跟随正文兜底；再不行该按钮失败）
// 注意：首个按钮是 class="btn-server active"，正则须容 active 后缀（调用方保证）。

async function jne_jnResolveButton(hex, detailUrl) {
  var rev = hex.split("").reverse().join("");
  var lk1 = "https://lk1.supremejav.com/javneon.php?c=" + rev;
  var r = await jne_jnHttpRaw(lk1, jne_jnPageHeaders(detailUrl), 15000);
  var loc = r.headers.location || "";
  if (loc) {
    var abs = jne_jnResolveUrl(loc, lk1);
    if (abs && abs !== lk1) {
      var r2 = await jne_jnHttpRaw(abs, jne_jnPageHeaders(detailUrl), 25000);
      if (r2.text) return { target: r2.finalUrl || abs, embedHtml: r2.text, lk1: lk1 };
      return null;
    }
    return null;
  }
  var body = r.text || "";
  // 运行时已自动跟随跳转：正文就是嵌入页，finalUrl 是其真地址
  if (r.finalUrl && r.finalUrl !== lk1 && body.length > 300) {
    return { target: r.finalUrl, embedHtml: body, lk1: lk1 };
  }
  // 个别出口下 lk1 直接回嵌入页正文（无跳转）
  if (body.length > 800) {
    return { target: lk1, embedHtml: body, lk1: lk1 };
  }
  return null;
}

// master 现取现拆：解析 #EXT-X-STREAM-INF 的 RESOLUTION，拆成清晰度线（高→低）。
// 拆不到（单档 master 或取失败）返回 []，调用方回落单线。

async function jne_jnExpandMaster(masterUrl, referer, prefix) {
  try {
    var r = await jne_jnHttpRaw(masterUrl, jne_jnPageHeaders(referer), 20000);
    var text = r.text || "";
    if (text.indexOf("#EXTM3U") < 0 || text.indexOf("#EXT-X-STREAM-INF") < 0) return [];
    var out = [];
    var re = /#EXT-X-STREAM-INF:[^\n]*RESOLUTION=(\d+)x(\d+)[^\n]*\n([^\n#]+)/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var h = parseInt(m[2], 10);
      var label = h >= 1080 ? "1080p" : h >= 720 ? "720p" : h >= 480 ? "480p" : h + "p";
      var u = jne_jnResolveUrl(m[3].trim(), masterUrl);
      out.push({ name: prefix + "·" + label, url: u, h: h });
    }
    out.sort(function (a, b) { return b.h - a.h; });
    var res = [];
    for (var i = 0; i < out.length; i++) res.push({ name: out[i].name, url: out[i].url });
    return res;
  } catch (e) {
    return [];
  }
}

// 播放链：VAS 优先、EVS 兜底，集齐两者即停；其余按钮仅在两者全失败时试。
// 注意：vidhide API 固定传 codecs:[]（传 ["h264"] 会超时/失败）。

async function jne_jnResolvePlayLinesFromButtons(btns, detailUrl) {
  var lines = [];
  var seen = {};
  var push = function (name, u) {
    if (!u || seen[u]) return;
    seen[u] = true;
    lines.push({ name: name, url: u });
  };
  var vas = null, evs = null;
  var others = [];
  for (var i = 0; i < btns.length; i++) {
    var b = await jne_jnResolveButton(btns[i], detailUrl);
    if (!b) continue;
    var host = jne_jnHostOf(b.target);
    if (/\/e\/[A-Za-z0-9]+/.test(b.target) || /vvaassjjav\.xyz$/i.test(host)) { if (!vas) vas = b; }
    else if (/evsishere\.xyz$/i.test(host)) { if (!evs) evs = b; }
    // lk1 落点域会轮换（vidhide 多镜像）：只要正文是打包脚本页（能解出 hls2/hls3），
    // 一律按 EVS 打包线处理（可拆档），不再因宿主名不符掉进 OTHER。
    else if (jne_jnUnpackPacked(b.embedHtml)) { if (!evs) evs = b; }
    else others.push(b);
    if (vas && evs) break;
  }
  var vasOk = false;
  if (vas) {
    var fm = String(vas.target).match(/\/e\/([A-Za-z0-9]+)/);
    if (fm) {
      var origin = jne_jnOriginOf(vas.target);
      if (origin) {
        var j = await jne_jnHttpPostJson(origin + "/api/stream", { filecode: fm[1], device: "web", codecs: [] }, {
          "User-Agent": jne_JN_UA,
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Origin": origin,
          "Referer": vas.target
        }, 30000);
        if (j && j.streaming_url) {
          var expanded = await jne_jnExpandMaster(j.streaming_url, vas.target, "VAS");
          if (expanded.length) { for (var ei = 0; ei < expanded.length; ei++) push(expanded[ei].name, expanded[ei].url); }
          else push("VAS", j.streaming_url);
          vasOk = true;
        }
      }
    }
    if (!vasOk) {
      var packed = jne_jnExtractM3u8(vas.embedHtml);
      if (packed) { push("VAS", packed); vasOk = true; }
    }
  }
  if (vasOk) {
    // VAS 已出线：EVS 也尽量拆档；拆不开（master 403 等）时回落单线备份，不影响 VAS 线。
    if (evs) {
      var packed2 = jne_jnExtractM3u8(evs.embedHtml);
      if (packed2) {
        var expanded2 = await jne_jnExpandMaster(packed2, evs.target, "EVS");
        if (expanded2.length) { for (var ei2 = 0; ei2 < expanded2.length; ei2++) push(expanded2[ei2].name, expanded2[ei2].url); }
        else push("EVS", packed2);
      }
    }
    return lines;
  }
  if (evs) {
    var packed3 = jne_jnExtractM3u8(evs.embedHtml);
    if (packed3) {
      var expanded3 = await jne_jnExpandMaster(packed3, evs.target, "EVS");
      if (expanded3.length) { for (var ei3 = 0; ei3 < expanded3.length; ei3++) push(expanded3[ei3].name, expanded3[ei3].url); }
      else push("EVS", packed3);
      return lines;
    }
  }
  for (var oi = 0; oi < others.length; oi++) {
    var ob = others[oi];
    var packed4 = jne_jnExtractM3u8(ob.embedHtml);
    if (packed4) { push("OTHER", packed4); break; }
    var fm2 = String(ob.target).match(/\/e\/([A-Za-z0-9]+)/);
    if (fm2) {
      var origin2 = jne_jnOriginOf(ob.target);
      if (origin2) {
        var j2 = await jne_jnHttpPostJson(origin2 + "/api/stream", { filecode: fm2[1], device: "web", codecs: [] }, {
          "User-Agent": jne_JN_UA,
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Origin": origin2,
          "Referer": ob.target
        }, 30000);
        if (j2 && j2.streaming_url) { push("OTHER", j2.streaming_url); break; }
      }
    }
  }
  return lines;
}


function jne_jnMirrorToRex(it) {
  var path = jne_jnToMirrorPath(it.path);
  var link = "https://javneon.tv" + (path || "");
  return { id: path, type: "url", title: it.title || "", posterPath: it.pic || "", coverUrl: it.pic || "", backdropPath: it.pic || "", link: link, description: it.date || "", mediaType: "movie" };
}


function jne_jnPostToRex(v) {
  var path = jne_jnToMirrorPath(v.vod_id);
  return { id: path, type: "url", title: v.vod_name || "", posterPath: v.vod_pic || "", coverUrl: v.vod_pic || "", backdropPath: v.vod_pic || "", link: v.vod_id, description: v.vod_remarks || "", mediaType: "movie" };
}


function jne_jnPickLink(link) {
  if (link == null) return "";
  if (typeof link === "string" || typeof link === "number") return String(link);
  if (typeof link === "object") {
    return String(link.videoUrl || link.link || link.url || link.id || link.path || "");
  }
  return "";
}


function jne_jnPickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "wd", "key", "text", "query", "search"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


async function jne_loadList(params) {
  params = params || {};
  var slug = String(params.path || params.cat || "censored-jav");
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  try {
    var mj = await jne_jnFetchMirrorJson(slug);
    if (mj && Array.isArray(mj.items)) {
      var start = (page - 1) * 24;
      var slice = mj.items.slice(start, start + 24);
      if (slice.length) {
        var out = [];
        for (var i = 0; i < slice.length; i++) out.push(jne_jnMirrorToRex(slice[i]));
        return out;
      }
    }
    // 镜像里没有这一页（深页）：走 javsb-relay /jn 实时抓该页
    var deepPath = jne_JN_CAT_PATHS[slug] || slug;
    var base = jne_JN_HOST + deepPath;
    var url = page === 1 ? (base + "/") : (base + "/page/" + page + "/");
    var rr = await jne_jnHttpRaw(jne_JN_RELAY + "?url=" + encodeURIComponent(url), jne_jnPageHeaders(jne_JN_HOST), 25000);
    var list = jne_jnParsePosts(rr.text);
    var out2 = [];
    for (var j = 0; j < list.length; j++) out2.push(jne_jnPostToRex(list[j]));
    return out2;
  } catch (e) {
    return [];
  }
}

// v1.0.1：把 jnResolvePlayLinesFromButtons 产出的分集线（VAS/EVS 档位线）原样转成
// REX episodes + seasons[0].episodes + episodeItems 三套，每集 videoUrl 即现有 link。

function jne_jnBuildSeasonSets(lines, title, pic) {
  var eps = [];
  var sEps = [];
  var items = [];
  for (var i = 0; i < lines.length; i++) {
    var nm = lines[i].name;
    var vu = lines[i].url;
    eps.push({ name: nm, link: vu });
    sEps.push({ title: nm, videoUrl: vu, episodeNumber: i + 1 });
    items.push({ id: vu, type: "url", title: (title || "JavNeon") + " " + nm, name: nm, mediaType: "movie", seasonNumber: 1, episodeNumber: i + 1, videoUrl: vu, link: vu, posterPath: pic || "", coverUrl: pic || "" });
  }
  return { eps: eps, sEps: sEps, items: items };
}

// unwrapLink：App 把集对象直接传给 loadResource 时摊平（与 jnPickLink 同口径，另含 videoUrl）。

function jne_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.videoUrl || x.link || x.url || x.id || x.path || "");
  return String(x);
}



function jne_taxAbs(u) {
  var s = String(u || "").split("#")[0];
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (s.charAt(0) === "/") return "https://javneon.tv" + s;
  return "https://javneon.tv/" + s;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----
// 详情页 HTML 里扫演员/分类链接（站内同源），建成 peoples / genreItems；
// 点按后 loadDetail 走分类页分支（loadList 或 search 取该分类的全部影片）。

var jne_TAX_ACTRESS_RE = /\/(actress(?:es)?|actors?|stars?|pornstars?|performers?|models?|idols?)\//i;

var jne_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|studios?|directors?|codes?)\//i;

var jne_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|actress(es)?|actors?|stars?|makers?|all|全部|分类|演员|标签|女优|题材|片商)$/i;

var jne_TAX_AFTER_RE = /\/actress(?:es)?\/|\/actors?\/|\/stars?\/|\/pornstars?\/|\/performers?\/|\/models?\/|\/idols?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/labels?\/|\/makers?\/|\/studios?\/|\/directors?\/|\/codes?\//i;


function jne_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String("https://javneon.tv" || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(String(html || ""))) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!name || name.length > 40 || jne_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jne_taxAbs(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var after = abs.split(jne_TAX_AFTER_RE)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (jne_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (jne_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      genreItems.push({ id: abs, title: name });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}


function jne_taxWire(ret, html) {
  if (!ret || !html) return ret;
  var tax = jne_extractTaxonomyFromHtml(html);
  if (tax.peoples.length) ret.peoples = tax.peoples;
  if (tax.genreItems.length) ret.genreItems = tax.genreItems;
  return ret;
}


function jne_taxPathOf(url) {
  var s = String(url || "").replace(/^https?:\/\/[^/]+/i, "").split("?")[0].split("#")[0].replace(/^\/+|\/+$/g, "");
  return s;
}


function jne_taxNameOf(url) {
  var s = String(url || "").split("?")[0].split("#")[0].replace(/\/+$/, "");
  var parts = s.split("/");
  var last = parts[parts.length - 1] || "";
  try { return decodeURIComponent(last); } catch (e) { return last; }
}

// 镜像条目里的演员/分类字段（若有）建成 peoples / genreItems；字段不存在时返回空。

function jne_jnTaxFromItem(it) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  if (!it || typeof it !== "object") return { peoples: peoples, genreItems: genreItems };
  var aFields = ["actresses", "actress", "actors", "actor", "stars", "star", "performer", "pornstar"];
  var gFields = ["tags", "tag", "genres", "genre", "categories", "category", "makers", "maker"];
  var fi;
  for (fi = 0; fi < aFields.length; fi++) {
    var av = it[aFields[fi]];
    if (av == null) continue;
    var arr = (typeof av === "string") ? [av] : av;
    if (Object.prototype.toString.call(arr) !== "[object Array]") continue;
    for (var ai = 0; ai < arr.length; ai++) {
      var a = arr[ai];
      var an = (a && typeof a === "object") ? String(a.name || a.title || "") : String(a || "");
      if (!an || an.length > 40 || seenP[an]) continue;
      var au = (a && typeof a === "object") ? String(a.url || a.link || a.href || "") : "";
      var abs = au ? jne_taxAbs(au) : "actor:" + an;
      seenP[an] = 1;
      peoples.push({ id: abs, title: an, name: an, link: abs, role: "演员" });
    }
  }
  for (fi = 0; fi < gFields.length; fi++) {
    var gv = it[gFields[fi]];
    if (gv == null) continue;
    var garr = (typeof gv === "string") ? [gv] : gv;
    if (Object.prototype.toString.call(garr) !== "[object Array]") continue;
    for (var gi = 0; gi < garr.length; gi++) {
      var g = garr[gi];
      var gn = (g && typeof g === "object") ? String(g.name || g.title || "") : String(g || "");
      if (!gn || gn.length > 40 || seenG[gn]) continue;
      var gu = (g && typeof g === "object") ? String(g.url || g.link || g.href || "") : "";
      var gabs = gu ? jne_taxAbs(gu) : "tag:" + gn;
      seenG[gn] = 1;
      genreItems.push({ id: gabs, title: gn });
    }
  }
  return { peoples: peoples, genreItems: genreItems };
}


async function jne_loadDetail(link) {
    // AVDB 样式：点按演员/分类 → 打开该演员/分类的全部影片。
    try {
      var taxUrl = jne_jnPickLink(link);
      if (taxUrl && (jne_TAX_ACTRESS_RE.test(taxUrl) || jne_TAX_GENRE_RE.test(taxUrl))) {
        var taxIsActress = jne_TAX_ACTRESS_RE.test(taxUrl);
        var taxName = jne_taxNameOf(taxUrl);
        var taxPath = jne_taxPathOf(taxUrl);
        var taxSlug = taxPath.replace(/\//g, "-");
        var taxWorks = null;
        if (jne_JN_CAT_PATHS[taxSlug]) taxWorks = await jne_loadList({ path: taxSlug, page: 1 });
        else taxWorks = await jne_search({ keyword: taxName, page: 1 });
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
    try {
      var taxRaw2 = jne_jnPickLink(link);
      if (taxRaw2 && (taxRaw2.indexOf("actor:") === 0 || taxRaw2.indexOf("tag:") === 0)) {
        var taxName2 = taxRaw2.slice(taxRaw2.indexOf(":") + 1);
        var taxWorks2 = await jne_search({ keyword: taxName2, page: 1 });
        if (!Array.isArray(taxWorks2)) taxWorks2 = [];
        var taxReal2 = taxWorks2.filter(function (w) { return w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip"; });
        return {
          id: taxRaw2,
          type: "detail",
          mediaType: "movie",
          title: taxName2,
          link: taxRaw2,
          description: "分类 · 共 " + taxReal2.length + " 部作品",
          videoUrl: "",
          childItems: [],
          relatedItems: taxReal2.length ? taxReal2 : taxWorks2
        };
      }
    } catch (eTax2) {}
    } catch (eTax) {}

  var raw = jne_jnPickLink(link);
  var path = jne_jnToMirrorPath(raw);
  var detailUrl = /^https?:\/\//i.test(raw) ? raw : ("https://javneon.tv" + (path || ("/" + String(raw).replace(/^\/+/, ""))));
  try {
    var lookup = await jne_jnFetchMirrorLookup();
    var hit = null;
    if (lookup && path && lookup[path]) {
      var mj = await jne_jnFetchMirrorJson(lookup[path].s);
      if (mj) {
        for (var i = 0; i < mj.items.length; i++) {
          if (jne_jnToMirrorPath(mj.items[i].path) === path) { hit = mj.items[i]; break; }
        }
      }
    }
    if (hit && Array.isArray(hit.buttons) && hit.buttons.length) {
      var lines = await jne_jnResolvePlayLinesFromButtons(hit.buttons, detailUrl);
      if (!lines.length) return { id: raw, type: "url", description: "未找到播放地址" };
      var sets = jne_jnBuildSeasonSets(lines, hit.title || "JavNeon", hit.pic || "");
      var taxHtmlHit = "";
      try { var rrHit = await jne_jnHttpRaw(detailUrl, jne_jnPageHeaders(jne_JN_HOST), 12000); taxHtmlHit = (rrHit && rrHit.text) ? rrHit.text : ""; } catch (eHit) { taxHtmlHit = ""; }
      var taxHit = jne_extractTaxonomyFromHtml(taxHtmlHit);
      if (!taxHit.peoples.length && !taxHit.genreItems.length) taxHit = jne_jnTaxFromItem(hit);
      var retHit = { id: raw, type: "url", title: hit.title || "JavNeon", link: detailUrl, posterPath: hit.pic || "", coverUrl: hit.pic || "", backdropPath: hit.pic || "", videoUrl: sets.sEps.length ? sets.sEps[0].videoUrl : "", episodes: sets.eps, seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sets.sEps }], episodeItems: sets.items, childItems: sets.items };
      if (taxHit.peoples.length) retHit.peoples = taxHit.peoples;
      if (taxHit.genreItems.length) retHit.genreItems = taxHit.genreItems;
      return retHit;
    }
    // 无命中：抓详情页（直连无按钮时走 /jn）再跑链
    var html = (await jne_jnHttpRaw(detailUrl, jne_jnPageHeaders(jne_JN_HOST), 20000)).text;
    var btnRe = /class="btn-server[^"]*"[^>]*data-link="/gi;
    if (!(html.match(btnRe) || []).length) {
      var rr = await jne_jnHttpRaw(jne_JN_RELAY + "?url=" + encodeURIComponent(detailUrl), jne_jnPageHeaders(jne_JN_HOST), 25000);
      if ((rr.text.match(/class="btn-server[^"]*"[^>]*data-link="/gi) || []).length) html = rr.text;
    }
    var btns = [];
    var bre = /class="btn-server[^"]*"[^>]*data-link="([0-9a-f]+)"/gi;
    var bm;
    while ((bm = bre.exec(html)) !== null) btns.push(bm[1]);
    var lines2 = await jne_jnResolvePlayLinesFromButtons(btns, detailUrl);
    if (!lines2.length) return { id: raw, type: "url", description: "未找到播放地址" };
    var hm = html.match(/<h2[^>]*>([\s\S]{0,400}?)<\/h2>/i);
    // 封面在 player-wrap 的 background-image 里（页内其它 background-image 多为语言旗标，勿取首个）
    var pm = html.match(/player-wrap[^>]*style="[^"]*background-image:\s*url\((https?:[^)]+)\)/i)
      || html.match(/player-wrap[^>]*style='[^']*background-image:\s*url\((https?:[^)]+)\)/i);
    var pic = pm ? pm[1] : "";
    var sets2 = jne_jnBuildSeasonSets(lines2, hm ? jne_jnStripTags(hm[1]) : "JavNeon", pic);
    return jne_taxWire({ id: raw, type: "url", title: hm ? jne_jnStripTags(hm[1]) : "JavNeon", link: detailUrl, posterPath: pic, coverUrl: pic, backdropPath: pic, videoUrl: sets2.sEps.length ? sets2.sEps[0].videoUrl : "", episodes: sets2.eps, seasons: [{ seasonNumber: 1, title: "正片", name: "正片", episodes: sets2.sEps }], episodeItems: sets2.items, childItems: sets2.items }, html);
  } catch (e) {
    return { id: raw, type: "url", description: "未找到播放地址" };
  }
}

// 播放源解析（stream 模块）：集 link 即详情已解出的 m3u8 直链，原样透传。

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jne_subExtractCode(text) {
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

function jne_avdbTierOf(name) {
  var t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(t)) return 1;
  return 0;
}

function jne_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jne_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jne_unwrapLink === "function") ? jne_unwrapLink(params) : "";
    if (lk) {
      var c2 = jne_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jne_avdbRowsFromDetail(dd) {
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

function jne_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["javsb-relay.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javneon.tv"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jne_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jne_avdbIsOwnStreamHost(u);
}

function jne_avdbRawLinkOf(params) {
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

function jne_avdbIsOwnLink(raw) {
  if (jne_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jne_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    var _hn = ["HOST", "BASE", "SITE", "JN_HOST", "HOST_URL", "BASE_URL", "SITE_URL", "DOMAIN", "ORIGIN", "SITE_HOST", "MAIN_URL", "WEB_HOST", "API_HOST", "HOSTNAME"];
    for (var _hi = 0; _hi < _hn.length; _hi++) {
      try {
        var _hv = eval("typeof " + _hn[_hi] + ' !== "undefined" ? ' + _hn[_hi] + " : ''");
        if (_hv && String(_hv).indexOf("http") === 0) { host = String(_hv); break; }
      } catch (e2) {}
    }
  } catch (e) {}
  if (!host) {
    // 认不出自家域名时：AVDB/API 链接一律当外站
    if (/avdb/i.test(raw)) return false;
    return true;
  }
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jne_loadResourceWrap(params) {
  var rawLink = jne_avdbRawLinkOf(params);
  if (jne_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jne_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jne_codeFromParams(params);
    if (!code) return [];
    var hits = await jne_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jne_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) return [];
    var dd = await jne_loadDetail(target);
    var rows = jne_avdbRowsFromDetail(dd);
    rows.sort(function (a, b) { return jne_avdbTierOf(b.name) - jne_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jne_loadResource(params) {
  var rows = await jne_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jne_avdbRawLinkOf(params);
    if (jne_avdbIsBareForeignStream(rawLink)) {
      var o = await jne_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jne_loadResourceOrig(params) {
  if (typeof params === "string" || typeof params === "number") {
    var u0 = String(params);
    if (!/^https?:\/\//i.test(u0)) return [];
    return [{ name: "播放", url: u0, playerType: "app", customHeaders: jne_JN_PLAY_HEADERS }];
  }
  params = params || {};
  var raw = jne_unwrapLink(params);
  if (!raw && params.item) raw = jne_unwrapLink(params.item);
  var url = String(raw || "");
  if (!/^https?:\/\//i.test(url)) return [];
  var name = params.name || "播放";
  return [{ name: name, url: url, playerType: "app", customHeaders: jne_JN_PLAY_HEADERS }];
}


async function jne_search(params) {
  params = params || {};
  var kw = jne_jnPickKeyword(params);
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  if (!kw) return [];
  try {
    var lookup = await jne_jnFetchMirrorLookup();
    if (lookup) {
      var low = kw.toLowerCase();
      var matched = [];
      var keys = Object.keys(lookup);
      for (var i = 0; i < keys.length; i++) {
        var ent = lookup[keys[i]];
        if ((String(ent.t || "").toLowerCase().indexOf(low) !== -1) || keys[i].toLowerCase().indexOf(low) !== -1) {
          matched.push({ id: keys[i], type: "url", title: ent.t || "", posterPath: ent.p || "", coverUrl: ent.p || "", backdropPath: ent.p || "", link: "https://javneon.tv" + keys[i], description: "", mediaType: "movie" });
        }
      }
      if (matched.length) return matched.slice((page - 1) * 90, page * 90);
    }
    // 镜像无命中：回落 /jn 实时搜索
    var url = jne_JN_HOST + "?s=" + encodeURIComponent(kw);
    if (page > 1) url += "&paged=" + page;
    var rr = await jne_jnHttpRaw(jne_JN_RELAY + "?url=" + encodeURIComponent(url), jne_jnPageHeaders(jne_JN_HOST), 25000);
    var list = jne_jnParsePosts(rr.text);
    var out = [];
    for (var j = 0; j < list.length; j++) out.push(jne_jnPostToRex(list[j]));
    return out;
  } catch (e) {
    return [];
  }
}


var jpl_HOST = "https://javplayer.org";

var jpl_WORKER = "https://sextb-hls.li768435813.workers.dev";

var jpl_SITE_FETCH = "https://site-fetch.li768435813.workers.dev";

var jpl_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

var jpl_B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";


function jpl_t(v) {
  return String(v == null ? "" : v).trim();
}


function jpl_cleanText(s) {
  return jpl_t(jpl_t(s)
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " "));
}


function jpl_firstMatch(text, re, idx) {
  var m = String(text || "").match(re);
  return m ? jpl_t(m[idx || 1] || "") : "";
}


function jpl_pageHeaders(referer) {
  return {
    "User-Agent": jpl_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": referer || jpl_HOST + "/"
  };
}


function jpl_looksRealHtml(s) {
  return !!s && s.length > 2000 && !/Your request was blocked|Just a moment|Checking your browser|Attention Required|cf-challenge/i.test(s);
}


async function jpl_httpGetText(url, headers) {
  var res = await Widget.http.get(url, { headers: headers, timeout: 15000 });
  return res && res.data != null ? String(res.data) : "";
}

// 取页三腿竞速：site-fetch / jina / 直连，首个真 HTML 立即胜出（不等慢腿）；
// 全部落空或 25 秒到时回 ""。拦截页不算真 HTML。

async function jpl_getText(url, referer) {
  var headers = jpl_pageHeaders(referer);
  var legs = [
    jpl_httpGetText(jpl_SITE_FETCH + "/?u=" + encodeURIComponent(url), headers),
    jpl_httpGetText("https://r.jina.ai/" + url, {
      "User-Agent": jpl_UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Referer": referer || jpl_HOST + "/",
      "x-respond-with": "html"
    }),
    jpl_httpGetText(url, headers)
  ];
  var first = await raceOnce();
  if (first) return first;
  await new Promise(function (r) { if (typeof setTimeout === "function") setTimeout(r, 1200); else r(); });
  return await raceOnce();
  async function raceOnce() {
  return await new Promise(function (resolve) {
    var done = false;
    var pending = legs.length;
    function finish(v) { if (!done) { done = true; resolve(v); } }
    legs.forEach(function (p) {
      Promise.resolve(p).then(function (v) {
        if (jpl_looksRealHtml(v)) finish(v);
        else if (--pending === 0) finish("");
      }).catch(function () {
        if (--pending === 0) finish("");
      });
    });
    if (typeof setTimeout === "function") {
      setTimeout(function () { finish(""); }, 15000);
    }
  });
  }
}


async function jpl_warmSession() { /* 会话配对已由 f4-sess 承担，暖会话不再需要 */ }

// 纯字符串 base64 解码，返回 latin1 字符串（每个字符即一个字节）

function jpl_b64ToLatin1(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+\/=]/g, "");
  while (s.length % 4) s += "=";
  var out = "";
  for (var i = 0; i < s.length; i += 4) {
    var c0 = jpl_B64_ALPHABET.indexOf(s.charAt(i));
    var c1 = jpl_B64_ALPHABET.indexOf(s.charAt(i + 1));
    var c2 = jpl_B64_ALPHABET.indexOf(s.charAt(i + 2));
    var c3 = jpl_B64_ALPHABET.indexOf(s.charAt(i + 3));
    if (c0 < 0 || c1 < 0) break;
    out += String.fromCharCode((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) out += String.fromCharCode(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) out += String.fromCharCode(((c2 & 3) << 6) | c3);
  }
  return out;
}

// latin1 字节串按 UTF-8 解码（手工实现，不依赖运行环境解码接口）

function jpl_latin1ToUtf8(s) {
  var out = "";
  var i = 0;
  while (i < s.length) {
    var c = s.charCodeAt(i);
    i++;
    if (c < 128) {
      out += String.fromCharCode(c);
    } else if ((c & 224) === 192 && i < s.length) {
      var c2 = s.charCodeAt(i);
      i++;
      out += String.fromCharCode(((c & 31) << 6) | (c2 & 63));
    } else if ((c & 240) === 224 && i + 1 < s.length) {
      var d2 = s.charCodeAt(i);
      var d3 = s.charCodeAt(i + 1);
      i += 2;
      out += String.fromCharCode(((c & 15) << 12) | ((d2 & 63) << 6) | (d3 & 63));
    } else if ((c & 248) === 240 && i + 2 < s.length) {
      var e2 = s.charCodeAt(i);
      var e3 = s.charCodeAt(i + 1);
      var e4 = s.charCodeAt(i + 2);
      i += 3;
      var cp = ((c & 7) << 18) | ((e2 & 63) << 12) | ((e3 & 63) << 6) | (e4 & 63);
      cp -= 65536;
      out += String.fromCharCode(55296 + (cp >> 10), 56320 + (cp & 1023));
    } else {
      out += String.fromCharCode(c);
    }
  }
  return out;
}


function jpl_xorDecrypt(enc, key) {
  if (!enc) return "";
  var decoded = jpl_b64ToLatin1(enc);
  if (!key) return jpl_latin1ToUtf8(decoded);
  var out = "";
  for (var i = 0; i < decoded.length; i++) {
    out += String.fromCharCode(decoded.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return jpl_latin1ToUtf8(out);
}


function jpl_isF4Host(host) {
  return /f4scdn\.com|f4jav\.xyz|f4splay\.vip/i.test(host || "");
}


function jpl_hostOf(url) {
  var m = String(url || "").match(/^https?:\/\/([^\/]+)/i);
  return m ? m[1] : "";
}


function jpl_workerUrl(embed, durl) {
  var host = jpl_hostOf(embed);
  var path = jpl_isF4Host(host) ? "/f4" : "/v";
  return jpl_WORKER + path + "?u=" + encodeURIComponent(embed) + "&r=" + encodeURIComponent(durl);
}


function jpl_parseCards(html) {
  var items = [];
  var seen = {};
  var re = /<a[^>]*href="(https:\/\/javplayer\.org\/v\/[a-z0-9\-]+|\/v\/[a-z0-9\-]+)"[^>]*class="[^"]*card__play[^"]*"[^>]*>([\s\S]{0,1500}?)<\/a>/gi;
  var m;
  while ((m = re.exec(html))) {
    var href = m[1];
    if (href.indexOf("http") !== 0) href = jpl_HOST + href;
    if (seen[href]) continue;
    seen[href] = 1;
    var pic = "";
    var before = html.slice(Math.max(0, m.index - 900), m.index);
    var imgRe = /<img[^>]*>/gi;
    var lastImg = null;
    var im;
    while ((im = imgRe.exec(before))) lastImg = im[0];
    if (lastImg) {
      var dm = lastImg.match(/data-src="([^"]+)"/i);
      var sm = lastImg.match(/src="([^"]+)"/i);
      var cand = (dm && dm[1]) || (sm && sm[1]) || "";
      if (cand && !/default-cover/i.test(cand) && cand.indexOf("data:image") !== 0) {
        pic = /^https?:\/\//i.test(cand) ? cand : jpl_HOST + (cand.charAt(0) === "/" ? cand : "/" + cand);
      }
    }
    items.push({
      id: href,
      type: "url",
      title: "",
      posterPath: pic,
      coverUrl: pic,
      backdropPath: pic,
      link: href,
      description: "",
      mediaType: "movie"
    });
    if (items.length >= 60) break;
  }
  var titles = [];
  var titleRe = /class="[^"]*card__title[^"]*"[^>]*>([\s\S]{0,500}?)<\/[^>]+>/gi;
  var tm;
  while ((tm = titleRe.exec(html))) titles.push(jpl_cleanText(tm[1]));
  var codes = [];
  var codeRe = /<a[^>]*href="https:\/\/javplayer\.org\/v\/[a-z0-9\-]+"[^>]*>([A-Z0-9\-]{4,})<\/a>/gi;
  var cm;
  while ((cm = codeRe.exec(html))) codes.push(cm[1]);
  var out = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (titles[i]) it.title = titles[i];
    if (codes[i]) it.description = codes[i];
    if (!it.title) {
      var slug = (it.id.match(/\/v\/([a-z0-9\-]+)/i) || [])[1] || "";
      it.title = slug ? slug.toUpperCase() : "JavPlayer";
      if (!it.description && slug) it.description = slug.toUpperCase();
    }
    if (it.title && it.title.length >= 2) out.push(it);
  }
  return out;
}


function jpl_escRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}


function jpl_extractPgBase(html, path) {
  var re1 = new RegExp('href="(https://javplayer\\.org' + jpl_escRe(path) + '-[A-Za-z0-9]+)/pg-2"');
  var m1 = html.match(re1);
  if (m1) return m1[1] + "/pg-";
  var re2 = new RegExp('action="(' + jpl_escRe(path) + '-[A-Za-z0-9]+)/"');
  var m2 = html.match(re2);
  if (m2) return jpl_HOST + m2[1] + "/pg-";
  return "";
}


var jpl_PGBASE = {};


function jpl_isCleanPath(path) {
  if (path === "/new-releases") return true;
  if (path.indexOf("/search/") === 0) return true;
  return false;
}


async function jpl_fetchList(path, page) {
  if (jpl_isCleanPath(path)) {
    var url = jpl_HOST + path + (page > 1 ? "/pg-" + page : "");
    var html = await jpl_getText(url, jpl_HOST + "/");
    var list = jpl_parseCards(html);
    return { list: list, more: list.length >= 24 };
  }
  var base = jpl_PGBASE[path];
  if (page === 1 || !base) {
    var html1 = await jpl_getText(jpl_HOST + path, jpl_HOST + "/");
    var list1 = jpl_parseCards(html1);
    var nb = jpl_extractPgBase(html1, path);
    if (nb) jpl_PGBASE[path] = nb;
    if (page === 1) return { list: list1, more: list1.length >= 24 };
    if (!nb) return { list: [], more: false };
    base = nb;
  }
  var html = await jpl_getText(base + page, jpl_HOST + "/");
  var list = jpl_parseCards(html);
  if (!list.length) {
    var html2 = await jpl_getText(jpl_HOST + path, jpl_HOST + "/");
    var nb2 = jpl_extractPgBase(html2, path);
    if (nb2 && nb2 !== base) {
      jpl_PGBASE[path] = nb2;
      html = await jpl_getText(nb2 + page, jpl_HOST + "/");
      list = jpl_parseCards(html);
    }
  }
  return { list: list, more: list.length >= 24 };
}


var jpl_KW = [
  { id: "kw_jianma", re: /-rm$/i },
  { id: "kw_zhifu", re: /制服|セーラー|女子校生|女子○生|女教師|ブレザー|学園/ }
];

var jpl_KWALL = {};

var jpl_NEWREL = {};


async function jpl_kwItems(kw, page, size) {
  var st = jpl_KWALL[kw.id];
  if (!st) { st = { items: [], seen: {}, page: 0, done: false }; jpl_KWALL[kw.id] = st; }
  var need = page * size;
  while (st.items.length < need && !st.done) {
    var bp = st.page + 1;
    if (bp > 8) { st.done = true; break; }
    var cards = jpl_NEWREL[bp];
    if (!cards) {
      var html = await jpl_getText(jpl_HOST + "/new-releases" + (bp > 1 ? "/pg-" + bp : ""), jpl_HOST + "/");
      cards = jpl_parseCards(html);
      jpl_NEWREL[bp] = cards;
    }
    st.page = bp;
    if (!cards.length) { st.done = true; break; }
    for (var i = 0; i < cards.length; i++) {
      var it = cards[i];
      if (st.seen[it.id]) continue;
      var txt = (it.title || "") + " " + (it.description || "");
      if (!kw.re.test(txt)) continue;
      st.seen[it.id] = 1;
      st.items.push(it);
    }
    if (cards.length < 24) st.done = true;
  }
  var from = (page - 1) * size;
  return st.items.slice(from, from + size);
}


async function jpl_loadList(params) {
  params = params || {};
  var taxId = String(params.peopleId || params.genreId || params.url || params.link || "");
  if (taxId && (jpl_TAX_ACTRESS_RE.test(taxId) || jpl_TAX_GENRE_RE.test(taxId))) {
    try { var td = await jpl_taxRoute(taxId); return td.relatedItems || []; } catch (e) { return []; }
  }
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var cat = String(params.path || params.cat || "/new-releases");
  try {
    await jpl_warmSession();
    if (cat.indexOf("kw_") === 0) {
      var kw = null;
      for (var i = 0; i < jpl_KW.length; i++) {
        if (jpl_KW[i].id === cat) { kw = jpl_KW[i]; break; }
      }
      if (!kw) return [{ id: "empty", type: "url", title: "没有找到相关内容" }];
      return jpl_kwItems(kw, page, 24);
    }
    var path = cat.charAt(0) === "/" ? cat : "/" + cat;
    var r = await jpl_fetchList(path, page);
    return r.list.length ? r.list : [{ id: "empty", type: "url", title: "没有找到相关内容", description: "URL: " + jpl_HOST + path }];
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "载入失败: " + msg.slice(0, 50), description: msg }];
  }
}


function jpl_pickKeyword(params) {
  if (params == null) return "";
  if (typeof params === "string" || typeof params === "number") return String(params).trim();
  var keys = ["keyword", "q", "search", "text", "query", "wd", "key"];
  for (var i = 0; i < keys.length; i++) {
    if (params[keys[i]]) return String(params[keys[i]]).trim();
  }
  return "";
}


function jpl_slugify(wd) {
  return String(wd || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}


async function jpl_search(params) {
  params = params || {};
  var wd = jpl_pickKeyword(params);
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var slug = jpl_slugify(wd);
  if (!slug) return [{ id: "tip", type: "url", title: "该关键词无对应站内 slug，换英文或番号再搜" }];
  try {
    await jpl_warmSession();
    var r = await jpl_fetchList("/search/" + slug, page);
    return r.list.length ? r.list : [{ id: "empty", type: "url", title: "没有找到相关内容" }];
  } catch (e) {
    var msg = String((e && e.message) || e);
    return [{ id: "err", type: "url", title: "搜索失败: " + msg.slice(0, 50), description: msg }];
  }
}


function jpl_originOf(url) {
  var m = String(url || "").match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : "";
}


async function jpl_httpPostJson(url, bodyText, headers) {
  try {
    if (typeof Widget.http.post !== "function") return null;
    var res = await Widget.http.post(url, bodyText, { headers: headers });
    var raw = res && res.data != null ? res.data : res;
    if (raw == null) return null;
    if (typeof raw === "string") {
      try { return JSON.parse(raw); } catch (e) { return null; }
    }
    return raw;
  } catch (e) {
    return null;
  }
}

// 会话配对解析：详情+ajax 必须同出口同会话（pt 绑 session，跨腿必死 E_XHR/E_TOK）。
// f4-sess（Vercel）在服务端完成配对回嵌页；失败再走旧 ajax 腿。

var jpl_SESS_URL = "https://f4-sess-acme-a76e1.vercel.app/api/sess";
// f4-sess META：只取按钮名单+标题+封面（详情 HTML 三腿全灭时的兜底）

async function jpl_sessMeta(durl) {
  try {
    var res = await Widget.http.get(jpl_SESS_URL + "?u=" + encodeURIComponent(durl) + "&line=META", {
      headers: { "User-Agent": jpl_UA },
      timeout: 30000
    });
    var body = res && res.data != null ? String(res.data) : "";
    var j = JSON.parse(body);
    if (j && j.ok && j.diag) return j.diag;
  } catch (e) { /* 忽略 */ }
  return null;
}


async function jpl_sessEmbed(durl, lineName) {
  try {
    var u = jpl_SESS_URL + "?u=" + encodeURIComponent(durl) + "&line=" + encodeURIComponent(lineName || "");
    var res = await Widget.http.get(u, { headers: { "User-Agent": jpl_UA, "Accept": "application/json" }, timeout: 30000 });
    var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
    var o = null;
    try { o = body ? JSON.parse(body) : null; } catch (e) { o = null; }
    if (o && o.ok && o.embed) return String(o.embed);
  } catch (e) { /* 落旧腿 */ }
  return "";
}

// master 变体解析：有几档出几档（只读 RESOLUTION 实测，绝不编造）

function jpl_variantsOfMaster(text, masterUrl) {
  var out = [];
  var lines = String(text || "").split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var s = jpl_t(lines[i]);
    if (s.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
    var rm = s.match(/RESOLUTION=(\d+)x(\d+)/i);
    var h = rm ? parseInt(rm[2], 10) : 0;
    var url = "";
    for (var j = i + 1; j < lines.length && j <= i + 2; j++) {
      var u = jpl_t(lines[j]);
      if (u && u.charAt(0) !== "#") { url = u; break; }
    }
    if (url) out.push({ h: h, url: jpl_resolveAbs(url, masterUrl) });
  }
  out.sort(function (a, b) { return b.h - a.h; });
  return out;
}


function jpl_isDoodHost(host) {
  return /playmogo\.com|doodstream|dood\.|d000d|doodapi/i.test(host || "");
}

// 手动跟跳 + cookie jar（真机 Widget.http 不自动跟 301/302，playmogo 嵌页会跳转/下 cookie）

async function jpl_httpGetFollow(url, headers, timeoutMs) {
  var cur = url;
  var cookie = "";
  for (var hop = 0; hop < 5; hop++) {
    var hd = {};
    for (var k in headers) hd[k] = headers[k];
    if (cookie) hd["Cookie"] = cookie;
    var res = await Widget.http.get(cur, { headers: hd, timeout: timeoutMs || 20000 });
    if (!res) return { status: 0, data: "", finalUrl: cur };
    var rh = res.headers || {};
    var sc = rh["set-cookie"] || rh["Set-Cookie"] || "";
    if (sc) {
      var parts = (Array.isArray(sc) ? sc : [sc]).map(function (x) { return String(x).split(";")[0]; }).filter(Boolean);
      if (parts.length) cookie = parts.join("; ");
    }
    var loc = rh.location || rh.Location || "";
    if (res.status >= 300 && res.status < 400 && loc) {
      try { cur = new URL(loc, cur).href; } catch (e) { return { status: res.status, data: "", finalUrl: cur }; }
      continue;
    }
    return { status: res.status || 0, data: res.data != null ? String(res.data) : "", finalUrl: cur };
  }
  return { status: 0, data: "", finalUrl: cur };
}

// DoodStream 系：嵌页 -> /pass_md5/<id>/<token> -> 直链 mp4（设备 IP 现解现播）

var jpl_DD_STAGE = "";
function jpl_doodCanon(embed) {
  var m = String(embed || "").match(/\/e\/([A-Za-z0-9_-]+)/);
  return m ? "https://doodstream.com/e/" + m[1] : embed;
}

var jpl_DD_STAGE = "";
function jpl_doodCanon(embed) {
  var m = String(embed || "").match(/\/e\/([A-Za-z0-9_-]+)/);
  return m ? "https://doodstream.com/e/" + m[1] : embed;
}
// 中转现铸腿：f4-sess dfetch dood 模式（服务端直取+镜像+jina 三路，任一通即回 mp4）
async function jpl_doodRelay(embed, durl) {
  try {
    var u = "https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=dood&u=" + encodeURIComponent(embed) + "&r=" + encodeURIComponent(durl || "");
    var r = await Widget.http.get(u, { headers: { "User-Agent": jpl_UA }, timeout: 25000 });
    var o = null;
    try { o = JSON.parse(typeof r.data === "string" ? r.data : JSON.stringify(r.data || {})); } catch (e) { o = null; }
    if (o && o.ok && o.mp4) return String(o.mp4);
    if (o && o.stage) jpl_DD_STAGE = "RELAY_" + o.stage;
  } catch (e) { /* 中转失败落其他腿 */ }
  return "";
}
async function jpl_resolveDood(embed, durl) {
  try {
    var codeM = String(embed).match(/\/e\/([A-Za-z0-9_-]+)/);
    var code = codeM ? codeM[1] : "";
    var candidates = [embed];
    if (code) {
      var mirrors = ["doodstream.com", "dood.li", "d000d.com", "dood.pm", "dood.ws"];
      for (var mi = 0; mi < mirrors.length; mi++) candidates.push("https://" + mirrors[mi] + "/e/" + code);
    }
    // 2026-12-07：playmogo 全镜像被 CF 托管挑战锁死（真浏览器亦难过），
    // 候选并行竞速 + 中转腿并行，不再串行叠加烧详情预算
    var legs = candidates.map(function (cand) {
      return jpl_httpGetFollow(cand, { "User-Agent": jpl_UA, "Referer": durl || jpl_HOST + "/" }, 8000).then(function (pg) {
        var mm = pg && pg.data ? String(pg.data).match(/\/pass_md5\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)/) : null;
        return mm ? { page: pg, m: mm } : null;
      }).catch(function () { return null; });
    });
    legs.push(jpl_doodRelay(embed, durl).then(function (mp4) { return mp4 ? { relayMp4: mp4 } : null; }).catch(function () { return null; }));
    var settled = await Promise.all(legs);
    var hit = null;
    for (var si = 0; si < settled.length; si++) { if (settled[si]) { hit = settled[si]; break; } }
    if (!hit) { if (!jpl_DD_STAGE) jpl_DD_STAGE = "NO_PASS"; return ""; }
    if (hit.relayMp4) return hit.relayMp4;
    var page = hit.page;
    var m = hit.m;
    var origin = jpl_originOf(page.finalUrl || embed);
    var pm = await jpl_httpGetFollow(origin + "/pass_md5/" + m[1] + "/" + m[2], { "User-Agent": jpl_UA, "Referer": page.finalUrl || embed });
    var base = jpl_t(pm.data || "");
    if (!/^https?:\/\//i.test(base)) { jpl_DD_STAGE = "PM_FAIL"; return ""; }
    var rnd = "";
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    for (var i = 0; i < 10; i++) rnd += chars.charAt(Math.floor(Math.random() * chars.length));
    var url = base + rnd + "?token=" + m[2] + "&expiry=" + Date.now();
    // 探活：Range 取首字节，206/200 才算通（探不通仍回地址，播放器侧再判）
    try {
      var pr = await Widget.http.get(url, { headers: { "User-Agent": jpl_UA, "Referer": origin + "/", "Range": "bytes=0-1023" }, timeout: 12000 });
      if (pr && (pr.status === 403 || pr.status === 404)) { jpl_DD_STAGE = "PROBE_" + pr.status; return ""; }
    } catch (e) { /* 探活异常不否决 */ }
    return url;
  } catch (e) {
    return "";
  }
}

async function jpl_ajaxPlayer(filmId, episode, pt, durl, pk, lineName) {
  var se = await jpl_sessEmbed(durl, lineName || "");
  if (se) return { player_embed: se };
  // Worker /ajax 优先（2026-11-23，sextb-hls v6 新增，已实测新鲜 pt 一次即通）：
  // site-fetch POST 已被拒（E_XHR），直连 POST 仅手机住宅出口可能通，皆作回落。
  if (pk) {
    try {
      var origin = jpl_originOf(durl);
      var wu = jpl_WORKER + "/ajax?o=" + encodeURIComponent(origin)
        + "&filmId=" + encodeURIComponent(filmId) + "&episode=" + encodeURIComponent(episode)
        + "&pt=" + encodeURIComponent(pt) + "&pk=" + encodeURIComponent(pk);
      var res = await Widget.http.get(wu, { headers: { "User-Agent": jpl_UA, "Accept": "application/json" }, timeout: 12000 });
      var body = res && res.data != null ? (typeof res.data === "string" ? res.data : JSON.stringify(res.data)) : "";
      var o = null;
      try { o = body ? JSON.parse(body) : null; } catch (e) { o = null; }
      if (o && o.ok && o.embed) return { player_embed: String(o.embed) };
      if (o && !o.ok) { /* Worker /ajax 无会话多回 E_XHR，落到 POST 腿 */ }
    } catch (e) { /* fall through to POST legs */ }
  }
  var ajaxUrl = jpl_originOf(durl) + "/ajax/player";
  var body = "episode=" + encodeURIComponent(episode) + "&filmId=" + encodeURIComponent(filmId) + "&pt=" + encodeURIComponent(pt);
  var headers = {
    "User-Agent": jpl_UA,
    "Referer": durl,
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "X-Requested-With": "XMLHttpRequest"
  };
  var j = await jpl_httpPostJson(jpl_SITE_FETCH + "/?u=" + encodeURIComponent(ajaxUrl), body, headers);
  if (j && (j.player || j.player_enc)) return j;
  j = await jpl_httpPostJson(ajaxUrl, body, headers);
  if (j && (j.player || j.player_enc)) return j;
  return null;
}


function jpl_parseDetailButtons(html) {
  var btns = [];
  var btnRe = /<button[^>]*class="[^"]*btn-player[^"]*"[^>]*>([\s\S]{0,80}?)<\/button>/gi;
  var bm;
  while ((bm = btnRe.exec(html))) {
    var tag = bm[0];
    if (/btn-player-vip/i.test(tag)) continue;
    var dm = tag.match(/data-id="(\d+)"/i);
    var sm = tag.match(/data-source="(\d+)"/i);
    var name = jpl_cleanText(bm[1]) || "播放";
    var episode = dm ? dm[1] : "";
    if (!episode) continue;
    btns.push({ name: name, episode: episode, filmId: sm ? sm[1] : "" });
  }
  return btns;
}

// ================= 播放链（v1.0.2） =================


function jpl_embedOfPlayer(json, pk) {
  if (!json || json.error) return "";
  if (json.player_embed) return String(json.player_embed);
  var playerHtml = "";
  if (json.player_enc) playerHtml = jpl_xorDecrypt(json.player_enc, pk || "");
  else if (json.player) playerHtml = String(json.player);
  if (!playerHtml) return "";
  var em = playerHtml.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/i) || playerHtml.match(/<iframe[^>]+src="(\/\/[^"]+)"/i);
  if (em) {
    var embed = em[1];
    if (embed.indexOf("//") === 0) embed = "https:" + embed;
    return embed;
  }
  var mm = playerHtml.match(/https?:\/\/[^"'\s<>]+\.(?:m3u8|mp4)(?:\?[^"'\s<>]*)?/i);
  return mm ? mm[0] : "";
}

// 主播单最高分辨率（只读实测值，没有就回 0，绝不编造）

function jpl_topResOf(text) {
  var top = 0;
  var re = /RESOLUTION=(\d+)x(\d+)/gi;
  var m;
  while ((m = re.exec(String(text || "")))) {
    var h = parseInt(m[2], 10) || 0;
    if (h > top) top = h;
  }
  return top;
}

// 探播单：{alive: true 主播单可读 / false 明确死了 / null 探不到}；探不到按活处理，不藏线

async function jpl_probePlaylist(url, headers) {
  try {
    var res = await Widget.http.get(url, { headers: headers || { "User-Agent": jpl_UA }, timeout: 7000 });
    var body = res && res.data != null ? String(res.data) : "";
    if (body.indexOf("#EXTM3U") >= 0) return { alive: true, topH: jpl_topResOf(body) };
    if (/no playable playlist|embed fetch|f4 embed|playlist fetch failed|not a playlist|bad u/i.test(body)) return { alive: false, topH: 0 };
    return { alive: null, topH: 0 };
  } catch (e) {
    return { alive: null, topH: 0 };
  }
}


function jpl_jsUnescapeSingle(s) {
  return String(s || "").replace(/\\(.)/g, function (m, c) {
    if (c === "n") return "\n";
    if (c === "r") return "\r";
    if (c === "t") return "\t";
    return c;
  });
}

// 纯字符串 Dean Edwards packer 解包（Worker 同款逻辑，禁 eval，纯字符串运算）

function jpl_unpackDeanEdwards(html) {
  var m = String(html || "").match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\}\s*\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/);
  if (!m) return "";
  var p = jpl_jsUnescapeSingle(m[1]);
  var a = parseInt(m[2], 10);
  var c = parseInt(m[3], 10);
  var k = jpl_jsUnescapeSingle(m[4]).split("|");
  var enc = function (n) {
    return (n < a ? "" : enc(Math.floor(n / a))) + ((n % a) > 35 ? String.fromCharCode((n % a) + 29) : (n % a).toString(36));
  };
  var i = c;
  while (i--) {
    if (k[i]) {
      var word = k[i];
      p = p.replace(new RegExp("\\b" + enc(i) + "\\b", "g"), function () { return word; });
    }
  }
  return p;
}

// 从解包文本提取 hls 链接：hls2/hls3/hls4…，兜底找 file: 的 m3u8

function jpl_extractHlsLinks(text) {
  var links = {};
  var re = /"hls(\d+)"\s*:\s*"([^"]+)"/g;
  var m;
  while ((m = re.exec(String(text || "")))) links["hls" + m[1]] = m[2];
  if (!Object.keys(links).length) {
    var f = String(text || "").match(/"file"\s*:\s*"(https?:[^"]+?\.m3u8[^"]*)"/) || String(text || "").match(/(https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*)/);
    if (f) links.hls2 = f[1];
  }
  return links;
}


function jpl_resolveAbs(uri, base) {
  uri = jpl_t(uri);
  if (!uri) return "";
  if (/^https?:\/\//i.test(uri)) return uri;
  if (uri.indexOf("//") === 0) return "https:" + uri;
  var m = String(base || "").match(/^(https?:\/\/[^\/]+)(\/.*)?$/i);
  if (!m) return uri;
  var origin = m[1];
  var path = m[2] || "/";
  if (uri.charAt(0) === "/") return origin + uri;
  var dir = path.slice(0, path.lastIndexOf("/") + 1);
  return origin + dir + uri;
}

// 直解嵌页：取嵌页（设备 IP）→ 解 packer → hls3（无 token）优先、hls2 次之；
// 拉 master 出变体行（有几档出几档）；hls4 不要（PNG 假头广告播单）。
// 返回 {url, topH, variants} 或 null。

async function jpl_extractDirectHls(embed, referer) {
  try {
    var res = await Widget.http.get(embed, { headers: { "User-Agent": jpl_UA, "Referer": referer || jpl_HOST + "/" }, timeout: 20000 });
    var html = res && res.data != null ? String(res.data) : "";
    if (!html) return null;
    var links = jpl_extractHlsLinks(jpl_unpackDeanEdwards(html) || html);
    var order = [links.hls3, links.hls2];
    for (var oi = 0; oi < order.length; oi++) {
      var raw = order[oi];
      if (!raw) continue;
      var url = jpl_resolveAbs(raw, embed);
      var mt = "";
      try {
        var pr = await Widget.http.get(url, { headers: { "User-Agent": jpl_UA, "Referer": embed, "Origin": jpl_originOf(embed) }, timeout: 15000 });
        mt = pr && pr.data != null ? String(pr.data) : "";
      } catch (e) { mt = ""; }
      if (mt.indexOf("#EXTM3U") >= 0) {
        var vars = jpl_variantsOfMaster(mt, url);
        var topH = vars.length ? vars[0].h : jpl_topResOf(mt);
        return { url: url, topH: topH, variants: vars };
      }
      // 探不到播单也回地址（设备出口与探活出口可能不同），无变体信息
      if (oi === order.length - 1 || !order[oi + 1]) return { url: url, topH: 0, variants: [] };
    }
    return null;
  } catch (e) {
    return null;
  }
}

// 单条线解线：F4 走 Worker /f4（Origin 锁链、PNG 剥头都在 Worker 内）；
// VidHide 系设备直解（同 IP 现解现播，带 Referer/Origin）；Dood 系 pass_md5 直链；
// Worker /v 与站内嗅探作回落。

async function jpl_resolveLine(name, embed, durl) {
  var rows = [];
  var host = jpl_hostOf(embed);
  var f4 = jpl_isF4Host(host);
  var wUrl = jpl_workerUrl(embed, durl);
  if (f4) {
    var fp = await jpl_probePlaylist(wUrl, { "User-Agent": jpl_UA });
    rows.push({ title: name + (fp.alive && fp.topH ? " · " + fp.topH + "p" : ""), videoUrl: wUrl, playerType: "system", customHeaders: { "User-Agent": jpl_UA }, live: fp.alive === false ? false : true });
    return rows;
  }
  if (jpl_isDoodHost(host)) {
    var du = await jpl_resolveDood(embed, durl);
    if (du) {
      rows.push({ title: name + "·直链", videoUrl: du, playerType: "system", customHeaders: { "User-Agent": jpl_UA, "Referer": jpl_originOf(embed) + "/", "Origin": jpl_originOf(embed) }, live: true });
    }
    rows.push({ title: name + "·站内播放", videoUrl: jpl_doodCanon(embed), playerType: "app", customHeaders: { "User-Agent": jpl_UA, "Referer": durl }, live: true });
    return rows;
  }
  var d = await jpl_extractDirectHls(embed, durl);
  if (d) {
    var hdrs = { "User-Agent": jpl_UA, "Referer": embed, "Origin": jpl_originOf(embed) };
    if (d.variants && d.variants.length > 1) {
      var hi = d.variants.filter(function (v) { return v.h >= 720; });
      var use = hi.length ? hi : d.variants;
      for (var vi = 0; vi < use.length; vi++) {
        rows.push({ title: name + "·" + (use[vi].h ? use[vi].h + "p" : "直链"), videoUrl: use[vi].url, playerType: "system", customHeaders: hdrs, live: true });
      }
    } else {
      rows.push({ title: name + "·直链" + (d.topH ? "·" + d.topH + "p" : ""), videoUrl: d.url, playerType: "system", customHeaders: hdrs, live: true });
    }
  }
  var probe = await jpl_probePlaylist(wUrl, { "User-Agent": jpl_UA });
  if (probe.alive) {
    rows.push({ title: name + "·中转" + (probe.topH ? "·" + probe.topH + "p" : ""), videoUrl: wUrl, playerType: "system", customHeaders: { "User-Agent": jpl_UA }, live: true });
  }
  rows.push({ title: name + "·站内播放", videoUrl: jpl_doodCanon(embed), playerType: "app", customHeaders: { "User-Agent": jpl_UA, "Referer": durl }, live: true });
  return rows;
}


function jpl_unwrapLink(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  if (typeof x === "object") return String(x.link || x.id || x.url || x.href || "");
  return String(x);
}


function jpl_lineToken(durl, line) {
  return "@@JP:" + encodeURIComponent(durl) + ":" + line;
}


function jpl_parseLineToken(raw) {
  var s = jpl_t(raw);
  if (s.indexOf("@@JP:") !== 0) return null;
  var rest = s.slice(5);
  var i = rest.lastIndexOf(":");
  if (i < 0) return null;
  try {
    return { durl: decodeURIComponent(rest.slice(0, i)), line: rest.slice(i + 1) };
  } catch (e) {
    return null;
  }
}

// 详情页线路入口（manko 1.0.3 同款结构）：每条线同时进 episodes、seasons[0].episodes、
// episodeItems，集内带 videoUrl；顶层 videoUrl 取首个活的 system 行。

function jpl_absTaxLink(href) {
  var s = String(href || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (s.charAt(0) === "/") return jpl_HOST + s;
  return jpl_HOST + "/" + s;
}

// ---- AVDB 样式详情：演员/分类（点按出对应全部内容）----

var jpl_TAX_ACTRESS_RE = /\/actress(?:es)?\/|\/actors?\/|\/star\/|\/stars\/|\/performer\/|\/models?\/|\/pornstars?\/|\/idols?\//i;

var jpl_TAX_GENRE_RE = /\/(genres?|tags?|categor(?:y|ies)|labels?|makers?|category)\//i;

var jpl_TAX_NAV_NAME_RE = /^(genres?|tags?|categor(?:y|ies)|category|actress(es)?|actors?|stars?|star|performers?|models?|pornstars?|makers?|labels?|studios?|all|全部|分类|演员|标签|女优|题材|片商)$/i;


function jpl_taxRealWorks(works) {
  var out = [];
  for (var i = 0; i < works.length; i++) {
    var w = works[i];
    if (w && w.id !== "err" && w.id !== "err_cf" && w.id !== "empty" && w.id !== "tip" && w.id !== "supjav-diag-parse" && String(w.id || "").indexOf("supjav-diag") !== 0) out.push(w);
  }
  return out;
}


function jpl_extractTaxonomyFromHtml(html) {
  var peoples = [];
  var genreItems = [];
  var seenP = {};
  var seenG = {};
  var baseHost = String(jpl_HOST || "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  var re = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var href = m[1] || "";
    var name = String(m[2] || "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    name = name.replace(/\s*\([^)]*\)\s*$/, "");
    if (!name || name.length > 40 || jpl_TAX_NAV_NAME_RE.test(name)) continue;
    var abs = jpl_absTaxLink(href);
    if (!/^https?:\/\//i.test(abs)) continue;
    var host = abs.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (baseHost && host !== baseHost) continue;
    var after = abs.split(/\/actress(?:es)?\/|\/actors?\/|\/star\/|\/stars\/|\/performer\/|\/models?\/|\/pornstars?\/|\/idols?\/|\/genres?\/|\/tags?\/|\/categor(?:y|ies)\/|\/category\/|\/labels?\/|\/makers?\/|\/studios?\//i)[1] || "";
    after = after.split("?")[0].split("#")[0].replace(/\/+$/, "");
    if (!after) continue;
    if (jpl_TAX_ACTRESS_RE.test(abs)) {
      if (seenP[name]) continue;
      seenP[name] = 1;
      if (peoples.length < 20) peoples.push({ id: abs, title: name, name: name, link: abs, role: "演员" });
    } else if (jpl_TAX_GENRE_RE.test(abs)) {
      if (seenG[name]) continue;
      seenG[name] = 1;
      if (genreItems.length < 20) genreItems.push({ id: abs, title: name, link: abs });
    }
    if (peoples.length >= 20 && genreItems.length >= 20) break;
  }
  return { peoples: peoples, genreItems: genreItems };
}

// v1.0.5：点按直接取 /model/<slug> 或 /category/<slug> 页（loadList({path})  leg，
// 已实测演员页 12 条、分类页 24 条）；取不到时才回落站内搜索。

async function jpl_taxBareName(name) {
  var slug = jpl_slugify(name);
  if (slug) {
    var r1 = await jpl_taxRoute(jpl_HOST + "/model/" + slug);
    if (jpl_taxRealWorks(r1.relatedItems || []).length) return r1;
    var r2 = await jpl_taxRoute(jpl_HOST + "/category/" + slug);
    if (jpl_taxRealWorks(r2.relatedItems || []).length) return r2;
  }
  var works = [];
  try { works = await jpl_search({ keyword: name }); } catch (e) { works = []; }
  if (!Array.isArray(works)) works = [];
  var real = jpl_taxRealWorks(works);
  return { id: "search:" + name, type: "detail", mediaType: "movie", title: name, link: "search:" + name, description: "搜索 · 共 " + real.length + " 部作品", videoUrl: "", childItems: [], relatedItems: real.length ? real : works };
}

async function jpl_taxRoute(url, hintTitle) {
  var isActress = jpl_TAX_ACTRESS_RE.test(url);
  var slug = "";
  try { slug = decodeURIComponent((String(url).split("?")[0].split("#")[0].replace(/\/+$/, "").split("/").pop() || "")); } catch (_) { slug = ""; }
  var taxPath = String(url).replace(/^https?:\/\/[^/]+\//, "");
  var works = [];
  try {
    works = await jpl_loadList({ path: "/" + taxPath, page: 1 });
  } catch (_) { works = []; }
  if (!Array.isArray(works)) works = [];
  var realWorks = jpl_taxRealWorks(works);
  if (!realWorks.length && slug) {
    try {
      var sw = await jpl_search({ keyword: slug.replace(/-/g, " ") });
      if (Array.isArray(sw)) { works = sw; realWorks = jpl_taxRealWorks(sw); }
    } catch (_) {}
  }
  return {
    id: url,
    type: "detail",
    mediaType: "movie",
    title: hintTitle || slug.replace(/-/g, " ") || (isActress ? "演员" : "分类"),
    link: url,
    description: (isActress ? "演员" : "分类") + " · 共 " + realWorks.length + " 部作品",
    videoUrl: "",
    childItems: [],
    relatedItems: realWorks.length ? realWorks : works
  };
}


async function jpl_loadDetail(link) {
  var inObj = (link && typeof link === "object") ? link : null;
  var url = String(jpl_unwrapLink(link) || "");
  try {
    if (url && url.indexOf("http") !== 0 && url.indexOf("/") < 0 && url.indexOf(":") < 0) {
      return await jpl_taxBareName(url);
    }
    if (!/^https?:\/\//i.test(url)) url = jpl_HOST + (url.charAt(0) === "/" ? url : "/" + url);
    if (!url) return { id: "err", type: "url", title: "解析失败", description: "未找到播放地址" };
    if (jpl_TAX_ACTRESS_RE.test(url) || jpl_TAX_GENRE_RE.test(url)) {
      return await jpl_taxRoute(url, inObj ? inObj.title : null);
    }
    await jpl_warmSession();
    var metaP = jpl_sessMeta(url);
    var html = await jpl_getText(url, jpl_HOST + "/");
    var meta = await metaP;
    if (!html && !(meta && meta.btns && meta.btns.length)) return { id: url, type: "url", title: "JavPlayer", description: "未找到播放地址" };
    html = html || "";
    var cands = [];
    var ogt = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
    if (ogt) cands.push(ogt[1]);
    var sht = html.match(/<h1[^>]*class="[^"]*section__title[^"]*"[^>]*>([\s\S]{0,400}?)<\/h1>/i);
    if (sht) cands.push(sht[1]);
    var h1t = html.match(/<h1[^>]*>([\s\S]{0,400}?)<\/h1>/i);
    if (h1t) cands.push(h1t[1]);
    var title = "JavPlayer";
    for (var ci = 0; ci < cands.length; ci++) {
      var ct = jpl_cleanText(cands[ci]);
      if (ct && !/^(403|404|500|Forbidden|Not Found)/i.test(ct)) { title = ct; break; }
    }
    var cover = jpl_firstMatch(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    if (!cover) cover = jpl_firstMatch(html, /<img[^>]*class="cover"[^>]*src="([^"]+)"/i);
    if (!cover) cover = jpl_firstMatch(html, /(https:\/\/cdn001\.imggle\.net\/[^"'\s<>]+)/i);
    var filmM = html.match(/filmId\s*=\s*["']?(\d+)/i) || html.match(/data-source="(\d+)"/i);
    var filmId = filmM ? filmM[1] : "";
    var pt = jpl_firstMatch(html, /window\.__pt\s*=\s*"([^"]+)"/i);
    var pk = jpl_firstMatch(html, /window\.__pk\s*=\s*"([^"]+)"/i);
    var btns = jpl_parseDetailButtons(html);
    if (!btns.length && meta && meta.btns && meta.btns.length) {
      btns = meta.btns.map(function (n) { return { name: n, episode: "", filmId: "" }; });
    }
    if (title === "JavPlayer" && meta && meta.title) title = jpl_cleanText(meta.title);
    if (!cover && meta && meta.cover) cover = meta.cover;
    for (var bi = 0; bi < btns.length; bi++) {
      if (!btns[bi].filmId) btns[bi].filmId = filmId;
    }
    if (!btns.length) {
      return { id: url, type: "url", title: title, description: "未找到播放地址" };
    }
    // 逐线串行、每线用新鲜 pt（2026-11-23）：pt 一次一用，并行共用同一 pt 时
    // 只有第一线能通，其余线会被站方拒掉。串行且每线重取详情页拿新鲜 pt/pk
    // 再调 Worker /ajax；失败再换新 pt 重试一次。
    var ajaxed = [];
    for (var bi2 = 0; bi2 < btns.length; bi2++) {
      var b0 = btns[bi2];
      var emb0 = await jpl_sessEmbed(url, b0.name);
      for (var att = 0; att < 2 && !emb0; att++) {
        try {
          var hF = await jpl_getText(url, jpl_HOST + "/");
          var ptF = jpl_firstMatch(hF, /window\.__pt\s*=\s*"([^"]+)"/i) || pt;
          var pkF = jpl_firstMatch(hF, /window\.__pk\s*=\s*"([^"]+)"/i) || pk;
          var btnsF = jpl_parseDetailButtons(hF);
          var bF = null;
          for (var rfi = 0; rfi < btnsF.length; rfi++) { if (btnsF[rfi].episode === b0.episode) { bF = btnsF[rfi]; break; } }
          if (!bF) bF = b0;
          if (!bF.filmId) bF.filmId = b0.filmId || filmId;
          var jF = await jpl_ajaxPlayer(bF.filmId, bF.episode, ptF, url, pkF, bF.name);
          emb0 = jpl_embedOfPlayer(jF, pkF);
        } catch (e) { emb0 = ""; }
      }
      ajaxed.push({ name: b0.name, episode: b0.episode, filmId: b0.filmId, embed: emb0 });
    }
    // 有嵌页的线并行解线；没嵌页的线只出详情页嗅探行（点它走 loadResource 再解一次）
    var lineRows = await Promise.all(ajaxed.map(function (a) {
      if (a.embed) return jpl_resolveLine(a.name, a.embed, url);
      return [{ title: a.name + "·站内播放", videoUrl: url, playerType: "app", customHeaders: { "User-Agent": jpl_UA, "Referer": url }, live: true }];
    }));
    var eps = [];
    var seasonEps = [];
    var items = [];
    var liveArr = [];
    for (var li = 0; li < lineRows.length; li++) {
      var rows = lineRows[li];
      for (var ri = 0; ri < rows.length; ri++) {
        var row = rows[ri];
        var tok = jpl_lineToken(url, ajaxed[li].name);
        eps.push({ name: row.title, link: tok });
        var se = { title: row.title, episodeNumber: eps.length };
        se.videoUrl = row.videoUrl;
        seasonEps.push(se);
        items.push({
          id: tok,
          type: "url",
          title: row.title,
          mediaType: "movie",
          posterPath: cover,
          link: tok,
          episode: eps.length,
          episodeNumber: eps.length,
          seasonIndex: 1,
          seasonNumber: 1,
          videoUrl: row.videoUrl,
          playerType: row.playerType,
          customHeaders: row.customHeaders
        });
        liveArr.push(row.live !== false);
      }
    }
    if (!items.length) {
      return { id: url, type: "url", title: title, description: "未找到播放地址" };
    }
    var topUrl = "";
    var topType = "app";
    for (var k = 0; k < items.length; k++) {
      if (items[k].playerType === "system" && liveArr[k]) { topUrl = items[k].videoUrl; topType = "system"; break; }
    }
    if (!topUrl) {
      for (var k2 = 0; k2 < items.length; k2++) {
        if (items[k2].playerType !== "system") { topUrl = items[k2].videoUrl; topType = items[k2].playerType; break; }
      }
    }
    if (!topUrl) { topUrl = items[0].videoUrl; topType = items[0].playerType; }
    var ret = {
      id: url,
      type: "detail",
      title: title,
      link: url,
      posterPath: cover,
      coverUrl: cover,
      backdropPath: cover,
      videoUrl: topUrl,
      playerType: topType,
      customHeaders: { "User-Agent": jpl_UA, "Referer": url },
      description: jpl_DD_STAGE ? ("DD诊断:" + jpl_DD_STAGE) : "",
      episodes: eps,
      seasons: [{ seasonNumber: 1, title: "线路", name: "线路", episodes: seasonEps }],
      episodeItems: items,
      childItems: items
    };
    var tax = jpl_extractTaxonomyFromHtml(html);
    if (tax.peoples.length) ret.peoples = tax.peoples;
    if (tax.genreItems.length) ret.genreItems = tax.genreItems;
    return ret;
  } catch (e) {
    return { id: url || "err", type: "url", title: "JavPlayer", description: "未找到播放地址" };
  }
}

// 点播回落入口：点哪条解哪条；所有取数包 try/catch，绝不抛错。

// ---- AVDB 回落：从标题/简介提番号（stream 同款），无码优先 ----

function jpl_subExtractCode(text) {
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

function jpl_avdbTierOf(name) {
  var jpl_t = String(name || "").toLowerCase();
  if (/uncensored|leak|流出|破解|无码|去码|减码|rm\b|ltx/.test(jpl_t)) return 1;
  return 0;
}

function jpl_codeFromParams(params) {
  if (!params || typeof params !== "object") return "";
  var fields = [params.title, params.seriesName, params.description, params.name];
  for (var i = 0; i < fields.length; i++) {
    var c = jpl_subExtractCode(fields[i]);
    if (c) return c;
  }
  try {
    var lk = (typeof jpl_unwrapLink === "function") ? jpl_unwrapLink(params) : "";
    if (lk) {
      var c2 = jpl_subExtractCode(lk);
      if (c2) return c2;
    }
  } catch (e) {}
  return "";
}

function jpl_avdbRowsFromDetail(dd) {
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

function jpl_avdbIsOwnStreamHost(raw) {
  try {
    var h = new URL(String(raw || "")).hostname.toLowerCase();
    var exact = ["sextb-hls.li768435813.workers.dev", "site-fetch.li768435813.workers.dev"];
    for (var i = 0; i < exact.length; i++) { if (h === exact[i]) return true; }
    var suffix = ["javplayer.org"];
    for (var j = 0; j < suffix.length; j++) { if (h === suffix[j] || h.endsWith("." + suffix[j])) return true; }
    return false;
  } catch (e) { return false; }
}

function jpl_avdbIsBareForeignStream(raw) {
  var u = String(raw || "");
  return /^https?:\/\//i.test(u) && /\.(m3u8|mp4)(\?|#|$)/i.test(u) && u.indexOf("@@") < 0 && !jpl_avdbIsOwnStreamHost(u);
}

function jpl_avdbRawLinkOf(params) {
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

function jpl_avdbIsOwnLink(raw) {
  if (jpl_avdbIsOwnStreamHost(raw)) return true;
  if (!raw) return true;
  if (raw.indexOf("@@") >= 0) return true;
  if (/\.m3u8(\?|#|$)/i.test(raw) || /\.mp4(\?|#|$)/i.test(raw)) return jpl_avdbIsOwnStreamHost(raw);
  if (!/^https?:\/\//i.test(raw)) return true;
  var host = "";
  try {
    var _hn = ["HOST", "BASE", "SITE", "JN_HOST", "HOST_URL", "BASE_URL", "SITE_URL", "DOMAIN", "ORIGIN", "SITE_HOST", "MAIN_URL", "WEB_HOST", "API_HOST", "HOSTNAME"];
    for (var _hi = 0; _hi < _hn.length; _hi++) {
      try {
        var _hv = eval("typeof " + _hn[_hi] + ' !== "undefined" ? ' + _hn[_hi] + " : ''");
        if (_hv && String(_hv).indexOf("http") === 0) { host = String(_hv); break; }
      } catch (e2) {}
    }
  } catch (e) {}
  if (!host) {
    // 认不出自家域名时：AVDB/API 链接一律当外站
    if (/avdb/i.test(raw)) return false;
    return true;
  }
  var h = host.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
  if (h && raw.toLowerCase().indexOf(h) >= 0) return true;
  // Worker/中转域名也算自家
  return false;
}

async function jpl_loadResourceWrap(params) {
  var rawLink = jpl_avdbRawLinkOf(params);
  if (jpl_avdbIsOwnLink(rawLink)) {
    try {
      var orig = await jpl_loadResourceOrig(params);
      if (orig && orig.length) return orig;
    } catch (e) {}
  }
  // AVDB 回落：外站链接（AVDB）不走原逻辑，提番号现搜现解，无码优先。自家入口走原逻辑，不受影响。
  try {
    var code = jpl_codeFromParams(params);
    if (!code) return [];
    var hits = await jpl_search({ keyword: code, page: 1 });
    var target = "";
    var normCode = code.toLowerCase().replace(/[-_]/g, "");
    for (var h = 0; h < (hits || []).length; h++) {
      var it = hits[h] || {};
      if (it.id === "err" || it.id === "empty" || it.id === "tip") continue;
      var _lk0 = String(it.link || it.id || "");
      var _tt0 = String(it.title || "");
      if (_lk0.indexOf("/empty") >= 0 || _tt0.indexOf("没有找到") >= 0 || _tt0.indexOf("没有相关") >= 0 || _tt0.toLowerCase().indexOf("not found") >= 0) continue;
      var lk = String(it.link || it.id || "");
      var tt = String(it.title || "") + " " + lk;
      var cc = jpl_subExtractCode(tt).toLowerCase().replace(/[-_]/g, "");
      if (cc && cc === normCode) { target = lk; break; }
      if (!target && tt.toLowerCase().indexOf(code.toLowerCase()) >= 0) target = lk;
    }
    if (!target) {
      // 搜索无果时按 slug 直达详情（javplayer slug 以番号为基，RM 标题带 -rm 后缀）
      var slugBase = code.toLowerCase();
      var cands = [jpl_HOST + "/v/" + slugBase, jpl_HOST + "/v/" + slugBase + "-rm"];
      for (var ci = 0; ci < cands.length && !target; ci++) {
        try {
          var dd0 = await jpl_loadDetail(cands[ci]);
          if (dd0 && dd0.episodeItems && dd0.episodeItems.length) target = cands[ci];
        } catch (e0) {}
      }
      if (!target) return [];
    }
    var rows = [];
    try {
      var rr = await jpl_loadResourceOrig({ link: target });
      if (rr && rr.length) rows = rr;
    } catch (e2) {}
    if (!rows.length) {
      try {
        var dd = await jpl_loadDetail(target);
        rows = jpl_avdbRowsFromDetail(dd);
      } catch (e3) {}
    }
    rows.sort(function (a, b) { return jpl_avdbTierOf(b.name) - jpl_avdbTierOf(a.name); });
    return rows;
  } catch (e) {
    return [];
  }
}

async function jpl_loadResource(params) {
  var rows = await jpl_loadResourceWrap(params);
  if (rows && rows.length) return rows;
  try {
    var rawLink = jpl_avdbRawLinkOf(params);
    if (jpl_avdbIsBareForeignStream(rawLink)) {
      var o = await jpl_loadResourceOrig(params);
      if (o && o.length) return o;
    }
  } catch (e) {}
  return rows || [];
}


async function jpl_loadResourceOrig(params) {
  var raw = jpl_unwrapLink(params);
  if (!raw && params && typeof params === "object") raw = jpl_unwrapLink(params.item);
  if (!raw) return [];
  try {
    // 已是 Worker 直链：直接出 system 行
    if (raw.indexOf(jpl_WORKER + "/f4?") === 0 || raw.indexOf(jpl_WORKER + "/v?") === 0) {
      return [{ name: "播放", url: raw, playerType: "system", customHeaders: { "User-Agent": jpl_UA } }];
    }
    // 详情页地址：重跑详情，取其全部行
    if (raw.indexOf(jpl_HOST + "/v/") === 0 || raw.indexOf("/v/") === 0) {
      var d = await jpl_loadDetail(raw);
      var rows2 = [];
      var items2 = d.episodeItems || [];
      for (var qi = 0; qi < items2.length; qi++) {
        if (items2[qi].videoUrl) rows2.push({ name: items2[qi].title, url: items2[qi].videoUrl, playerType: items2[qi].playerType || "system", customHeaders: items2[qi].customHeaders });
      }
      return rows2;
    }
    // 已是嵌页直链：交 WebView 嗅探
    if (/^https?:\/\//.test(raw) && raw.indexOf("@@JP:") !== 0) {
      return [{ name: "站内播放", url: raw, playerType: "app", customHeaders: { "User-Agent": jpl_UA } }];
    }
    var tok = jpl_parseLineToken(raw);
    if (tok) {
      var durl = tok.durl;
      var line = tok.line;
      var se0 = await jpl_sessEmbed(durl, line);
      if (se0) {
        var rows0 = await jpl_resolveLine(line, se0, durl);
        var out0 = [];
        for (var r0 = 0; r0 < rows0.length; r0++) {
          out0.push({ name: rows0[r0].title, url: rows0[r0].videoUrl, playerType: rows0[r0].playerType, customHeaders: rows0[r0].customHeaders });
        }
        if (out0.length) return out0;
      }
      var html = await jpl_getText(durl, jpl_HOST + "/");
      if (!html) return [];
      var filmM = html.match(/filmId\s*=\s*["']?(\d+)/i) || html.match(/data-source="(\d+)"/i);
      var filmId = filmM ? filmM[1] : "";
      var pt = jpl_firstMatch(html, /window\.__pt\s*=\s*"([^"]+)"/i);
      var pk = jpl_firstMatch(html, /window\.__pk\s*=\s*"([^"]+)"/i);
      var btns = jpl_parseDetailButtons(html);
      var target = null;
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].name === line) { target = btns[i]; break; }
      }
      if (!target && btns.length) target = btns[0];
      if (!target) return [];
      if (!target.filmId) target.filmId = filmId;
      var j = await jpl_ajaxPlayer(target.filmId, target.episode, pt, durl, pk, target.name);
      var embed = jpl_embedOfPlayer(j, pk);
      if (!embed) return [{ name: "站内播放", url: durl, playerType: "app", customHeaders: { "User-Agent": jpl_UA, "Referer": durl } }];
      var rows = await jpl_resolveLine(target.name, embed, durl);
      var out = [];
      for (var ri = 0; ri < rows.length; ri++) {
        out.push({ name: rows[ri].title, url: rows[ri].videoUrl, playerType: rows[ri].playerType, customHeaders: rows[ri].customHeaders });
      }
      return out;
    }
    return [];
  } catch (e) {
    return [];
  }
}

